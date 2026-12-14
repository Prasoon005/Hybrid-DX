"""A patient's past scans and reports with their doctor's notes, for the patient
and the assigned doctor. One query per table, however long the history is."""
from sqlalchemy.orm import Session

from .models_db import CheckSession, Note, Report, Scan, User, iso
from .risk import level_of, unsure


def notes_for(db: Session, *where) -> list[tuple[Note, User]]:
    """Matching notes with the doctor who wrote each, oldest first."""
    return [tuple(row) for row in
            db.query(Note, User).join(User, User.id == Note.doctor_id).filter(*where).order_by(Note.id)]


def note_to_dict(note: Note, doctor: User) -> dict:
    return {"id": note.id, "text": note.text, "doctor": doctor.name, "created_at": iso(note.created_at)}


def _by(rows, column: str) -> dict[int, list[dict]]:
    grouped: dict[int, list[dict]] = {}
    for note, doctor in rows:
        grouped.setdefault(getattr(note, column), []).append(note_to_dict(note, doctor))
    return grouped


def _scan(scan: Scan, notes: list[dict]) -> dict:
    """The answer only: no heatmap and no readings, which the saved scan has."""
    top = max((p["probability"] for p in scan.result.get("probabilities", [])), default=None)
    return {"id": scan.id, "module": scan.module, "created_at": iso(scan.created_at),
            "label": scan.result.get("label"), "confidence": scan.result.get("confidence", top),
            "unsure": unsure(scan.module, scan.result), "risk": scan.risk, "level": level_of(scan.risk),
            "session_id": scan.session_id, "has_image": scan.image_path is not None, "notes": notes}


def history(db: Session, patient: User) -> dict:
    scans = db.query(Scan).filter_by(patient_id=patient.id).order_by(Scan.created_at.desc(), Scan.id.desc()).all()
    mine = db.query(CheckSession.id).filter_by(patient_id=patient.id)
    reports = (db.query(Report).filter(Report.session_id.in_(mine))
               .order_by(Report.created_at.desc(), Report.id.desc()).all())
    on_scans = _by(notes_for(db, Note.scan_id.in_(db.query(Scan.id).filter_by(patient_id=patient.id))), "scan_id")
    on_reports = _by(notes_for(db, Note.report_id.in_(
        db.query(Report.id).filter(Report.session_id.in_(mine)))), "report_id")
    return {"patient": {"id": patient.id, "name": patient.name, "sex": patient.sex,
                        "birth_year": patient.birth_year, "since": iso(patient.created_at)},
            "scans": [_scan(s, on_scans.get(s.id, [])) for s in scans],
            "reports": [{"id": r.id, "session_id": r.session_id, "created_at": iso(r.created_at),
                         "overall": r.fusion["overall"], "summary": r.fusion["summary"],
                         "notes": on_reports.get(r.id, [])} for r in reports]}
