"""The browser repeats a few server rules so pages can react at once. These tests
run the real browser code in node and hold it to the server's answer."""
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from backend import fusion
from backend.routing import catalogue

ROOT = Path(__file__).resolve().parents[1]
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
SYSTEM = {"diabetes": "metabolic", "eye": "vision", "heart": "cardiovascular"}


def run_js(module: str, body: str):
    url = json.dumps((ROOT / "frontend/js" / module).as_uri())
    run = subprocess.run(["node", "--input-type=module", "-e", f"import * as m from {url}; {body}"],
                         text=True, encoding="utf-8", capture_output=True, timeout=30)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_next_scan_suggestions_match_the_fusion_links():
    shown = run_js("content.js", "console.log(JSON.stringify(m.NEXT))")
    pairs = {(SYSTEM[a], SYSTEM[b]) for a, links in shown.items() for b, _ in links}
    assert pairs == {(s, t) for s, t, _, _ in fusion.LINKS}


def find(*queries):
    data = {"symptoms": catalogue(), "ready": ["skin", "eye", "brain", "hair", "diabetes", "heart"]}
    return run_js("lib/search.js", "const d = %s; d.ready = new Set(d.ready); console.log(JSON.stringify(%s.map((q) => m.search(q, d))))"
                  % (json.dumps(data), json.dumps(queries)))


def test_finder_understands_plain_words():
    itchy, thirsty, mole, glaucoma = find("itchy scalp", "I am always thirsty", "mole", "glaucoma")
    assert itchy["hits"][0][0] == "hair"
    assert thirsty["hits"][0][0] == "diabetes"
    assert mole["hits"][0][0] == "skin"
    assert glaucoma["hits"][0][0] == "eye"


def test_finder_warns_about_urgent_symptoms_and_hides_unready_scans():
    chest, cough, nothing, blank = find("chest pain", "cough", "qwerty", "  ")
    assert chest["urgent"] == ["Chest pain or tightness"] and chest["hits"][0][0] == "heart"
    assert "xray" not in [h[0] for h in cough["hits"]]
    assert nothing == blank == {"hits": [], "urgent": []}


# ---------- the two themes ----------
def themes():
    css = (ROOT / "frontend/css/tokens.css").read_text(encoding="utf-8")
    blocks = [dict(re.findall(r"--([\w-]+):(#[0-9a-f]{6})", b)) for b in re.findall(r":root[^{]*\{(.*?)\n\}", css, re.S)[:2]]
    return {"light": blocks[0], "dark": blocks[1]}


def contrast(a, b):
    def light(h):
        parts = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        r, g, b = [p / 12.92 if p <= .04045 else ((p + .055) / 1.055) ** 2.4 for p in parts]
        return .2126 * r + .7152 * g + .0722 * b
    hi, lo = sorted((light(a), light(b)), reverse=True)
    return (hi + .05) / (lo + .05)


READABLE = [(t, b) for t in ("ink", "soft-ink", "muted", "accent") for b in ("bg", "surface", "sunk", "raised")] + [
    ("on-accent", "accent"), ("on-accent", "accent-deep"), ("accent-deep", "accent-soft"), ("ink", "accent-soft"),
    ("amber", "amber-soft"), ("red", "red-soft"), ("ok", "ok-soft"), ("amber", "surface"), ("red", "surface"), ("ok", "surface")]


@pytest.mark.parametrize("name", ["light", "dark"])
def test_text_is_readable_in_both_themes(name):
    c = themes()[name]
    weak = {f"{t} on {b}": round(contrast(c[t], c[b]), 2) for t, b in READABLE if contrast(c[t], c[b]) < 4.5}
    assert not weak


def test_dark_theme_redefines_every_light_colour():
    both = themes()
    assert set(both["light"]) == set(both["dark"])


# ---------- the check kept in the browser ----------
STORE = """
const mem = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); }, removeItem: (k) => { delete d[k]; } }; };
for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: mem(), configurable: true });
const { session } = await import(%s);
const A = { id: 1, name: 'A' }, B = { id: 2, name: 'B' };
const full = { symptoms: ['thirsty'], areas: ['eyes'], sessionId: 7, modules: ['eye'], results: { eye: { label: 'normal' } } };
const raw = () => sessionStorage.getItem('hdx-check');
const out = [];
%s
console.log(JSON.stringify(out));
"""


