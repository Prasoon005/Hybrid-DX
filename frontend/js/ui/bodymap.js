// Front-view body outline with labelled pins. Each label is a real button.
import { AREAS } from '../content.js';
import { h } from './dom.js';

const FIGURE = 'M172 88 L144 98 Q132 102 130 116 L122 210 Q120 226 124 236 L132 236 Q134 226 134 212 L142 140 ' +
  'L146 196 Q146 214 150 232 L154 300 L158 380 Q160 388 172 388 L176 388 L178 300 L180 252 L182 300 L184 388 ' +
  'L188 388 Q200 388 202 380 L206 300 L210 232 Q214 214 214 196 L218 140 L226 212 Q226 226 228 236 L236 236 ' +
  'Q240 226 238 210 L230 116 Q228 102 216 98 L188 88';

// pin = point on the body, label = where its button sits (viewBox 360 x 400)
const PINS = {
  scalp:   { pin: [186, 15],  label: [296, 22],  side: 'right' },
  head:    { pin: [170, 34],  label: [64, 34],   side: 'left' },
  eyes:    { pin: [170, 50],  label: [64, 84],   side: 'left' },
  chest:   { pin: [168, 128], label: [64, 140],  side: 'left' },
  skin:    { pin: [228, 196], label: [296, 176], side: 'right' },
  general: { pin: [180, 200], label: [296, 246], side: 'right' }
};
const LABEL = { head: 'Brain', eyes: 'Eyes', scalp: 'Scalp', chest: 'Chest', skin: 'Skin', general: 'Whole body' };

export function bodyMap({ onPick, selected = [] } = {}) {
  const svg = h('svg:svg', { viewBox: '-50 0 460 400', class: 'bodymap-svg', 'aria-hidden': 'true' },
    h('svg:ellipse', { cx: 180, cy: 45, rx: 25, ry: 30, class: 'fig' }),
    h('svg:path', { d: 'M172 74 V88 M188 74 V88', class: 'fig' }),
    h('svg:path', { d: FIGURE, class: 'fig' }));

  const wrap = h('div', { class: 'bodymap' }, svg);
  const set = new Set(selected);

  for (const [id, p] of Object.entries(PINS)) {
    const [px, py] = p.pin, [lx, ly] = p.label;
    const g = h('svg:g', { class: 'pin', 'data-area': id },
      h('svg:line', { x1: px, y1: py, x2: p.side === 'left' ? lx - 2 : lx + 2, y2: ly, class: 'leader' }),
      h('svg:circle', { cx: px, cy: py, r: 9, class: 'halo' }),
      h('svg:circle', { cx: px, cy: py, r: 4.5, class: 'dot' }));
    svg.append(g);

    const btn = h('button', {
      type: 'button', class: `pin-label ${p.side}`, 'data-area': id, 'aria-pressed': String(set.has(id)),
      'aria-label': `${LABEL[id]}: ${AREAS[id].modules.length > 1 ? 'heart and chest X-ray' : AREAS[id].name}`,
      style: { left: `${((lx + 50) / 460) * 100}%`, top: `${(ly / 400) * 100}%` },
      onclick: () => {
        set.has(id) ? set.delete(id) : set.add(id);
        sync();
        onPick && onPick(id, [...set]);
      }
    }, LABEL[id]);
    const hover = (on) => () => g.classList.toggle('is-hot', on);
    btn.addEventListener('mouseenter', hover(true));
    btn.addEventListener('mouseleave', hover(false));
    btn.addEventListener('focus', hover(true));
    btn.addEventListener('blur', hover(false));
    wrap.append(btn);
  }

  function sync() {
    wrap.querySelectorAll('[data-area]').forEach((n) => {
      const on = set.has(n.dataset.area);
      n.classList.toggle('is-on', on);
      if (n.tagName === 'BUTTON') n.setAttribute('aria-pressed', String(on));
    });
  }
  sync();
  return wrap;
}
