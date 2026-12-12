// Compare two results for the same module: this browser session's, plus saved scans when signed in.
import { api, session } from '../api.js';
import { MODULES, pretty } from '../content.js';
import { h, pct } from '../ui/dom.js';
import { fill } from '../ui/motion.js';

export const name = 'Compare';

async function allResults(mod, history) {
  const list = history.map((x) => ({ ...x, source: 'This visit' }));
  if (session.user && session.user.role === 'patient') {
    try {
      const seen = new Set(list.map((x) => x.scan_id).filter(Boolean));
      const saved = await api('/api/scans');
      for (const s of saved) {
        if (s.module !== mod.id || seen.has(s.id) || !s.result) continue;
        const top = s.result.probabilities[0];
        list.push({ t: Date.parse(s.created_at), label: top.label, p: top.probability, probabilities: s.result.probabilities,
          values: s.inputs || null, risk: s.risk, source: 'Saved' });
      }
    } catch { /* offline or signed out: session results only */ }
  }
  return list.sort((a, b) => b.t - a.t);
}

const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export async function mount(el, { module: mod, history }) {
  const c = MODULES[mod.id], tabular = mod.type === 'tabular';
  const list = await allResults(mod, history || []);
  if (list.length < 2) {
    el.append(h('p', { class: 'muted' }, tabular ? 'Check your readings twice (for example with different numbers) to compare them.'
      : 'Analyse at least two images to compare them, for example the same spot photographed weeks apart.'));
    return;
  }
  const headline = (x) => (tabular ? `${Math.round((x.risk ?? x.p) * 100)}% risk` : pretty(x.label));
  const option = (x, i) => h('option', { value: i }, `${when(x.t)} \u00b7 ${headline(x)} \u00b7 ${x.source}`);
  const sa = h('select', { class: 'input', 'aria-label': 'Earlier result' }, list.map(option));
  const sb = h('select', { class: 'input', 'aria-label': 'Later result' }, list.map(option));
  sa.value = '1'; sb.value = '0';
  const cols = h('div', { class: 'compare-cols' }), out = h('div', { class: 'stack' });
  sa.addEventListener('change', draw); sb.addEventListener('change', draw);
  el.append(h('div', { class: 'compare-pick' },
    h('label', { class: 'field' }, h('span', { class: 'small' }, 'Earlier'), sa),
    h('label', { class: 'field' }, h('span', { class: 'small' }, 'Later'), sb)), cols, out);

  function card(x, title) {
    return h('div', { class: 'compare-card' },
      h('span', { class: 'xs muted' }, `${title} \u00b7 ${when(x.t)}`),
      x.thumb ? h('img', { src: x.thumb, alt: '', class: 'compare-thumb' }) : null,
      h('b', { class: 'compare-head' }, headline(x)),
      x.probabilities.slice(0, 3).map((p) => {
        const m = h('div', { class: 'meter' }, h('i')); fill(m, p.probability);
        return h('div', { class: 'rank-row' }, h('div', { class: 'row between small' }, h('span', {}, pretty(p.label)), h('span', { class: 'num' }, pct(p.probability, 1))), m);
      }).filter(Boolean));
  }
  function draw() {
    const a = list[+sa.value], b = list[+sb.value];
    cols.replaceChildren(card(a, 'Earlier'), card(b, 'Later'));
    const lines = [];
    if (tabular) {
      const d = ((b.risk ?? b.p) - (a.risk ?? a.p)) * 100;
      lines.push(h('p', {}, Math.abs(d) < 0.05 ? 'The risk is the same.' : `The risk went ${d > 0 ? 'up' : 'down'} by ${Math.abs(d).toFixed(1)} points.`));
      if (a.values && b.values) {
        const changed = Object.keys(b.values).filter((k) => String(a.values[k]) !== String(b.values[k]));
        if (changed.length) lines.push(h('ul', { class: 'small changed' }, changed.map((k) =>
          h('li', {}, `${(c.fields[k] || [k])[0]}: ${a.values[k]} \u2192 ${b.values[k]}`))));
      }
    } else if (a.label === b.label) {
      const d = (b.p - a.p) * 100;
      lines.push(h('p', {}, `Same result both times. Confidence changed by ${d >= 0 ? '+' : '\u2212'}${Math.abs(d).toFixed(1)} points.`));
    } else {
      lines.push(h('p', { class: 'notice' }, `The result changed from ${pretty(a.label)} to ${pretty(b.label)}.`));
    }
    out.replaceChildren(...lines);
  }
  draw();
}
