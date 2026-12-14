"""Guided checks and hybrid reports: the flow, and who may see or change what."""
from concurrent.futures import ThreadPoolExecutor

import pytest

from backend.models_db import CheckSession, DoctorPatient, Event, Report, Scan
from backend.scans import save_scan
from test_fusion import result


@pytest.fixture
def patient(make_user):
    return make_user("patient", name="Asha Rao")


def start(client, headers, symptoms=("thirsty",), areas=("general",)):
    r = client.post("/api/sessions", json={"symptoms": list(symptoms), "body_areas": list(areas)}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def add_scan(db, user, sid, module, p=0.0, retin=0.0):
    kind = "tabular" if module in ("diabetes", "heart") else "image"
    return save_scan(db, user, module, kind, result(module, p, retin), session_id=sid)


def assign(db, doctor, patient):
    db.add(DoctorPatient(doctor_id=doctor.id, patient_id=patient.id))
    db.commit()


# ---------- the flow ----------

def test_patient_check_to_report(client, db_session, patient, token_for):
    me = token_for(patient)
    sid = start(client, me, ["thirsty", "chest_pain"], ["general", "chest"])
    s = client.get(f"/api/sessions/{sid}", headers=me).json()
    assert (s["status"], s["scans"], s["report_id"]) == ("open", [], None)
    assert s["symptoms"] == ["thirsty", "chest_pain"] and s["body_areas"] == ["general", "chest"]

    add_scan(db_session, patient, sid, "diabetes", .68)
    heart = add_scan(db_session, patient, sid, "heart", .40)
    r = client.post(f"/api/sessions/{sid}/report", headers=me)
    assert r.status_code == 201
    rep = r.json()
    system = {x["id"]: x for x in rep["fusion"]["systems"]}["cardiovascular"]
    assert system["p_final"] == pytest.approx(.4528, abs=1e-4)
    assert system["scan_id"] == heart.id
    assert rep["symptoms"] == ["Always thirsty", "Chest pain or tightness"]
    assert rep["patient"]["name"] == "Asha Rao" and "email" not in rep["patient"]

    assert client.get(f"/api/reports/{rep['id']}", headers=me).json() == rep
    s = client.get(f"/api/sessions/{sid}", headers=me).json()
    assert (s["status"], s["report_id"], len(s["scans"])) == ("complete", rep["id"], 2)
    assert db_session.query(Event).filter_by(kind="report").count() == 1


def test_report_twice_returns_the_same_report(client, db_session, patient, token_for):
    me = token_for(patient)
    sid = start(client, me)
    add_scan(db_session, patient, sid, "diabetes", .40)
    first = client.post(f"/api/sessions/{sid}/report", headers=me)
    again = client.post(f"/api/sessions/{sid}/report", headers=me)
    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json() == first.json()
    assert db_session.query(Report).count() == 1

    add_scan(db_session, patient, sid, "heart", .40)
    newer = client.post(f"/api/sessions/{sid}/report", headers=me)
    assert newer.status_code == 201 and newer.json()["id"] != first.json()["id"]


def test_double_click_makes_one_report(client, db_session, patient, token_for):
    me = token_for(patient)
    sid = start(client, me)
    add_scan(db_session, patient, sid, "diabetes", .40)
    with ThreadPoolExecutor(6) as pool:
        rs = list(pool.map(lambda _: client.post(f"/api/sessions/{sid}/report", headers=me), range(6)))
    assert {r.status_code for r in rs} <= {200, 201}
    assert len({r.json()["id"] for r in rs}) == 1
    assert db_session.query(Report).count() == 1


def test_report_needs_a_scan(client, patient, token_for):
    sid = start(client, token_for(patient))
    r = client.post(f"/api/sessions/{sid}/report", headers=token_for(patient))
    assert r.status_code == 422 and r.json()["detail"] == "Run at least one scan first."


def test_report_survives_old_scan_shapes(client, db_session, patient, token_for):
    from backend.seed import _result
    sid = start(client, token_for(patient))
    add_scan(db_session, patient, sid, "hair")
    save_scan(db_session, patient, "diabetes", "tabular", _result("diabetes", .68), session_id=sid)
    assert client.post(f"/api/sessions/{sid}/report", headers=token_for(patient)).status_code == 201


# ---------- who may do what ----------

@pytest.fixture
def finished(client, db_session, patient, token_for):
    sid = start(client, token_for(patient))
    add_scan(db_session, patient, sid, "diabetes", .40)
    rid = client.post(f"/api/sessions/{sid}/report", headers=token_for(patient)).json()["id"]
    return sid, rid


def calls(client, sid, rid, headers=None):
    return [client.get(f"/api/sessions/{sid}", headers=headers).status_code,
            client.get(f"/api/reports/{rid}", headers=headers).status_code,
            client.post(f"/api/sessions/{sid}/report", headers=headers).status_code]


def test_other_patient_gets_404(client, finished, make_user, token_for):
    other = token_for(make_user("patient"))
    assert calls(client, *finished, other) == [404, 404, 404]
    assert calls(client, 999, 999, other) == [404, 404, 404]      # same answer as "does not exist"


def test_unassigned_doctor_gets_403(client, finished, make_user, token_for):
    assert calls(client, *finished, token_for(make_user("doctor"))) == [403, 403, 403]


def test_assigned_doctor_can_read_but_not_create(client, db_session, finished, patient, make_user, token_for):
    doctor = make_user("doctor")
    assign(db_session, doctor, patient)
    assert calls(client, *finished, token_for(doctor)) == [200, 200, 403]


def test_guest_gets_401(client, finished):
    assert calls(client, *finished) == [401, 401, 401]
    assert client.post("/api/sessions", json={"symptoms": [], "body_areas": []}).status_code == 401


@pytest.mark.parametrize("role", ["doctor", "admin"])
def test_only_patients_start_checks(client, make_user, token_for, role):
    r = client.post("/api/sessions", json={"symptoms": [], "body_areas": []}, headers=token_for(make_user(role)))
    assert r.status_code == 403


@pytest.mark.parametrize("body", [
    {"symptoms": ["nope"], "body_areas": []}, {"symptoms": [], "body_areas": ["elbow"]},
    {"symptoms": [], "body_areas": [], "patient_id": 1}])
def test_session_rejects_bad_input(client, patient, token_for, body):
    assert client.post("/api/sessions", json=body, headers=token_for(patient)).status_code == 422


# ---------- guests: combine without saving ----------

def item(module, p=0.0, retin=0.0, **extra):
    return {"module": module, **result(module, p, retin), **extra}


def test_fuse_is_stateless(client, db_session):
    r = client.post("/api/fuse", json={"scans": [item("diabetes", .68), item("heart", .40)]})
    assert r.status_code == 200
    system = {x["id"]: x for x in r.json()["systems"]}["cardiovascular"]
    assert system["p_final"] == pytest.approx(.4528, abs=1e-4)
    assert [db_session.query(t).count() for t in (Scan, Report, CheckSession)] == [0, 0, 0]


def _without(module, label):
    x = item(module, .2)
    x["probabilities"] = [q for q in x["probabilities"] if q["label"] != label]
    return x


def _probs(*pairs):
    return {"module": "heart", "label": pairs[0][0],
            "probabilities": [{"label": l, "probability": p} for l, p in pairs]}


@pytest.mark.parametrize("scans", [
    [], [item("heart", .2)] * 15,
    [{**item("heart", .2), "module": "teeth"}],
    [_without("eye", "normal")], [_without("eye", "diabetic_retinopathy")], [_without("skin", "Melanoma")],
    [_probs(("Heart disease", 1.2))], [_probs(("Heart disease", -.1))],
    [_probs(("Heart disease", .2), ("Heart disease", .8))],
    [_probs(("Heart disease", .9), ("No heart disease", .9))],
    [{**item("heart", .2), "label": "Something else"}],
    [item("heart", .2, risk=.99)], [item("heart", .2, level="high")],
])
def test_fuse_rejects_bad_results(client, scans):
    assert client.post("/api/fuse", json={"scans": scans}).status_code == 422


@pytest.mark.parametrize("bad", ["NaN", "Infinity"])
def test_fuse_rejects_non_numbers(client, bad):
    body = ('{"scans":[{"module":"heart","label":"Heart disease",'
            '"probabilities":[{"label":"Heart disease","probability":%s}]}]}' % bad)
    r = client.post("/api/fuse", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == 422


def test_fuse_accepts_every_real_model_output_size(client):
    """Seven scans with ten classes each must fit the 16 KB body limit."""
    hair = {"module": "hair", "label": "Class 0",
            "probabilities": [{"label": f"Class {i}", "probability": .1} for i in range(10)]}
    scans = [item(m, .2) for m in ("diabetes", "heart", "eye", "brain", "skin", "xray")] + [hair]
    assert client.post("/api/fuse", json={"scans": scans}).status_code == 200


# ---------- changing the symptoms of a check ----------
def change(client, sid, headers=None, **body):
    return client.patch(f"/api/sessions/{sid}", json=body or {"symptoms": ["blurred"], "body_areas": ["eyes"]}, headers=headers)


def test_symptoms_can_be_changed_until_the_report(client, db_session, patient, token_for):
    h = token_for(patient)
    sid = start(client, h)
    add_scan(db_session, patient, sid, "diabetes", .4)
    r = change(client, sid, h)
    assert r.status_code == 200
    assert (r.json()["symptoms"], r.json()["body_areas"], len(r.json()["scans"])) == (["blurred"], ["eyes"], 1)
    client.post(f"/api/sessions/{sid}/report", headers=h)
    late = change(client, sid, h, symptoms=["thirsty"])
    assert late.status_code == 409
    assert client.get(f"/api/sessions/{sid}", headers=h).json()["symptoms"] == ["blurred"]


def test_only_the_patient_changes_a_check(client, db_session, patient, make_user, token_for):
    sid = start(client, token_for(patient))
    doctor = make_user("doctor")
    assign(db_session, doctor, patient)
    assert change(client, sid).status_code == 401
    assert change(client, sid, token_for(make_user("patient"))).status_code == 404
    assert change(client, sid, token_for(doctor)).status_code == 403
    assert change(client, 999, token_for(patient)).status_code == 404
    assert change(client, sid, token_for(patient), symptoms=["nope"]).status_code == 422


def test_guest_report_keeps_the_unsure_mark(client):
    r = client.post("/api/fuse", json={"scans": [item("xray", .95, unsure=True), item("brain", .95)]})
    assert r.status_code == 200
    marks = {s["module"]: s.get("unsure") for s in r.json()["systems"] if s["checked"]}
    assert marks == {"xray": True, "brain": None}
