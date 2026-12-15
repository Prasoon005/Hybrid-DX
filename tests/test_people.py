"""History, profile, doctors and notes: what each person may see and change."""
import io
from datetime import UTC, datetime, timedelta

import pytest
from pypdf import PdfReader

from backend.models_db import DoctorPatient, Note, User
from backend.scans import save_scan
from test_checks import add_scan, assign, start
from test_fusion import result


@pytest.fixture
def people(make_user, db_session):
    """Two patients and two doctors; only the first pair belong together."""
    p, q = make_user("patient", name="Asha Rao"), make_user("patient", name="Vikram Shah")
    d, e = make_user("doctor", name="Dr Mehta"), make_user("doctor", name="Dr Bose")
    assign(db_session, d, p)
    return p, q, d, e


def report_for(client, db, user, headers, *scans):
    sid = start(client, headers)
    for module, p in scans:
        add_scan(db, user, sid, module, p)
    return client.post(f"/api/sessions/{sid}/report", headers=headers).json()["id"]


def note(client, headers, **body):
    return client.post("/api/notes", json={"text": "Please repeat the test.", **body}, headers=headers)


def said(response):
    assert response.status_code == 200, response.text
    return " ".join(" ".join(p.extract_text() for p in PdfReader(io.BytesIO(response.content)).pages).split())


# ---------- my history ----------
def test_history_has_only_my_rows_newest_first(client, db_session, people, token_for):
    p, q, *_ = people
    first = save_scan(db_session, p, "diabetes", "tabular", result("diabetes", .68))
    second = save_scan(db_session, p, "hair", "image", {**result("hair", 1), "cam": [[.1]]})
    save_scan(db_session, q, "heart", "tabular", result("heart", .2))
    rid = report_for(client, db_session, p, token_for(p), ("heart", .7))
    r = client.get("/api/history", headers=token_for(p))
    h = r.json()
    assert h["patient"]["name"] == "Asha Rao" and "email" not in h["patient"] and h["patient"]["since"]
    assert [s["id"] for s in h["scans"]][1:] == [second.id, first.id] and len(h["scans"]) == 3
    assert [x["id"] for x in h["reports"]] == [rid] and h["reports"][0]["overall"] == "high"
    assert "cam" not in r.text
    by = {s["module"]: s for s in h["scans"]}
    assert by["diabetes"]["level"] == "high" and by["hair"]["level"] is by["hair"]["risk"] is None
    assert by["hair"]["label"] == "Psoriasis" and by["hair"]["unsure"] is False


def test_history_is_for_patients(client, make_user, token_for):
    assert client.get("/api/history").status_code == 401
    for role in ("doctor", "admin"):
        assert client.get("/api/history", headers=token_for(make_user(role))).status_code == 403


# ---------- profile ----------
def test_profile_changes_only_what_was_sent(client, people, token_for):
    me = token_for(people[0])
    r = client.patch("/api/auth/me", json={"name": "  Asha R  ", "sex": "F", "birth_year": 1990}, headers=me)
    assert r.status_code == 200 and (r.json()["name"], r.json()["sex"], r.json()["birth_year"]) == ("Asha R", "F", 1990)
    r = client.patch("/api/auth/me", json={"sex": None}, headers=me)
    assert (r.json()["name"], r.json()["sex"], r.json()["birth_year"]) == ("Asha R", None, 1990)
    assert client.get("/api/auth/me", headers=me).json() == r.json()


@pytest.mark.parametrize("body", [
    {"role": "admin"}, {"email": "new@example.test"}, {"id": 1}, {"password_hash": "x"}, {"name": "A", "role": "doctor"},
    {"birth_year": 1899}, {"birth_year": datetime.now(UTC).year + 1}, {"name": "   "}, {"name": None}, {"sex": "X"}])
def test_profile_refuses_everything_else(client, people, token_for, db_session, body):
    p = people[0]
    before = (p.name, p.email, p.role, p.birth_year, p.sex)
    assert client.patch("/api/auth/me", json=body, headers=token_for(p)).status_code == 422
    db_session.expire_all()
    u = db_session.get(User, p.id)
    assert (u.name, u.email, u.role, u.birth_year, u.sex) == before


def test_profile_needs_sign_in(client):
    assert client.patch("/api/auth/me", json={"name": "X"}).status_code == 401