def check_store(body):
    return run_js("lib/check-store.js", STORE % (json.dumps((ROOT / "frontend/js/api.js").as_uri()), body))


def test_check_is_kept_and_updated_in_parts():
    first, then, gone = check_store("""
        m.saveCheck({ symptoms: ['thirsty'] }); out.push(m.getCheck());
        m.saveCheck({ areas: ['eyes'] }); out.push(m.getCheck());
        m.clearCheck(); out.push(m.getCheck());""")
    assert first == {"symptoms": ["thirsty"], "areas": [], "sessionId": None, "modules": [], "results": {}}
    assert (then["symptoms"], then["areas"]) == (["thirsty"], ["eyes"])
    assert gone is None


def test_signing_in_keeps_the_symptoms_but_not_guest_results():
    kept = check_store("m.saveCheck(full); session.signIn('t', A); out.push(m.getCheck());")[0]
    assert (kept["symptoms"], kept["areas"]) == (["thirsty"], ["eyes"])
    assert (kept["sessionId"], kept["modules"], kept["results"]) == (None, [], {})


def test_signing_out_erases_the_check():
    assert check_store("session.signIn('t', A); m.saveCheck(full); session.signOut(); out.push(m.getCheck(), raw());") == [None, None]


def test_another_account_never_sees_the_check():
    assert check_store("session.signIn('t', A); m.saveCheck(full); session.signIn('u', B); out.push(m.getCheck(), raw());") == [None, None]


def test_account_changed_in_another_tab_hides_the_check():
    # The other tab changes who is signed in without this tab hearing about it.
    assert check_store("session.signIn('t', A); m.saveCheck(full); session.user = B; out.push(m.getCheck(), raw());") == [None, None]


def test_confirming_the_same_account_keeps_the_check():
    kept = check_store("session.signIn('t', A); m.saveCheck(full); session.signIn('t', { ...A }); out.push(m.getCheck());")[0]
    assert kept["sessionId"] == 7 and kept["results"] == {"eye": {"label": "normal"}}


@pytest.mark.parametrize("stored", ["{broken", "null", "[]", "5", '{"symptoms":"x","areas":null,"results":[]}'])
def test_damaged_storage_is_not_fatal(stored):
    got = check_store("sessionStorage.setItem('hdx-check', %s); out.push(m.getCheck());" % json.dumps(stored))[0]
    assert got is None or (got["symptoms"] == [] and got["areas"] == [] and got["results"] == {})


# ---------- results inside a check ----------
def test_headline_says_the_result_in_a_few_words():
    def tab_result(label, p):
        return {"label": label, "probabilities": [{"label": "Diabetes", "probability": p}, {"label": "No diabetes", "probability": 1 - p}]}
    cases = [["diabetes", tab_result("No diabetes", .45)], ["diabetes", tab_result("Diabetes", .61)], ["diabetes", tab_result("No diabetes", .1)],
             ["hair", {"label": "Psoriasis", "probabilities": [{"label": "Psoriasis", "probability": .9}]}],
             ["eye", {"label": "normal", "probabilities": [{"label": "normal", "probability": .9}]}]]
    got = run_js("content.js", "console.log(JSON.stringify(%s.map(([id, r]) => m.headline(id, r))))" % json.dumps(cases))
    assert got == ["Moderate risk, 45%", "High risk, 61%", "Low risk, 10%", "Most likely: Psoriasis", "Most likely: Normal"]


def test_result_is_stored_whole_and_joins_the_list():
    eye = {"label": "normal", "cam": [[1]], "scan_id": 4,
           "probabilities": [{"label": k, "probability": p} for k, p in
                             [("normal", .7), ("glaucoma", .1), ("cataract", .1), ("diabetic_retinopathy", .1)]]}
    kept = check_store("m.saveCheck({ symptoms: ['thirsty'], modules: ['diabetes'] }); m.addResult('eye', %s); out.push(m.getCheck());"
                       % json.dumps(eye))[0]
    assert kept["modules"] == ["diabetes", "eye"]
    assert kept["results"]["eye"] == {"module": "eye", "label": "normal", "probabilities": eye["probabilities"],
                                      "headline": "Most likely: Normal", "scan_id": 4}


def test_result_without_a_check_is_not_stored():
    assert check_store("m.addResult('eye', { label: 'normal', probabilities: [{ label: 'normal', probability: 1 }] }); out.push(m.getCheck());") == [None]


