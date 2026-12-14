"""Turn one module's result into a single 0..1 "something is wrong" score.

Design doc section 10, step 1. Hair has no score: all ten of its classes are
conditions, so there is no "healthy" probability to compare against.
"""

SKIN_CONCERN = ("Melanoma", "Basal cell carcinoma", "Actinic keratosis")

# Labels that must be present for a score to mean anything. Without "normal",
# for example, an eye result would read as 100% risk.
REQUIRED = {
    "diabetes": ("Diabetes",),
    "heart": ("Heart disease",),
    "eye": ("normal", "diabetic_retinopathy"),
    "brain": ("notumor",),
    "skin": SKIN_CONCERN,
    "xray": ("Pneumonia",),
    "hair": (),
}


SURE_FROM = 0.70         # an image answer below this is too close to call
READINGS = ("diabetes", "heart")


def unsure(module: str, result: dict) -> bool:
    """Is this image answer too weak to stand on its own? Either the model gives it
    less than 70%, or small changes to the picture flip it two times in five.
    Risks from readings already say how likely they are, so they are never unsure."""
    if module in READINGS:
        return False
    tries = result.get("stability") or {}
    top = max((p["probability"] for p in result.get("probabilities", [])), default=1.0)
    return bool(result.get("unsure")) or top < SURE_FROM or tries.get("agree", 0) < tries.get("total", 0) - 1


def level_of(p: float | None) -> str | None:
    if p is None:
        return None
    return "high" if p > 0.6 else "moderate" if p >= 0.3 else "low"


def probability(result: dict, label: str) -> float:
    for item in result.get("probabilities", []):
        if item["label"] == label:
            return float(item["probability"])
    return 0.0


def risk_of(module: str, result: dict) -> float | None:
    if module == "diabetes":
        return probability(result, "Diabetes")
    if module == "heart":
        return probability(result, "Heart disease")
    if module == "eye":
        return 1.0 - probability(result, "normal")
    if module == "brain":
        return 1.0 - probability(result, "notumor")
    if module == "skin":
        return sum(probability(result, c) for c in SKIN_CONCERN)
    if module == "xray":
        return probability(result, "Pneumonia")
    return None
