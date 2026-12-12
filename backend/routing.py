"""Symptom checker: which scans fit what a person has noticed, and why.

Design doc section 11. A hand-written table (symptoms.json) gives each symptom a
weight of 1 to 3 for the scans it points to. frontend/js/lib/rank.js repeats the
same rule so the screen can re-rank instantly; a test keeps the two in step.
"""
import json
from pathlib import Path

_CATALOGUE = json.loads((Path(__file__).with_name("symptoms.json")).read_text(encoding="utf-8"))
SYMPTOM_IDS = frozenset(s["id"] for s in _CATALOGUE)
AREAS = frozenset(s["area"] for s in _CATALOGUE)

MIN_WEIGHT = 2                          # one weak hint is not enough to suggest a scan
NUDGE_AGE, NUDGED = 45, ("heart", "diabetes")


def catalogue() -> list[dict]:
    return _CATALOGUE


def rank(symptom_ids: list[str], ready: set[str], age: int | None = None) -> dict:
    picked = [s for s in _CATALOGUE if s["id"] in set(symptom_ids)]
    totals, reasons = {}, {}
    for s in picked:
        for module, weight in s["weights"].items():
            totals[module] = totals.get(module, 0) + weight
            reasons.setdefault(module, []).append((weight, s["text"]))
    if age is not None and age > NUDGE_AGE:
        for module in NUDGED:
            if module in totals:
                totals[module] += 1

    suggested = [{"module": m, "score": min(1.0, total / (3 * len(picked))),
                  "because": [text for _, text in sorted(reasons[m], key=lambda r: -r[0])]}
                 for m, total in sorted(totals.items(), key=lambda t: (-t[1], t[0]))
                 if total >= MIN_WEIGHT and m in ready]
    return {"suggested": suggested, "urgent": [s["text"] for s in picked if s["urgent"]]}
