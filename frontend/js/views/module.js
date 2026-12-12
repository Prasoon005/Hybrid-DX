// Shared frame for every module screen: input on the left, answer on the right,
// detail tools tucked under "More detail".
import { getModules } from '../api.js';
import { MODULES, pretty } from '../content.js';
import { clear, h } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import * as abcde from '../tools/abcde.js';
import * as amsler from '../tools/amsler.js';
import * as compare from '../tools/compare.js';
import * as gradcam from '../tools/gradcam.js';
import * as mri from '../tools/mri.js';
import * as pattern from '../tools/pattern.js';
import * as preview from '../tools/preview.js';
import * as ranges from '../tools/ranges.js';
import * as stability from '../tools/stability.js';
import * as whatif from '../tools/whatif.js';
import * as why from '../tools/why.js';

// Tools shown under "More detail", per input type. Each exports name + mount(container, ctx).
export const TOOLS = {
  image: [gradcam, stability, preview, compare],
  tabular: [why, whatif, ranges, compare]
};
export const EXTRA = { skin: [abcde], brain: [mri], eye: [amsler], hair: [pattern] };   // module-specific tools

export async function moduleView({ id }) {
  const mods = await getModules().catch(() => []);
  const mod = mods.find((m) => m.id === id);
  const c = MODULES[id];
  if (!c) return notFound();
  if (!mod || !mod.ready) return h('div', { class: 'wrap page-head' }, h('h1', {}, c.name),
    h('p', { class: 'muted' }, 'This scan is coming soon. Its model is still being trained.'),
    h('p', {}, h('a', { href: '#/scan' }, 'See the scans you can use now')));

  const input = h('section', { class: 'card panel', 'aria-label': 'Your input' });
  const result = h('section', { class: 'card panel result-panel', 'aria-label': 'Result', 'aria-live': 'polite' });
  const toolsHost = h('div', { class: 'body' });
  const more = h('details', { class: 'disclosure', hidden: true },
    h('summary', {}, 'More detail', icon('chevron-down', 18)), toolsHost);

  const page = h('div', { class: 'wrap module' },
    h('a', { class: 'btn btn-text back', href: '#/scan' }, '← All scans'),
    h('div', { class: 'page-head row' },
      h('span', { class: 'tile-icon lg' }, icon(c.icon, 26)),
      h('div', {}, h('h1', {}, c.name), h('p', { class: 'muted' }, c.line))),
    h('div', { class: 'module-grid' }, input, result),
    more,
    h('details', { class: 'disclosure' }, h('summary', {}, 'What it can detect', icon('chevron-down', 18)),
      h('div', { class: 'body' }, h('ul', { class: 'conditions' },
        Object.entries(c.conditions).map(([k, v]) => h('li', {}, h('b', {}, pretty(k)), h('span', { class: 'muted small' }, v)))))),
    h('details', { class: 'disclosure' }, h('summary', {}, 'Before you trust a result', icon('chevron-down', 18)),
      h('div', { class: 'body' }, h('ul', { class: 'limits small' }, c.limits.map((l) => h('li', {}, l))))));

  const frame = {
    mod, content: c, input, result,
    showTools(ctx) {
      const list = [...(TOOLS[mod.type] || []), ...(EXTRA[mod.id] || [])];
      if (!list.length) return;
      const panel = h('div', { class: 'tool-panel' });
      const tabs = h('div', { class: 'tabs', role: 'tablist' });
      const open = (i) => {
        tabs.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-selected', String(i === j)));
        clear(panel);
        list[i].mount(panel, ctx);
      };
      list.forEach((t, i) => tabs.append(h('button', { type: 'button', role: 'tab', onclick: () => open(i) }, t.name)));
      clear(toolsHost).append(tabs, panel);
      more.hidden = false;
      open(0);
    },
    hideTools() { more.hidden = true; more.open = false; }
  };

  const mount = mod.type === 'image'
    ? (await import('./module-image.js')).mountImage
    : (await import('./module-tabular.js')).mountTabular;
  mount(frame);
  return page;
}

function notFound() {
  return h('div', { class: 'wrap page-head' }, h('h1', {}, 'Scan not found'),
    h('p', {}, h('a', { href: '#/scan' }, 'See all scans')));
}
