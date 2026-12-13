// The seven scans as one large list. Pointing at a name makes a screen swing out
// of it, showing that scan at work and what it can spot. On touch screens the
// screen opens under the name instead.
import { MODULES, ORDER, spots } from '../content.js';
import { arrow } from './button.js';
import { canHover, clip, motionOn } from './clip.js';
import { clear, h, pct } from './dom.js';
import { icon } from './icon.js';
import { every, reduced, swapText } from './motion.js';
import { chase } from './pointer.js';

export function scanIndex(byId) {
  const rows = ORDER.map((id) => row(id, byId[id]));
  const el = h('div', { class: 'index' }, h('ul', { class: 'index-list' }, rows.map((r) => h('li', {}, r))));
  if (canHover()) popout(el, rows);
  else rows.forEach((r, i) => drawer(r, ORDER[i], byId[ORDER[i]]));
  return el;
}

function row(id, live) {
  const c = MODULES[id], ready = !!(live && live.ready), m = (live && live.metrics) || {};
  return h(ready ? 'a' : 'div', { class: `index-row ${ready ? '' : 'is-soon'}`, href: ready ? `#/scan/${id}` : null, 'data-title': ready ? '' : null },
    h('h3', { class: 'index-name' }, icon(c.icon, 30), h('span', { class: 'title-part' }, c.name)),
    h('div', { class: 'index-text' }, h('p', {}, c.line),
      h('p', { class: 'small muted' }, ready
        ? (m.test_accuracy && !c.scoreTooHigh ? `Right ${pct(m.test_accuracy, 1)} of the time in testing` : 'Its test score is likely too high, so we leave it out')
        : 'Coming soon')),
    ready ? arrow(22) : null);
}

// The line under the picture: "Can spot" and one condition after another.
function ticker() {
  const word = h('b', {}), count = h('span', { class: 'num' });
  const el = h('div', { class: 'pop-line' }, h('span', {}, 'Can spot'), word, count);
  let list = [], i = 0;
  const put = () => { swapText(word, list[i][0]); count.textContent = `${i + 1}/${list.length}`; };
  el.load = (id) => { list = spots(id); i = 0; put(); };
  every(1500, el, () => { if (list.length > 1 && el.offsetParent) { i = (i + 1) % list.length; put(); } });
  return el;
}

function popout(el, rows) {
  const track = h('div', { class: 'reel-track' });
  const line = ticker();
  const screen = h('div', { class: 'pop' }, h('div', { class: 'pop-view' }, track, h('i', { class: 'sweep' })), line);
  const win = h('div', { class: 'reel', 'aria-hidden': 'true' }, screen);
  let clips = null, shown = -1, timer = 0;
  el.append(win);

  const to = chase({ x: 0, y: 0 }, (p, goal) => {
    win.style.translate = `${p.x}px ${p.y}px`;
    const tiltY = Math.max(-16, Math.min(16, (goal.x - p.x) * 0.3 + p.x * 0.12)), tiltX = Math.max(-12, Math.min(12, (p.y - goal.y) * 0.12));
    win.style.setProperty('--ty', `${tiltY}deg`);
    win.style.setProperty('--tx', `${tiltX}deg`);
  }, 0.14);

  function show(i) {
    if (!clips) { clips = ORDER.map((id) => clip(MODULES[id].video, { mode: 'manual', priority: true })); track.append(...clips); }
    const first = !win.classList.contains('is-on');
    win.classList.add('is-on');
    if (i === shown) { clips[i].play(); return; }
    shown = i;
    line.load(ORDER[i]);
    track.classList.toggle('no-slide', first || reduced());
    track.style.transform = `translateY(${-100 * i}%)`;
    clearTimeout(timer);                      // skip videos the cursor only passes over
    timer = setTimeout(() => clips.forEach((c, j) => (j === i ? c.play() : c.pause())), 120);
  }
  function hide() { win.classList.remove('is-on'); clearTimeout(timer); if (clips) clips.forEach((c) => c.pause()); }

  // The screen lives in the empty middle column, so it never covers the words.
  function follow(x, y, jump) {
    const r = el.getBoundingClientRect();
    const high = win.offsetHeight, top = Math.max(88, Math.min(window.innerHeight - high - 16, y - high / 2));   // stay fully on screen
    to({ x: ((x - r.left) / r.width - 0.5) * 90, y: top - r.top }, jump || reduced());
  }
  rows.forEach((r, i) => {
    r.addEventListener('pointerenter', (e) => { const fresh = !win.classList.contains('is-on'); show(i); follow(e.clientX, e.clientY, fresh); });
    r.addEventListener('focus', () => {
      if (!r.matches(':focus-visible')) return;
      const b = r.getBoundingClientRect(); show(i); follow(b.left + b.width / 2, b.top + b.height / 2, true);
    });
  });
  el.addEventListener('pointermove', (e) => follow(e.clientX, e.clientY), { passive: true });
  el.addEventListener('pointerleave', hide);
  el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget)) hide(); });
}

function drawer(r, id, live) {
  if (!(live && live.ready)) return;
  const inner = h('div', { class: 'drawer-in' }), box = h('div', { class: 'drawer', id: `drawer-${id}` }, inner);
  let media = null;
  r.after(box);
  r.setAttribute('role', 'button'); r.setAttribute('aria-expanded', 'false'); r.setAttribute('aria-controls', box.id);
  r.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const open = !box.classList.contains('is-open');
    document.querySelectorAll('.drawer.is-open').forEach((d) => d.shut());
    if (!open) return;
    if (!media) {
      const line = ticker();
      media = clip(MODULES[id].video, { mode: 'manual', priority: true });
      clear(inner).append(h('div', { class: 'pop' }, h('div', { class: 'pop-view' }, media, motionOn() ? h('i', { class: 'sweep' }) : null), line),
        h('a', { class: 'btn btn-primary', href: `#/scan/${id}` }, MODULES[id].action, arrow()));
      line.load(id);
    }
    box.classList.add('is-open'); r.setAttribute('aria-expanded', 'true'); media.play();
  });
  box.inert = false;
  box.shut = () => { box.classList.remove('is-open'); r.setAttribute('aria-expanded', 'false'); if (media) media.pause(); };
}
