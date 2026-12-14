"""Shared fixtures: every test gets a fresh SQLite database in a temp folder.

The image-type checker (CLIP) and the demo seed are switched off so tests never
download models or create demo users unless a test asks for them.
"""
import os

os.environ.setdefault("HDX_SKIP_GATE_WARM", "1")
os.environ.setdefault("HDX_SKIP_SEED", "1")

import pytest  # noqa: E402

from backend import config, db  # noqa: E402


@pytest.fixture
def db_session(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "UPLOADS", tmp_path / "uploads")
    db.configure(f"sqlite:///{tmp_path / 'test.db'}")
    db.init_db()
    s = db.SessionLocal()
    try:
        yield s
    finally:
        s.close()


@pytest.fixture
def client(db_session):
    from fastapi.testclient import TestClient

    from backend import main
    from backend.routes import auth as auth_routes
    auth_routes.limiter._fails.clear()
    auth_routes.register_limiter._fails.clear()
    auth_routes.ip_limiter._fails.clear()
    auth_routes.account_limiter._fails.clear()
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def make_user(db_session):
    from backend.models_db import User

    def _make(role="patient", email=None, password="pass12345", name="Test User"):
        from backend.auth import hash_password
        u = User(email=email or f"{role}{_make.n}@example.test", password_hash=hash_password(password),
                 name=name, role=role)
        _make.n += 1
        db_session.add(u)
        db_session.commit()
        db_session.refresh(u)
        return u
    _make.n = 0
    return _make


@pytest.fixture
def token_for():
    from backend.auth import create_token
    return lambda user: {"Authorization": f"Bearer {create_token(user)}"}
