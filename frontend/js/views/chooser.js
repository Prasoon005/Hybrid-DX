import { getModules } from '../api.js';
import { AREAS, MODULES } from '../content.js';
import { h, pct } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { stagger } from '../ui/motion.js';

const ORDER = ['skin', 'eye', 'brain', 'hair', 'diabetes', 'heart', 'xray'];

export async function chooser({ query }) {
  const live = await getModules().catch(() => []);
  const byId = Object.fromEntries(live.map((m) => [m.id, m]));
  const area = AREAS[query.area];
  const ids = ORDER.filter((id) => !area || area.modules.includes(id));

  const cards = ids.map((id) => {
    const c = MODULES[id], m = byId[id], ready = m && m.ready;
    const acc = m && m.metrics && m.metrics.test_accuracy;
    return h(ready ? 'a' : 'div', { class: `choice card ${ready ? 'card-link' : 'is-soon'}`, href: ready ? `#/scan/${id}` : null },
      h('span', { class: 'tile-icon' }, icon(c.icon, 22)),
      h('div', { class: 'choice-body' },
        h('h2', { class: 'choice-name' }, c.name),
        h('p', { class: 'small muted' }, c.line),
        h('p', { class: 'xs muted choice-meta' },
          (m && m.type === 'tabular') || ['diabetes', 'heart'].includes(id) ? 'Check-up numbers' : 'Photo or scan',
          ' · ', ready ? (acc ? `${pct(acc, 1)} tested accuracy` : 'Ready') : 'Coming soon')),
      ready ? h('span', { class: 'choice-go' }, icon('arrow-right', 20)) : null);
  });

  const page = h('div', { class: 'wrap chooser' },
    h('div', { class: 'page-head' },
      h('h1', {}, area ? `Scans for ${area.name.toLowerCase()}` : 'Choose a scan'),
      h('p', { class: 'muted' }, 'Each scan takes a few seconds. Pick one to start.')),
    area ? h('div', { class: 'chips' },
      h('a', { class: 'chip is-on', href: '#/scan', 'aria-label': `Remove filter ${area.name}` }, area.name, icon('x', 14))) : null,
    h('div', { class: 'choices' }, cards));
  requestAnimationFrame(() => stagger(cards, 40));
  return page;
}
