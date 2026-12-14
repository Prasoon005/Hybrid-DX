// Pieces shared by both kinds of scan page.
import { shortName } from '../lib/people.js';
import { MODULES, NEXT, pretty, spots } from '../content.js';
import { session } from '../api.js';
import { arrow } from './button.js';
import { clip } from './clip.js';
import { h, toast } from './dom.js';
import { icon } from './icon.js';
import { every, swapText } from './motion.js';

// Where am I: three stops and a bar that runs between them.
export function stepper(names) {
  const items = names.map((n, i) => h('li', {}, h('span', { class: 'stop' }, icon('check', 14), h('em', {}, String(i + 1))), n));
  const el = h('ol', { class: 'stepper' }, items);
  el.set = (at) => {
    el.style.setProperty('--at', String(at / (names.length - 1)));
    items.forEach((li, i) => {
      li.classList.toggle('is-done', i < at);
      li.classList.toggle('is-on', i === at);
      if (i === at) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  };
  el.set(0);
  return el;
}

// Before there is a result: the scan at work, and what it can name.
export function waiting(id, text) {
  const list = spots(id), word = h('h3', {}, list[0][0]), about = h('p', { class: 'muted' }, list[0][1]);
  const dots = h('div', { class: 'wait-dots', 'aria-hidden': 'true' }, list.map(() => h('i', {})));
  const el = h('div', { class: 'waiting' },
    h('div', { class: 'wait-view' }, clip(MODULES[id].video), h('i', { class: 'sweep', 'aria-hidden': 'true' }), h('p', { class: 'wait-tag small' }, text)),
    h('div', { class: 'wait-info' }, h('p', { class: 'small wait-kicker' }, 'It can spot'), word, about, list.length > 1 ? dots : null));
  let i = 0, hold = false;
  const mark = () => [...dots.children].forEach((d, j) => d.classList.toggle('is-on', j === i));
  mark();
  el.addEventListener('pointerenter', () => { hold = true; });
  el.addEventListener('pointerleave', () => { hold = false; });
  if (list.length > 1) every(3200, el, () => { if (hold) return; i = (i + 1) % list.length; swapText(word, list[i][0]); swapText(about, list[i][1]); mark(); });
  return el;
}

// Everything the scan knows, as a list you can walk through.
export function explorer(mod) {
  const c = MODULES[mod.id], entries = Object.entries(c.conditions);
  const recall = c.scoreTooHigh ? null : (mod.metrics || {}).recall;
  const title = h('h3', {}), text = h('p', { class: 'lead' }), found = h('p', { class: 'small muted' }), meter = h('div', { class: 'meter accent' }, h('i'));
  const buttons = entries.map(([k], i) => h('button', { type: 'button', role: 'tab', onclick: () => show(i), onpointerenter: (e) => { if (e.pointerType === 'mouse') show(i); } }, pretty(k)));
  const pane = h('div', { class: 'explore-pane', role: 'tabpanel' }, title, text, recall ? meter : null, recall ? found : null);
  const rail = h('div', { class: 'explore-rail', role: 'tablist', 'aria-label': 'Conditions' }, buttons);
  function show(i) {
    const [k, d] = entries[i];
    buttons.forEach((b, j) => b.setAttribute('aria-selected', String(i === j)));
    rail.style.setProperty('--row-y', `${buttons[i].offsetTop}px`); rail.style.setProperty('--row-h', `${buttons[i].offsetHeight || 48}px`);
    swapText(title, pretty(k)); swapText(text, d);
    if (recall) {
      const r = recall[k];
      meter.hidden = r == null;
      if (r != null) meter.firstChild.style.width = `${r * 100}%`;
      found.textContent = r == null ? 'Not measured on its own.' : `Found ${Math.round(r * 100)} of every 100 such images in testing.`;
    }
  }
  requestAnimationFrame(() => show(0));
  return h('section', { class: 'explore' }, h('h2', {}, mod.type === 'image' ? 'What it can tell apart' : 'What the answer means'), h('div', { class: 'explore-grid' }, rail, pane));
}

// A slowly pulsing marker on the backdrop figure, over the part this scan is about.
const ORGAN = { brain: [69, 10], hair: [69, 6], eye: [67.5, 19.5], skin: [60.5, 60], heart: [70, 61], xray: [68, 58], diabetes: [68, 66] };
export function organMarker(id) {
  const [x, y] = ORGAN[id] || [68, 50];
  const el = h('span', { class: 'organ', 'aria-hidden': 'true' }, h('i', {}));
  el.style.left = `${x}%`; el.style.top = `${y}%`;
  return el;
}

// After a result that deserves attention, what to check next and why.
export function nextScans(id, ready, base = '/scan') {
  const list = (NEXT[id] || []).filter(([to]) => ready.has(to));
  if (!list.length) return null;
  return h('div', { class: 'next' }, h('h3', {}, 'Worth checking next'),
    list.map(([to, why]) => h('a', { class: 'next-row', href: `#${base}/${to}` }, icon(MODULES[to].icon, 24),
      h('span', {}, h('b', {}, MODULES[to].name), h('span', { class: 'small muted' }, why)), arrow())));
}

export function copyButton(text) {
  if (!navigator.clipboard) return null;
  return h('button', { class: 'btn btn-quiet btn-sm', type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText(text); toast('Copied. You can paste it into a message or note.'); }
    catch { toast('Could not copy. Select the text and copy it yourself.'); }
  } }, icon('file', 16), 'Copy result');
}

// "Good evening, Rahul"
export function greeting() {
  const t = new Date().getHours();
  const part = t < 5 ? 'Hello' : t < 12 ? 'Good morning' : t < 17 ? 'Good afternoon' : 'Good evening';
  return session.user ? `${part}, ${shortName(session.user.name)}` : part;
}

// The browser tab says what is going on while a scan runs in the background.
let resetTitle = 0;
export function tabStatus(text) {
  clearTimeout(resetTitle);
  document.title = text ? `${text} | Hybrid DX` : 'Hybrid DX';
  if (text === 'Result ready') resetTitle = setTimeout(() => { document.title = 'Hybrid DX'; }, 6000);
}
