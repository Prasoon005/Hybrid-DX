"""Reading saved scans. Patients only ever see their own; another patient's scan
answers 404 so its existence is not revealed."""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .. import config
from ..auth import current_user
from ..db import get_db
from ..models_db import Scan, User
from ..scans import can_view, scan_to_dict

router = APIRouter(prefix="/api/scans", tags=["scans"])


def _get(db: Session, user: User, scan_id: int) -> Scan:
    scan = db.get(Scan, scan_id)
    if scan is None or (user.role == "patient" and scan.patient_id != user.id):
        raise HTTPException(404, "Scan not found.")
    if not can_view(db, user, scan.patient_id):
        raise HTTPException(403, "You do not have access to this patient.")
    return scan


@router.get("")
def list_scans(patient_id: int | None = None, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    if user.role == "patient" or patient_id is None:
        patient_id = user.id
    elif not can_view(db, user, patient_id):
        raise HTTPException(403, "You do not have access to this patient.")
    rows = db.query(Scan).filter_by(patient_id=patient_id).order_by(Scan.created_at.desc()).all()
    return [scan_to_dict(s) for s in rows]


@router.get("/{scan_id}")
def get_scan(scan_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return scan_to_dict(_get(db, user, scan_id))


@router.get("/{scan_id}/image")
def get_image(scan_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scan = _get(db, user, scan_id)
    if not scan.image_path:
        raise HTTPException(404, "This scan has no image.")
    return FileResponse(config.UPLOADS / f"{scan.id}.jpg", media_type="image/jpeg")
