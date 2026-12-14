// Past scans put in order and into words. Every risk and level comes from the
// server; nothing is worked out again here.
import { headline, level, MODULES, ORDER } from '../content.js';

const pc = (p) => `${Math.round(p * 100)}%`;
const when = (iso, parts) => new Date(iso).toLocaleDateString('en-IN', parts);

// "8 November", with the year only when it is not the year of `beside` (now, unless given).
export function day(iso, beside = Date.now()) {
  const same = new Date(iso).getFullYear() === new Date(beside).getFullYear();
  return when(iso, { day: 'numeric', month: 'long', ...(same ? {} : { year: 'numeric' }) });
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function ago(iso) {
  const s = (new Date(iso) - Date.now()) / 1000;
  for (const [unit, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), unit);
  return 'just now';
}

// One kind of scan over time, oldest first. Scans without a risk score have no trend.
export const trend = (scans, module) => scans.filter((s) => s.module === module && s.risk != null)
  .map((s) => ({ at: s.created_at, risk: s.risk, id: s.id, unsure: !!s.unsure })).sort((a, b) => new Date(a.at) - new Date(b.at) || a.id - b.id);

// Every kind that has a trend, the one with the most scans first.
export const trends = (scans) => ORDER.map((module) => ({ module, points: trend(scans, module) }))
  .filter((t) => t.points.length).sort((a, b) => b.points.length - a.points.length);

// What changed since the scan before. It says up or down, never better or worse:
// two scans are too few to judge someone's health by.
export function compareLast(points) {
  if (points.length < 2) return null;
  const [before, now] = points.slice(-2), from = pc(before.risk), to = pc(now.risk);
  const since = when(before.at) === when(now.at) ? 'on the same day' : `since ${day(before.at, now.at)}`;
  return { from, to, words: from === to ? `Same as last time, ${to}` : `${now.risk > before.risk ? 'Up' : 'Down'} from ${from} to ${to} ${since}` };
}

// Scans and reports together, newest first, in months. filter: all, reports or a scan's id.
export function timeline({ scans, reports }, filter = 'all') {
  const items = [...scans.filter((s) => MODULES[s.module]).map((s) => ({ ...s, kind: 'scan' })), ...reports.map((r) => ({ ...r, kind: 'report' }))]
    .filter((i) => filter === 'all' || (filter === 'reports' ? i.kind === 'report' : i.module === filter))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const months = new Map();
  for (const i of items) {
    const month = when(i.created_at, { month: 'long', year: 'numeric' });
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(i);
  }
  return [...months].map(([month, group]) => ({ month, items: group }));
}

// One past scan in a few words: "High risk, 68%" or "Most likely: Psoriasis".
export const answer = (s) => (MODULES[s.module].fields ? `${level(s.risk).name} risk, ${pc(s.risk)}` : headline(s.module, s));

// The numbers a scan was made from, as [name, value].
export function readings(module, inputs) {
  const { fields = {}, options = {} } = MODULES[module];
  return Object.entries(inputs || {}).map(([key, value]) => {
    const [name, unit] = fields[key] || [key, ''];
    return [name, value == null || value === '' ? 'Not given' : (options[key] || {})[value] ?? `${value} ${unit}`.trim()];
  });
}