# ---------- the combined report ----------
def scan(module, label, **p):
    return {"module": module, "result": {"label": label, "probabilities": [{"label": k, "probability": v} for k, v in p.items()]}}


SUGAR = scan("diabetes", "Diabetes", **{"Diabetes": .89, "No diabetes": .11})
EYE = scan("eye", "normal", normal=.59, diabetic_retinopathy=.3, glaucoma=.06, cataract=.05)
SCALP = scan("hair", "Psoriasis", Psoriasis=.9)


def report_js(fused, expression):
    return run_js("lib/report.js", "const f = %s; console.log(JSON.stringify(%s))" % (json.dumps(fused), expression))


def test_report_lists_the_most_serious_result_first_and_what_was_not_checked():
    shown = report_js(fusion.fuse([SCALP, EYE, SUGAR]), "m.sections(f)")
    assert [s["id"] for s in shown["checked"]] == ["metabolic", "vision", "scalp"]
    assert [s["id"] for s in shown["missing"]] == ["cardiovascular", "neurological", "skin", "respiratory"]


def test_report_shows_a_raised_risk_only_when_the_number_changes():
    raised = fusion.fuse([SUGAR, EYE])
    assert report_js(raised, "f.systems.map(m.change).filter(Boolean)") == [{"from": "41%", "to": "55%"}]
    assert report_js(fusion.fuse([EYE]), "f.systems.map(m.change).filter(Boolean)") == []


def test_report_names_the_part_of_the_eye_result_a_link_changed():
    """A link moves only the retinopathy share, so it must not be shown as the whole eye risk."""
    (link,) = report_js(fusion.fuse([SUGAR, EYE]), "f.links.map(m.describe)")
    assert link == {"source": "Blood sugar", "sourceRisk": "89%", "target": "Signs of diabetic retinopathy", "from": "30%", "to": "44%"}


def test_report_title_for_every_overall_level():
    titles = run_js("lib/report.js", "console.log(JSON.stringify(['high', 'moderate', 'low', null].map(m.title)))")
    assert titles == ["See a doctor soon", "Worth a check-up", "Nothing stands out", "Your report"]


def test_report_read_aloud_says_the_numbers_and_the_warning():
    said = report_js(fusion.fuse([SUGAR, EYE, SCALP]), "m.spoken(f)")
    for part in ("Blood sugar: high, 89 percent.", "Vision: moderate, 55 percent, raised from 41.", "Scalp: most like Psoriasis.", "not a diagnosis"):
        assert part in said


def test_guest_and_saved_results_combine_to_the_same_report(client):
    """The browser sends back what it stored; nothing may change on the way."""
    stored = {s["module"]: {"module": s["module"], "headline": "x", "scan_id": None, **s["result"]} for s in (SUGAR, EYE, SCALP)}
    body = run_js("lib/report.js", "console.log(JSON.stringify(m.fuseBody(%s)))" % json.dumps(stored))
    r = client.post("/api/fuse", json=body)
    assert r.status_code == 200, r.text
    assert r.json() == fusion.fuse([SUGAR, EYE, SCALP])


def test_report_does_not_call_an_unchanged_number_raised():
    """99% can only go up by a fraction, which would read as "from 99% to 99%"."""
    heart = scan("heart", "Heart disease", **{"Heart disease": .99, "No heart disease": .01})
    links = report_js(fusion.fuse([SUGAR, heart]), "f.links.map(m.sentence)")
    assert links[0] == ["Blood sugar", " at 89% also points to ", "heart and circulation", ", which was already at 99%."]
    assert links[1] == ["Heart and circulation", " at 99% raised ", "blood sugar", " from 89% to 92%."]


# ---------- one person's answer never reaches the next ----------
def test_an_answer_that_arrives_after_sign_out_is_dropped():
    out = run_js("api.js", """
      let finish; globalThis.fetch = () => new Promise((r) => { finish = r; });
      const ok = () => finish({ ok: true, status: 200, json: async () => ({ label: 'private' }) });
      const ask = async (during) => { const p = m.api('/api/predict/image/skin').then((v) => v, (e) => e.status); during(); ok(); return p; };
      m.session.signIn('a', { id: 1 });
      const same = await ask(() => {}), out = await ask(() => m.session.signOut());
      m.session.signIn('a', { id: 1 });
      const swapped = await ask(() => m.session.signIn('b', { id: 2 }));
      console.log(JSON.stringify([same, out, swapped]));""")
    assert out == [{"label": "private"}, 401, 401]


