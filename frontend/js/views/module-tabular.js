// Readings modules (diabetes, heart): fill in check-up numbers, get a risk level.
import { api } from '../api.js';
import { level } from '../content.js';
import { clear, h, pct } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { disclaimer, readAloud, savedNote } from '../ui/result.js';
import { addHistory } from './history-store.js';
import { riskRing } from '../ui/ring.js';

const SENTENCE = {
  low: 'Your readings look closer to people without the condition.',
  mod: 'Some readings point towards a raised risk. Worth discussing at your next check-up.',
  high: 'Several readings point to a raised risk. Please talk to a doctor about these numbers.'
};

export const positiveP = (r, mod) => (r.probabilities.find((x) => x.label === mod.labels[1]) || { probability: 0 }).probability;

export function outOfRange(f, v) {
  if (f.kind !== 'numeric' || v === '' || v == null || Number.isNaN(+v)) return false;
  return +v < f.min || +v > f.max;
}

export function mountTabular(frame) {
  const { mod, content: c, input, result } = frame;
  const fields = {};        // name -> { get(), set(v) }
  let busy = false;

  const form = h('form', { class: 'readings', novalidate: true });
  form.addEventListener('submit', (e) => { e.preventDefault(); analyse(); });

  for (const f of mod.features) {
    const [label, unit] = c.fields[f.name] || [f.name, ''];
    const opts = c.options && c.options[f.name];
    if (opts) fields[f.name] = segmented(f, label, opts);
    else fields[f.name] = numeric(f, label, unit);
    form.append(fields[f.name].el);
  }

  const samples = c.samples ? h('div', { class: 'row wrap-row samples' },
    h('span', { class: 'small muted' }, 'Try'),
    Object.entries(c.samples).map(([name, vals]) => h('button', { class: 'chip', type: 'button', onclick: () => setValues(vals) }, name))) : null;
  const go = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Check my risk');
  form.append(h('div', { class: 'row form-actions' }, go,
    h('button', { class: 'btn btn-text', type: 'button', onclick: () => setValues(Object.fromEntries(mod.features.map((f) => [f.name, f.default]))) }, 'Reset')));

  clear(input).append(...[h('p', { class: 'small muted' }, c.hint), samples, form].filter(Boolean));
  idle();

  function values() {
    return Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.get()]));
  }
  function setValues(vals) {
    for (const [k, v] of Object.entries(vals)) if (fields[k]) fields[k].set(v);
  }

  function idle() {
    clear(result).append(h('div', { class: 'empty' },
      h('span', { class: 'tile-icon lg muted-icon' }, icon(c.icon, 26)),
      h('p', { class: 'muted' }, 'Your risk will appear here.')));
  }

  async function analyse() {
    if (busy) return;
    const vals = values();
    const missing = Object.entries(vals).filter(([, v]) => v === '' || v == null).map(([k]) => (c.fields[k] || [k])[0]);
    if (missing.length) {
      clear(result).append(h('p', { class: 'notice error' }, icon('alert', 18), h('span', {}, `Fill in: ${missing.join(', ')}.`)));
      return;
    }
    busy = true; go.disabled = true; go.textContent = 'Checking…';
    try {
      const r = await api(`/api/predict/tabular/${mod.id}`, { method: 'POST', json: vals });
      show(r, vals);
    } catch (e) {
      clear(result).append(h('p', { class: 'notice error' }, icon('alert', 18), h('span', {}, e.message || 'Something went wrong.')));
    } finally {
      busy = false; go.disabled = false; go.textContent = 'Check again';
    }
  }

  function show(r, vals) {
    const p = positiveP(r, mod), lv = level(p);
    const flagged = mod.features.filter((f) => outOfRange(f, vals[f.name])).map((f) => (c.fields[f.name] || [f.name])[0]);
    clear(result).append(
      h('div', { class: 'risk-head' },
        riskRing(p),
        h('div', { class: 'stack' },
          h('p', { class: 'small muted' }, `${mod.labels[1]} risk`),
          h('h2', { class: `risk-level level-${lv.id}` }, lv.name),
          h('p', {}, SENTENCE[lv.id]))),
      h('ul', { class: 'cutoffs xs muted', 'aria-label': 'Risk levels' },
        h('li', { class: lv.id === 'low' ? 'is-on' : '' }, 'Low under 30%'),
        h('li', { class: lv.id === 'mod' ? 'is-on' : '' }, 'Moderate 30–60%'),
        h('li', { class: lv.id === 'high' ? 'is-on' : '' }, 'High over 60%')),
      flagged.length ? h('p', { class: 'notice' }, icon('alert', 18),
        h('span', {}, `${flagged.join(', ')} ${flagged.length > 1 ? 'are' : 'is'} outside what the model saw in training, so treat this result with care.`)) : null,
      h('div', { class: 'row wrap-row' }, readAloud(`Your estimated ${mod.labels[1].toLowerCase()} risk is ${Math.round(p * 100)} percent, which is ${lv.name.toLowerCase()}. ${SENTENCE[lv.id]} This is not a diagnosis.`)),
      savedNote(r.scan_id),
      disclaimer());
    const history = addHistory(mod.id, { t: Date.now(), label: r.label, p, risk: p, probabilities: r.probabilities, values: { ...vals }, scan_id: r.scan_id || null });
    frame.showTools({ module: mod, result: r, values: vals, probability: p, setValues, image: null, history });
  }

  function numeric(f, label, unit) {
    const id = `f-${mod.id}-${f.name}`;
    const inp = h('input', { class: 'input', id, type: 'number', inputmode: 'decimal', step: f.step === 'any' ? 'any' : 1, value: f.default });
    const hint = h('span', { class: 'hint' }, `${unit ? `${unit} · ` : ''}usually ${fmt(f.min)}–${fmt(f.max)}`);
    const el = h('div', { class: 'field' }, h('label', { for: id }, label), inp, hint);
    const check = () => {
      const bad = outOfRange(f, inp.value);
      el.classList.toggle('has-warn', bad);
      hint.textContent = bad ? `Outside the usual ${fmt(f.min)}–${fmt(f.max)}${unit ? ` ${unit}` : ''}` : `${unit ? `${unit} · ` : ''}usually ${fmt(f.min)}–${fmt(f.max)}`;
    };
    inp.addEventListener('input', check);
    return { el, get: () => (inp.value === '' ? '' : +inp.value), set: (v) => { inp.value = v; check(); } };
  }

  function segmented(f, label, opts) {
    const id = `f-${mod.id}-${f.name}`;
    let current = String(f.default);
    const group = h('div', { class: 'segmented', role: 'group', 'aria-labelledby': id });
    const buttons = Object.entries(opts).map(([v, text]) => h('button', {
      type: 'button', 'aria-pressed': String(v === current), onclick: () => set(v)
    }, text));
    buttons.forEach((b, i) => { b.dataset.v = Object.keys(opts)[i]; });
    group.append(...buttons);
    function set(v) {
      current = String(v);
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === current)));
    }
    const el = h('div', { class: 'field' }, h('span', { class: 'field-label', id }, label), group);
    return { el, get: () => (f.kind === 'numeric' ? +current : current), set };
  }
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));
export { pct };
