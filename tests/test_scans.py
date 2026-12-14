"""Saving scans and who may read them. The real models are never loaded:
predict functions are replaced with fixed answers."""
import io

import pytest
from PIL import Image

from backend import config, main
from backend.inference import BadInput, WrongImage
from backend.models_db import CheckSession, DoctorPatient, Event, Scan

TAB = {"label": "Diabetes", "confidence": 0.68, "disclaimer": "x",
       "probabilities": [{"label": "Diabetes", "probability": 0.68},
                         {"label": "No diabetes", "probability": 0.32}]}
IMG = {"label": "Melanoma", "confidence": 0.7, "disclaimer": "x", "cam": [[0.1]], "stability": {},
       "probabilities": [{"label": "Melanoma", "probability": 0.7},
                         {"label": "Melanocytic nevus (mole)", "probability": 0.3}]}


@pytest.fixture(autouse=True)
def fake_models(monkeypatch):
    monkeypatch.setattr(main.registry, "predict_tabular", lambda mid, values: dict(TAB))
    monkeypatch.setattr(main.registry, "predict_image", lambda mid, data, force=False: dict(IMG))


def png(size=(32, 32)):
    b = io.BytesIO()
    Image.new("RGB", size, (200, 120, 120)).save(b, "PNG")
    return b.getvalue()


def tab(client, headers=None, **params):
    return client.post("/api/predict/tabular/diabetes", json={"Glucose": 150}, headers=headers or {},
                       params=params)


def img(client, headers=None, data=None, **params):
    return client.post("/api/predict/image/skin", files={"file": ("a.png", data or png(), "image/png")},
                       headers=headers or {}, params=params)


def test_guest_predict_not_saved(client, db_session):
    r = tab(client)
    assert r.status_code == 200
    assert r.json()["scan_id"] is None
    assert db_session.query(Scan).count() == 0
    assert db_session.query(Event).filter_by(kind="scan").count() == 1


def test_patient_predict_saved(client, make_user, token_for):
    p = make_user("patient")
    r = tab(client, token_for(p))
    assert isinstance(r.json()["scan_id"], int)
    listed = client.get("/api/scans", headers=token_for(p)).json()
    assert [s["id"] for s in listed] == [r.json()["scan_id"]]
    assert listed[0]["risk"] == pytest.approx(0.68)
    assert listed[0]["module"] == "diabetes"


def test_doctor_predict_not_saved(client, make_user, token_for, db_session):
    r = tab(client, token_for(make_user("doctor")))
    assert r.status_code == 200 and r.json()["scan_id"] is None
    assert db_session.query(Scan).count() == 0


def test_image_saved_to_uploads(client, make_user, token_for):
    p = make_user("patient")
    sid = img(client, token_for(p)).json()["scan_id"]
    assert (config.UPLOADS / f"{sid}.jpg").exists()
    r = client.get(f"/api/scans/{sid}/image", headers=token_for(p))
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/jpeg"


def test_garbage_token_predicts_as_guest(client, db_session):
    r = tab(client, {"Authorization": "Bearer abc"})
    assert r.status_code == 200 and r.json()["scan_id"] is None
    assert db_session.query(Scan).count() == 0


def test_wrong_image_logs_event_no_scan(client, make_user, token_for, db_session, monkeypatch):
    gate = {"domain": "brain", "scores": {"brain": 0.9, "skin": 0.05}}

    def wrong(mid, data, force=False):
        raise WrongImage("skin", gate)
    monkeypatch.setattr(main.registry, "predict_image", wrong)
    r = img(client, token_for(make_user("patient")))
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "wrong_image"
    assert db_session.query(Event).filter_by(kind="wrong_image").count() == 1
    assert db_session.query(Scan).count() == 0


def test_bad_image_not_saved(client, make_user, token_for, db_session, monkeypatch):
    def bad(mid, data, force=False):
        raise BadInput("That file is not a readable image.")
    monkeypatch.setattr(main.registry, "predict_image", bad)
    h = token_for(make_user("patient"))
    assert img(client, h).status_code == 422
    assert img(client, h, data=b"\0" * (10 * 1024 * 1024 + 1)).status_code == 413
    assert db_session.query(Scan).count() == 0


