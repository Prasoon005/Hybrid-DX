"""The fusion engine: several scan results in, one health picture out."""
import copy
import itertools
import json
import math
import shutil
import subprocess
from pathlib import Path

import pytest

from backend import fusion
from backend.fusion import fuse

ROOT = Path(__file__).resolve().parent.parent


def result(module, p, retin=0.0):
    """A minimal model result whose risk_of() equals p."""
    labels = {"diabetes": ("No diabetes", "Diabetes"), "heart": ("No heart disease", "Heart disease"),
              "xray": ("Normal", "Pneumonia"), "brain": ("notumor", "glioma")}
    if module in labels:
        neg, pos = labels[module]
        probs = [(neg, 1 - p), (pos, p)]
    elif module == "eye":
        probs = [("normal", 1 - p), ("diabetic_retinopathy", retin), ("glaucoma", p - retin), ("cataract", 0.0)]
    elif module == "skin":
        probs = [("Melanoma", p), ("Basal cell carcinoma", 0.0), ("Actinic keratosis", 0.0),
                 ("Vascular lesion", 1 - p)]
    else:
        probs = [("Psoriasis", 1.0)]
    probs.sort(key=lambda t: -t[1])
    return {"label": probs[0][0], "probabilities": [{"label": l, "probability": v} for l, v in probs]}


def scan(module, p=0.0, retin=0.0, scan_id=None):
    return {"module": module, "result": result(module, p, retin), "scan_id": scan_id}


def by_id(out):
    return {s["id"]: s for s in out["systems"]}


def near(x):
    return pytest.approx(x, abs=1e-4)


def test_single_module_has_no_links():
    out = fuse([scan("heart", .40)])
    systems = by_id(out)
    heart = systems.pop("cardiovascular")
    assert heart["checked"] and heart["level"] == "moderate"
    assert heart["p_raw"] == heart["p_final"] == pytest.approx(.40)
    assert out["links"] == []
    assert len(systems) == 6
    assert all(not s["checked"] and s["level"] is None and s["p_final"] is None for s in systems.values())


def test_systems_keep_a_fixed_order():
    ids = [s["id"] for s in fuse([scan("skin", .1)])["systems"]]
    assert ids == ["metabolic", "cardiovascular", "vision", "neurological", "skin", "respiratory", "scalp"]


def test_diabetes_raises_retinopathy_share_only():
    out = fuse([scan("diabetes", .68), scan("eye", .55, retin=.41)])
    vision = by_id(out)["vision"]
    assert vision["p_raw"] == near(.55)
    assert vision["p_final"] == near(.6210)
    assert vision["level"] == "high"
    link = next(l for l in out["links"] if l["target"] == "vision")
    assert (link["source"], link["beta"], link["p_source"]) == ("metabolic", 0.8, near(.68))
    assert (link["before"], link["after"]) == (near(.41), near(.4810))
    assert "eye" in link["reason"]


def test_diabetes_raises_heart():
    out = fuse([scan("diabetes", .68), scan("heart", .40)])
    assert by_id(out)["cardiovascular"]["p_final"] == near(.4528)


def test_retinopathy_raises_metabolic():
    out = fuse([scan("diabetes", .50), scan("eye", .90, retin=.80)])
    assert by_id(out)["metabolic"]["p_final"] == near(.5744)
    assert [l["source"] for l in out["links"]] == ["vision"]


def test_heart_raises_metabolic():
    out = fuse([scan("heart", .80), scan("diabetes", .50)])
    assert by_id(out)["metabolic"]["p_final"] == near(.5449)


def test_two_links_to_one_target_add_up_from_raw_values():
    scans = [scan("diabetes", .55), scan("eye", .90, retin=.80), scan("heart", .80)]
    want = 1 / (1 + math.exp(-(math.log(.55 / .45) + .5 * .6 + .3 * .6)))
    outs = [fuse(list(order)) for order in itertools.permutations(scans)]
    assert by_id(outs[0])["metabolic"]["p_final"] == near(want)
    assert all(o == outs[0] for o in outs)


def test_low_source_never_lowers_a_warning():
    out = fuse([scan("diabetes", .05), scan("eye", .62, retin=.60), scan("heart", .62)])
    s = by_id(out)
    for system in ("vision", "cardiovascular"):
        assert s[system]["p_final"] == s[system]["p_raw"]
        assert s[system]["level"] == "high"
    # the warnings themselves may still raise the diabetes side
    assert {l["target"] for l in out["links"]} == {"metabolic"}
    assert s["metabolic"]["p_final"] > s["metabolic"]["p_raw"]


