"""Rules behind the training scripts: how images are split, and that the
notebooks match what the site expects. No model is trained here."""
import json
from pathlib import Path

import pytest

from training.splits import drop_duplicates, grouped_split, patient_id

ROOT = Path(__file__).resolve().parent.parent


def test_patient_id_reads_both_naming_styles():
    assert patient_id("person1000_virus_1681.jpeg") == patient_id("person1000_bacteria_2931.jpeg") == "person1000"
    assert patient_id("IM-0115-0001.jpeg") == "IM-0115"
    assert patient_id("NORMAL2-IM-0329-0001.jpeg") == "NORMAL2-IM-0329"
    assert patient_id("scan7.png") == "scan7.png"


def test_a_prefix_added_for_a_name_clash_does_not_hide_the_patient():
    assert patient_id("train__person1_virus_6.jpeg") == patient_id("person1_bacteria_1.jpeg") == "person1"


def test_no_patient_is_in_two_parts():
    groups = [f"p{i // 4}" for i in range(400)]
    targets = [(i // 4) % 2 for i in range(400)]
    parts = grouped_split(targets, groups)
    people = [{groups[i] for i in part} for part in parts]
    assert not (people[0] & people[1] or people[0] & people[2] or people[1] & people[2])
    assert sorted(i for part in parts for i in part) == list(range(400))
    assert 0.75 <= len(parts[0]) / 400 <= 0.85


def test_every_part_keeps_the_class_balance():
    groups = [f"p{i // 3}" for i in range(1200)]
    targets = [int((i // 3) % 4 != 0) for i in range(1200)]        # three to one, as in the real data
    for part in grouped_split(targets, groups):
        assert 0.65 <= sum(targets[i] for i in part) / len(part) <= 0.85


def test_the_split_is_the_same_every_time():
    groups, targets = [f"p{i // 2}" for i in range(200)], [(i // 2) % 2 for i in range(200)]
    first, second = grouped_split(targets, groups), grouped_split(targets, groups)
    assert all(list(a) == list(b) for a, b in zip(first, second))


def test_identical_files_are_kept_once(tmp_path):
    files = [tmp_path / n for n in ("a.jpg", "copy of a.jpg", "b.jpg")]
    for f, data in zip(files, (b"one", b"one", b"two")):
        f.write_bytes(data)
    assert drop_duplicates(files) == [0, 2]


@pytest.mark.parametrize("name, words", [
    ("xray", ['"Normal"', '"Pneumonia"', "--by-patient", "--name xray"]),
    ("compare_cnn", ["efficientnet_b0", "resnet50", "mobilenet_v3_large", "--dedupe", "comparison.image.json"]),
])
def test_notebooks_are_valid_and_match_the_site(name, words):
    nb = json.loads((ROOT / "training" / "kaggle" / f"{name}.ipynb").read_text(encoding="utf-8"))
    assert nb["nbformat"] == 4
    code = ["".join(c["source"]) for c in nb["cells"] if c["cell_type"] == "code"]
    for cell in code:
        compile("\n".join(line for line in cell.split("\n") if not line.lstrip().startswith(("!", "%"))), name, "exec")
    assert all(not c.get("outputs") for c in nb["cells"])
    for word in words:
        assert word in "\n".join(code)


# ---------- the comparison of seven algorithms ----------
def made_up_table(n=200):
    import numpy as np
    import pandas as pd
    rng = np.random.default_rng(0)
    x, sex = rng.normal(size=n), rng.choice(["F", "M"], size=n)
    return pd.DataFrame({"Reading": x, "Other": rng.normal(size=n), "Sex": sex,
                         "Target": (x + (sex == "M") * .5 + rng.normal(size=n) > 0).astype(int)})


def test_compare_ranks_seven_models():
    pytest.importorskip("xgboost")
    from training.compare_tabular import compare
    rows, curves = compare(made_up_table(), "Target")
    assert {r["model"] for r in rows} == {"Logistic regression", "KNN", "SVM", "Decision tree", "Random forest",
                                         "Gradient boosting", "XGBoost"} == set(curves)
    assert [r["cv_auc_mean"] for r in rows] == sorted((r["cv_auc_mean"] for r in rows), reverse=True)
    for r in rows:
        assert all(0 <= v <= 1 for k, v in r.items() if k != "model"), r
        assert r["roc_auc_low"] <= r["roc_auc"] <= r["roc_auc_high"]
    assert compare(made_up_table(), "Target")[0] == rows          # the same answer every time
