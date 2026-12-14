"""Combine the scans of one health check into a single picture by body system.

Design doc section 10. Known medical relationships let one result raise how much
another matters, for example a high diabetes risk and signs of retinopathy. The
strength of each link (beta) was set by hand from those relationships; nothing
here is learned from data, because no public dataset pairs one patient's images
with their readings.

A link can only raise a risk. A reassuring result never hides a warning.
"""
import math

from .risk import level_of, probability, risk_of, unsure

SYSTEMS = [  # id, module, name, what to ask a doctor for
    ("metabolic", "diabetes", "Blood sugar", "ask for an HbA1c or fasting glucose test"),
    ("cardiovascular", "heart", "Heart and circulation", "ask about an ECG and a cholesterol test"),
    ("vision", "eye", "Vision", "ask an eye doctor for a dilated eye exam"),
    ("neurological", "brain", "Brain", "have a neurologist review the full MRI"),
    ("skin", "skin", "Skin", "have a skin doctor look at the spot"),
    ("respiratory", "xray", "Lungs", "ask for a doctor's review of the chest X-ray"),
    ("scalp", "hair", "Scalp", None),
]

LINKS = [  # source, target, beta, reason
    ("metabolic", "vision", 0.8,
     "Diabetes can damage the small blood vessels in the eye, so a raised diabetes risk makes signs of "
     "retinopathy more important."),
    ("vision", "metabolic", 0.5,
     "Signs of diabetic retinopathy usually mean blood sugar has been high for a long time."),
    ("metabolic", "cardiovascular", 0.6,
     "Diabetes roughly doubles the risk of heart and blood vessel disease."),
    ("cardiovascular", "metabolic", 0.3,
     "Heart disease and diabetes share causes such as high blood pressure and excess weight."),
]
FIRES_ABOVE = 0.5
ORDER = {"high": 0, "moderate": 1, "low": 2, "finding": 3}


def _raise(p: float, delta: float) -> float:
    """Move p up by delta in log-odds, which keeps it between 0 and 1."""
    q = min(max(p, 0.001), 0.999)
    return max(p, 1 / (1 + math.exp(-(math.log(q / (1 - q)) + delta))))


def _link_inputs(raw: dict, retinopathy: float | None) -> dict:
    """The value each system sends and receives through links. For vision that is
    only the diabetic retinopathy share; cataract and glaucoma are unrelated."""
    values = dict(raw)
    if "vision" in values:
        values["vision"] = retinopathy
    return values


def _apply_links(raw: dict, values: dict) -> tuple[dict, list]:
    fired = [(s, t, b, why) for s, t, b, why in LINKS
             if s in values and t in values and values[s] > FIRES_ABOVE]
    final, after = dict(raw), {}
    for target in {t for _, t, _, _ in fired}:
        delta = sum(b * (values[s] - 0.5) * 2 for s, t, b, _ in fired if t == target)
        after[target] = _raise(values[target], delta)
        final[target] = min(1.0, raw[target] + after[target] - values[target])
    links = [{"source": s, "target": t, "beta": b, "p_source": values[s],
              "before": values[t], "after": after[t], "reason": why} for s, t, b, why in fired]
    return final, links


def _join(names: list[str]) -> str:
    last = ", and " if any(" and " in n for n in names) else " and "      # "Heart and circulation" is one name
    text = names[0] if len(names) == 1 else f"{', '.join(names[:-1])}{last}{names[-1]}"
    return text.lower()


def _summary(overall: str | None, systems: list[dict]) -> str:
    if overall is None:
        return "Your scalp photo gives a finding, with no risk score."
    if overall == "low":
        return "Nothing in these scans stands out."
    names = [s["name"] for s in systems if s["level"] == overall]
    text, one = _join(names), len(names) == 1 and names != ["Lungs"]
    if overall == "high":
        return (f"{text[0].upper()}{text[1:]} {'needs' if one else 'need'} attention. "
                "Please talk to a doctor about this soon.")
    return f"Nothing urgent, but {text} {'is' if one else 'are'} worth discussing at your next check-up."


def _recommend(system: dict, ask: str | None) -> dict:
    level = system["level"] or "finding"
    text = {"low": "Nothing stands out. Keep up your routine check-ups.",
            "moderate": f"Worth a check: {ask}, at your next visit.",
            "high": f"See a doctor soon: {ask}.",
            "finding": f"The photo looks most like {system['finding']}. A skin doctor can confirm it."}[level]
    return {"system": system["id"], "level": level, "text": text}


def fuse(scans: list[dict]) -> dict:
    """scans: [{"module", "result", "scan_id"}] in time order; the last one per module counts."""
    if not scans:
        raise ValueError("At least one scan is needed.")
    latest = {s["module"]: s for s in scans}

    raw, retinopathy = {}, None
    for sid, module, _, _ in SYSTEMS:
        if module in latest:
            p = risk_of(module, latest[module]["result"])
            if p is not None:
                raw[sid] = min(max(p, 0.0), 1.0)
    if "eye" in latest:
        retinopathy = probability(latest["eye"]["result"], "diabetic_retinopathy")
    final, links = _apply_links(raw, _link_inputs(raw, retinopathy))

    systems = []
    for sid, module, name, _ in SYSTEMS:
        scan = latest.get(module)
        systems.append({"id": sid, "name": name, "module": module, "checked": scan is not None,
                        "p_raw": raw.get(sid), "p_final": final.get(sid), "level": level_of(final.get(sid)),
                        "finding": scan["result"]["label"] if scan else None,
                        "scan_id": scan.get("scan_id") if scan else None})
        if scan and unsure(module, scan["result"]):
            systems[-1]["unsure"] = True

    checked = [s for s in systems if s["checked"]]
    levels = [s["level"] for s in checked if s["level"]]
    overall = min(levels, key=ORDER.get) if levels else None
    asks = {sid: ask for sid, _, _, ask in SYSTEMS}
    recommendations = sorted((_recommend(s, asks[s["id"]]) for s in checked), key=lambda r: ORDER[r["level"]])
    return {"overall": overall, "summary": _summary(overall, systems), "systems": systems, "links": links,
            "recommendations": recommendations}
