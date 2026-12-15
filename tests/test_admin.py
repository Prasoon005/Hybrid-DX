"""The admin's API: numbers about the site, accounts and roles, and which doctor
looks after which patient. Only the admin may use any of it."""
import re
from datetime import UTC, datetime, timedelta

import pytest

from backend.models_db import CheckSession, DoctorPatient, Event, Note, Report, User
from backend.routes import admin as admin_routes
from backend.scans import save_scan
from test_checks import assign
from test_fusion import result


@pytest.fixture
def admin(make_user):
    return make_user("admin", name="Site Admin")


def at(db, kind, when, module=None, user=None):
    db.add(Event(kind=kind, module=module, user_id=user.id if user else None, created_at=when))
    db.commit()


def report_at(db, patient, overall, when):
    """A finished check whose report came out at `overall`, made at `when`."""
    check =CheckSession(patient_id=patient.id, status="complete")
    db.add(check)
    db.flush()
    db.add(Report(session_id=check.id, fusion={"overall": overall, "summary": "", "systems": [], "links": []},
                  created_at=when))
    db.commit()
    return check


def stats(client, headers, **params):
    r = client.get("/api/admin/stats", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


NOW = lambda: datetime.now(UTC)  # noqa: E731


# ---------- who may ask ----------
def _calls():
    """Every route of the admin router, filled in with harmless values, so a new
    route cannot be added without this test checking who may use it."""
    bodies = {"PATCH": {"role": "doctor"}, "POST": {"doctor_id": 1, "patient_id": 2, "assigned": True}}
    for route in admin_routes.router.routes:
        for method in route.methods:
            yield method, re.sub(r"\{[^}]+\}", "1", route.path), bodies.get(method)


CALLS = list(_calls())


def test_the_router_has_the_four_routes():
    assert sorted((m, p) for m, p, _ in CALLS) == [
        ("GET", "/api/admin/stats"), ("GET", "/api/admin/users"),
        ("PATCH", "/api/admin/users/1"), ("POST", "/api/admin/assign")]


@pytest.mark.parametrize("method,path,body", CALLS)
def test_only_the_admin_gets_in(client, make_user, token_for, db_session, method, path, body):
    assert client.request(method, path, json=body).status_code == 401
    for role in ("patient", "doctor"):
        r = client.request(method, path, json=body, headers=token_for(make_user(role)))
        assert r.status_code == 403, (role, r.text)
    assert db_session.query(DoctorPatient).count() == 0
    assert {u.role for u in db_session.query(User)} == {"patient", "doctor"}


# ---------- numbers ----------
def test_totals_count_known_events(client, admin, make_user, token_for, db_session):
    p = make_user("patient")
    make_user("patient")
    now = NOW()
    at(db_session, "scan", now, "skin", p)
    at(db_session, "scan", now, "skin")                      # a guest's scan counts too
    at(db_session, "scan", now - timedelta(hours=1), "heart", p)
    at(db_session, "wrong_image", now, "skin")
    at(db_session, "report", now, None, p)
    s = stats(client, token_for(admin), range="7d")
    assert s["totals"] == {"scans": 3, "patients": 2, "reports": 1, "wrong_images": 1}
    mods = {m["module"]: m for m in s["modules"]}
    assert mods["skin"] == {"module": "skin", "scans": 2, "wrong_images": 1}
    assert mods["heart"]["scans"] == 1 and mods["xray"] == {"module": "xray", "scans": 0, "wrong_images": 0}
    assert len(s["modules"]) == 7


def test_range_cuts_old_events(client, admin, token_for, db_session):
    at(db_session, "scan", NOW() - timedelta(days=8), "skin")
    at(db_session, "scan", NOW() - timedelta(days=40), "skin")
    me = token_for(admin)
    assert stats(client, me, range="7d")["totals"]["scans"] == 0
    assert stats(client, me, range="30d")["totals"]["scans"] == 1
    assert stats(client, me, range="all")["totals"]["scans"] == 2


def test_patients_count_whatever_the_range(client, admin, make_user, token_for, db_session):
    p = make_user("patient")
    p.created_at = NOW() - timedelta(days=90)
    db_session.commit()
    make_user("doctor")
    assert stats(client, token_for(admin), range="7d")["totals"]["patients"] == 1


def test_days_are_the_visitors_own_and_include_zeros(client, admin, token_for, db_session):
    today = NOW().date()
    late = datetime(today.year, today.month, today.day, 20, 0, tzinfo=UTC) - timedelta(days=2)
    at(db_session, "scan", late, "skin")                         # 20:00 UTC is 01:30 next day in India
    me = token_for(admin)
    utc = stats(client, me, range="7d")["days"]
    india = stats(client, me, range="7d", tz=330)["days"]
    assert len(utc) == 7 and utc[-1]["date"] == today.isoformat()
    assert [d["date"] for d in utc] == sorted(d["date"] for d in utc)
    assert {d["date"]: d["scans"] for d in utc}[(late.date()).isoformat()] == 1
    assert {d["date"]: d["scans"] for d in india}[(late.date() + timedelta(days=1)).isoformat()] == 1
    assert sum(d["scans"] for d in utc) == 1 and sum(d["scans"] == 0 for d in utc) == 6
    assert len(stats(client, me, range="30d")["days"]) == 30


def test_all_starts_at_the_first_event(client, admin, token_for, db_session):
    at(db_session, "scan", NOW() - timedelta(days=45), "skin")
    days = stats(client, token_for(admin), range="all")["days"]
    assert len(days) == 46 and days[0]["scans"] == 1


def test_an_empty_site_gives_zeros(client, admin, token_for):
    for rng in ("7d", "30d", "all"):
        s = stats(client, token_for(admin), range=rng)
        assert s["totals"] == {"scans": 0, "patients": 0, "reports": 0, "wrong_images": 0}
        assert s["levels"] == {"low": 0, "moderate": 0, "high": 0}
        assert s["days"] and all(d["scans"] == 0 for d in s["days"])
        assert all(m["scans"] == m["wrong_images"] == 0 for m in s["modules"])


@pytest.mark.parametrize("params", [{"range": "1y"}, {"tz": 841}, {"tz": -721}, {"tz": "x"}])
def test_bad_stats_questions_are_refused(client, admin, token_for, params):
    assert client.get("/api/admin/stats", params=params, headers=token_for(admin)).status_code == 422


def test_levels_count_each_check_once_by_its_latest_report(client, admin, make_user, token_for, db_session):
    p = make_user("patient")
    now = NOW()
    check = report_at(db_session, p, "high", now - timedelta(hours=2))
    db_session.add(Report(session_id=check.id, created_at=now - timedelta(hours=1),
                          fusion={"overall": "low", "summary": "", "systems": [], "links": []}))
    db_session.commit()
    report_at(db_session, p, "moderate", now)
    report_at(db_session, p, None, now)                     # nothing to judge: not counted
    report_at(db_session, p, "high", now - timedelta(days=10))
    me = token_for(admin)
    assert stats(client, me, range="7d")["levels"] == {"low": 1, "moderate": 1, "high": 0}
    assert stats(client, me, range="all")["levels"] == {"low": 1, "moderate": 1, "high": 1}


# ---------- people ----------
def test_users_list_says_who_looks_after_whom(client, admin, make_user, token_for, db_session):
    p, q = make_user("patient", name="Asha"), make_user("patient", name="Vik")
    d, e = make_user("doctor", name="Dr A"), make_user("doctor", name="Dr B")
    assign(db_session, d, p)
    assign(db_session, e, p)
    r = client.get("/api/admin/users", headers=token_for(admin))
    assert r.status_code == 200
    rows = {u["id"]: u for u in r.json()}
    assert set(rows[p.id]) == {"id", "name", "email", "role", "created_at", "doctor_ids"}
    assert sorted(rows[p.id]["doctor_ids"]) == sorted([d.id, e.id])
    assert rows[q.id]["doctor_ids"] == [] and rows[d.id]["doctor_ids"] == []
    assert rows[admin.id]["role"] == "admin" and rows[q.id]["email"] == q.email


def test_no_answer_holds_a_password_result_or_note(client, admin, make_user, token_for, db_session):
    p, d = make_user("patient"), make_user("doctor")
    assign(db_session, d, p)
    scan = save_scan(db_session, p, "diabetes", "tabular", result("diabetes", .9))
    db_session.add(Note(scan_id=scan.id, doctor_id=d.id, text="Secret clinical remark"))
    db_session.commit()
    me = token_for(admin)
    answers = [client.get("/api/admin/users", headers=me).text,
               client.get("/api/admin/stats", params={"range": "all"}, headers=me).text,
               client.patch(f"/api/admin/users/{d.id}", json={"role": "doctor"}, headers=me).text,
               client.post("/api/admin/assign", json={"doctor_id": d.id, "patient_id": p.id, "assigned": True},
                           headers=me).text]
    for text in answers:
        assert "password" not in text and "$2b$" not in text
        assert "Secret clinical" not in text and "Diabetes" not in text and "probs" not in text


def test_admin_cannot_change_their_own_role(client, admin, token_for, db_session):
    r = client.patch(f"/api/admin/users/{admin.id}", json={"role": "patient"}, headers=token_for(admin))
    assert r.status_code == 409
    db_session.expire_all()
    assert db_session.get(User, admin.id).role == "admin"


@pytest.mark.parametrize("body", [{"role": "nurse"}, {"role": "ADMIN"}, {}, {"role": "doctor", "email": "x@y.z"},
                                  {"role": None}])
def test_unknown_role_is_refused(client, admin, make_user, token_for, db_session, body):
    p = make_user("patient")
    assert client.patch(f"/api/admin/users/{p.id}", json=body, headers=token_for(admin)).status_code == 422
    db_session.expire_all()
    assert db_session.get(User, p.id).role == "patient"


def test_unknown_user_is_404(client, admin, token_for):
    for uid in (9999, 10**30):
        r = client.patch(f"/api/admin/users/{uid}", json={"role": "doctor"}, headers=token_for(admin))
        assert r.status_code == 404


def test_role_change_answers_the_new_row(client, admin, make_user, token_for, db_session):
    p = make_user("patient", name="Nia")
    r = client.patch(f"/api/admin/users/{p.id}", json={"role": "doctor"}, headers=token_for(admin))
    assert r.status_code == 200 and r.json()["role"] == "doctor" and r.json()["name"] == "Nia"
    db_session.expire_all()
    assert db_session.get(User, p.id).role == "doctor"


def test_a_doctor_made_patient_loses_their_patients_at_once(client, admin, make_user, token_for, db_session):
    p, d = make_user("patient"), make_user("doctor")
    assign(db_session, d, p)
    doc = token_for(d)
    assert client.get(f"/api/doctor/patients/{p.id}", headers=doc).status_code == 200
    assert client.patch(f"/api/admin/users/{d.id}", json={"role": "patient"}, headers=token_for(admin)).status_code == 200
    assert db_session.query(DoctorPatient).count() == 0
    assert client.get(f"/api/doctor/patients/{p.id}", headers=doc).status_code == 403
    # Made a doctor again, they do not get the old patients back.
    client.patch(f"/api/admin/users/{d.id}", json={"role": "doctor"}, headers=token_for(admin))
    assert client.get(f"/api/doctor/patients/{p.id}", headers=doc).status_code == 403


def test_a_patient_made_doctor_loses_their_doctors(client, admin, make_user, token_for, db_session):
    p, d = make_user("patient"), make_user("doctor")
    assign(db_session, d, p)
    assert client.patch(f"/api/admin/users/{p.id}", json={"role": "doctor"}, headers=token_for(admin)).status_code == 200
    assert db_session.query(DoctorPatient).count() == 0
    assert client.get(f"/api/doctor/patients/{p.id}", headers=token_for(d)).status_code == 403


# ---------- assignments ----------
def assign_call(client, headers, doctor, patient, assigned=True):
    return client.post("/api/admin/assign", json={"doctor_id": doctor, "patient_id": patient, "assigned": assigned},
                       headers=headers)


def test_assign_twice_is_one_row_and_false_removes_it(client, admin, make_user, token_for, db_session):
    p, d = make_user("patient"), make_user("doctor")
    me = token_for(admin)
    for _ in range(2):
        r = assign_call(client, me, d.id, p.id)
        assert r.status_code == 200 and r.json() == {"doctor_id": d.id, "patient_id": p.id, "assigned": True}
    assert db_session.query(DoctorPatient).count() == 1
    assert client.get(f"/api/doctor/patients/{p.id}", headers=token_for(d)).status_code == 200
    for _ in range(2):
        assert assign_call(client, me, d.id, p.id, False).json()["assigned"] is False
    assert db_session.query(DoctorPatient).count() == 0
    assert client.get(f"/api/doctor/patients/{p.id}", headers=token_for(d)).status_code == 403


def test_assign_only_a_doctor_to_a_patient(client, admin, make_user, token_for, db_session):
    p, q, d, e = make_user("patient"), make_user("patient"), make_user("doctor"), make_user("doctor")
    me = token_for(admin)
    for doctor, patient in [(p, q), (d, e), (q, d), (admin, p), (d, admin), (d, d)]:
        assert assign_call(client, me, doctor.id, patient.id).status_code == 422
    assert assign_call(client, me, 9999, p.id).status_code == 404
    assert assign_call(client, me, d.id, 9999).status_code == 404
    assert db_session.query(DoctorPatient).count() == 0


@pytest.mark.parametrize("body", [{"doctor_id": 1, "patient_id": 2}, {"doctor_id": 1, "patient_id": 2, "assigned": "yes"},
                                  {"doctor_id": "1", "patient_id": 2, "assigned": True},
                                  {"doctor_id": 1, "patient_id": 2, "assigned": True, "role": "admin"}])
def test_assign_body_is_strict(client, admin, token_for, body):
    assert client.post("/api/admin/assign", json=body, headers=token_for(admin)).status_code == 422
