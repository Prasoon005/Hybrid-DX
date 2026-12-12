"""Symptom checker: which scans to suggest, and why."""
import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest

from backend.routing import SYMPTOM_IDS, catalogue, rank

ALL = {"diabetes", "heart", "eye", "brain", "skin", "hair", "xray"}
ROOT = Path(__file__).resolve().parent.parent


def modules(out):
    return [s["module"] for s in out["suggested"]]


def test_catalogue_is_valid():
    items = catalogue()
    assert len(items) == len({s["id"] for s in items}) == len(SYMPTOM_IDS) == 28
    for s in items:
        assert s["area"] in {"general", "eyes", "head", "chest", "skin", "scalp"}
        assert s["weights"] and set(s["weights"]) <= ALL
        assert all(w in (1, 2, 3) for w in s["weights"].values())
        assert s["text"].isascii()
    assert {s["id"] for s in items if s["urgent"]} == {"side_vision", "morning_headache", "seizure", "chest_pain"}


def test_every_symptom_leads_somewhere():
    for s in catalogue():
        assert modules(rank([s["id"]], ALL)), s["id"]


def test_ranking_gives_reasons():
    out = rank(["thirsty", "blurred"], ALL)
    assert modules(out) == ["diabetes", "eye"]
    assert out["suggested"][0]["because"] == ["Always thirsty", "Blurred vision"]
    assert out["suggested"][0]["score"] == pytest.approx(5 / 6)
    assert out["urgent"] == []


def test_reasons_are_heaviest_first():
    out = rank(["high_bp", "chest_pain"], ALL)
    assert out["suggested"][0]["because"] == ["Chest pain or tightness", "High blood pressure or cholesterol"]


def test_unrelated_symptoms_do_not_hide_a_match():
    assert "skin" in modules(rank(["mole", "thirsty", "urinating", "tired", "chest_pain"], ALL))


def test_weak_hint_alone_is_not_suggested():
    assert modules(rank(["tired"], ALL)) == ["diabetes"]


def test_age_nudges_only_matching_modules():
    assert modules(rank(["tired"], ALL, age=50)) == ["diabetes", "heart"]
    assert modules(rank(["tired"], ALL, age=45)) == ["diabetes"]
    assert modules(rank(["mole"], ALL, age=50)) == ["skin"]


def test_models_not_ready_are_left_out():
    assert rank(["cough"], ALL - {"xray"})["suggested"] == []


def test_urgent_is_reported():
    assert rank(["chest_pain"], ALL)["urgent"] == ["Chest pain or tightness"]


def test_unknown_and_repeated_symptoms_change_nothing():
    assert rank(["thirsty", "thirsty", "nope"], ALL) == rank(["thirsty"], ALL)


def test_nothing_picked():
    assert rank([], ALL) == {"suggested": [], "urgent": []}


def test_symptoms_endpoint(client):
    r = client.get("/api/symptoms")
    assert r.status_code == 200 and r.json() == catalogue()


def test_route_endpoint_uses_ready_models(client):
    r = client.post("/api/route", json={"symptoms": ["thirsty", "cough"]})
    assert r.status_code == 200
    ready = {m["id"] for m in client.get("/api/modules").json() if m["ready"]}
    assert r.json() == rank(["thirsty", "cough"], ready)
    assert modules(r.json())[0] == "diabetes"


@pytest.mark.parametrize("body", [
    {"symptoms": ["nope"]}, {"symptoms": ["thirsty"] * 41}, {"symptoms": "thirsty"},
    {"symptoms": ["thirsty"], "age": -1}, {"symptoms": ["thirsty"], "age": 121}, {}])
def test_route_endpoint_rejects_bad_input(client, body):
    assert client.post("/api/route", json=body).status_code == 422


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_js_ranking_matches_python():
    """The screen ranks in the browser; both must always agree."""
    rnd = random.Random(7)
    ids = sorted(SYMPTOM_IDS)
    cases = [{"ids": rnd.sample(ids, rnd.randint(0, 8)), "age": rnd.choice([None, 30, 60]),
              "ready": sorted(ALL if rnd.random() < .5 else ALL - {"xray"})} for _ in range(200)]
    js = ("import { rank } from %s;"
          "let s = ''; for await (const c of process.stdin) s += c;"
          "const { catalogue, cases } = JSON.parse(s);"
          "console.log(JSON.stringify(cases.map((c) => rank(catalogue, c.ids, new Set(c.ready), c.age))));"
          % json.dumps((ROOT / "frontend/js/lib/rank.js").as_uri()))
    run = subprocess.run(["node", "--input-type=module", "-e", js], text=True, capture_output=True, timeout=30,
                         input=json.dumps({"catalogue": catalogue(), "cases": cases}))
    assert run.returncode == 0, run.stderr
    for case, got in zip(cases, json.loads(run.stdout), strict=True):
        want = rank(case["ids"], set(case["ready"]), case["age"])
        assert [(s["module"], s["because"]) for s in got["suggested"]] == \
               [(s["module"], s["because"]) for s in want["suggested"]], case
        assert [s["score"] for s in got["suggested"]] == pytest.approx([s["score"] for s in want["suggested"]])
        assert got["urgent"] == want["urgent"]
