"""The guided health check: symptoms in, suggested scans out, one combined report.

A signed-in patient's check and report are saved. Guests keep theirs in the
browser and use /api/fuse, which stores nothing.
"""
import threading
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.orm import Session

from .. import reports
from ..auth import current_user, require_role
from ..db import get_db
from ..fusion import fuse
from ..models_db import CheckSession, Note, Report, Scan, User, iso
from ..risk import REQUIRED
from ..routing import AREAS, SYMPTOM_IDS, catalogue, rank
from ..scans import log_event, pdf_response, require_view, scan_to_dict

router = APIRouter(prefix="/api", tags=["checks"])
_report_lock = threading.Lock()         # a double click must not create two reports


def _one_of(allowed, message):
    def check(value: str) -> str:
        if value not in allowed:
            raise ValueError(message)
        return value
    return AfterValidator(check)


Symptoms = Annotated[list[Annotated[str, _one_of(SYMPTOM_IDS, "Unknown symptom.")]], Field(max_length=40)]
Areas = Annotated[list[Annotated[str, _one_of(AREAS, "Unknown body area.")]], Field(max_length=10)]
Module = Annotated[str, _one_of(REQUIRED, "Unknown scan.")]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RouteIn(Strict):
    symptoms: Symptoms
    age: int | None = Field(default=None, ge=0, le=120)


class SessionIn(Strict):
    symptoms: Symptoms
    body_areas: Areas = []


class Probability(Strict):
    label: str = Field(min_length=1, max_length=60)
    probability: float = Field(ge=0, le=1, allow_inf_nan=False)


class ScanIn(Strict):
    """A guest's result, sent back by the browser. Only the model's own output is
    accepted; risk and level are always worked out here."""
    module: Module
    label: str = Field(max_length=60)
    probabilities: list[Probability] = Field(min_length=1, max_length=12)
    unsure: bool = False

    @model_validator(mode="after")
    def complete(self):
        labels = [p.label for p in self.probabilities]
        if len(set(labels)) != len(labels) or self.label not in labels:
            raise ValueError("Labels do not match.")
        if not set(REQUIRED[self.module]) <= set(labels):
            raise ValueError("This result is incomplete.")
        if sum(p.probability for p in self.probabilities) > 1.01:
            raise ValueError("Probabilities add up to more than 1.")
        return self


class FuseIn(Strict):
    scans: list[ScanIn] = Field(min_length=1, max_length=14)


@router.get("/symptoms")
def symptoms():
    return catalogue()


@router.post("/route")
def route(body: RouteIn, request: Request):
    ready = {m["id"] for m in request.app.state.registry.modules() if m["ready"]}
    return rank(body.symptoms, ready, body.age)


@router.post("/fuse")
def fuse_guest(body: FuseIn):
    return fuse([{"module": s.module, "result": s.model_dump(include={"label", "probabilities", "unsure"})}
                 for s in body.scans])


# ---------- saved checks ----------

def _scans(db: Session, session_id: int) -> list[Scan]:
    return db.query(Scan).filter_by(session_id=session_id).order_by(Scan.created_at, Scan.id).all()


def _latest_report(db: Session, session_id: int) -> Report | None:
    return db.query(Report).filter_by(session_id=session_id).order_by(Report.id.desc()).first()


def _session(db: Session, user: User, session_id: int) -> CheckSession:
    session = db.get(CheckSession, session_id)
    require_view(db, user, session, "Check")
    return session


def session_to_dict(db: Session, s: CheckSession) -> dict:
    report = _latest_report(db, s.id)
    return {"id": s.id, "patient_id": s.patient_id, "started_at": iso(s.started_at),
            "symptoms": s.symptoms, "body_areas": s.body_areas, "status": s.status,
            "scans": [scan_to_dict(x) for x in _scans(db, s.id)], "report_id": report.id if report else None}


def report_to_dict(db: Session, report: Report) -> dict:
    session = db.get(CheckSession, report.session_id)
    patient = db.get(User, session.patient_id)
    return {"id": report.id, "session_id": session.id, "created_at": iso(report.created_at),
            "patient": {"id": patient.id, "name": patient.name, "sex": patient.sex,
                        "birth_year": patient.birth_year},
            "symptoms": [s["text"] for s in catalogue() if s["id"] in session.symptoms],
            "fusion": report.fusion}


@router.post("/sessions", status_code=201)
def create_session(body: SessionIn, user: User = Depends(require_role("patient")), db: Session = Depends(get_db)):
    session = CheckSession(patient_id=user.id, symptoms=body.symptoms, body_areas=body.body_areas)
    db.add(session)
    db.commit()
    return session_to_dict(db, session)


@router.get("/sessions/{session_id}")
def get_session(session_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return session_to_dict(db, _session(db, user, session_id))


@router.patch("/sessions/{session_id}")
def change_session(session_id: int, body: SessionIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """New symptoms for a check in progress. A finished one keeps what its report was based on."""
    session = _session(db, user, session_id)
    if session.patient_id != user.id:
        raise HTTPException(403, "Only the patient can change this check.")
    if session.status == "complete":
        raise HTTPException(409, "This check already has a report.")
    session.symptoms, session.body_areas = body.symptoms, body.body_areas
    db.commit()
    return session_to_dict(db, session)


@router.post("/sessions/{session_id}/report", status_code=201)
def create_report(session_id: int, response: Response, user: User = Depends(current_user),
                  db: Session = Depends(get_db)):
    """Combine this check's scans. Asking again without new scans returns the same report."""
    session = _session(db, user, session_id)
    if session.patient_id != user.id:
        raise HTTPException(403, "Only the patient can create this report.")
    with _report_lock:
        scans = _scans(db, session.id)
        if not scans:
            raise HTTPException(422, "Run at least one scan first.")
        fusion = fuse([{"module": s.module, "result": s.result, "scan_id": s.id} for s in scans])
        report = _latest_report(db, session.id)
        if report is not None and report.fusion == fusion:
            response.status_code = 200
        else:
            report = Report(session_id=session.id, fusion=fusion)
            session.status = "complete"
            db.add(report)
            db.commit()
            log_event(db, "report", None, user)
    return report_to_dict(db, report)


@router.get("/reports/{report_id}")
def get_report(report_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    report = db.get(Report, report_id)
    require_view(db, user, db.get(CheckSession, report.session_id) if report else None, "Report")
    return report_to_dict(db, report)


@router.get("/reports/{report_id}/pdf")
def get_report_pdf(report_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    report = db.get(Report, report_id)
    session = db.get(CheckSession, report.session_id) if report else None
    require_view(db, user, session, "Report")
    rows = db.query(Note, User).join(User, User.id == Note.doctor_id).filter(Note.report_id == report.id).order_by(Note.id)
    notes = [(doctor, note.text, note.created_at) for note, doctor in rows]
    return pdf_response(reports.report_pdf(report, db.get(User, session.patient_id), session, notes),
                        f"hybrid-dx-report-{report.id}.pdf")
