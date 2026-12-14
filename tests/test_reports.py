"""PDF reports: what they say, who may download them, and that stored text stays text."""
import io
import json

import pytest
from PIL import Image
from pypdf import PdfReader

from backend import config, fusion, reports
from backend.models_db import Note, Report, Scan
from backend.scans import save_scan
from test_checks import assign, start
from test_frontend_rules import run_js
from test_fusion import result

CAM = [[0, .2, .4], [.1, .9, 1], [0, .3, .5]]


@pytest.fixture
def patient(make_user, db_session):
    user = make_user("patient", name="Asha Rao")
    user.sex, user.birth_year = "F", 1990
    db_session.commit()
    return user


def photo(size=(400, 300)):
    out = io.BytesIO()
    Image.new("RGB", size, (180, 120, 100)).save(out, "JPEG")
    return out.getvalue()


def skin_scan(db, user, cam=CAM):
    return save_scan(db, user, "skin", "image", {**result("skin", .7), **({"cam": cam} if cam else {})}, image=photo())


def make_report(client, db, user, headers, *scans, symptoms=("thirsty",)):
    sid = start(client, headers, symptoms)
    for module, p, retin in scans:
        save_scan(db, user, module, "image", result(module, p, retin), session_id=sid)
    r = client.post(f"/api/sessions/{sid}/report", headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def read(r):
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf" and r.content.startswith(b"%PDF")
    return PdfReader(io.BytesIO(r.content))


def text(pdf):
    return " ".join(" ".join(p.extract_text() for p in pdf.pages).split())


def images(pdf):
    return sum(len(p.images) for p in pdf.pages)


# ---------- one scan ----------

def test_scan_pdf_tabular(client, db_session, patient, token_for):
    values = {"Pregnancies": 2, "Glucose": 172, "BMI": 36.4, "Age": 52}
    scan = save_scan(db_session, patient, "diabetes", "tabular", result("diabetes", .89), inputs=values)
    r = client.get(f"/api/scans/{scan.id}/pdf", headers=token_for(patient))
    said = text(read(r))
    for part in ("Asha Rao", "Female", "Scan report", f"HDX-S-{scan.id:04d}", "Diabetes", "High risk, 89%",
                 "Glucose", "172 mg/dL", "36.4 kg/m²", reports.DISCLAIMER, "Page 1 of 1"):
        assert part in said, part
    assert r.headers["content-disposition"] == f'attachment; filename="hybrid-dx-scan-{scan.id}.pdf"'
    assert r.headers["cache-control"] == "no-store"


def test_scan_pdf_image(client, db_session, patient, token_for):
    scan = skin_scan(db_session, patient)
    pdf = read(client.get(f"/api/scans/{scan.id}/pdf", headers=token_for(patient)))
    assert images(pdf) == 2                        # the photo, and the photo with the heatmap
    assert "Most likely: Melanoma" in text(pdf) and "70.0%" in text(pdf)


def test_heart_readings_are_in_words(client, db_session, patient, token_for):
    values = {"Sex": "M", "ChestPainType": "ASY", "FastingBS": 1, "ExerciseAngina": "Y", "Oldpeak": 2.3}
    scan = save_scan(db_session, patient, "heart", "tabular", result("heart", .4), inputs=values)
    said = text(read(client.get(f"/api/scans/{scan.id}/pdf", headers=token_for(patient))))
    for part in ("Sex Male", "Chest pain type None", "Fasting blood sugar over 120 Yes", "Chest pain on exercise Yes", "2.3 mm"):
        assert part in said, part


def test_pdf_survives_missing_image_file(client, db_session, patient, token_for):
    scan = skin_scan(db_session, patient)
    (config.UPLOADS / f"{scan.id}.jpg").unlink()
    pdf = read(client.get(f"/api/scans/{scan.id}/pdf", headers=token_for(patient)))
    assert images(pdf) == 0 and "Image not available" in text(pdf)


@pytest.mark.parametrize("cam", [None, [], [[]], [[0, 1], [1]], "x", [[float("nan"), 1], [0, 1]]])
def test_scan_without_a_usable_heatmap_has_pdf(client, db_session, patient, token_for, cam):
    """Seeded scans have no heatmap; an odd one must not break the download."""
    scan = skin_scan(db_session, patient)
    pdf = reports.scan_pdf(Scan(id=scan.id, module="skin", input_kind="image", result={**result("skin", .7), "cam": cam},
                                created_at=scan.created_at, risk=.7), patient, photo())
    assert images(PdfReader(io.BytesIO(pdf))) == 1


# ---------- the combined report ----------

def test_report_pdf_content(client, db_session, patient, token_for):
    me = token_for(patient)
    rep = make_report(client, db_session, patient, me, ("diabetes", .89, 0), ("eye", .41, .3), ("hair", 0, 0),
                      symptoms=("thirsty", "blurred"))
    r = client.get(f"/api/reports/{rep['id']}/pdf", headers=me)
    said = text(read(r))
    link = rep["fusion"]["links"][0]
    for part in ("Combined health report", f"HDX-R-{rep['id']:04d}", "See a doctor soon", rep["fusion"]["summary"],
                 "Blood sugar", "Vision", "Scalp", "Not checked: Heart and circulation, Brain, Skin, Lungs",
                 "41% to 55%", link["reason"], "from 30% to 44%", rep["fusion"]["recommendations"][0]["text"],
                 "Always thirsty", "set by hand", "Page 1 of"):
        assert part in said, part
    assert r.headers["content-disposition"] == f'attachment; filename="hybrid-dx-report-{rep["id"]}.pdf"'
    assert r.headers["cache-control"] == "no-store"


def test_disclaimer_on_every_page(client, db_session, patient, make_user, token_for):
    me, doctor = token_for(patient), make_user("doctor", name="Dr Mehta")
    rep = make_report(client, db_session, patient, me, ("diabetes", .4, 0))
    long_note = "Please repeat the fasting test next month. " * 250        # longer than one page
    db_session.add_all([Note(report_id=rep["id"], doctor_id=doctor.id, text=long_note),
                        Note(report_id=rep["id"], doctor_id=doctor.id, text="W" * 3000)])
    db_session.commit()
    pdf = read(client.get(f"/api/reports/{rep['id']}/pdf", headers=me))
    n = len(pdf.pages)
    assert n >= 2 and "Dr Mehta" in text(pdf)
    for i, page in enumerate(pdf.pages, 1):
        said = " ".join(page.extract_text().split())
        assert reports.DISCLAIMER in said and f"Page {i} of {n}" in said


# ---------- stored text is only ever text ----------

def test_pdf_prints_markup_in_names_as_text(client, db_session, make_user, token_for):
    nasty = '<b>x</b><img src="file:///C:/Windows/win.ini">&amp;'
    user, doctor = make_user("patient", name=nasty), make_user("doctor", name=nasty)
    rep = make_report(client, db_session, user, token_for(user), ("diabetes", .4, 0))
    db_session.add(Note(report_id=rep["id"], doctor_id=doctor.id, text=nasty))
    db_session.commit()
    pdf = read(client.get(f"/api/reports/{rep['id']}/pdf", headers=token_for(user)))
    squeezed = text(pdf).replace(" ", "")
    assert squeezed.count(nasty.replace(" ", "")) == 3 and images(pdf) == 0


def test_pdf_prints_markup_in_readings_as_text(db_session, patient):
    scan = save_scan(db_session, patient, "diabetes", "tabular", result("diabetes", .5),
                     inputs={"Glucose": "<para>", "<i>odd": "</para>", "Age": None, "BMI": [1]})
    said = text(PdfReader(io.BytesIO(reports.scan_pdf(scan, patient, None))))
    assert "<para>" in said and "<i>odd" in said and "</para>" in said


@pytest.mark.parametrize("name", ["राहुल", "Rahul राहुल", "李雷", "a\x00b"])
def test_pdf_handles_a_name_the_font_cannot_print(client, db_session, make_user, token_for, name):
    user = make_user("patient", name=name)
    scan = save_scan(db_session, user, "diabetes", "tabular", result("diabetes", .2))
    said = text(read(client.get(f"/api/scans/{scan.id}/pdf", headers=token_for(user))))
    assert f"Patient #{user.id}" in said and "?" not in said


def test_pdf_keeps_accents_and_very_long_names(db_session, make_user):
    for name in ("Zoe\u0308 Müller", "N" * 80):
        user = make_user("patient", name=name)
        scan = save_scan(db_session, user, "diabetes", "tabular", result("diabetes", .2))
        said = text(PdfReader(io.BytesIO(reports.scan_pdf(scan, user, None)))).replace(" ", "")
        assert ("ZoëMüller" if "Z" in name else name) in said


# ---------- who may download ----------

def test_pdf_access(client, db_session, patient, make_user, token_for):
    scan = skin_scan(db_session, patient)
    rep = make_report(client, db_session, patient, token_for(patient), ("diabetes", .4, 0))
    doctor, stranger, other, admin = (make_user(r) for r in ("doctor", "doctor", "patient", "admin"))
    assign(db_session, doctor, patient)
    for url in (f"/api/scans/{scan.id}/pdf", f"/api/reports/{rep['id']}/pdf"):
        assert client.get(url).status_code == 401
        for user, want in ((other, 404), (stranger, 403), (doctor, 200), (admin, 200), (patient, 200)):
            assert client.get(url, headers=token_for(user)).status_code == want, (url, user.role)
    for url in ("/api/scans/9999/pdf", "/api/reports/9999/pdf"):
        assert client.get(url, headers=token_for(patient)).status_code == 404


def test_private_answers_are_not_kept_by_the_browser(client, db_session, patient, token_for):
    scan = skin_scan(db_session, patient)
    for url in ("/api/scans", f"/api/scans/{scan.id}", f"/api/scans/{scan.id}/image", "/api/auth/me"):
        assert client.get(url, headers=token_for(patient)).headers["cache-control"] == "no-store", url


# ---------- the PDF and the screen say the same thing ----------

def test_pdf_wording_matches_the_site():
    site = run_js("content.js", """
      const f = {}, o = {}; for (const [id, c] of Object.entries(m.MODULES)) if (c.fields) { f[id] = c.fields; o[id] = c.options || {}; }
      const labels = Object.values(m.MODULES).flatMap((c) => Object.keys(c.conditions || {}));
      console.log(JSON.stringify({ f, o, d: m.DISCLAIMER, pretty: Object.fromEntries(labels.map((l) => [l, m.pretty(l)])) }))""")
    assert site["d"] == reports.DISCLAIMER
    assert site["f"] == {k: {n: list(v) for n, v in fields.items()} for k, fields in reports.FIELDS.items()}
    assert {k: v for k, v in site["o"].items() if v} == reports.OPTIONS
    assert site["pretty"] == {label: reports.pretty(label) for label in site["pretty"]}


def test_pdf_explains_links_like_the_site():
    f = fusion.fuse([{"module": m, "result": result(m, p, q)} for m, p, q in (("diabetes", .89, 0), ("heart", .99, 0), ("eye", .41, .3))])
    site = run_js("lib/report.js", "const f = %s; console.log(JSON.stringify([f.links.map((l) => m.sentence(l).join('')), ['high', 'moderate', 'low', null].map(m.title)]))" % json.dumps(f))
    assert site == [[reports.link_sentence(x) for x in f["links"]], [reports.TITLES.get(x, "Your report") for x in ("high", "moderate", "low", None)]]


def test_pdfs_say_when_the_model_was_not_sure(client, db_session, patient, token_for):
    scan = save_scan(db_session, patient, "xray", "image", result("xray", .58), image=photo())
    said = text(read(client.get(f"/api/scans/{scan.id}/pdf", headers=token_for(patient))))
    assert "Not sure, closest match: Pneumonia" in said and "Most likely" not in said
    made = make_report(client, db_session, patient, token_for(patient), ("xray", .58, 0))
    rid = made["id"] if isinstance(made, dict) else made
    said = text(read(client.get(f"/api/reports/{rid}/pdf", headers=token_for(patient))))
    assert "Not sure, closest match: Pneumonia" in said