def test_a_broken_link_is_read_without_an_error():
    out = run_js("lib/path.js", "console.log(JSON.stringify(['%E0%A4', 'caf%C3%A9', '7'].map(m.decode)))")
    assert out == ["%E0%A4", "café", "7"]


def test_a_wrong_picture_only_leads_to_a_scan_that_can_run():
    out = run_js("content.js", """
      const ready = new Set(['skin', 'brain']);
      console.log(JSON.stringify([m.rightScan('brain', ready), m.rightScan('xray', ready), m.rightScan('other', ready)]));""")
    assert out == ["brain", None, None]


# ---------- a picture the model is not sure about ----------
def test_unsure_results_say_so_and_why():
    out = run_js("content.js", """
      const r = (confidence, agree, unsure) => ({ label: 'Pneumonia', confidence, unsure, stability: { agree, total: 5 }, probabilities: [] });
      console.log(JSON.stringify([m.headline('xray', r(.58, 4, true)), m.headline('xray', r(.95, 5, false)),
        m.whyUnsure(r(.58, 4, true)), m.whyUnsure(r(.95, 2, true)), m.whyUnsure(r(.95, 5, false)), m.whyUnsure(r(.95, 5))]));""")
    assert out == ["Not sure, closest match: Pneumonia", "Most likely: Pneumonia",
                   "It is only 58% confident.", "Its answer changed when the picture was altered slightly.", None, None]


def test_unsure_mark_reaches_the_combined_report():
    body = run_js("lib/report.js", """console.log(JSON.stringify(m.fuseBody({
      xray: { module: 'xray', label: 'Normal', probabilities: [], unsure: true }, skin: { module: 'skin', label: 'Melanoma', probabilities: [] } })))""")
    assert [s.get("unsure") for s in body["scans"]] == [True, None]
    said = run_js("lib/report.js", "console.log(JSON.stringify([m.match({ finding: 'Normal', unsure: true }), m.match({ finding: 'Normal' })]))")
    assert said == ["Not sure, closest match: Normal", "Most likely: Normal"]


# ---------- my history ----------
def past(*scans):
    """(module, date, risk) or (module, date, risk, extra) as /api/history sends them."""
    return [{"id": i, "module": m, "created_at": f"{d}T10:30:00+00:00", "risk": r, "label": "Psoriasis",
             "confidence": .9, "unsure": False, "notes": [], **(x[0] if x else {})}
            for i, (m, d, r, *x) in enumerate(scans, 1)]


def history_js(expression, *data):
    """Dates are read as in India, wherever the tests run."""
    args = ", ".join(json.dumps(d) for d in data)
    return run_js("lib/history.js", f"const f = {expression}; console.log(JSON.stringify(f({args}) ?? null))")


RAHUL = past(("heart", "2026-12-02", .22), ("diabetes", "2026-12-02", .68), ("hair", "2026-11-20", None),
             ("diabetes", "2026-11-08", .60), ("diabetes", "2026-10-03", .52))


def test_trend_has_only_scored_scans_oldest_first():
    assert [p["risk"] for p in history_js("(s) => m.trend(s, 'diabetes')", RAHUL)] == [.52, .60, .68]
    assert history_js("(s) => m.trend(s, 'hair')", RAHUL) == []
    assert history_js("(s) => m.trends(s).map((t) => [t.module, t.points.length])", RAHUL) == [["diabetes", 3], ["heart", 1]]


def test_last_change_is_said_without_judging():
    last = "(s) => m.compareLast(m.trend(s, 'diabetes'))"
    assert history_js(last, RAHUL) == {"from": "60%", "to": "68%", "words": "Up from 60% to 68% since 8 November"}
    assert history_js(last, RAHUL[:2]) is None and history_js(last, []) is None
    down = past(("diabetes", "2026-12-02", .41), ("diabetes", "2025-11-08", .60))
    assert history_js(last, down)["words"] == "Down from 60% to 41% since 8 November 2025"
    same = past(("diabetes", "2026-12-02", .683), ("diabetes", "2026-11-08", .678))
    assert history_js(last, same)["words"] == "Same as last time, 68%"


