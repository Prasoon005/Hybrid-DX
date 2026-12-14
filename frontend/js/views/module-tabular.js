// Readings modules (diabetes, heart): fill in check-up numbers, get a risk level.
import { api } from '../api.js';
import { level } from '../content.js';
import { clear, h, pct } from '../ui/dom.js';
import { arrow } from '../ui/button.js';
import { scanPdf } from '../ui/download.js';
import { icon } from '../ui/icon.js';
import { reduced } from '../ui/motion.js';
import { copyButton, nextScans, tabStatus, waiting } from '../ui/scan-parts.js';
import { disclaimer, readAloud } from '../ui/result.js';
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
  const filled = h('b', {}), meter = h('div', { class: 'meter accent' }, h('i'));
  const fillBar = h('div', { class: 'fill-bar small' }, h('span', { class: 'row between' }, h('span', {}, 'Readings filled in'), filled), meter);

  const form = h('form', { class: 'readings', novalidate: true });
  form.addEventListener('submit', (e) => { e.preventDefault(); analyse(); });
  form.addEventListener('input', progress);

  for (const f of mod.features) {
    const [label, unit] = c.fields[f.name] || [f.name, ''];
    const opts = c.options && c.options[f.name];
    if (opts) fields[f.name] = segmented(f, label, opts);
    else fields[f.name] = numeric(f, label, unit);
    form.append(fields[f.name].el);
  }

  const samples = c.samples ? h('div', { class: 'row wrap-row samples' },
    h('span', { class: 'small muted' }, 'Try'),
    Object.entries(c.samples).map(([name, vals]) => h('button', { class: 'chip', type: 'button', onclick: () => setValues(vals, true) }, name))) : null;
  const go = h('button', { class: 'btn btn-primary', type: 'submit' }, h('span', {}, 'Check my risk'), arrow());
  const label_ = go.firstChild;
  form.append(h('div', { class: 'row form-actions' }, go,
    h('button', { class: 'btn btn-text', type: 'button', onclick: () => setValues(Object.fromEntries(mod.features.map((f) => [f.name, f.default]))) }, 'Reset')));

  clear(input).append(...[h('p', { class: 'small muted' }, c.hint), samples, fillBar, form].filter(Boolean));
  idle(); progress();

  function values() {
    return Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.get()]));
  }
  // Examples roll into place one reading after another.
  function setValues(vals, roll = false) {
    Object.entries(vals).filter(([k]) => fields[k]).forEach(([k, v], i) => {
      if (roll && !reduced()) setTimeout(() => fields[k].set(v, true), i * 55); else fields[k].set(v);
    });
    frame.step(0); setTimeout(progress, 20);
  }
  function progress() {
    const all = Object.values(values()), n = all.filter((v) => v !== '' && v != null).length;
    filled.textContent = `${n} of ${all.length}`;
    meter.firstChild.style.width = `${(n / all.length) * 100}%`;
  }

  function idle() {
    clear(result).append(waiting(mod.id, 'Your risk will appear here'));
  }

  async function analyse() {
    if (busy) return;
    const vals = values();
    const missing = Object.entries(vals).filter(([, v]) => v === '' || v == null).map(([k]) => (c.fields[k] || [k])[0]);
    if (missing.length) {
      clear(result).append(h('p', { class: 'notice error' }, icon('alert', 18), h('span', {}, `Fill in: ${missing.join(', ')}.`)));
      return;
    }
    busy = true; go.disabled = true; label_.textContent = 'Checking…'; frame.step(1); tabStatus('Checking');
    const here = location.hash;
    try {
      const r = await api(frame.url('tabular'), { method: 'POST', json: vals });
      if (location.hash !== here) return;
      show(r, vals); frame.step(2); tabStatus('Result ready');
    } catch (e) {
      if (location.hash !== here) return;
      frame.step(0); tabStatus(null);
      frame.failed(e);
    } finally {
      busy = false; go.disabled = false; label_.textContent = 'Check again';
      if (location.hash !== here) tabStatus(null);
    }
  }

  function show(r, vals) {
    const p = positiveP(r, mod), lv = level(p);
    const flagged = mod.features.filter((f) => outOfRange(f, vals[f.name])).map((f) => (c.fields[f.name] || [f.name])[0]);
    clear(result).append(
      h('div', { class: 'risk-head' },
        riskRing(p, { size: 156 }),
        h('div', { class: 'stack' },
          h('p', { class: 'small muted' }, `${mod.labels[1]} risk`),
          h('h2', { class: `risk-level level-${lv.id}` }, lv.name),
          h('p', {}, SENTENCE[lv.id]))),
      riskScale(p),
      flagged.length ? h('p', { class: 'notice' }, icon('alert', 18),
        h('span', {}, `${flagged.join(', ')} ${flagged.length > 1 ? 'are' : 'is'} outside what the model saw in training, so treat this result with care.`)) : null,
      h('div', { class: 'row wrap-row' }, readAloud(`Your estimated ${mod.labels[1].toLowerCase()} risk is ${Math.round(p * 100)} percent, which is ${lv.name.toLowerCase()}. ${SENTENCE[lv.id]} This is not a diagnosis.`),
        copyButton(`Hybrid DX, ${c.name}: ${Math.round(p * 100)}% risk (${lv.name.toLowerCase()}). Not a diagnosis.`), scanPdf(r.scan_id)),
      lv.id === 'low' ? null : nextScans(mod.id, frame.ready, frame.base),
      frame.kept(r),
      disclaimer());
    const history = addHistory(mod.id, { t: Date.now(), label: r.label, p, risk: p, probabilities: r.probabilities, values: { ...vals }, scan_id: r.scan_id || null });
    frame.showTools({ module: mod, result: r, values: vals, probability: p, setValues, image: null, history });
  }

  function numeric(f, label, unit) {
    const id = `f-${mod.id}-${f.name}`;
    const inp = h('input', { class: 'input', id, type: 'number', inputmode: 'decimal', step: f.step === 'any' ? 'any' : 1, value: f.default });
    const hint = h('span', { class: 'hint' });
    const usual = `${unit ? `${unit}, ` : ''}model knows ${fmt(f.min)}–${fmt(f.max)}`;
    const slide = h('input', { type: 'range', class: 'reading-slide', min: f.min, max: f.max, step: f.step === 'any' ? 'any' : 1, value: f.default, tabindex: '-1', 'aria-hidden': 'true' });
    const el = h('div', { class: 'field reading' }, h('label', { for: id }, label), inp, slide, hint);
    const check = () => {
      const bad = outOfRange(f, inp.value);
      el.classList.toggle('has-warn', bad);
      hint.textContent = bad ? `Outside what the model knows, ${fmt(f.min)}–${fmt(f.max)}${unit ? ` ${unit}` : ''}` : usual;
      slide.value = inp.value === '' ? f.min : inp.value;
      el.style.setProperty('--fill', `${Math.max(0, Math.min(100, ((slide.value - f.min) / (f.max - f.min || 1)) * 100))}%`);
    };
    inp.addEventListener('input', check);
    slide.addEventListener('input', () => { inp.value = f.step === 'any' ? +(+slide.value).toFixed(2) : slide.value; check(); });
    check();
    const set = (v, flash) => {
      inp.value = v; check();
      if (flash) { el.classList.remove('is-new'); void el.offsetWidth; el.classList.add('is-new'); }
    };
    return { el, get: () => (inp.value === '' ? '' : +inp.value), set };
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

// Low, moderate, high as one scale, with a pin that travels to your place on it.
function riskScale(p) {
  const pin = h('i', { class: 'scale-pin' });
  requestAnimationFrame(() => requestAnimationFrame(() => { pin.style.left = `${p * 100}%`; }));
  return h('div', { class: 'scale', role: 'img', 'aria-label': 'Low is under 30 percent, moderate 30 to 60, high over 60' },
    h('div', { class: 'scale-bar' }, h('span', { class: 'z-low' }), h('span', { class: 'z-mod' }), h('span', { class: 'z-high' }), pin),
    h('div', { class: 'scale-names xs muted' }, h('span', {}, 'Low'), h('span', {}, 'Moderate, from 30%'), h('span', {}, 'High, over 60%')));
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));
export { pct };
