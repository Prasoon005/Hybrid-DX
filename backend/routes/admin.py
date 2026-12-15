"""What the admin can see and change: site numbers, accounts and roles, and which
doctor looks after which patient. Every route is admin-only, and no answer holds
a password, a scan result or a note.

People sign up themselves; the admin only changes roles, so the admin never sets
or sees anyone's password."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, StrictBool, StrictInt
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..auth import require_role
from ..db import get_db
from ..models_db import DoctorPatient, User, iso
from ..stats import site_stats

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])
admin_only = require_role("admin")


class RoleIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["patient", "doctor", "admin"]


class AssignIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    doctor_id: StrictInt
    patient_id: StrictInt
    assigned: StrictBool


def _row(user: User, doctor_ids: list[int]) -> dict:
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role,
            "created_at": iso(user.created_at), "doctor_ids": doctor_ids}


def _doctors_of(db: Session, patient_id: int) -> list[int]:
    return [d for (d,) in db.query(DoctorPatient.doctor_id).filter_by(patient_id=patient_id)
            .order_by(DoctorPatient.doctor_id)]


@router.get("/stats")
def stats(request: Request, range: Literal["7d", "30d", "all"] = "7d",
          tz: int = Query(0, ge=-720, le=840), db: Session = Depends(get_db)):
    return site_stats(db, list(request.app.state.registry.meta), range, tz)


@router.get("/users")
def users(db: Session = Depends(get_db)):
    doctors: dict[int, list[int]] = {}
    for link in db.query(DoctorPatient).order_by(DoctorPatient.doctor_id):
        doctors.setdefault(link.patient_id, []).append(link.doctor_id)
    return [_row(u, doctors.get(u.id, [])) for u in db.query(User).order_by(User.name, User.id)]


@router.patch("/users/{user_id}")
def change_role(user_id: int, body: RoleIn, me: User = Depends(admin_only), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found.")
    if user.id == me.id:      # so the site can never lose its last admin
        raise HTTPException(409, "You cannot change your own role.")
    if body.role != user.role:
        # A doctor who stops being one loses their patients; a patient who stops
        # being one loses their doctors. Nothing comes back if the role returns.
        db.query(DoctorPatient).filter(or_(DoctorPatient.doctor_id == user.id,
                                           DoctorPatient.patient_id == user.id)).delete()
        user.role = body.role
        db.commit()
    return _row(user, _doctors_of(db, user.id))


@router.post("/assign")
def assign(body: AssignIn, db: Session = Depends(get_db)):
    doctor, patient = db.get(User, body.doctor_id), db.get(User, body.patient_id)
    if doctor is None or patient is None:
        raise HTTPException(404, "User not found.")
    if doctor.role != "doctor" or patient.role != "patient":
        raise HTTPException(422, "Only a doctor can be given a patient.")
    link = db.get(DoctorPatient, (doctor.id, patient.id))
    if body.assigned and link is None:
        db.add(DoctorPatient(doctor_id=doctor.id, patient_id=patient.id))
    elif not body.assigned and link is not None:
        db.delete(link)
    db.commit()
    return {"doctor_id": doctor.id, "patient_id": patient.id, "assigned": body.assigned}
