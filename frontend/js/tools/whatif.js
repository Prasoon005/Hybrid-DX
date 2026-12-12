// What-if: move a reading, watch the risk change. Uses the explain endpoint so nothing is saved.
import { api } from '../api.js';
import { MODULES } from '../content.js';
import { h } from '../ui/dom.js';
import { riskRing } from '../ui/ring.js';

export const name = 'What if';

export function mount(el, { module: mod, values, probability, setValues }) {
  const c = MODULES[mod.id];
  const now = { ...values };
  const ring = riskRing(probability);
  const delta = h('p', { class: 'small muted delta' }, 'Same as your readings');
  let timer = null, seq = 0;

  const sliders = c.key.map((n) => mod.features.find((f) => f.name === n)).filter(Boolean).map((f) => {
    const [label, unit] = c.fields[f.name] || [f.name, ''];
    const step = f.step === 'any' ? 'any' : 1;
    const out = h('span', { class: 'num small' });
    const input = h('input', { type: 'range', min: f.min, max: f.max, step, value: now[f.name], 'aria-label': label });
    const show = () => { out.textContent = `${+(+input.value).toFixed(step === 1 ? 0 : 2)}${unit ? ` ${unit}` : ''}`; };
    input.addEventListener('input', () => { now[f.name] = +input.value; show(); schedule(); });
    show();
    return { f, input, show, el: h('label', { class: 'field' }, h('span', { class: 'row between' }, h('span', { class: 'small' }, label), out), input) };
  });

  async function run() {
    const id = ++seq;
    try {
      const e = await api(`/api/explain/tabular/${mod.id}`, { method: 'POST', json: now });
      if (id !== seq) return;
      ring.set(e.probability);
      const d = (e.probability - probability) * 100;
      delta.textContent = Math.abs(d) < 0.05 ? 'Same as your readings' : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} points vs your readings`;
      delta.className = `small delta ${d > 0.05 ? 'level-high' : d < -0.05 ? 'level-low' : 'muted'}`;
    } catch (err) { if (id === seq) delta.textContent = err.message; }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(run, 180); }

  el.append(h('div', { class: 'tool-split' },
    h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, 'Move a reading to see how the risk would change. Your form stays as it is.'),
      sliders.map((s) => s.el),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-quiet btn-sm', type: 'button', onclick: () => {
          sliders.forEach((s) => { now[s.f.name] = values[s.f.name]; s.input.value = values[s.f.name]; s.show(); }); run();
        } }, 'Reset'),
        h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: () => setValues(Object.fromEntries(sliders.map((s) => [s.f.name, now[s.f.name]]))) }, 'Copy to form'))),
    h('div', { class: 'whatif-out' }, ring, delta)));
}
