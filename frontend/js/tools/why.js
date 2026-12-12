// Why this result: how much each reading moved the risk compared with a typical patient.
import { api } from '../api.js';
import { MODULES } from '../content.js';
import { h } from '../ui/dom.js';

export const name = 'Why this result';

export async function mount(el, { module: mod, values }) {
  const c = MODULES[mod.id];
  const wait = h('p', { class: 'muted small' }, 'Working it out…');
  el.append(wait);
  let e;
  try { e = await api(`/api/explain/tabular/${mod.id}`, { method: 'POST', json: values }); }
  catch (err) { wait.textContent = err.message || 'Could not explain this result.'; return; }
  const top = e.impacts.filter((i) => Math.abs(i.impact) >= 0.005).slice(0, 8);
  const max = Math.max(0.001, ...top.map((i) => Math.abs(i.impact)));
  const label = (n) => (c.fields[n] || [n])[0];
  const show = (n, v) => (c.options && c.options[n] ? c.options[n][v] ?? v : v);

  const rows = top.map((i) => {
    const up = i.impact >= 0, bar = h('i', { class: up ? 'up' : 'down' });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const w = (Math.abs(i.impact) / max) * 50;
      bar.style.width = `${w}%`;
      bar.style.left = up ? '50%' : `${50 - w}%`;
    }));
    return h('li', {},
      h('div', { class: 'impact-name' }, h('b', {}, label(i.name)),
        h('span', { class: 'xs muted' }, `yours ${show(i.name, i.value)} · typical ${show(i.name, i.typical)}`)),
      h('div', { class: 'impact-track', 'aria-hidden': 'true' }, bar),
      h('span', { class: `num small ${up ? 'level-high' : 'level-low'}` }, `${up ? '+' : '−'}${Math.abs(i.impact * 100).toFixed(1)}`));
  });
  wait.replaceWith(
    h('p', { class: 'small' }, 'Readings on the right ', h('b', { class: 'level-high' }, 'raise'), ' your risk; readings on the left ',
      h('b', { class: 'level-low' }, 'lower'), ' it. Numbers are percentage points.'),
    rows.length ? h('ul', { class: 'impacts' }, rows) : h('p', { class: 'muted' }, 'Your readings are all close to typical.'),
    h('p', { class: 'xs muted' }, 'How: each reading is swapped, one at a time, for the typical value in the training data, and the change in risk is measured.'));
}