def test_two_scans_on_one_day_do_not_say_since_that_day():
    twice = past(("diabetes", "2026-12-02", .5), ("diabetes", "2026-12-02", .4))
    twice[0]["created_at"] = "2026-12-02T11:30:00+00:00"
    assert history_js("(s) => m.compareLast(m.trend(s, 'diabetes'))", twice)["words"] == "Up from 40% to 50% on the same day"


def test_timeline_groups_by_month_and_filters():
    data = {"scans": RAHUL, "reports": [{"id": 1, "created_at": "2026-12-02T10:32:00+00:00", "overall": "high", "notes": []}]}
    look = "(d, k) => m.timeline(d, k).map((g) => [g.month, g.items.map((i) => i.kind === 'report' ? 'report' : i.module)])"
    assert history_js(look, data, "all") == [["December 2026", ["report", "heart", "diabetes"]],
                                             ["November 2026", ["hair", "diabetes"]], ["October 2026", ["diabetes"]]]
    assert history_js(look, data, "reports") == [["December 2026", ["report"]]]
    assert history_js(look, data, "heart") == [["December 2026", ["heart"]]]
    assert history_js(look, {"scans": [], "reports": []}, "all") == []


def test_each_past_scan_says_its_answer():
    rows = past(("diabetes", "2026-12-02", .68), ("hair", "2026-12-02", None), ("xray", "2026-12-02", .58, {"label": "Pneumonia", "unsure": True}))
    assert history_js("(s) => s.map(m.answer)", rows) == ["High risk, 68%", "Most likely: Psoriasis", "Not sure, closest match: Pneumonia"]


def test_saved_readings_use_their_friendly_names():
    shown = history_js("(i) => m.readings('heart', i)", {"RestingBP": 130, "Sex": "M", "FastingBS": 1, "Oldpeak": 0, "MaxHR": None, "Odd": "x"})
    assert shown == [["Resting blood pressure", "130 mmHg"], ["Sex", "Male"], ["Fasting blood sugar over 120", "Yes"],
                     ["ST depression", "0 mm"], ["Max heart rate", "Not given"], ["Odd", "x"]]


# ---------- the doctor's patients ----------
def patient(name, overall=None, last=None):
    return {"id": len(name), "name": name, "attention": overall and {"level": overall, "module": None, "risk": None}, "last_scan_at": last and f"{last}T10:30:00+00:00"}


def people_js(expression, *data):
    args = ", ".join(json.dumps(d) for d in data)
    return run_js("lib/people.js", f"const f = {expression}; console.log(JSON.stringify(f({args}) ?? null))")


def test_patients_who_need_attention_come_first():
    rows = [patient("No scans"), patient("Low", "low", "2026-12-10"), patient("Scans, no report", None, "2026-12-14"),
            patient("High, older", "high", "2026-11-01"), patient("Moderate", "moderate", "2026-12-12"), patient("High, newer", "high", "2026-12-01")]
    groups = people_js("(r) => m.groups(r).map((g) => [g.level, g.patients.map((p) => p.name)])", rows)
    assert groups == [["high", ["High, newer", "High, older"]], ["moderate", ["Moderate"]], ["low", ["Low"]],
                      [None, ["Scans, no report", "No scans"]]]
    assert people_js("(r) => m.groups(r)", []) == []


def test_the_list_says_where_a_level_came_from():
    why = "(p) => m.because(p)"
    assert people_js(why, {"attention": {"level": "high", "module": "diabetes", "risk": .804}}) == "Diabetes scan, 80%"
    assert people_js(why, {"attention": {"level": "low", "module": None, "risk": None}}) == "Latest combined report"
    assert people_js(why, {"attention": None}) == ""


def test_filter_by_name_ignores_case_and_accents():
    rows = [patient("José Álvarez"), patient("Asha Rao"), patient("Rao Jose Li")]
    find = "(r, q) => m.byName(r, q).map((p) => p.name)"
    assert people_js(find, rows, " JOSE ") == ["José Álvarez", "Rao Jose Li"]
    assert len(people_js(find, rows, "")) == 3 and people_js(find, rows, "zz") == []


