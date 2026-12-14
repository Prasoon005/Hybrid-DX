"""Demo accounts and history, created on first start when the database is empty.

The doctor and patient accounts share DEMO_PASSWORD and only ever hold made-up
data. The admin password is never in the code: it comes from the
HDX_ADMIN_PASSWORD environment variable, or is generated and printed to the log
once.
"""
import logging
import os
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from .auth import hash_password
from .fusion import fuse
from .inference import DISCLAIMER
from .models_db import CheckSession, DoctorPatient, Event, Note, Report, Scan, User

log = logging.getLogger("hybrid-dx")
DEMO_PASSWORD = "demo12345"

LABELS = {"diabetes": ("No diabetes", "Diabetes"), "heart": ("No heart disease", "Heart disease")}

# (module, days before the first start, risk, readings)
RAHUL = [
    ("diabetes", 146, 0.34, {"Pregnancies": 0, "Glucose": 118, "BloodPressure": 78, "SkinThickness": 24,
                             "Insulin": 90, "BMI": 28.9, "DiabetesPedigreeFunction": 0.42, "Age": 35}),
    ("diabetes", 107, 0.41, {"Pregnancies": 0, "Glucose": 129, "BloodPressure": 80, "SkinThickness": 25,
                             "Insulin": 110, "BMI": 29.8, "DiabetesPedigreeFunction": 0.42, "Age": 35}),
    ("heart", 107, 0.18, {"Age": 35, "Sex": "M", "ChestPainType": "ATA", "RestingBP": 124,
                          "Cholesterol": 205, "FastingBS": 0, "RestingECG": "Normal", "MaxHR": 168,
                          "ExerciseAngina": "N", "Oldpeak": 0.0, "ST_Slope": "Up"}),
    ("diabetes", 63, 0.52, {"Pregnancies": 0, "Glucose": 141, "BloodPressure": 82, "SkinThickness": 27,
                            "Insulin": 125, "BMI": 30.6, "DiabetesPedigreeFunction": 0.42, "Age": 35}),
    ("diabetes", 27, 0.60, {"Pregnancies": 0, "Glucose": 152, "BloodPressure": 84, "SkinThickness": 28,
                            "Insulin": 140, "BMI": 31.0, "DiabetesPedigreeFunction": 0.42, "Age": 35}),
    ("diabetes", 3, 0.68, {"Pregnancies": 0, "Glucose": 162, "BloodPressure": 86, "SkinThickness": 29,
                           "Insulin": 155, "BMI": 31.4, "DiabetesPedigreeFunction": 0.42, "Age": 35}),
    ("heart", 3, 0.22, {"Age": 35, "Sex": "M", "ChestPainType": "ATA", "RestingBP": 130,
                        "Cholesterol": 219, "FastingBS": 1, "RestingECG": "Normal", "MaxHR": 162,
                        "ExerciseAngina": "N", "Oldpeak": 0.2, "ST_Slope": "Up"}),
]
ANANYA = [
    ("heart", 91, 0.55, {"Age": 41, "Sex": "F", "ChestPainType": "NAP", "RestingBP": 142,
                         "Cholesterol": 256, "FastingBS": 0, "RestingECG": "ST", "MaxHR": 138,
                         "ExerciseAngina": "N", "Oldpeak": 1.2, "ST_Slope": "Flat"}),
    ("heart", 36, 0.49, {"Age": 41, "Sex": "F", "ChestPainType": "NAP", "RestingBP": 136,
                         "Cholesterol": 241, "FastingBS": 0, "RestingECG": "ST", "MaxHR": 142,
                         "ExerciseAngina": "N", "Oldpeak": 1.0, "ST_Slope": "Flat"}),
    ("heart", 4, 0.44, {"Age": 41, "Sex": "F", "ChestPainType": "NAP", "RestingBP": 132,
                        "Cholesterol": 228, "FastingBS": 0, "RestingECG": "Normal", "MaxHR": 147,
                        "ExerciseAngina": "N", "Oldpeak": 0.8, "ST_Slope": "Up"}),
]


