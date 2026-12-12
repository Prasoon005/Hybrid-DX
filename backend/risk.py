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
