// One risk over time, drawn across the three levels. The numbers are always on
// the page as well: beside the chart for the point in hand, and in a table below.
import { level } from '../content.js';
import { day } from '../lib/history.js';
import { h, pct } from './dom.js';
import { reduced } from './motion.js';
import { shortDay, ticks } from '../lib/stats.js';

const BANDS = [['high', 'High', 'over 60%', 1, 0.6], ['mod', 'Moderate', '30% to 60%', 0.6, 0.3], ['low', 'Low', 'under 30%', 0.3, 0]];
const PAD = { top: 10, right: 16, bottom: 34 };

// onPoint(point) runs for the point in hand: the newest one until another is pointed at.
export function trendChart(points, { label, onPoint = () => {}, onOpen = () => {} }) {
  const svg = h('svg:svg', { class: 'trend-art', 'aria-hidden': 'true' });
  const el = h('div', { class: 'trend-chart', role: 'slider', tabindex: '0', 'aria-label': `${label} over time. Use the arrow keys to move between scans.`,
    'aria-valuemin': 1, 'aria-valuemax': points.length }, svg);
  const last = points.length - 1;
  let at = last, places = [], dots = [], cross = null, width = 0, drawn = false;

  function choose(i) {
    at = Math.max(0, Math.min(last, i));
    const p = points[at];
    el.setAttribute('aria-valuenow', String(at + 1));
    el.setAttribute('aria-valuetext', `${day(p.at)}: ${pct(p.risk)}, ${level(p.risk).name.toLowerCase()}${p.unsure ? ', the model was not sure' : ''}`);
    dots.forEach((d, j) => d.classList.toggle('is-on', j === at));
    if (cross) cross.style.transform = `translateX(${places[at][0]}px)`;
    onPoint(p);
  }

  function draw() {
    const w = el.clientWidth, hgt = el.clientHeight;
    if (!w || w === width) return;
    width = w;
    const narrow = w < 520, left = narrow ? 78 : 116, right = w - PAD.right, bottom = hgt - PAD.bottom;
    const first = +new Date(points[0].at), span = +new Date(points[last].at) - first;
    const y = (r) => PAD.top + (1 - r) * (bottom - PAD.top);
    const from = left + 18, to = right - 10;
    places = points.map((p) => [span ? from + ((new Date(p.at) - first) / span) * (to - from) : (from + to) / 2, y(p.risk)]);
    const crowded = points.length > (to - from) / 16;
    const text = (cls, x, at_, words, anchor = 'start') => h('svg:text', { class: cls, x, y: at_, 'text-anchor': anchor }, words);

    const bands = BANDS.map(([id, name, range, hi, lo]) => [
      h('svg:rect', { class: `band-${id}`, x: left, y: y(hi) + 1, width: right - left, height: y(lo) - y(hi) - 2, rx: 4 }),
      text('trend-name', 0, y(hi) + 20, name), narrow ? null : text('trend-range', 0, y(hi) + 38, range)]);
    const line = last ? h('svg:path', { class: `trend-line ${drawn ? '' : 'is-new'}`, pathLength: 1, d: `M${places.map((p) => p.join(' ')).join('L')}` }) : null;
    cross = h('svg:line', { class: 'trend-cross', x1: 0, x2: 0, y1: PAD.top, y2: bottom });
    dots = places.map(([cx, cy], i) => h('svg:circle', { class: `trend-dot ${crowded && i !== last ? 'is-small' : ''} ${points[i].unsure ? 'is-unsure' : ''}`, cx, cy, r: 5 }));
    const days = [day(points[0].at), day(points[last].at)];
    const ends = days[0] === days[1] ? [text('trend-range', (from + to) / 2, hgt - 10, days[0], 'middle')]
      : [text('trend-range', left, hgt - 10, days[0]), text('trend-range', right, hgt - 10, days[1], 'end')];
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    svg.replaceChildren(...[...bands.flat(), cross, line, ...dots, ...ends].filter(Boolean));
    if (!drawn && !reduced()) dots.forEach((d, i) => d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 900 * (i / points.length), fill: 'backwards' }));
    drawn = true;
    choose(at);
  }

  const nearest = (e) => {
    const x = e.clientX - el.getBoundingClientRect().left;
    return places.reduce((best, [px], i) => (Math.abs(px - x) < Math.abs(places[best][0] - x) ? i : best), 0);
  };
  el.addEventListener('pointermove', (e) => { if (places.length) choose(nearest(e)); });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') choose(last); });
  el.addEventListener('click', (e) => {          // a finger picks a point; a mouse is already on it, so it opens it
    if (!places.length) return;
    choose(nearest(e));
    if (e.pointerType === 'mouse') onOpen(points[at]);
  });
  el.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); choose(to); } else if (e.key === 'Enter') onOpen(points[at]);
  });
  new ResizeObserver(draw).observe(el);
  return el;
}

