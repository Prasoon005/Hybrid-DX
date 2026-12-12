// Stability: the server re-ran the model on changed copies of the image.
import { pretty } from '../content.js';
import { h, pct } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { fill } from '../ui/motion.js';

export const name = 'Stability';

export function mount(el, { result }) {
  const s = result.stability;
  if (!s || !s.views) { el.append(h('p', { class: 'muted' }, 'No stability check for this result.')); return; }
  const verdict = s.agree === s.total ? 'Stable: every version gave the same answer.'
    : s.agree >= s.total - 1 ? 'Mostly stable: one version disagreed.' : 'Unstable: treat this result with extra care.';
  el.append(
    h('p', { class: 'small' }, h('b', {}, `${s.agree} of ${s.total} views agree. `), verdict),
    h('ul', { class: 'views' }, s.views.map((v) => {
      const ok = v.label === result.label;
      const m = h('div', { class: `meter ${ok ? 'accent' : ''}` }, h('i'));
      fill(m, v.p_top);
      return h('li', { class: ok ? '' : 'is-off' },
        h('span', { class: 'row' }, icon(ok ? 'check' : 'x', 16), v.view),
        m,
        h('span', { class: 'xs muted num' }, ok ? pct(v.p_top, 1) : `${pretty(v.label)} ${pct(v.p, 0)}`));
    })));
}
