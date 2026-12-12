// Risk ring: a circle that fills to the risk, coloured by level.
import { level } from '../content.js';
import { h } from './dom.js';
import { countUp, reduced } from './motion.js';

const R = 56, C = 2 * Math.PI * R;

export function riskRing(p, { size = 132 } = {}) {
  const value = h('svg:circle', { class: 'value', cx: 66, cy: 66, r: R });
  value.style.strokeDasharray = String(C);
  value.style.strokeDashoffset = String(C);
  const text = h('span', { class: 'ring-text num' }, '0%');
  const el = h('div', { class: 'ring', role: 'img' },
    h('svg:svg', { viewBox: '0 0 132 132', 'aria-hidden': 'true' },
      h('svg:circle', { class: 'track', cx: 66, cy: 66, r: R }), value),
    text);
  el.style.width = el.style.height = `${size}px`;
  let shown = 0;
  el.set = (q) => {
    const lv = level(q);
    el.className = `ring level-${lv.id}`;
    el.setAttribute('aria-label', `Risk ${Math.round(q * 100)} percent, ${lv.name.toLowerCase()}`);
    requestAnimationFrame(() => requestAnimationFrame(() => { value.style.strokeDashoffset = String(C * (1 - q)); }));
    if (reduced()) text.textContent = `${Math.round(q * 100)}%`;
    else countUp(text, q * 100, { from: shown * 100, fmt: (x) => `${Math.round(x)}%` });
    shown = q;
  };
  if (p != null) el.set(p);
  return el;
}
