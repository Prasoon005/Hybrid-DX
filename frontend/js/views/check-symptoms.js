// Symptom check: pick what you notice, see which scans fit and why.
import { api, session } from '../api.js';
import { go } from '../app.js';
import { AREAS, MODULES } from '../content.js';
import { getCheck, saveCheck } from '../lib/check-store.js';
import { rank } from '../lib/rank.js';
import { bodyMap } from '../ui/bodymap.js';
import { arrow } from '../ui/button.js';
import { clear, h } from '../ui/dom.js';
import { symptomData } from '../ui/finder.js';
import { icon } from '../ui/icon.js';
import { flip } from '../ui/motion.js';

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export async function checkSymptoms({ query }) {
  let known;
  try { known = await symptomData(); }
  catch {
    return h('div', { class: 'wrap' }, h('div', { class: 'page-intro' }, h('h1', {}, 'What have you noticed?'),
      h('p', { class: 'notice error', role: 'alert' }, icon('alert', 18),
        h('span', {}, 'The symptoms could not be loaded. Check your connection and reload the page.'))));
  }
  const list = known.symptoms, saved = getCheck() || { symptoms: [], areas: [] };
  const on = new Set(saved.symptoms.filter((id) => list.some((s) => s.id === id)));
  let areas = AREAS[query.area] ? [query.area] : saved.areas.filter((a) => AREAS[a]);
  const age = session.user && session.user.birth_year ? new Date().getFullYear() - session.user.birth_year : null;

  /* ---------- the symptoms, grouped by part of the body ---------- */
  const map = bodyMap({ selected: areas, onChange: (next) => { areas = next; update(); } });
  const chips = new Map(list.map((s) => {
    const chip = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on.has(s.id)), onclick: () => {
      if (on.has(s.id)) on.delete(s.id); else on.add(s.id);
      chip.setAttribute('aria-pressed', String(on.has(s.id)));
      update();
    } }, s.text);
    chip.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') map.point(s.area); });
    chip.addEventListener('pointerleave', () => map.point(null));
    return [s.id, chip];
  }));
  const groups = Object.keys(AREAS).map((area) => ({ area, el: h('section', { class: 'sym-group', 'aria-label': AREAS[area].name },
    h('h2', {}, AREAS[area].name),
    h('div', { class: 'chips' }, list.filter((s) => s.area === area).map((s) => chips.get(s.id)))) }));
  // Both buttons below disappear once used, so the keyboard needs somewhere to go.
  const toFirst = () => groups.find((g) => !g.el.hidden).el.querySelector('.chip').focus({ preventScroll: true });
  const showAll = h('button', { type: 'button', class: 'btn btn-text btn-sm', onclick: () => { areas = []; map.select([]); update(); toFirst(); } }, 'Show the whole body');
  const clearAll = h('button', { type: 'button', class: 'btn btn-text btn-sm', onclick: () => {
    on.clear(); chips.forEach((c) => c.setAttribute('aria-pressed', 'false')); update(); toFirst();
  } }, 'Clear what I picked');

  /* ---------- the scans that fit ---------- */
  const urgent = h('div', { role: 'alert' }), said = h('p', { class: 'sr-only', role: 'status' });
  const rows = new Map(), fits = h('ol', { class: 'fits' }), none = h('p', { class: 'muted' });
  const title = h('h2', { id: 'fits-title' }, 'Scans that fit');
  const dockMarks = h('span', { class: 'dock-marks', 'aria-hidden': 'true' }), dockText = h('span', { class: 'dock-text' });
  const dockGo = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => begin('/check/scans') }), problem = h('div', { role: 'alert' });
  const dock = h('div', { class: 'dock', hidden: true }, dockMarks, dockText, dockGo);
  let urgentText = '', marks = [], fitting = [], busy = false;

  function row(id) {
    if (!rows.has(id)) {
      const c = MODULES[id], bar = h('div', { class: 'fit-bar', 'aria-hidden': 'true' }), count = h('p', { class: 'small muted' }), why = h('p', {});
      const el = h('li', { class: 'fit' },
        h('span', { class: 'tile-mark' }, icon(c.icon, 30)),
        h('div', { class: 'fit-text' }, h('h3', {}, c.name), why, h('p', { class: 'small muted' }, c.hint)),
        h('div', { class: 'fit-side' }, bar, count, h('button', { type: 'button', class: 'btn btn-quiet btn-sm', onclick: () => begin(`/check/scan/${id}`) }, c.action)));
      rows.set(id, { el, bar, count, why, mark: h('span', {}, icon(c.icon, 20)) });
    }
    return rows.get(id);
  }

  function update() {
    const ids = [...on], { suggested, urgent: now } = rank(list, ids, known.ready, age);
    saveCheck({ symptoms: ids, areas });

    const picked = {};
    for (const s of list) if (on.has(s.id)) picked[s.area] = (picked[s.area] || 0) + 1;
    map.count(picked);
    // A part that is filtered out stays in view while something in it is picked.
    flip(groups.map((g) => g.el), () => groups.forEach((g) => { g.el.hidden = areas.length > 0 && !areas.includes(g.area) && !picked[g.area]; }));
    showAll.hidden = !areas.length;
    clearAll.hidden = !ids.length;

    const next = suggested.map((s) => {
      const r = row(s.module);
      r.why.textContent = `Because: ${s.because.join(', ').toLowerCase()}`;
      r.count.textContent = s.because.length < ids.length ? `Fits ${s.because.length} of the ${ids.length} you picked` : ids.length > 1 ? `Fits all ${ids.length} you picked` : 'Fits what you picked';
      r.bar.replaceChildren(...ids.map((_, i) => h('i', { class: i < s.because.length ? 'is-full' : null })));
      return r;
    });
    const seen = [...fits.children];
    flip([...new Set([...seen, ...next.map((r) => r.el)])], () => fits.replaceChildren(...next.map((r) => r.el)));
    flip([...new Set([...marks, ...next.map((r) => r.mark)])], () => dockMarks.replaceChildren(...next.map((r) => r.mark)));
    marks = next.map((r) => r.mark);

    // Say it again only when it changes, so a screen reader is not interrupted on every tap.
    if (now.join() !== urgentText) {
      urgentText = now.join();
      clear(urgent).append(now.length ? h('div', { class: 'notice error' }, icon('alert', 20), h('p', {}, h('b', {}, `${now.join(', ')}.`),
        ' Call ', h('a', { href: 'tel:112' }, '112'), ' or go to the nearest emergency department now if this is sudden or severe.')) : null);
    }

    title.hidden = !suggested.length;
    none.hidden = suggested.length > 0;
    if (!ids.length) clear(none).append('Pick what you notice, or ', h('a', { href: '#/scan' }, 'choose a scan yourself'), '.');
    else if (!suggested.length) none.textContent = 'We do not have a scan for this yet. A doctor can help you decide what to do next.';
    fitting = suggested.map((s) => s.module);
    dock.hidden = !fitting.length;
    if (fitting.length) {
      dockText.textContent = `${plural(suggested.length, 'scan')} ${suggested.length === 1 ? 'fits' : 'fit'}`;
      clear(dockGo).append('Continue', arrow());
    }
    said.textContent = suggested.length ? `Scans that fit: ${suggested.map((s) => MODULES[s.module].name).join(', ')}` : ids.length ? none.textContent : '';
  }
  update();

  // A patient's check is also kept on the server, so its scans and report belong together.
  async function begin(path) {
    if (busy) return;
    busy = true; dockGo.disabled = true; clear(problem);
    try {
      let { sessionId, results } = getCheck();
      if (session.user && session.user.role === 'patient') {
        const json = { symptoms: [...on], body_areas: areas };
        if (sessionId) {
          try { await api(`/api/sessions/${sessionId}`, { method: 'PATCH', json }); }
          catch (e) {                       // it already has a report, or is gone: this is a new check
            if (e.status !== 409 && e.status !== 404) throw e;
            sessionId = null; results = {};
          }
        }
        sessionId ||= (await api('/api/sessions', { method: 'POST', json })).id;
      }
      saveCheck({ sessionId, results, modules: [...new Set([...fitting, ...Object.keys(results)])] });
      go(path);
    } catch (e) {
      clear(problem).append(h('p', { class: 'notice error' }, icon('alert', 18), h('span', {}, e.status === 401
        ? ['Your sign-in has expired. ', h('a', { href: '#/signin?next=%2Fcheck' }, 'Sign in again'), ' to continue. Your symptoms are kept.']
        : 'The check could not be started. Check your connection and try again.')));
    } finally { busy = false; dockGo.disabled = false; }
  }

  return h('div', { class: 'wrap check' },
    h('div', { class: 'check-map' }, map.el),
    h('div', { class: 'check-main' },
      h('div', { class: 'page-intro' }, h('h1', {}, 'What have you noticed?'),
        h('p', { class: 'lead' }, 'Pick everything that applies. Point to a part of the body to see only its symptoms.')),
      h('div', { class: 'sym-groups' }, groups.map((g) => g.el), h('div', { class: 'row' }, showAll, clearAll)),
      h('section', { class: 'fits-wrap', 'aria-label': 'Suggested scans' }, title, fits, none,
        session.user ? null : h('p', { class: 'small muted' }, h('a', { href: '#/signin?next=%2Fcheck' }, 'Sign in'), ' first if you want your results saved.')),
      said,
      h('div', { class: 'dock-wrap' }, urgent, problem, dock)));    // always on screen: a warning must not hide below the list
}
