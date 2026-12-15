"""Numbers for the admin: how much the site is used, from the usage log and the
reports. Counts only, never a person's results.

Days are the visitor's own: `tz` is their offset in minutes east of UTC, so a
scan at 20:00 UTC counts on the next day in India (+330)."""
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from .models_db import CheckSession, Event, Report, User

RANGES = {"7d": 7, "30d": 30}
LEVELS = ("low", "moderate", "high")


def _utc(when: datetime) -> datetime:
    return when if when.tzinfo else when.replace(tzinfo=UTC)


def _local_day(when: datetime, shift: timedelta) -> date:
    return (_utc(when) + shift).date()


def site_stats(db: Session, modules: list[str], range_: str, tz: int) -> dict:
    shift = timedelta(minutes=tz)
    today = _local_day(datetime.now(UTC), shift)
    if range_ in RANGES:
        first = today - timedelta(days=RANGES[range_] - 1)
    else:
        oldest = db.query(func.min(Event.created_at)).scalar()
        first = min(today, _local_day(oldest, shift)) if oldest else today
    # Local midnight of the first day, in UTC. "all" has no lower edge at all.
    since = ((datetime.combine(first, time(), UTC) - shift).replace(tzinfo=None) if range_ in RANGES
             else datetime.min)

    events = (db.query(Event.kind, Event.module, Event.created_at)
              .filter(Event.created_at >= since).all())
    per_day = {first + timedelta(days=i): 0 for i in range((today - first).days + 1)}
    per_module = {m: {"module": m, "scans": 0, "wrong_images": 0} for m in modules}
    totals = {"scans": 0, "patients": db.query(User).filter(User.role == "patient").count(),
              "reports": 0, "wrong_images": 0}
    for kind, module, when in events:
        if kind == "scan":
            totals["scans"] += 1
            day = _local_day(when, shift)
            if day in per_day:
                per_day[day] += 1
            if module in per_module:
                per_module[module]["scans"] += 1
        elif kind == "wrong_image":
            totals["wrong_images"] += 1
            if module in per_module:
                per_module[module]["wrong_images"] += 1
        elif kind == "report":
            totals["reports"] += 1

    return {"totals": totals,
            "days": [{"date": d.isoformat(), "scans": n} for d, n in per_day.items()],
            "modules": list(per_module.values()),
            "levels": _levels(db, since)}


def _levels(db: Session, since: datetime) -> dict:
    """How finished checks came out: each check once, by its latest report."""
    latest = (db.query(func.max(Report.id)).join(CheckSession, CheckSession.id == Report.session_id)
              .group_by(Report.session_id))
    counts = dict.fromkeys(LEVELS, 0)
    for (fusion,) in db.query(Report.fusion).filter(Report.id.in_(latest),
                                                    Report.created_at >= since):
        if fusion.get("overall") in counts:
            counts[fusion["overall"]] += 1
    return counts
