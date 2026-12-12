import pytest

from backend.risk import risk_of


def res(**probs):
    return {"probabilities": [{"label": k.replace("_", " "), "probability": v} for k, v in probs.items()]}


def test_diabetes():
    assert risk_of("diabetes", res(Diabetes=0.68, No_diabetes=0.32)) == pytest.approx(0.68)


def test_heart():
    assert risk_of("heart", res(No_heart_disease=0.78, Heart_disease=0.22)) == pytest.approx(0.22)


def test_eye_is_one_minus_normal():
    r = {"probabilities": [{"label": "normal", "probability": 0.3},
                           {"label": "diabetic_retinopathy", "probability": 0.5},
                           {"label": "cataract", "probability": 0.2}]}
    assert risk_of("eye", r) == pytest.approx(0.7)


def test_brain_is_one_minus_notumor():
    r = {"probabilities": [{"label": "notumor", "probability": 0.9}, {"label": "glioma", "probability": 0.1}]}
    assert risk_of("brain", r) == pytest.approx(0.1)


def test_skin_sums_malignant_classes():
    r = res(Melanoma=0.2, Basal_cell_carcinoma=0.1, Actinic_keratosis=0.05)
    r["probabilities"].append({"label": "Melanocytic nevus (mole)", "probability": 0.65})
    assert risk_of("skin", r) == pytest.approx(0.35)


def test_xray():
    assert risk_of("xray", res(Pneumonia=0.8, Normal=0.2)) == pytest.approx(0.8)


def test_hair_has_no_score():
    assert risk_of("hair", res(Psoriasis=0.9)) is None


def test_unknown_module_has_no_score():
    assert risk_of("teeth", res(Cavity=0.9)) is None
