from fastapi import Depends

from backend import main
from backend.auth import require_role


def register(client, email="asha@example.test", password="pass12345", name="Asha"):
    return client.post("/api/auth/register", json={"email": email, "password": password, "name": name})


def test_register_then_login(client):
    r = register(client, email=" Asha@Example.TEST ")
    assert r.status_code == 201
    assert r.json()["user"]["email"] == "asha@example.test"
    assert r.json()["user"]["role"] == "patient"

    r = client.post("/api/auth/login", json={"email": "ASHA@example.test", "password": "pass12345"})
    assert r.status_code == 200
    token = r.json()["token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["id"] == r.json()["user"]["id"]
    assert "password_hash" not in me.json()


def test_register_cannot_choose_role(client):
    r = client.post("/api/auth/register", json={"email": "x@example.test", "password": "pass12345",
                                                "name": "X", "role": "admin"})
    assert r.status_code == 201
    assert r.json()["user"]["role"] == "patient"


def test_register_duplicate_email_other_case(client):
    assert register(client).status_code == 201
    assert register(client, email="ASHA@EXAMPLE.TEST").status_code == 409


def test_short_password(client):
    assert register(client, password="short").status_code == 422


def test_wrong_password(client):
    register(client)
    r = client.post("/api/auth/login", json={"email": "asha@example.test", "password": "wrongpass1"})
    assert r.status_code == 401


def test_unknown_email_same_error_as_wrong_password(client):
    r = client.post("/api/auth/login", json={"email": "nobody@example.test", "password": "pass12345"})
    assert r.status_code == 401
    assert r.json()["detail"] == "Email or password is wrong."


def test_me_with_garbage_token(client):
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer abc"}).status_code == 401
    assert client.get("/api/auth/me").status_code == 401


def test_require_role(client, make_user, token_for):
    @main.app.get("/api/_test_admin_only")
    def _admin_only(user=Depends(require_role("admin"))):
        return {"ok": True}
    routes = main.app.router.routes
    routes.insert(0, routes.pop())   # ahead of the static-site mount at "/"
    try:
        patient, admin = make_user("patient"), make_user("admin")
        assert client.get("/api/_test_admin_only", headers=token_for(patient)).status_code == 403
        assert client.get("/api/_test_admin_only", headers=token_for(admin)).status_code == 200
        assert client.get("/api/_test_admin_only").status_code == 401
    finally:
        main.app.router.routes[:] = [r for r in main.app.router.routes
                                     if getattr(r, "path", "") != "/api/_test_admin_only"]


def test_changing_address_does_not_give_more_password_guesses(make_user):
    """Behind a proxy the visitor's address comes from a header anyone can write."""
    from fastapi.testclient import TestClient

    from backend import main
    user = make_user("patient", email="target@example.test")
    codes = []
    for i in range(25):
        c = TestClient(main.app, client=(f"10.0.0.{i}", 1234))
        codes.append(c.post("/api/auth/login", json={"email": user.email, "password": "wrong-guess"}).status_code)
    assert codes[:20] == [401] * 20 and codes[20:] == [429] * 5
    other = make_user("patient", email="someone@example.test")       # nobody else is affected
    assert TestClient(main.app).post("/api/auth/login", json={"email": other.email, "password": "pass12345"}).status_code == 200


def test_signing_in_clears_the_account_count(client, make_user):
    user = make_user("patient", email="forgetful@example.test")
    for _ in range(6):
        for _ in range(4):
            assert client.post("/api/auth/login", json={"email": user.email, "password": "nope-nope"}).status_code == 401
        assert client.post("/api/auth/login", json={"email": user.email, "password": "pass12345"}).status_code == 200
