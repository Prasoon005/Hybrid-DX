// Shared frame for every module screen: input on the left, answer on the right,
// detail tools tucked under "More detail".
import { getModules } from '../api.js';
import { MODULES } from '../content.js';
import { addResult, getCheck, saveCheck } from '../lib/check-store.js';
import { clear, h, toast } from '../ui/dom.js';
import { backdrop } from '../ui/backdrop.js';
import { arrow } from '../ui/button.js';
import { icon } from '../ui/icon.js';
import { savedNote } from '../ui/result.js';
import { explorer, organMarker, stepper } from '../ui/scan-parts.js';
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

export async function moduleView({ id, inCheck = false }) {
  const check = inCheck ? getCheck() : null;
  if (inCheck && !(check && check.modules.length)) { location.replace('#/check'); return null; }
  const mods = await getModules().catch(() => []);
  const mod = mods.find((m) => m.id === id);
  const c = MODULES[id];
  if (!c) return notFound();
  if (!mod || !mod.ready) return scene(id, h('div', { class: 'page-intro' }, h('h1', {}, c.name),
    h('p', { class: 'lead' }, 'This scan is coming soon. Its model is not ready yet.'),
    h('p', {}, inCheck ? h('a', { class: 'btn btn-quiet', href: '#/check/scans' }, 'Back to your check') : h('a', { class: 'btn btn-quiet', href: '#/scan' }, 'See the scans you can use now'))));

  // Opening a scan adds it to the check, so a picture sent to the right scan is counted.
  if (check && !check.modules.includes(id)) saveCheck({ modules: [...check.modules, id] });

  const input = h('section', { class: 'card panel', 'aria-label': 'Your input' });
  const result = h('section', { class: 'card panel result-panel', 'aria-label': 'Result', 'aria-live': 'polite' });
  const toolsHost = h('div', { class: 'body' });
  const more = h('details', { class: 'disclosure', hidden: true },
    h('summary', {}, 'More detail', icon('chevron-down', 18)), toolsHost);

  const steps = stepper(mod.type === 'image' ? ['Add a picture', 'Analyse', 'Result'] : ['Fill in readings', 'Check', 'Result']);
  const page = scene(id,
    h('div', { class: 'page-intro' },
      inCheck ? h('a', { class: 'back', href: '#/check/scans' }, icon('arrow-right', 18), 'Back to your check')
        : h('a', { class: 'back', href: '#/scan' }, icon('arrow-right', 18), 'All scans'),
      h('h1', { class: 'title-part' }, c.name), h('p', { class: 'lead' }, c.line), steps),
    h('div', { class: 'module-grid' }, input, result),
    more,
    explorer(mod),
    h('details', { class: 'disclosure' }, h('summary', {}, 'Before you trust a result', icon('chevron-down', 18)),
      h('div', { class: 'body' }, h('ul', { class: 'limits small' }, c.limits.map((l) => h('li', {}, l))))));

  const frame = {
    mod, content: c, input, result,
    ready: new Set(mods.filter((m) => m.ready).map((m) => m.id)),
    step: steps.set,
    base: inCheck ? '/check/scan' : '/scan',      // where links to other scans lead
    url(kind, params = {}) {
      const q = new URLSearchParams(params);
      if (check && check.sessionId) q.set('session_id', check.sessionId);
      return `/api/predict/${kind}/${mod.id}${q.size ? `?${q}` : ''}`;
    },
    // Last line of a result: where it was kept, and the way back when it is part of a check.
    kept(r) {
      if (!inCheck) return savedNote(r.scan_id);
      addResult(mod.id, r);
      if (r.scan_id) toast('Saved to your history');
      return h('p', {}, h('a', { class: 'btn btn-primary', href: '#/check/scans' }, 'Back to your check', arrow()));
    },
    failed(e) {
      const link = (href, text) => h('a', { href }, text);
      let text = e.message || 'Something went wrong.';
      if (inCheck && e.status === 401) text = ['Your sign-in has expired. ', link(`#/signin?next=${encodeURIComponent(`/check/scan/${mod.id}`)}`, 'Sign in again'), ' to continue this check.'];
      if (inCheck && e.status === 403) text = ['This check is no longer available. ', link('#/check', 'Start it again'), ' from your symptoms.'];
      clear(result).append(h('p', { class: 'notice error', role: 'alert' }, icon('alert', 18), h('span', {}, text)));
    },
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

// Every scan page shares one quiet backdrop behind its heading.
function scene(id, ...kids) {
  const back = backdrop('anatomy', { veil: 0.3, at: '100% 0', className: 'page-backdrop' });
  back.querySelector('.clip').append(organMarker(id));
  return h('div', { class: 'has-backdrop page' }, back, h('div', { class: 'wrap module' }, kids));
}

function notFound() {
  return h('div', { class: 'wrap' }, h('div', { class: 'page-intro' }, h('h1', {}, 'Scan not found'),
    h('p', {}, h('a', { href: '#/scan' }, 'See all scans'))));
}
