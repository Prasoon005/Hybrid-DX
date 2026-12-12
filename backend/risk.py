"""Turn one module's result into a single 0..1 "something is wrong" score.

Design doc section 10, step 1. Hair has no score: all ten of its classes are
conditions, so there is no "healthy" probability to compare against.
"""

SKIN_CONCERN = ("Melanoma", "Basal cell carcinoma", "Actinic keratosis")


def _p(result: dict, label: str) -> float:
    for item in result.get("probabilities", []):
        if item["label"] == label:
            return float(item["probability"])
    return 0.0


def risk_of(module: str, result: dict) -> float | None:
    if module == "diabetes":
        return _p(result, "Diabetes")
    if module == "heart":
        return _p(result, "Heart disease")
    if module == "eye":
        return 1.0 - _p(result, "normal")
    if module == "brain":
        return 1.0 - _p(result, "notumor")
    if module == "skin":
        return sum(_p(result, c) for c in SKIN_CONCERN)
    if module == "xray":
        return _p(result, "Pneumonia")
    return None
