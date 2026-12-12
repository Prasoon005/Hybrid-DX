from sqlalchemy import inspect

from backend import db
from backend.models_db import User


def test_tables_created_and_user_roundtrip(db_session):
    db_session.add(User(email="a@b.test", password_hash="x", name="A", role="patient"))
    db_session.commit()

    u = db_session.query(User).filter_by(email="a@b.test").one()
    assert u.role == "patient"
    assert u.created_at is not None

    tables = set(inspect(db.engine).get_table_names())
    assert {"users", "doctor_patients", "sessions", "scans", "reports", "notes", "events"} <= tables