def test_age_and_sex_in_words():
    words = "(p) => m.about(p, 2026)"
    assert people_js(words, {"sex": "M", "birth_year": 1991}) == "Male, about 35"
    assert people_js(words, {"sex": None, "birth_year": 1991}) == "About 35"
    assert people_js(words, {"sex": "F", "birth_year": None}) == "Female"
    assert people_js(words, {"sex": None, "birth_year": None}) == ""


def test_a_doctor_is_not_called_just_dr():
    assert [people_js("m.shortName", n) for n in ("Dr. Meera Iyer", "dr Bose", "Rahul Sharma", "Dr", "")] == ["Dr. Meera", "dr Bose", "Rahul", "Dr", ""]


# ---------- the admin's screens ----------
def stats_js(expression, *data):
    args = ", ".join(json.dumps(d) for d in data)
    return run_js("lib/stats.js", f"const f = {expression}; console.log(JSON.stringify(f({args}) ?? null))")


def site(scans, wrong):
    return {"totals": {"scans": scans, "wrong_images": wrong, "patients": 3, "reports": 1}}


def test_activity_headline_says_it_in_one_sentence():
    say = "(s, r) => m.headline(s, r)"
    assert stats_js(say, site(42, 3), "7d") == "42 scans in the last 7 days, 3 pictures turned away"
    assert stats_js(say, site(1, 1), "30d") == "1 scan in the last 30 days, 1 picture turned away"
    assert stats_js(say, site(5, 0), "all") == "5 scans so far"
    assert stats_js(say, site(0, 0), "7d") == "No scans in the last 7 days"
    assert stats_js(say, site(0, 2), "7d") == "No scans in the last 7 days, 2 pictures turned away"
    assert stats_js(say, site(1200, 0), "all") == "1,200 scans so far"


def test_chart_ticks_are_whole_numbers():
    for top in (0, 1, 2, 3, 7, 42, 99, 1234):
        t = stats_js("m.ticks", top)
        assert t[0] == 0 and t[-1] >= top and 2 <= len(t) <= 6, (top, t)
        assert all(isinstance(x, int) for x in t), (top, t)
        assert len({b - a for a, b in zip(t, t[1:])}) == 1, (top, t)
    assert stats_js("m.ticks", 3) == [0, 1, 2, 3]


def test_people_search_finds_name_or_email():
    users = [{"name": "José Álvarez", "email": "jose@x.test"}, {"name": "Asha Rao", "email": "asha@clinic.test"}]
    find = "(u, q) => m.findUser(u, q).map((p) => p.name)"
    assert people_js(find, users, "jose") == ["José Álvarez"]
    assert people_js(find, users, "CLINIC") == ["Asha Rao"]
    assert len(people_js(find, users, "  ")) == 2


def test_a_role_change_names_what_is_lost():
    users = [{"id": 1, "name": "Dr. Meera Iyer", "role": "doctor", "doctor_ids": []},
             {"id": 2, "name": "Asha Rao", "role": "patient", "doctor_ids": [1, 4]},
             {"id": 3, "name": "Vik", "role": "patient", "doctor_ids": [1]},
             {"id": 5, "name": "Nia", "role": "patient", "doctor_ids": []}]
    loss = "(u, all) => m.loss(u, all)"
    assert people_js(loss, users[0], users) == "Dr. Meera Iyer will lose access to 2 patients."
    assert people_js(loss, users[2], users) == "Vik will lose their doctor."
    assert people_js(loss, users[1], users) == "Asha Rao will lose their 2 doctors."
    assert people_js(loss, users[3], users) == ""
    assert people_js(loss, {**users[0], "id": 9}, users) == ""
    assert people_js(loss, {**users[0], "id": 3}, [users[0], {**users[1], "doctor_ids": [3]}]) == "Dr. Meera Iyer will lose access to 1 patient."


def test_a_stats_day_is_read_as_the_calendar_date():
    for tz in ("America/Los_Angeles", "Asia/Kolkata", "Pacific/Kiritimati"):
        run = subprocess.run(["node", "--input-type=module", "-e",
                              f"import * as m from {json.dumps((ROOT / 'frontend/js/lib/stats.js').as_uri())};"
                              "console.log(JSON.stringify([m.shortDay('2026-12-01'), m.shortDay('2026-03-15')]))"],
                             text=True, capture_output=True, timeout=30, env={**os.environ, "TZ": tz})
        assert run.returncode == 0, run.stderr
        assert json.loads(run.stdout) == ["1 Dec", "15 Mar"], tz
