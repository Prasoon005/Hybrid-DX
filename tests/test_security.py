"""Security rules from design doc section 17."""
import io
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi import Depends
from PIL import Image, PngImagePlugin

from backend import config, main
from backend.auth import require_role
from backend.models_db import CheckSession, User

TAB = {"label": "Diabetes", "confidence": 0.6, "disclaimer": "x",
       "probabilities": [{"label": "Diabetes", "probability": 0.6}, {"label": "No diabetes", "probability": 0.4}]}


@pytest.fixture(autouse=True)
def fake_models(monkeypatch):
    monkeypatch.setattr(main.registry, "predict_tabular", lambda mid, values: dict(TAB))
    monkeypatch.setattr(main.registry, "predict_image",
                        lambda mid, data, force=False: {**TAB, "cam": [[0.0]], "stability": {}})


@pytest.fixture
def temp_route():
    added = []

    def add(path, fn, **kw):
        main.app.get(path, **kw)(fn)
        routes = main.app.router.routes
        routes.insert(0, routes.pop())
        added.append(path)
    yield add
    main.app.router.routes[:] = [r for r in main.app.router.routes if getattr(r, "path", "") not in added]


def png(size=(40, 40), text=None):
    b = io.BytesIO()
    info = PngImagePlugin.PngInfo()
    if text:
        info.add_text("Comment", text)
    Image.new("RGB", size, (90, 90, 90)).save(b, "PNG", pnginfo=info)
    return b.getvalue()


def test_security_headers_on_api_and_static(client):
    for path in ("/api/status", "/"):
        h = client.get(path).headers
        assert "script-src 'self'" in h["content-security-policy"]
        assert "object-src 'none'" in h["content-security-policy"]
        assert h["x-content-type-options"] == "nosniff"
        assert h["referrer-policy"] == "no-referrer"


def test_site_files_revalidate(client):
    assert client.get("/").headers["cache-control"] == "no-cache"


def test_no_wildcard_cors(client):
    r = client.get("/api/status", headers={"Origin": "https://evil.test"})
    assert "access-control-allow-origin" not in r.headers


def test_login_rate_limit(client, make_user):
    make_user("patient", email="victim@example.test")
    make_user("patient", email="other@example.test")
    for _ in range(5):
        r = client.post("/api/auth/login", json={"email": "victim@example.test", "password": "wrongpass1"})
        assert r.status_code == 401
    r = client.post("/api/auth/login", json={"email": "victim@example.test", "password": "pass12345"})
    assert r.status_code == 429
    r = client.post("/api/auth/login", json={"email": "other@example.test", "password": "pass12345"})
    assert r.status_code == 200


def test_forged_tokens_rejected(client, make_user):
    u = make_user("patient")
    exp = datetime.now(UTC) + timedelta(days=1)
    wrong_key = jwt.encode({"sub": str(u.id), "exp": exp}, "not-the-key-" * 4, algorithm="HS256")
    expired = jwt.encode({"sub": str(u.id), "exp": datetime.now(UTC) - timedelta(seconds=5)},
                         config.JWT_SECRET, algorithm="HS256")
    none_alg = jwt.encode({"sub": str(u.id), "exp": exp}, None, algorithm="none")
    no_exp = jwt.encode({"sub": str(u.id)}, config.JWT_SECRET, algorithm="HS256")
    for tok in (wrong_key, expired, none_alg, no_exp):
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401


def test_role_from_db_not_token(client, make_user, token_for, db_session, temp_route):
    temp_route("/api/_t_admin", lambda user=Depends(require_role("admin")): {"ok": True})
    u = make_user("patient")
    h = token_for(u)
    assert client.get("/api/_t_admin", headers=h).status_code == 403
    db_session.get(User, u.id).role = "admin"
    db_session.commit()
    assert client.get("/api/_t_admin", headers=h).status_code == 200
    db_session.get(User, u.id).role = "patient"
    db_session.commit()
    assert client.get("/api/_t_admin", headers=h).status_code == 403