@pytest.mark.parametrize("p", [0.0, 1.0])
def test_extreme_values_stay_in_range(p):
    out = fuse([scan("diabetes", p), scan("heart", p), scan("eye", p, retin=p)])
    for s in out["systems"]:
        if s["checked"]:
            assert math.isfinite(s["p_final"]) and 0 <= s["p_final"] <= 1
            assert s["p_final"] >= s["p_raw"]


def test_latest_scan_of_a_module_wins():
    out = fuse([scan("heart", .80, scan_id=1), scan("heart", .20, scan_id=2)])
    heart = by_id(out)["cardiovascular"]
    assert heart["p_raw"] == pytest.approx(.20)
    assert heart["scan_id"] == 2


def test_hair_is_a_finding_without_score():
    out = fuse([scan("hair")])
    scalp = by_id(out)["scalp"]
    assert scalp["checked"] and scalp["finding"] == "Psoriasis"
    assert scalp["p_raw"] is None and scalp["level"] is None
    assert out["overall"] is None
    assert "no risk score" in out["summary"].lower()
    assert out["recommendations"][0]["level"] == "finding"
    assert "Psoriasis" in out["recommendations"][0]["text"]


def test_overall_is_highest_level():
    out = fuse([scan("skin", .10), scan("heart", .70), scan("hair")])
    assert out["overall"] == "high"
    assert [r["system"] for r in out["recommendations"]] == ["cardiovascular", "skin", "scalp"]


@pytest.mark.parametrize("scans, want", [
    ([("heart", .70)], "Heart and circulation needs attention. Please talk to a doctor about this soon."),
    ([("diabetes", .90), ("skin", .80)],
     "Blood sugar and skin need attention. Please talk to a doctor about this soon."),
    ([("skin", .40)], "Nothing urgent, but skin is worth discussing at your next check-up."),
    ([("xray", .40)], "Nothing urgent, but lungs are worth discussing at your next check-up."),
    ([("xray", .90)], "Lungs need attention. Please talk to a doctor about this soon."),
    ([("brain", .01)], "Nothing in these scans stands out."),
])
def test_summary_sentence(scans, want):
    assert fuse([scan(m, p) for m, p in scans])["summary"] == want


def test_empty_list_rejected():
    with pytest.raises(ValueError):
        fuse([])


def test_input_not_mutated():
    scans = [scan("diabetes", .68), scan("eye", .55, retin=.41)]
    before = copy.deepcopy(scans)
    fuse(scans)
    assert scans == before


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_home_page_demo_uses_the_real_link_rule():
    """The slider on the home page must show what fuse() would really answer."""
    values = [0, 0.2, 0.5, 0.51, 0.68, 0.9, 1]
    js = ("import { linkedEye } from %s; console.log(JSON.stringify(%s.map((d) => linkedEye(0.41, d))));"
          % (json.dumps((ROOT / "frontend/js/lib/link.js").as_uri()), json.dumps(values)))
    run = subprocess.run(["node", "--input-type=module", "-e", js], text=True, capture_output=True, timeout=30)
    assert run.returncode == 0, run.stderr
    want = []
    for d in values:
        raw = {"metabolic": d, "vision": 0.41}
        want.append(fusion._apply_links(raw, raw)[0]["vision"])
    assert json.loads(run.stdout) == pytest.approx(want)


def test_summary_reads_clearly_when_a_name_contains_and():
    both = [{"module": m, "result": {"label": l, "probabilities": [{"label": l, "probability": 0.9}]}}
            for m, l in (("diabetes", "Diabetes"), ("heart", "Heart disease"))]
    assert fuse(both)["summary"].startswith("Blood sugar, and heart and circulation need attention.")


def test_a_close_call_is_marked_but_keeps_its_risk():
    systems = by_id(fuse([scan("xray", .58), scan("brain", .95), scan("diabetes", .55)]))
    assert systems["respiratory"]["unsure"] is True and near(.58) == systems["respiratory"]["p_final"]
    assert "unsure" not in systems["neurological"] and "unsure" not in systems["metabolic"]