def test_access_rules(client, make_user, token_for, db_session):
    a, b = make_user("patient"), make_user("patient")
    doc, other_doc, admin = make_user("doctor"), make_user("doctor"), make_user("admin")
    db_session.add(DoctorPatient(doctor_id=doc.id, patient_id=a.id))
    db_session.commit()
    sid = tab(client, token_for(a)).json()["scan_id"]

    assert client.get(f"/api/scans/{sid}", headers=token_for(b)).status_code == 404
    assert client.get(f"/api/scans/{sid}/image", headers=token_for(b)).status_code == 404
    assert client.get(f"/api/scans/{sid}", headers=token_for(other_doc)).status_code == 403
    assert client.get(f"/api/scans/{sid}", headers=token_for(doc)).status_code == 200
    assert client.get(f"/api/scans/{sid}", headers=token_for(admin)).status_code == 200
    assert client.get(f"/api/scans/{sid}").status_code == 401
    assert client.get("/api/scans", params={"patient_id": a.id}, headers=token_for(doc)).status_code == 200
    assert client.get("/api/scans", params={"patient_id": a.id}, headers=token_for(other_doc)).status_code == 403
    # a patient asking for someone else's list just gets their own
    assert client.get("/api/scans", params={"patient_id": a.id}, headers=token_for(b)).json() == []
    assert client.get("/api/scans/999999", headers=token_for(admin)).status_code == 404


def test_session_must_belong_to_user(client, make_user, token_for, db_session):
    a, b = make_user("patient"), make_user("patient")
    s = CheckSession(patient_id=a.id)
    db_session.add(s)
    db_session.commit()
    assert tab(client, token_for(b), session_id=s.id).status_code == 403
    r = tab(client, token_for(a), session_id=s.id)
    assert r.status_code == 200
    assert db_session.get(Scan, r.json()["scan_id"]).session_id == s.id


def test_saved_times_say_they_are_utc(client, db_session, make_user, token_for):
    """Without the offset a browser in India shows every time 5:30 hours off."""
    from datetime import datetime, timedelta
    u = make_user("patient")
    db_session.add(Scan(patient_id=u.id, module="heart", input_kind="tabular", result={}))
    db_session.commit()
    when = client.get("/api/scans", headers=token_for(u)).json()[0]["created_at"]
    assert datetime.fromisoformat(when).utcoffset() == timedelta(0)


def test_gate_error_text_is_not_sent(monkeypatch):
    """The raw error names folders on the server, and the result is also saved."""
    import torch

    from backend.inference import Registry
    r = Registry(main.ROOT / "models", main.ROOT / "modules.json")
    monkeypatch.setattr(r, "_check", lambda mid, kind: None)
    monkeypatch.setattr(r, "_image_model", lambda mid: (None, lambda im: torch.zeros(1), ["a", "b"]))
    monkeypatch.setattr(r, "_grad_cam", lambda net, x: ([.9, .1], [[1.0]]))
    monkeypatch.setattr(r, "_stability", lambda *a: {})
    monkeypatch.setattr(r.gate, "check", lambda im: None)
    r.gate.error = "OSError: C:\\Users\\x\\cache"
    assert r.predict_image("skin", png())["gate"] == {"unavailable": "The image type check is not available."}


@pytest.mark.parametrize("headers", [None, {"Authorization": "Bearer expired"}])
def test_expired_sign_in_inside_a_check_is_401(client, make_user, db_session, headers):
    s = CheckSession(patient_id=make_user("patient").id)
    db_session.add(s)
    db_session.commit()
    for r in (tab(client, headers, session_id=s.id), img(client, headers, session_id=s.id)):
        assert r.status_code == 401 and r.json()["detail"] == "Please sign in again."
    assert db_session.query(Scan).count() == 0


def test_missing_image_file_is_404(client, db_session, make_user, token_for):
    import io

    from PIL import Image

    from backend import config
    from backend.scans import save_scan
    user, data = make_user("patient"), io.BytesIO()
    Image.new("RGB", (40, 40)).save(data, "JPEG")
    scan = save_scan(db_session, user, "skin", "image", {"label": "Melanoma", "probabilities": []}, image=data.getvalue())
    (config.UPLOADS / f"{scan.id}.jpg").unlink()
    assert client.get(f"/api/scans/{scan.id}/image", headers=token_for(user)).status_code == 404