# ---------- doctors ----------
def test_doctor_list_has_only_assigned_patients(client, db_session, people, token_for):
    p, q, d, e = people
    row, = client.get("/api/doctor/patients", headers=token_for(d)).json()
    assert row["name"] == "Asha Rao" and row["overall"] is row["report_id"] is row["last_scan_at"] is None
    assert "email" not in row
    report_for(client, db_session, p, token_for(p), ("heart", .9))
    rid = report_for(client, db_session, p, token_for(p), ("heart", .1))
    row, = client.get("/api/doctor/patients", headers=token_for(d)).json()
    assert (row["overall"], row["report_id"]) == ("low", rid) and row["last_scan_at"].endswith("+00:00")
    assert client.get("/api/doctor/patients", headers=token_for(e)).json() == []


def test_doctor_opens_only_assigned_patients(client, db_session, people, token_for):
    p, q, d, e = people
    save_scan(db_session, p, "heart", "tabular", result("heart", .2))
    mine = client.get(f"/api/doctor/patients/{p.id}", headers=token_for(d)).json()
    assert mine == client.get("/api/history", headers=token_for(p)).json()
    for who in (q.id, d.id, 9999):                       # someone else's, myself, nobody
        assert client.get(f"/api/doctor/patients/{who}", headers=token_for(d)).status_code == 403
    assert client.get(f"/api/doctor/patients/{p.id}", headers=token_for(e)).status_code == 403


def test_doctor_routes_are_for_doctors(client, make_user, people, token_for):
    for path in ("/api/doctor/patients", f"/api/doctor/patients/{people[0].id}"):
        assert client.get(path).status_code == 401
        for u in (people[0], make_user("admin")):
            assert client.get(path, headers=token_for(u)).status_code == 403


# ---------- notes ----------
def test_note_reaches_the_patient_everywhere(client, db_session, people, token_for):
    p, _, d, _ = people
    rid = report_for(client, db_session, p, token_for(p), ("heart", .7))
    sid = save_scan(db_session, p, "diabetes", "tabular", result("diabetes", .5)).id
    r = note(client, token_for(d), report_id=rid, text="  Book an ECG.  ")
    assert r.status_code == 201 and r.json()["text"] == "Book an ECG." and r.json()["doctor"] == "Dr Mehta"
    assert note(client, token_for(d), scan_id=sid, text="Fasting test first.").status_code == 201
    me = token_for(p)
    h = client.get("/api/history", headers=me).json()
    assert [n["text"] for n in h["reports"][0]["notes"]] == ["Book an ECG."]
    assert [n["text"] for s in h["scans"] if s["id"] == sid for n in s["notes"]] == ["Fasting test first."]
    assert client.get(f"/api/reports/{rid}", headers=me).json()["notes"] == [r.json()]
    assert client.get(f"/api/scans/{sid}/notes", headers=me).json()[0]["doctor"] == "Dr Mehta"
    assert "Fasting test first." in said(client.get(f"/api/scans/{sid}/pdf", headers=me))
    assert "Book an ECG." in said(client.get(f"/api/reports/{rid}/pdf", headers=me))


def test_only_the_assigned_doctor_can_add_a_note(client, db_session, people, make_user, token_for):
    p, q, d, e = people
    rid = report_for(client, db_session, p, token_for(p), ("heart", .7))
    assert note(client, {}, report_id=rid).status_code == 401
    for u in (p, q, e, make_user("admin")):
        assert note(client, token_for(u), report_id=rid).status_code == 403
    assert note(client, token_for(d), report_id=9999).status_code == 404
    assert note(client, token_for(d), scan_id=9999).status_code == 404
    assert db_session.query(Note).count() == 0


@pytest.mark.parametrize("change", [
    {"text": "   "}, {"text": "x" * 1001}, {"text": ""}, {"scan_id": 1}, {"report_id": None}, {"doctor_id": 1}, {"text": None}])
def test_bad_notes_are_refused(client, db_session, people, token_for, change):
    p, _, d, _ = people
    rid = report_for(client, db_session, p, token_for(p), ("heart", .7))
    assert note(client, token_for(d), **{"report_id": rid, **change}).status_code == 422
    assert db_session.query(Note).count() == 0


