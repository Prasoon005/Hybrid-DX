// "Your health over time": one risk drawn across its levels, then everything
// you have saved by month, with your doctor's notes under what they are about.
import { api, session } from '../api.js';
import { go } from '../app.js';
import { level, MODULES, ORDER } from '../content.js';
import { answer, compareLast, day, timeline, trends } from '../lib/history.js';
import { title } from '../lib/report.js';
import { arrow } from '../ui/button.js';
import { trendChart, trendTable } from '../ui/chart.js';
import { h, pct } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { message, signInFirst } from '../ui/message.js';
import { noteBlock } from '../ui/notes.js';
import { profile } from '../ui/profile.js';

const STEP = 20;            // rows shown before "Show older results"
const TONE = { high: 'level-high', moderate: 'level-mod', low: 'level-low' };

export async function historyPage() {
  const ask = () => signInFirst('Sign in to see your history', '/history');
  if (!session.user) return ask();
  if (session.user.role !== 'patient') return message('Only patients have a history', 'Scans run from this account are not saved.');
  try { return h('div', { class: 'wrap past' }, h('h1', {}, 'Your health over time'), historyBody(await api('/api/history'))); }
  catch (e) { return e.status === 401 ? ask() : message('Your history could not be loaded', 'Check your connection and reload the page.'); }
}

export function historyBody(data, { doctor = false } = {}) {
  const details = doctor ? null : profile(data.patient);
  if (!data.scans.length) {
    return h('div', { class: 'past-grid' }, h('div', { class: 'page-intro' }, h('h2', {}, 'No scans yet'),
      doctor ? h('p', { class: 'lead' }, 'Scans appear here once the patient runs one.')
        : [h('p', { class: 'lead' }, 'Run your first check while signed in, and every result is kept here.'), h('a', { class: 'btn btn-primary', href: '#/check' }, 'Start a check', arrow())]), details);
  }
  return h('div', { class: 'past-body' }, trendSection(data.scans), h('div', { class: 'past-grid' }, timelineSection(data), details));
}

function trendSection(scans) {
  const all = trends(scans);
  if (!all.length) return null;
  const value = h('p', { class: 'trend-value' }), about = h('p', { class: 'trend-about' }), link = h('a', { class: 'small' }, 'Open this scan');
  const words = h('p', { class: 'trend-words' }), plot = h('div', { class: 'trend-plot' }), table = h('div', { class: 'body' });
  const names = h('div', { class: 'trend-names', role: 'group', 'aria-label': 'Which risk to show' });

  function show({ module, points }) {
    const name = `${MODULES[module].name} risk`;
    [...names.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === module)));
    const onPoint = (p) => {
      const lv = level(p.risk), change = compareLast(points.slice(0, points.indexOf(p) + 1));       // up to the point in hand
      words.textContent = change ? `${change.words}.` : points.length > 1 ? `The first of ${points.length} scans.` : 'One scan so far. The next one will show what changed.';
      value.textContent = pct(p.risk);
      about.replaceChildren(h('b', { class: `level-${lv.id}` }, lv.name), `, ${day(p.at)}`, p.unsure ? h('span', { class: 'small muted trend-doubt' }, 'The model was not sure') : '');
      link.href = `#/record/${p.id}`;
    };
    plot.replaceChildren(trendChart(points, { label: name, onPoint, onOpen: (p) => go(`/record/${p.id}`) }));
    table.replaceChildren(trendTable(points, name));
  }
  names.append(...all.map((t) => h('button', { type: 'button', 'data-m': t.module, onclick: () => show(t) }, icon(MODULES[t.module].icon, 22), MODULES[t.module].name)));
  show(all[0]);
  return h('section', { class: 'trend', 'aria-label': 'Risk over time' }, names,
    h('div', { class: 'trend-read' }, value, about, words, link), plot,
    h('details', { class: 'disclosure' }, h('summary', {}, 'See the numbers', icon('chevron-down', 18)), table));
}

function timelineSection(data) {
  let kind = 'all', room = STEP;
  const list = h('div', { class: 'months' }), more = h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { room += STEP; draw(); } }, 'Show older results');
  const kinds = [['all', 'Everything'], ...(data.reports.length ? [['reports', 'Reports']] : []),
    ...ORDER.filter((m) => data.scans.some((s) => s.module === m)).map((m) => [m, MODULES[m].name])];
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, kinds.map(([id, name]) =>
    h('button', { class: 'chip', type: 'button', 'data-k': id, onclick: () => { kind = id; room = STEP; draw(); } }, name)));

  function draw() {
    [...chips.children].forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.k === kind)));
    const months = timeline(data, kind);
    let left = room;
    list.replaceChildren();
    for (const { month, items } of months) {
      if (left <= 0) break;
      list.append(h('section', { class: 'month' }, h('h3', {}, month), h('ul', {}, items.slice(0, left).map(entry))));
      left -= items.length;
    }
    more.hidden = months.reduce((n, m) => n + m.items.length, 0) <= room;
  }
  draw();
  return h('section', { class: 'saved' }, h('h2', {}, 'Scans and reports'), kinds.length > 2 ? chips : null, list, more);
}

function entry(i) {
  const c = i.kind === 'scan' ? MODULES[i.module] : null;
  const tone = !c ? TONE[i.overall] || '' : c.fields ? `level-${level(i.risk).id}` : '';
  return h('li', {}, h('a', { class: 'entry', href: c ? `#/record/${i.id}` : `#/report/${i.id}` }, icon(c ? c.icon : 'layers', 26),
    h('span', { class: 'entry-text' }, h('b', {}, c ? c.name : 'Combined report'), h('span', { class: tone }, c ? answer(i) : title(i.overall))),
    h('span', { class: 'small muted' }, new Date(i.created_at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })), icon('arrow-right', 18)),
    noteBlock(c ? { scan_id: i.id } : { report_id: i.id }, i.notes));
}
