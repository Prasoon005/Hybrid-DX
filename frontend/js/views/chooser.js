import { getModules, session } from '../api.js';
import { AREAS, MODULES, ORDER } from '../content.js';
import { rank } from '../lib/rank.js';
import { backdrop } from '../ui/backdrop.js';
import { arrow } from '../ui/button.js';
import { canHover, clip } from '../ui/clip.js';
import { clear, h } from '../ui/dom.js';
import { symptomData } from '../ui/finder.js';
import { icon } from '../ui/icon.js';
import { flip, stagger } from '../ui/motion.js';
import { recent } from '../ui/recent.js';
import { greeting } from '../ui/scan-parts.js';

export async function chooser({ query }) {
  let live = [], failed = false;
  try { live = await getModules(); } catch { failed = true; }
  const byId = Object.fromEntries(live.map((m) => [m.id, m]));
  const area = AREAS[query.area];
  const ids = ORDER.filter((id) => !area || area.modules.includes(id));
  const tiles = ids.map((id) => tile(id, byId[id]));
  const [mine, picker] = await Promise.all([area ? null : recent(), failed || area ? null : noticed(tiles, ids)]);

  const page = h('div', { class: 'has-backdrop page' }, backdrop('anatomy', { veil: 0.2, at: '100% 0', className: 'page-backdrop' }),
    h('div', { class: 'wrap chooser' },
      h('div', { class: 'page-intro' },
        session.user && !area ? h('p', { class: 'hello' }, greeting()) : null,
        h('h1', {}, area ? `Scans for ${area.name.toLowerCase()}` : 'Choose a scan'),
        h('p', { class: 'lead' }, 'Each one takes a few seconds. Have your photo or your numbers ready.'),
        area ? h('p', {}, h('a', { class: 'chip is-on', href: '#/scan', 'aria-label': `Remove filter ${area.name}` }, area.name, icon('x', 14))) : null),
      failed ? h('p', { class: 'notice error', role: 'alert' }, icon('alert', 18),
        h('span', {}, 'The scans could not be loaded. Check your connection and reload the page.'))
        : [mine, picker, h('div', { class: 'tiles' }, tiles)]));
  requestAnimationFrame(() => stagger(tiles, 35));
  return page;
}

// Tap what you notice and the scans rearrange, best match first.
async function noticed(tiles, ids) {
  let known;
  try { known = await symptomData(); } catch { return null; }
  const list = known.symptoms, on = new Set(), says = h('div', { class: 'says', 'aria-live': 'polite' });
  const chips = list.map((s) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
    if (on.has(s.id)) on.delete(s.id); else on.add(s.id);
    e.currentTarget.setAttribute('aria-pressed', String(on.has(s.id)));
    update();
  } }, s.text));
  // Start with two or three from every part of the body, so nothing is hidden behind "more".
  const count = {}, early = new Set(list.filter((s) => (count[s.area] = (count[s.area] || 0) + 1) <= 2).map((s) => s.id));
  const of = (want) => chips.filter((_, i) => early.has(list[i].id) === want);
  const rest = h('div', { class: 'chips', hidden: true }, of(false));
  const label = () => (rest.hidden ? `Show ${rest.children.length} more` : 'Show fewer');
  const more = h('button', { type: 'button', class: 'btn btn-text btn-sm', 'aria-expanded': 'false', onclick: () => {
    rest.hidden = !rest.hidden; more.textContent = label(); more.setAttribute('aria-expanded', String(!rest.hidden));
  } }, label());
  const clearAll = h('button', { type: 'button', class: 'btn btn-text btn-sm', hidden: true, onclick: () => {
    on.clear(); chips.forEach((c) => c.setAttribute('aria-pressed', 'false')); update();
  } }, 'Clear');

  function update() {
    const { suggested, urgent } = rank(list, [...on], known.ready);
    const why = new Map(suggested.map((s) => [s.module, s.because]));
    const order = [...why.keys(), ...ids.filter((id) => !why.has(id))];
    flip(tiles, () => {
      tiles[0].parentNode.append(...order.map((id) => tiles[ids.indexOf(id)]));
      tiles.forEach((t, i) => {
        const b = why.get(ids[i]);
        t.classList.toggle('is-match', !!b);
        t.classList.toggle('is-dim', suggested.length > 0 && !b);
        t.because.textContent = b ? `Fits: ${b.join(', ').toLowerCase()}` : '';
        t.because.hidden = !b;
      });
    });
    clearAll.hidden = !on.size;
    clear(says).append(
      urgent.length ? h('p', { class: 'notice error' }, icon('alert', 18),
        h('span', {}, `${urgent.join(', ')}: this can be serious. If it is happening now, get medical help first. A scan here can wait.`)) : null,
      on.size && !suggested.length ? h('p', { class: 'small muted' }, 'That alone does not point to one scan. Add anything else you notice.') : null);
  }
  return h('section', { class: 'noticed' }, h('h2', {}, 'What do you notice?'), h('div', { class: 'chips' }, of(true)), rest, h('div', { class: 'row' }, more, clearAll), says);
}

function tile(id, live) {
  const c = MODULES[id], ready = !!(live && live.ready);
  const because = h('p', { class: 'tile-because small', hidden: true });
  const el = h(ready ? 'a' : 'div', { class: `tile ${ready ? '' : 'is-soon'}`, href: ready ? `#/scan/${id}` : null },
    h('span', { class: 'tile-mark' }, icon(c.icon, 28)),
    h('div', { class: 'tile-text' }, h('h3', {}, h('span', { class: 'title-part' }, c.name)), h('p', { class: 'muted' }, c.line),
      h('p', { class: 'tile-need small' }, ready ? c.hint : 'Coming soon. The model is not ready yet.'), because),
    ready ? arrow(20) : null);
  el.because = because;
  if (ready && canHover()) {                // the scan's own clip slides in from the side
    let peek = null;
    el.addEventListener('pointerenter', () => {
      if (!peek) { peek = clip(c.video, { mode: 'manual', priority: true, className: 'tile-peek' }); peek.setAttribute('aria-hidden', 'true'); el.append(peek); }
      peek.play();
    });
    el.addEventListener('pointerleave', () => peek && peek.pause());
  }
  return el;
}
