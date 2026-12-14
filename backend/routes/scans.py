"""Reading saved scans. Patients only ever see their own; another patient's scan
answers 404 so its existence is not revealed."""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from .. import config, reports
from ..auth import current_user
from ..db import get_db
from ..history import note_to_dict, notes_for
from ..models_db import Note, Scan, User
from ..scans import can_view, pdf_response, require_view, scan_to_dict

router = APIRouter(prefix="/api/scans", tags=["scans"])


def _get(db: Session, user: User, scan_id: int) -> Scan:
    scan = db.get(Scan, scan_id)
    require_view(db, user, scan, "Scan")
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
    scan = _get(db, user, scan_id)
    return {**scan_to_dict(scan), "patient_name": db.get(User, scan.patient_id).name}


@router.get("/{scan_id}/image")
def get_image(scan_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scan = _get(db, user, scan_id)
    file = config.UPLOADS / f"{scan.id}.jpg"
    if not scan.image_path or not file.is_file():
        raise HTTPException(404, "This scan has no image.")
    return FileResponse(file, media_type="image/jpeg")


@router.get("/{scan_id}/pdf")
def get_scan_pdf(scan_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scan = _get(db, user, scan_id)
    file = config.UPLOADS / f"{scan.id}.jpg"
    image = file.read_bytes() if scan.image_path and file.is_file() else None
    notes = notes_for(db, Note.scan_id == scan.id)
    return pdf_response(reports.scan_pdf(scan, db.get(User, scan.patient_id), image, notes), f"hybrid-dx-scan-{scan.id}.pdf")


@router.get("/{scan_id}/notes")
def get_scan_notes(scan_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    scan = _get(db, user, scan_id)
    return [note_to_dict(*row) for row in notes_for(db, Note.scan_id == scan.id)]