// The same numbers as a table, for anyone who would rather read them.
export const trendTable = (points, label) => h('table', { class: 'numbers' }, h('caption', { class: 'sr-only' }, `${label}, oldest first`),
  h('thead', {}, h('tr', {}, ['Date', 'Risk', 'Level'].map((t) => h('th', { scope: 'col' }, t)))),
  h('tbody', {}, points.map((p) => h('tr', {}, h('th', { scope: 'row' }, h('a', { href: `#/record/${p.id}` }, day(p.at))),
    h('td', { class: 'num' }, pct(p.risk)), h('td', {}, level(p.risk).name)))));

/* ---------- the admin's charts ---------- */
const scansWord = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'scan' : 'scans'}`;

// Scans per day as one wide line. The day in hand is said above the chart; the
// arrow keys move along it, and the same numbers are in dayTable for reading.
export function dayLine(days) {
  const svg = h('svg:svg', { class: 'day-art', 'aria-hidden': 'true' });
  const said = h('p', { class: 'day-read', 'aria-hidden': 'true' });
  const el = h('div', { class: 'day-chart', role: 'slider', tabindex: '0', 'aria-label': 'Scans each day. Use the arrow keys to move between days.',
    'aria-valuemin': 1, 'aria-valuemax': days.length }, svg);
  const last = days.length - 1;
  let at = last, places = [], marker = null, cross = null, width = 0, drawn = false;

  function choose(i) {
    at = Math.max(0, Math.min(last, i));
    const d = days[at], words = `${shortDay(d.date)}: ${scansWord(d.scans)}`;
    el.setAttribute('aria-valuenow', String(at + 1));
    el.setAttribute('aria-valuetext', words);
    said.replaceChildren(h('b', {}, shortDay(d.date)), ` ${scansWord(d.scans)}`);
    if (marker) { marker.setAttribute('cx', places[at][0]); marker.setAttribute('cy', places[at][1]); }
    if (cross) cross.style.transform = `translateX(${places[at][0]}px)`;
  }

  function draw() {
    const w = el.clientWidth, hgt = el.clientHeight;
    if (!w || w === width) return;
    width = w;
    const scale = ticks(Math.max(...days.map((d) => d.scans))), top = scale.at(-1);
    const left = 44, right = w - 8, ceil = 8, floor = hgt - 30;
    const x = (i) => (last ? left + (i / last) * (right - left) : (left + right) / 2);
    const y = (n) => floor - (n / top) * (floor - ceil);
    places = days.map((d, i) => [x(i), y(d.scans)]);
    const text = (cls, tx, ty, words, anchor) => h('svg:text', { class: cls, x: tx, y: ty, 'text-anchor': anchor }, words);
    const grid = scale.map((n) => [h('svg:line', { class: n ? 'day-grid' : 'day-base', x1: left, x2: right, y1: y(n), y2: y(n) }),
      text('day-tick', left - 10, y(n) + 4, n.toLocaleString('en-US'), 'end')]);
    const path = places.map((p) => p.join(' ')).join('L');
    const area = last ? h('svg:path', { class: 'day-area', d: `M${left} ${floor}L${path}L${right} ${floor}Z` }) : null;
    const line = last ? h('svg:path', { class: `day-line ${drawn ? '' : 'is-new'}`, pathLength: 1, d: `M${path}` }) : null;
    const dots = days.length <= 31 ? places.map(([cx, cy]) => h('svg:circle', { class: 'day-dot', cx, cy, r: 3 })) : [];
    cross = h('svg:line', { class: 'trend-cross', x1: 0, x2: 0, y1: ceil, y2: floor });
    marker = h('svg:circle', { class: 'day-marker', r: 6 });
    const ends = last ? [text('day-tick', left, hgt - 8, shortDay(days[0].date), 'start'), text('day-tick', right, hgt - 8, shortDay(days[last].date), 'end')]
      : [text('day-tick', (left + right) / 2, hgt - 8, shortDay(days[0].date), 'middle')];
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    svg.replaceChildren(...[...grid.flat(), area, cross, line, ...dots, marker, ...ends].filter(Boolean));
    drawn = true;
    choose(at);
  }

  const nearest = (e) => {
    const px = e.clientX - el.getBoundingClientRect().left;
    return places.reduce((best, [qx], i) => (Math.abs(qx - px) < Math.abs(places[best][0] - px) ? i : best), 0);
  };
  el.addEventListener('pointermove', (e) => { if (places.length) choose(nearest(e)); });
  el.addEventListener('pointerdown', (e) => { if (places.length) choose(nearest(e)); });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') choose(last); });
  el.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); choose(to); }
  });
  new ResizeObserver(draw).observe(el);
  return h('div', { class: 'day-wrap' }, said, el);
}

export const dayTable = (days) => h('table', { class: 'numbers' }, h('caption', { class: 'sr-only' }, 'Scans each day, oldest first'),
  h('thead', {}, h('tr', {}, ['Day', 'Scans'].map((t) => h('th', { scope: 'col' }, t)))),
  h('tbody', {}, days.map((d) => h('tr', {}, h('th', { scope: 'row' }, shortDay(d.date)), h('td', { class: 'num' }, d.scans.toLocaleString('en-US'))))));

// One row per item: name, a bar as long as its share of the largest, the number, and a note.
// rows: [{ name, value, note }]
export function barRows(rows) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  return h('ul', { class: 'bar-rows' }, rows.map((r) => {
    const bar = h('span', { class: 'bar-track', 'aria-hidden': 'true' }, h('span', { class: `bar-fill ${r.value ? '' : 'is-empty'}` }));
    bar.style.setProperty('--share', String(r.value / most));
    return h('li', {}, h('span', { class: 'bar-name' }, r.name), bar, h('span', { class: 'bar-value num' }, r.value.toLocaleString('en-US')),
      h('span', { class: 'bar-note small muted' }, r.note || ''));
  }));
}

// How finished checks came out: one bar split by level, with the numbers written under it.
export function levelSplit(levels) {
  const parts = [['low', 'Low', 'ok'], ['moderate', 'Moderate', 'amber'], ['high', 'High', 'red']];
  const total = parts.reduce((n, [k]) => n + levels[k], 0);
  if (!total) return h('p', { class: 'muted' }, 'No finished checks in this time.');
  const bar = h('div', { class: 'levels-bar', 'aria-hidden': 'true' }, parts.filter(([k]) => levels[k]).map(([k, , tone]) => {
    const seg = h('span', { class: `levels-part tone-${tone}` });
    seg.style.setProperty('--share', String(levels[k]));
    return seg;
  }));
  return h('div', { class: 'levels-wrap' }, bar, h('ul', { class: 'levels-key' }, parts.map(([k, name, tone]) =>
    h('li', {}, h('span', { class: `levels-swatch tone-${tone}`, 'aria-hidden': 'true' }), `${name} `, h('b', { class: 'num' }, levels[k].toLocaleString('en-US')),
      h('span', { class: 'muted' }, ` ${Math.round((levels[k] / total) * 100)}%`)))));
}
