from backend import seed
from backend.auth import verify_password
from backend.models_db import DoctorPatient, Scan, User


def users(db):
    return {u.email: u for u in db.query(User).all()}


def test_seeds_empty_db(db_session, monkeypatch):
    monkeypatch.delenv("HDX_ADMIN_PASSWORD", raising=False)
    assert seed.seed_if_empty(db_session) is True

    u = users(db_session)
    assert {e: x.role for e, x in u.items()} == {
        "admin@hybriddx.test": "admin", "doctor@hybriddx.test": "doctor",
        "rahul@hybriddx.test": "patient", "ananya@hybriddx.test": "patient"}
    rahul = u["rahul@hybriddx.test"]
    assert db_session.query(Scan).filter_by(patient_id=rahul.id).count() == 7
    diabetes = [s.risk for s in db_session.query(Scan).filter_by(patient_id=rahul.id, module="diabetes")
                .order_by(Scan.created_at)]
    assert diabetes == [0.34, 0.41, 0.52, 0.60, 0.68]
    assert db_session.query(DoctorPatient).count() == 2
    assert verify_password(seed.DEMO_PASSWORD, u["doctor@hybriddx.test"].password_hash)
    assert verify_password(seed.DEMO_PASSWORD, rahul.password_hash)
    # no working admin password is ever the public demo one
    assert not verify_password(seed.DEMO_PASSWORD, u["admin@hybriddx.test"].password_hash)


def test_admin_password_from_env(db_session, monkeypatch):
    monkeypatch.setenv("HDX_ADMIN_PASSWORD", "Adm1n-test-pass")
    seed.seed_if_empty(db_session)
    admin = users(db_session)["admin@hybriddx.test"]
    assert verify_password("Adm1n-test-pass", admin.password_hash)


def test_seed_skips_when_users_exist(db_session):
    assert seed.seed_if_empty(db_session) is True
    admin_hash = users(db_session)["admin@hybriddx.test"].password_hash
    assert seed.seed_if_empty(db_session) is False
    assert db_session.query(User).count() == 4
    assert users(db_session)["admin@hybriddx.test"].password_hash == admin_hash


def test_seed_skips_if_any_user(db_session, make_user):
    make_user("patient")
    assert seed.seed_if_empty(db_session) is False
    assert db_session.query(User).count() == 1


def test_demo_has_one_finished_check_with_a_note(db_session):
    from datetime import UTC, datetime

    from backend.models_db import CheckSession, Event, Note, Report
    seed.seed_if_empty(db_session)
    rahul = users(db_session)["rahul@hybriddx.test"]
    report = db_session.query(Report).one()
    session = db_session.get(CheckSession, report.session_id)
    assert session.patient_id == rahul.id and session.symptoms == ["thirsty", "tired"] and session.status == "complete"
    assert report.fusion["overall"] == "high"
    assert {s["id"] for s in report.fusion["systems"] if s["checked"]} == {"metabolic", "cardiovascular"}
    assert db_session.query(Note).one().report_id == report.id
    scans = db_session.query(Scan).all()
    assert db_session.query(Event).filter_by(kind="scan").count() == len(scans) == 10
    assert db_session.query(Event).filter_by(kind="report").count() == 1
    # However late the demo is set up, its newest scan is recent and never in the future.
    newest = max(s.created_at for s in scans).replace(tzinfo=UTC)
    assert 0 < (datetime.now(UTC) - newest).days <= 14


def test_demo_people_joined_before_their_first_scan(db_session):
    seed.seed_if_empty(db_session)
    for user in users(db_session).values():
        first = db_session.query(Scan).filter_by(patient_id=user.id).order_by(Scan.created_at).first()
        assert first is None or user.created_at <= first.created_at
