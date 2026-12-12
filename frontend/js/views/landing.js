import { go } from '../app.js';
import { getModules } from '../api.js';
import { MODULES } from '../content.js';
import { bodyMap } from '../ui/bodymap.js';
import { h, pct } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { stagger } from '../ui/motion.js';

const ORDER = ['skin', 'eye', 'brain', 'hair', 'diabetes', 'heart', 'xray'];

export async function landing() {
  let live = [];
  try { live = await getModules(); } catch { /* still show the page */ }
  const byId = Object.fromEntries(live.map((m) => [m.id, m]));

  const hero = h('section', { class: 'hero wrap' },
    h('div', { class: 'hero-copy' },
      h('h1', {}, 'Seven health checks.', h('br'), 'One clear answer.'),
      h('p', { class: 'lead' },
        'Tell us what you notice, run the scans that matter, and get one report that shows how the results connect.'),
      h('div', { class: 'row hero-actions' },
        h('a', { class: 'btn btn-primary', href: '#/scan' }, 'Start a check', icon('arrow-right', 18)),
        h('a', { class: 'btn btn-quiet', href: '#/scan' }, 'Choose a scan')),
      h('p', { class: 'small muted' }, 'Free to try. No account needed.')),
    h('figure', { class: 'hero-map card' },
      bodyMap({ onPick: (area) => go(`/scan?area=${area}`) }),
      h('figcaption', { class: 'small muted' }, 'Tap where it bothers you')));

  const tiles = ORDER.map((id) => {
    const c = MODULES[id], m = byId[id];
    const ready = m && m.ready;
    const acc = m && m.metrics && m.metrics.test_accuracy;
    return h(ready ? 'a' : 'div', { class: `tile card ${ready ? 'card-link' : 'is-soon'}`, href: ready ? `#/scan/${id}` : null },
      h('div', { class: 'tile-head' }, h('h3', {}, c.name), h('span', { class: 'tile-mark' }, icon(c.icon, 22))),
      h('p', { class: 'small muted' }, c.line),
      h('span', { class: 'tile-foot xs' },
        ready ? (acc ? `${pct(acc, 1)} on unseen tests` : 'Ready') : 'Coming soon'));
  });
  const modules = h('section', { class: 'wrap section' },
    h('div', { class: 'section-head' }, h('h2', {}, 'What it can check'),
      h('a', { class: 'btn btn-text', href: '#/scan' }, 'See all scans')),
    h('div', { class: 'tiles' }, tiles));

  const steps = [
    ['Tell us', 'Pick symptoms or tap the body map. We suggest which scans to run.'],
    ['Scan', 'Upload a photo or enter check-up numbers. Each result takes seconds.'],
    ['One report', 'Results are combined by body system, with links between them explained.']
  ];
  const how = h('section', { class: 'wrap section' },
    h('h2', {}, 'How it works'),
    h('ol', { class: 'steps' }, steps.map(([t, d], i) =>
      h('li', { class: 'step' }, h('span', { class: 'step-n num' }, String(i + 1)), h('h3', {}, t), h('p', { class: 'muted small' }, d)))));

  const hybrid = h('section', { class: 'wrap section' },
    h('div', { class: 'hybrid card' },
      h('div', { class: 'hybrid-copy' },
        h('h2', {}, 'Results that talk to each other'),
        h('p', { class: 'muted' },
          'Diabetes can damage the eyes. So if your check-up readings and your eye scan point the same way, your report says so, and explains why.')),
      h('div', { class: 'hybrid-demo', 'aria-hidden': 'true' },
        demoRow('drop', 'Diabetes readings', '68%', 'mod'),
        h('div', { class: 'link-line' }, h('span', { class: 'xs' }, 'raises weight of')),
        demoRow('eye', 'Eye scan: retinopathy', '41% → 52%', 'mod'))));

  const trust = h('section', { class: 'wrap section trust' },
    trustItem('layers', 'Tested on unseen data', 'Every accuracy figure comes from images and records the model never trained on.'),
    trustItem('shield', 'Your data stays yours', 'Only you, and a doctor you are assigned to, can see your results.'),
    trustItem('info', 'A guide, not a diagnosis', 'This is a student research project. Always check results with a doctor.'));

  const page = h('div', { class: 'landing' }, hero, modules, hybrid, how, trust);
  requestAnimationFrame(() => stagger([...page.querySelectorAll('.hero-copy > *, .tile')], 35));
  return page;
}

function demoRow(ic, label, val, lvl) {
  return h('div', { class: 'result-row' },
    h('span', { class: 'row' }, h('span', { class: 'tile-icon sm' }, icon(ic, 18)), h('span', { class: 'label' }, label)),
    h('span', { class: `val level-${lvl}` }, val));
}

function trustItem(ic, title, text) {
  return h('div', { class: 'trust-item' }, h('span', { class: 'tile-icon' }, icon(ic, 20)),
    h('div', {}, h('h3', {}, title), h('p', { class: 'small muted' }, text)));
}
