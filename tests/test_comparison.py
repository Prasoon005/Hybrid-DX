"""The model comparison, as the website reads it."""
import json
from pathlib import Path

import pytest

from backend import main

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture
def models(tmp_path, monkeypatch):
    monkeypatch.setattr(main.registry, "dir", tmp_path)
    return tmp_path


def test_empty_without_files(client, models):
    r = client.get("/api/comparison")
    assert r.status_code == 200 and r.json() == {"tabular": None, "image": None}


def test_serves_the_saved_files(client, models):
    (models / "comparison.tabular.json").write_text('{"heart": {"rows": []}}')
    assert client.get("/api/comparison").json() == {"tabular": {"heart": {"rows": []}}, "image": None}


@pytest.mark.parametrize("bad", ["{", "[]", ""])
def test_broken_file_counts_as_missing(client, models, bad):
    (models / "comparison.image.json").write_text(bad)
    assert client.get("/api/comparison").json() == {"tabular": None, "image": None}


def test_the_study_agrees_with_the_models_in_use():
    """Same split and same preparation, so the shared algorithms must score the same."""
    study = json.loads((ROOT / "models/comparison.tabular.json").read_text())
    for name in ("diabetes", "heart"):
        live = json.loads((ROOT / f"models/{name}.schema.json").read_text())["metrics"]
        rows = {r["model"]: r for r in study[name]["rows"]}
        assert len(rows) == 7 and study[name]["live"] == live["algorithm"]
        for algorithm, auc in live["cv_roc_auc"].items():
            assert rows[algorithm]["cv_auc_mean"] == pytest.approx(auc, abs=1e-3), (name, algorithm)
        assert rows[live["algorithm"]]["roc_auc"] == pytest.approx(live["test_roc_auc"], abs=1e-3)
        assert {"train": study[name]["train"], "test": study[name]["test"]} == live["rows"]