def _result(module: str, risk: float) -> dict:
    neg, pos = LABELS[module]
    ranked = sorted([(pos, risk), (neg, round(1 - risk, 4))], key=lambda t: -t[1])
    return {"label": ranked[0][0], "confidence": ranked[0][1],
            "probabilities": [{"label": l, "probability": p} for l, p in ranked],
            "disclaimer": DISCLAIMER}


def _history(db: Session, patient: User, rows, today: datetime, checks: dict | None = None) -> None:
    """One check per scan, except the days in `checks` ({days ago: symptoms}): those
    scans belong to one finished check. The usage log gets the same scans."""
    shared = {}
    for module, ago, risk, readings in rows:
        when = today - timedelta(days=ago)
        s = shared.get(ago)
        if s is None:
            s = CheckSession(patient_id=patient.id, started_at=when, status="complete",
                             symptoms=(checks or {}).get(ago, []))
            db.add(s)
            db.flush()
            if s.symptoms:
                shared[ago] = s
        db.add_all([Scan(session_id=s.id, patient_id=patient.id, module=module, input_kind="tabular",
                         inputs=readings, result=_result(module, risk), risk=risk, created_at=when),
                    Event(kind="scan", module=module, user_id=patient.id, created_at=when)])
    db.flush()


def _report(db: Session, doctor: User, check: CheckSession, note: str) -> None:
    """The combined report of a finished check, and what the doctor wrote on it."""
    scans = db.query(Scan).filter_by(session_id=check.id).order_by(Scan.id).all()
    report = Report(session_id=check.id, created_at=check.started_at + timedelta(minutes=2),
                    fusion=fuse([{"module": s.module, "result": s.result, "scan_id": s.id} for s in scans]))
    db.add(report)
    db.flush()
    db.add_all([Event(kind="report", user_id=check.patient_id, created_at=report.created_at),
                Note(report_id=report.id, doctor_id=doctor.id, text=note,
                     created_at=check.started_at + timedelta(days=1))])


def seed_if_empty(db: Session) -> bool:
    if db.query(User).first() is not None:
        return False

    admin_pw = os.environ.get("HDX_ADMIN_PASSWORD")
    if not admin_pw:
        admin_pw = secrets.token_urlsafe(12)
        log.warning("Admin password: %s  (set HDX_ADMIN_PASSWORD to choose your own)", admin_pw)
    demo = hash_password(DEMO_PASSWORD)
    today = datetime.now(UTC).replace(hour=10, minute=30, second=0, microsecond=0)
    joined = today - timedelta(days=150)

    admin = User(email="admin@hybriddx.test", password_hash=hash_password(admin_pw), name="Admin", role="admin")
    doctor = User(email="doctor@hybriddx.test", password_hash=demo, name="Dr. Meera Iyer", role="doctor",
                  created_at=joined)
    rahul = User(email="rahul@hybriddx.test", password_hash=demo, name="Rahul Sharma", role="patient",
                 sex="M", birth_year=1991, created_at=joined)
    ananya = User(email="ananya@hybriddx.test", password_hash=demo, name="Ananya Verma", role="patient",
                  sex="F", birth_year=1985, created_at=joined)
    db.add_all([admin, doctor, rahul, ananya])
    db.flush()
    db.add_all([DoctorPatient(doctor_id=doctor.id, patient_id=rahul.id),
                DoctorPatient(doctor_id=doctor.id, patient_id=ananya.id)])
    _history(db, rahul, RAHUL, today, {3: ["thirsty", "tired"]})
    _history(db, ananya, ANANYA, today)
    finished = db.query(CheckSession).filter_by(patient_id=rahul.id).order_by(CheckSession.id.desc()).first()
    _report(db, doctor, finished, "Your sugar readings keep going up. Please get a fasting glucose and an HbA1c "
                                  "test, and bring the results to your next visit.")
    db.commit()
    return True