def test_patient_cannot_touch_others(client, make_user, token_for, db_session):
    a, b = make_user("patient"), make_user("patient")
    sid = client.post("/api/predict/image/skin", files={"file": ("a.png", png(), "image/png")},
                      headers=token_for(a)).json()["scan_id"]
    hb = token_for(b)
    assert client.get(f"/api/scans/{sid}", headers=hb).status_code == 404
    assert client.get(f"/api/scans/{sid}/image", headers=hb).status_code == 404
    assert client.get("/api/scans", headers=hb).json() == []
    s = CheckSession(patient_id=a.id)
    db_session.add(s)
    db_session.commit()
    r = client.post("/api/predict/tabular/diabetes", json={"Glucose": 1}, params={"session_id": s.id}, headers=hb)
    assert r.status_code == 403


def test_json_too_big(client):
    body = '{"Glucose": "' + "x" * 20_000 + '"}'
    r = client.post("/api/predict/tabular/diabetes", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_values_not_flat(client):
    r = client.post("/api/predict/tabular/diabetes", json={"Glucose": {"nested": 1}})
    assert r.status_code == 422
    r = client.post("/api/predict/tabular/diabetes", json={f"k{i}": 1 for i in range(41)})
    assert r.status_code == 422


def test_decompression_bomb(client, make_user, token_for, db_session, monkeypatch):
    from backend.models_db import Scan
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 100)
    r = client.post("/api/predict/image/skin", files={"file": ("a.png", png((400, 400)), "image/png")},
                    headers=token_for(make_user("patient")))
    assert r.status_code == 422
    assert db_session.query(Scan).count() == 0


def test_saved_upload_is_reencoded(client, make_user, token_for):
    p = make_user("patient")
    sid = client.post("/api/predict/image/skin",
                      files={"file": ("../../evil.png", png(text="<script>alert(1)</script>"), "image/png")},
                      headers=token_for(p)).json()["scan_id"]
    saved = (config.UPLOADS / f"{sid}.jpg").read_bytes()
    assert saved[:2] == b"\xff\xd8"
    assert b"<script>" not in saved
    assert not list(config.UPLOADS.parent.glob("evil*"))


def test_500_hides_details(client, temp_route):
    def boom():
        raise RuntimeError("secret path C:/x")
    temp_route("/api/_t_boom", boom)
    from fastapi.testclient import TestClient
    with TestClient(main.app, raise_server_exceptions=False) as c:
        r = c.get("/api/_t_boom")
    assert r.status_code == 500
    assert r.json() == {"detail": "Something went wrong."}


# ---- Task 11 security review ----

def test_oversized_upload_refused_before_parsing(client):
    """A multipart body over the upload cap is refused from its Content-Length alone."""
    from backend.security import MAX_UPLOAD_BYTES
    body = b"x" * 10
    r = client.post("/api/predict/image/skin", content=body,
                    headers={"content-type": "multipart/form-data; boundary=zz",
                             "content-length": str(MAX_UPLOAD_BYTES + 1)})
    assert r.status_code == 413


def test_upload_without_length_refused(client):
    def chunks():
        yield b"--zz\r\n"
    r = client.post("/api/predict/image/skin", content=chunks(),
                    headers={"content-type": "multipart/form-data; boundary=zz"})
    assert r.status_code in (411, 413)


def test_register_is_rate_limited(client):
    from backend.routes import auth as auth_routes
    auth_routes.register_limiter._fails.clear()
    codes = [client.post("/api/auth/register", json={"email": f"u{i}@x.test", "password": "longenough1", "name": "U"}).status_code
             for i in range(auth_routes.register_limiter.max + 1)]
    assert codes[:-1] == [201] * auth_routes.register_limiter.max
    assert codes[-1] == 429
    auth_routes.register_limiter._fails.clear()


def test_login_limiter_forgets_old_keys():
    from backend.security import LoginLimiter
    lim = LoginLimiter(max_failures=5, window_s=0)
    for i in range(5000):
        lim.fail(f"ip|user{i}@x.test")
    assert len(lim._fails) < 5000


