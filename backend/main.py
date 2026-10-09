"""Hybrid Disease Detector API.  Run from the project root:

    uvicorn backend.main:app --reload

Then open http://localhost:8000  (API docs at /docs).
"""
import time
from pathlib import Path

from fastapi import Body, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .inference import BadInput, NotReady, Registry, WrongImage

ROOT = Path(__file__).resolve().parent.parent
registry = Registry(ROOT / "models", ROOT / "modules.json")
registry.gate.warm()   # load the image-type check in the background
MAX_BYTES = 10 * 1024 * 1024
STARTED = time.time()

app = FastAPI(title="Hybrid Disease Detector")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def run(fn, *args):
    try:
        return fn(*args)
    except NotReady as e:
        raise HTTPException(503, str(e))
    except WrongImage as e:
        raise HTTPException(422, e.detail)
    except BadInput as e:
        raise HTTPException(422, str(e))


@app.get("/api/modules")
def modules():
    return registry.modules()


@app.get("/api/status")
def status():
    """Live health for the header status pill."""
    mods = registry.modules()
    return {"ready": sum(1 for m in mods if m["ready"]), "total": len(mods),
            "gate": registry.gate.state, "uptime_s": int(time.time() - STARTED)}


@app.post("/api/predict/image/{module_id}")
async def predict_image(module_id: str, file: UploadFile = File(...), force: bool = False):
    """force=true skips the image-type check (the "Analyse anyway" button)."""
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image is larger than 10 MB.")
    return run(registry.predict_image, module_id, data, force)


@app.post("/api/predict/tabular/{module_id}")
def predict_tabular(module_id: str, values: dict = Body(...)):
    return run(registry.predict_tabular, module_id, values)


@app.post("/api/explain/tabular/{module_id}")
def explain_tabular(module_id: str, values: dict = Body(...)):
    """Per-reading impact on the risk, for the "Why this result" tool."""
    return run(registry.explain_tabular, module_id, values)


# Serve the frontend last so /api routes win.
app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
