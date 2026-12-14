"""Saving scans, the usage log, and the one rule for who may see whose data."""
import io

from fastapi import HTTPException, Response
from PIL import Image
from sqlalchemy.orm import Session

from . import config
from .models_db import CheckSession, DoctorPatient, Event, Scan, User, iso
from .risk import risk_of, unsure


def can_view(db: Session, user: User, patient_id: int) -> bool:
    if user.role == "admin" or user.id == patient_id:
        return True
    if user.role == "doctor":
        return db.get(DoctorPatient, (user.id, patient_id)) is not None
    return False


def require_view(db: Session, user: User, row, what: str) -> None:
    """Stop unless `user` may read `row` (a scan, check or report's check, or None).
    A patient gets the same 404 for someone else's record as for a missing one."""
    if row is None or (user.role == "patient" and row.patient_id != user.id):
        raise HTTPException(404, f"{what} not found.")
    if not can_view(db, user, row.patient_id):
        raise HTTPException(403, "You do not have access to this patient.")


def log_event(db: Session, kind: str, module: str | None, user: User | None) -> None:
    db.add(Event(kind=kind, module=module, user_id=user.id if user else None))
    db.commit()


def _clean_jpeg(data: bytes) -> bytes:
    """Re-encode so the saved file is a plain JPEG: no metadata, nothing hidden."""
    img = Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")).convert("RGB")
    out = io.BytesIO()
    img.save(out, "JPEG", quality=90)
    return out.getvalue()


def save_scan(db: Session, user: User, module: str, kind: str, result: dict, *,
              inputs: dict | None = None, image: bytes | None = None,
              session_id: int | None = None) -> Scan:
    if session_id is None:
        session = CheckSession(patient_id=user.id, status="complete")
        db.add(session)
        db.flush()
        session_id = session.id
    else:
        session = db.get(CheckSession, session_id)
        if session is None or session.patient_id != user.id:
            raise PermissionError("This check does not belong to you.")

    scan = Scan(session_id=session_id, patient_id=user.id, module=module, input_kind=kind,
                inputs=inputs, result=result, risk=risk_of(module, result))
    db.add(scan)
    db.flush()
    if image is not None:
        name = f"{scan.id}.jpg"
        (config.UPLOADS / name).write_bytes(_clean_jpeg(image))
        scan.image_path = name
    db.commit()
    return scan


def pdf_response(data: bytes, filename: str) -> Response:
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def scan_to_dict(scan: Scan) -> dict:
    return {"id": scan.id, "module": scan.module, "kind": scan.input_kind,
            "created_at": iso(scan.created_at), "result": scan.result, "inputs": scan.inputs,
            "risk": scan.risk, "session_id": scan.session_id, "patient_id": scan.patient_id,
            "unsure": unsure(scan.module, scan.result), "has_image": scan.image_path is not None}