def test_losing_a_patient_ends_access_but_keeps_the_note(client, db_session, people, token_for):
    p, _, d, _ = people
    rid = report_for(client, db_session, p, token_for(p), ("heart", .7))
    sid = client.get("/api/history", headers=token_for(p)).json()["scans"][0]["id"]
    note(client, token_for(d), report_id=rid)
    db_session.query(DoctorPatient).delete()
    db_session.commit()
    for path in (f"/api/doctor/patients/{p.id}", f"/api/reports/{rid}", f"/api/reports/{rid}/pdf", f"/api/scans/{sid}/notes"):
        assert client.get(path, headers=token_for(d)).status_code == 403, path
    assert note(client, token_for(d), report_id=rid).status_code == 403
    assert len(client.get(f"/api/reports/{rid}", headers=token_for(p)).json()["notes"]) == 1


def test_scan_notes_stay_private(client, db_session, people, token_for):
    p, q, *_ = people
    sid = save_scan(db_session, p, "heart", "tabular", result("heart", .2)).id
    assert client.get(f"/api/scans/{sid}/notes").status_code == 401
    assert client.get(f"/api/scans/{sid}/notes", headers=token_for(q)).status_code == 404


def test_markup_in_a_note_is_only_text(client, db_session, people, token_for):
    p, _, d, _ = people
    sid = save_scan(db_session, p, "heart", "tabular", result("heart", .2)).id
    nasty = "<b>x</b><script>alert(1)</script>"
    assert note(client, token_for(d), scan_id=sid, text=nasty).json()["text"] == nasty
    assert nasty in said(client.get(f"/api/scans/{sid}/pdf", headers=token_for(p)))


def test_history_does_not_ask_the_database_once_per_row(client, db_session, people, token_for):
    from sqlalchemy import event

    from backend import db
    p, _, d, _ = people

    def queries(path, headers):
        seen = []
        listen = lambda *a: seen.append(a[2])  # noqa: E731
        event.listen(db.engine, "before_cursor_execute", listen)
        assert client.get(path, headers=headers).status_code == 200
        event.remove(db.engine, "before_cursor_execute", listen)
        return len(seen)
    save_scan(db_session, p, "heart", "tabular", result("heart", .2))
    few = queries("/api/history", token_for(p))
    for _ in range(15):
        save_scan(db_session, p, "heart", "tabular", result("heart", .2))
    assert queries("/api/history", token_for(p)) == few <= 6


def test_absurd_ids_are_not_found_not_a_crash(client, db_session, people, token_for):
    d, big = token_for(people[2]), 10 ** 30
    assert client.get(f"/api/doctor/patients/{big}", headers=d).status_code in (403, 404)
    assert client.get(f"/api/reports/{big}", headers=d).status_code == 404
    assert note(client, d, report_id=big).status_code == 404


def test_history_marks_an_unsure_picture(client, db_session, people, token_for):
    save_scan(db_session, people[0], "xray", "image", result("xray", .58))
    row, = client.get("/api/history", headers=token_for(people[0])).json()["scans"]
    assert row["unsure"] is True and row["label"] == "Pneumonia" and row["confidence"] == .58


def test_a_saved_scan_says_if_it_was_unsure(client, db_session, people, token_for):
    """Also for scans saved before the rule existed, so it is worked out when asked."""
    sid = save_scan(db_session, people[0], "xray", "image", result("xray", .58)).id
    assert client.get(f"/api/scans/{sid}", headers=token_for(people[0])).json()["unsure"] is True


def test_a_scan_names_its_patient_for_the_doctor(client, db_session, people, token_for):
    sid = save_scan(db_session, people[0], "heart", "tabular", result("heart", .2)).id
    for who in (people[0], people[2]):
        assert client.get(f"/api/scans/{sid}", headers=token_for(who)).json()["patient_name"] == "Asha Rao"


def test_doctor_list_flags_a_high_scan_without_a_report(client, db_session, people, token_for):
    p, q, d, e = people
    look = lambda: client.get("/api/doctor/patients", headers=token_for(d)).json()[0]["attention"]  # noqa: E731
    assert look() is None
    save_scan(db_session, p, "diabetes", "tabular", result("diabetes", .8))
    assert look() == {"level": "high", "module": "diabetes", "risk": .8}
    save_scan(db_session, p, "diabetes", "tabular", result("diabetes", .2))      # only the newest of a kind counts
    save_scan(db_session, p, "heart", "tabular", result("heart", .45))
    assert look() == {"level": "moderate", "module": "heart", "risk": .45}
    report_for(client, db_session, p, token_for(p), ("heart", .9))
    assert look()["level"] == "high" and look()["module"] is None                  # the report, when it is as bad or worse
