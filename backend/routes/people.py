"""A patient's own history, and what a doctor may see and write about the
patients assigned to them. Every request checks the assignment again, so taking
a patient away from a doctor works at once."""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import require_role
from ..db import get_db
from ..history import history, note_to_dict
from ..models_db import CheckSession, DoctorPatient, Note, Report, Scan, User, iso
from ..risk import level_of
from ..scans import require_view

router = APIRouter(prefix="/api", tags=["people"])
doctor_only = require_role("doctor")


class NoteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    report_id: int | None = None
    scan_id: int | None = None

    @model_validator(mode="after")
    def one_place(self):
        if (self.report_id is None) == (self.scan_id is None):
            raise ValueError("A note belongs to one report or one scan.")
        return self


@router.get("/history")
def my_history(user: User = Depends(require_role("patient")), db: Session = Depends(get_db)):
    return history(db, user)


@router.get("/doctor/patients")
def my_patients(doctor: User = Depends(doctor_only), db: Session = Depends(get_db)):
    patients = (db.query(User).join(DoctorPatient, DoctorPatient.patient_id == User.id)
                .filter(DoctorPatient.doctor_id == doctor.id).order_by(User.name, User.id).all())
    ids = [p.id for p in patients]
    last_scan = {patient_id: when for patient_id, when in
                 db.query(Scan.patient_id, func.max(Scan.created_at)).filter(Scan.patient_id.in_(ids))
                 .group_by(Scan.patient_id)}
    newest = (db.query(func.max(Report.id)).join(CheckSession, CheckSession.id == Report.session_id)
              .filter(CheckSession.patient_id.in_(ids)).group_by(CheckSession.patient_id))
    latest = {patient_id: report for report, patient_id in
              db.query(Report, CheckSession.patient_id).join(CheckSession, CheckSession.id == Report.session_id)
              .filter(Report.id.in_(newest))}
    newest_scans = {}                       # (patient, kind) -> its newest scan with a risk score
    for scan in (db.query(Scan).filter(Scan.patient_id.in_(ids), Scan.risk.isnot(None))
                 .order_by(Scan.created_at, Scan.id)):
        newest_scans[scan.patient_id, scan.module] = scan
    return [{"id": p.id, "name": p.name, "sex": p.sex, "birth_year": p.birth_year,
             "attention": _attention(latest.get(p.id), [s for (pid, _), s in newest_scans.items() if pid == p.id]),
             "last_scan_at": iso(last_scan[p.id]) if p.id in last_scan else None,
             "overall": latest[p.id].fusion["overall"] if p.id in latest else None,
             "report_id": latest[p.id].id if p.id in latest else None} for p in patients]


WORST = {"high": 0, "moderate": 1, "low": 2}


def _attention(report: Report | None, scans: list[Scan]) -> dict | None:
    """How worrying a patient looks now: the latest combined report, unless the
    newest scan of some kind is worse. A high scan never waits for a report."""
    best = None
    if report and report.fusion["overall"] in WORST:
        best = {"level": report.fusion["overall"], "module": None, "risk": None}
    for scan in sorted(scans, key=lambda s: -s.risk):
        level = level_of(scan.risk)
        if best is None or WORST[level] < WORST[best["level"]]:
            best = {"level": level, "module": scan.module, "risk": scan.risk}
    return best


@router.get("/doctor/patients/{patient_id}")
def one_patient(patient_id: int, doctor: User = Depends(doctor_only), db: Session = Depends(get_db)):
    if db.get(DoctorPatient, (doctor.id, patient_id)) is None:      # the same answer when nobody has this id
        raise HTTPException(403, "You do not have access to this patient.")
    return history(db, db.get(User, patient_id))


@router.post("/notes", status_code=201)
def add_note(body: NoteIn, doctor: User = Depends(doctor_only), db: Session = Depends(get_db)):
    if body.scan_id is not None:
        require_view(db, doctor, db.get(Scan, body.scan_id), "Scan")
    else:
        report = db.get(Report, body.report_id)
        require_view(db, doctor, db.get(CheckSession, report.session_id) if report else None, "Report")
    note = Note(report_id=body.report_id, scan_id=body.scan_id, doctor_id=doctor.id, text=body.text)
    db.add(note)
    db.commit()
    return note_to_dict(note, doctor)
