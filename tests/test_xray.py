"""The chest X-ray scan: listed, guarded against wrong pictures, and honest when
its model is missing. No model is loaded here."""
from pathlib import Path

import pytest
import torch

from backend import gate, risk
from backend.inference import NotReady, Registry, WrongImage

ROOT = Path(__file__).resolve().parent.parent


def registry(models):
    return Registry(models, ROOT / "modules.json")


def test_listed_but_not_ready_without_a_model(tmp_path):
    xray = {m["id"]: m for m in registry(tmp_path).modules()}["xray"]
    assert xray["type"] == "image" and xray["ready"] is False and xray["metrics"] is None
    with pytest.raises(NotReady):
        registry(tmp_path).predict_image("xray", b"")


def test_every_image_scan_has_its_own_picture_check():
    kinds = {m["id"] for m in registry(ROOT / "models").meta.values() if m["type"] == "image"}
    assert kinds | {"other"} == set(gate.DOMAINS) == set(gate.NAMES)
    assert not [p for p in gate.DOMAINS["other"] if "x-ray" in p]


def test_wrong_picture_message_names_an_xray():
    detail = WrongImage("skin", {"domain": "xray", "scores": {"xray": .9, "skin": .02}}).detail
    assert "a chest X-ray" in detail["message"] and detail["detected"] == "xray"


def test_a_network_the_site_cannot_run_is_refused(tmp_path):
    torch.save({"arch": "resnet50", "classes": ["Normal", "Pneumonia"], "state_dict": {}}, tmp_path / "xray.pt")
    with pytest.raises(NotReady):
        registry(tmp_path)._image_model("xray")


def test_the_trained_model_uses_the_labels_the_risk_score_reads():
    file = ROOT / "models" / "xray.pt"
    if not file.exists():
        pytest.skip("xray.pt is not here")
    classes = torch.load(file, map_location="cpu", weights_only=True)["classes"]
    assert set(risk.REQUIRED["xray"]) <= set(classes) == {"Normal", "Pneumonia"}
