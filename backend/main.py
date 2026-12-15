"""Hybrid Disease Detector API.  Run from the project root:

    uvicorn backend.main:app --reload

Then open http://localhost:8000  (API description at /openapi.json).
"""
import logging
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Body, Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from . import db
from .inference import BadInput, NotReady, Registry, WrongImage
from .auth import optional_user
from .db import get_db
from .models_db import CheckSession, User
from .routes import admin as admin_routes
from .routes import auth as auth_routes
from .routes import checks as check_routes
from .routes import people as people_routes
from .routes import scans as scan_routes
from .scans import log_event, save_scan
from .security import SecurityHeaders, check_image, check_values

ROOT = Path(__file__).resolve().parent.parent
registry = Registry(ROOT / "models", ROOT / "modules.json")
if os.environ.get("HDX_SKIP_GATE_WARM") != "1":
    registry.gate.warm()   # load the image-type check in the background
MAX_BYTES = 10 * 1024 * 1024
STARTED = time.time()


@asynccontextmanager
async def lifespan(app):
    db.init_db()
    if os.environ.get("HDX_SKIP_SEED") != "1":
        from .seed import seed_if_empty
        with db.SessionLocal() as s:
            seed_if_empty(s)
    yield


# No /docs page: it runs scripts from another site, which our own headers block.
app = FastAPI(title="Hybrid Disease Detector", lifespan=lifespan, docs_url=None, redoc_url=None)
app.state.registry = registry
app.include_router(auth_routes.router)
app.include_router(scan_routes.router)
app.include_router(check_routes.router)
app.include_router(people_routes.router)
app.include_router(admin_routes.router)
app.add_middleware(SecurityHeaders)
# Same-origin by default. Other sites may call the API only if listed here.
_origins = [o.strip() for o in os.environ.get("HDX_CORS_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST", "PATCH"],
                       allow_headers=["Authorization", "Content-Type"])
log = logging.getLogger("hybrid-dx")


@app.exception_handler(Exception)
async def hide_errors(request: Request, exc: Exception):
    """Never show stack traces or file paths to the browser."""
    log.exception("Unhandled error on %s", request.url.path)
    return JSONResponse({"detail": "Something went wrong."}, status_code=500)


@app.exception_handler(OverflowError)
async def id_too_large(request: Request, exc: OverflowError):
    """An id too long for the database cannot belong to anything."""
    return JSONResponse({"detail": "Not found."}, status_code=404)


@app.exception_handler(RequestValidationError)
async def bad_request(request: Request, exc: RequestValidationError):
    """Say which field is wrong without repeating what was sent: it may be a
    password, or a value such as NaN that cannot be written as JSON."""
    return JSONResponse({"detail": [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]}
                                    for e in exc.errors()]}, status_code=422)


def run(fn, *args, db=None, user=None, module=None):
    try:
        return fn(*args)
    except NotReady as e:
        raise HTTPException(503, str(e))
    except WrongImage as e:
        if db is not None:
            log_event(db, "wrong_image", module, user)
        raise HTTPException(422, e.detail)
    except BadInput as e:
        raise HTTPException(422, str(e))


def keep(db: Session, user: User | None, module: str, kind: str, result: dict, *,
         inputs=None, image=None, session_id=None) -> dict:
    """Log the scan, and save it when a patient is signed in. Guests get scan_id None."""
    log_event(db, "scan", module, user)
    result["scan_id"] = None
    if user is not None and user.role == "patient":
        try:
            scan = save_scan(db, user, module, kind, dict(result), inputs=inputs, image=image,
                             session_id=session_id)
        except PermissionError as e:
            raise HTTPException(403, str(e))
        result["scan_id"] = scan.id
    return result


@app.get("/api/modules")
def modules():
    return registry.modules()


@app.get("/api/comparison")
def comparison():
    return registry.comparison()


@app.get("/api/status")
def status():
    """Live health for the header status pill."""
    mods = registry.modules()
    return {"ready": sum(1 for m in mods if m["ready"]), "total": len(mods),
            "gate": registry.gate.state, "uptime_s": int(time.time() - STARTED)}


@app.post("/api/predict/image/{module_id}")
def predict_image(module_id: str, file: UploadFile = File(...), force: bool = False,
                  session_id: int | None = None, user: User | None = Depends(optional_user),
                  db: Session = Depends(get_db)):
    """force=true skips the image-type check (the "Analyse anyway" button).
    A plain (non-async) handler: FastAPI runs it in a worker thread, so a slow
    model never freezes the server for other visitors."""
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image is larger than 10 MB.")
    check_image(data)
    _check_session(db, user, session_id)
    result = run(registry.predict_image, module_id, data, force, db=db, user=user, module=module_id)
    return keep(db, user, module_id, "image", result, image=data, session_id=session_id)


@app.post("/api/predict/tabular/{module_id}")
def predict_tabular(module_id: str, values: dict = Body(...), session_id: int | None = None,
                    user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    check_values(values)
    _check_session(db, user, session_id)
    result = run(registry.predict_tabular, module_id, values)
    return keep(db, user, module_id, "tabular", result, inputs=values, session_id=session_id)


def _check_session(db: Session, user: User | None, session_id: int | None) -> None:
    """Refuse before running the model if the check belongs to someone else."""
    if session_id is None:
        return
    if user is None:                        # the sign-in ran out in the middle of a check
        raise HTTPException(401, "Please sign in again.")
    s = db.get(CheckSession, session_id)
    if s is None or s.patient_id != user.id:
        raise HTTPException(403, "This check does not belong to you.")


@app.post("/api/explain/tabular/{module_id}")
def explain_tabular(module_id: str, values: dict = Body(...)):
    """Per-reading impact on the risk, for the "Why this result" tool."""
    check_values(values)
    return run(registry.explain_tabular, module_id, values)


# Serve the frontend last so /api routes win.
app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