# ---- final review fixes ----

@pytest.mark.parametrize("ctype", ["Application/JSON", "application/merge-patch+json", "text/plain", None])
def test_body_limit_applies_to_any_content_type(client, ctype):
    headers = {"content-type": ctype} if ctype else {}
    r = client.post("/api/auth/login", content=b"x" * 20000, headers=headers)
    assert r.status_code == 413


def test_password_over_72_bytes_is_rejected_not_500(client):
    r = client.post("/api/auth/register", json={"email": "long@x.test", "password": "\u00e9" * 60, "name": "L"})
    assert r.status_code == 422


def test_name_of_only_spaces_rejected(client):
    r = client.post("/api/auth/register", json={"email": "sp@x.test", "password": "longenough1", "name": "   "})
    assert r.status_code == 422


def test_password_spray_from_one_ip_is_limited(client):
    from backend.routes import auth as auth_routes
    codes = [client.post("/api/auth/login", json={"email": f"v{i}@x.test", "password": "wrong-pass1"}).status_code
             for i in range(auth_routes.ip_limiter.max + 1)]
    assert codes[-1] == 429


def test_eps_upload_rejected():
    from fastapi import HTTPException
    from backend.security import check_image
    eps = b"%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n%%EndComments\nshowpage\n"
    with pytest.raises(HTTPException) as e:
        check_image(eps)
    assert e.value.status_code == 422


def test_image_model_runs_off_the_event_loop(client, monkeypatch):
    """A slow model must not freeze the server for everyone else."""
    import asyncio
    seen = {}

    def fake(mid, data, force=False):
        try:
            asyncio.get_running_loop()
            seen["on_loop"] = True
        except RuntimeError:
            seen["on_loop"] = False
        return {**TAB, "cam": [[0.0]], "stability": {}}
    monkeypatch.setattr(main.registry, "predict_image", fake)
    r = client.post("/api/predict/image/skin", files={"file": ("a.png", png(), "image/png")})
    assert r.status_code == 200
    assert seen["on_loop"] is False


GOOD = {"Pregnancies": 1, "Glucose": 120, "BloodPressure": 70, "SkinThickness": 20, "Insulin": 80, "BMI": 25,
        "DiabetesPedigreeFunction": .4, "Age": 30}


@pytest.mark.parametrize("bad", ["NaN", "Infinity", "-Infinity", "1" + "0" * 400])
@pytest.mark.parametrize("path", ["predict", "explain"])
def test_readings_must_be_real_numbers(client, bad, path):
    """A saved NaN cannot be sent back as JSON, which would break the patient's whole history."""
    import json
    body = json.dumps({**GOOD, "Glucose": "@"}).replace('"@"', bad)
    r = client.post(f"/api/{path}/tabular/diabetes", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == 422, r.text


def test_validation_errors_do_not_echo_what_was_sent(client):
    r = client.post("/api/auth/register", json={"email": "a@b.test", "password": "short7!", "name": "A"})
    assert r.status_code == 422
    assert "short7!" not in r.text
    assert r.json()["detail"][0]["loc"][-1] == "password" and r.json()["detail"][0]["msg"]


@pytest.mark.parametrize("bad", ["nan", "inf", "-Infinity"])
def test_text_that_reads_as_nan_is_refused(bad):
    """float("nan") works in Python, so the model's own input check must refuse it."""
    from backend.inference import BadInput, Registry
    schema = {"features": [{"name": "Glucose", "kind": "numeric"}]}
    assert Registry._row(schema, {"Glucose": "120"}) == {"Glucose": 120.0}
    with pytest.raises(BadInput):
        Registry._row(schema, {"Glucose": bad})


def test_api_docs_page_is_off(client):
    """It loads scripts from another site, which the security headers rightly block."""
    assert client.get("/docs").status_code == 404 and client.get("/redoc").status_code == 404
