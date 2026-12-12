// Your readings placed on standard clinical ranges.
import { MODULES } from '../content.js';
import { h } from '../ui/dom.js';

export const name = 'Normal ranges';

// [reading, unit note, scale min, scale max, [[upper bound, name, tone], ...]]
const RANGES = {
  diabetes: [
    ['Glucose', 'mg/dL, 2 h after a glucose drink', 40, 300, [[140, 'Normal', 'ok'], [200, 'Prediabetes', 'mid'], [300, 'Diabetes range', 'bad']]],
    ['BMI', 'kg/m²', 15, 50, [[18.5, 'Underweight', 'mid'], [25, 'Healthy', 'ok'], [30, 'Overweight', 'mid'], [50, 'Obese', 'bad']]],
    ['BloodPressure', 'mmHg, lower number', 40, 120, [[80, 'Normal', 'ok'], [90, 'Stage 1', 'mid'], [120, 'Stage 2', 'bad']]]
  ],
  heart: [
    ['RestingBP', 'mmHg, upper number', 80, 200, [[120, 'Normal', 'ok'], [130, 'Elevated', 'mid'], [140, 'Stage 1', 'mid'], [180, 'Stage 2', 'bad'], [200, 'Crisis', 'bad']]],
    ['Cholesterol', 'mg/dL, total', 100, 350, [[200, 'Desirable', 'ok'], [240, 'Borderline', 'mid'], [350, 'High', 'bad']]],
    ['Oldpeak', 'mm ST depression', 0, 4, [[1, 'Typical', 'ok'], [4, 'Significant', 'bad']]]
  ]
};

export function mount(el, { module: mod, values }) {
  const c = MODULES[mod.id];
  const rows = (RANGES[mod.id] || []).map(([n, note, lo, hi, zones]) => {
    const v = +values[n];
    let prev = lo, hit = zones[zones.length - 1];
    const track = h('div', { class: 'zones', 'aria-hidden': 'true' });
    for (const z of zones) {
      const seg = h('span', { class: `z tone-${z[2]}` });
      seg.style.flex = String(z[0] - prev);
      track.append(seg);
      if (v < z[0] && hit === zones[zones.length - 1] && v >= prev) hit = z;
      prev = z[0];
    }
    if (v < lo) hit = zones[0];
    const mark = h('i', { class: 'mark' });
    mark.style.left = `${Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100}%`;
    track.append(mark);
    const notMeasured = n === 'Cholesterol' && v === 0;
    return h('li', {},
      h('div', { class: 'row between' }, h('b', {}, (c.fields[n] || [n])[0]), h('span', { class: 'xs muted' }, note)),
      track,
      h('p', { class: `small tone-text-${notMeasured ? 'none' : hit[2]}` },
        notMeasured ? '0 means "not measured" in this dataset.' : `Yours: ${v} · ${hit[1]}`));
  });
  el.append(h('ul', { class: 'ranges' }, rows));

  if (mod.id === 'heart') {
    const share = +values.MaxHR / (220 - +values.Age);
    if (Number.isFinite(share)) el.append(h('p', { class: 'small muted' },
      `Max heart rate ${values.MaxHR} is ${Math.round(share * 100)}% of the usual maximum for age ${values.Age}. `,
      share >= 0.85 ? 'An exercise test reaching 85% is considered complete.' : 'Under 85% can mean the test stopped early.'));
  }
  el.append(h('p', { class: 'xs muted' }, 'Ranges from the American Diabetes Association and American Heart Association guidance.'));
}
