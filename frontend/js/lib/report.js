// Wording and order for the combined report. The numbers and levels always come
// from backend/fusion.py; nothing is worked out again here.
import { pretty } from '../content.js';

const pc = (p) => Math.round(p * 100);
const ORDER = { high: 0, moderate: 1, low: 2 };
const TITLE = { high: 'See a doctor soon', moderate: 'Worth a check-up', low: 'Nothing stands out' };

export const match = (s) => `${s.unsure ? 'Not sure, closest match' : 'Most likely'}: ${pretty(s.finding)}`;
export const title = (overall) => TITLE[overall] || 'Your report';

export function sections(f) {
  const rank = (s) => ORDER[s.level] ?? 3;
  return { checked: f.systems.filter((s) => s.checked).sort((a, b) => rank(a) - rank(b) || (b.p_final || 0) - (a.p_final || 0)),
    missing: f.systems.filter((s) => !s.checked) };
}

// What other results did to this one, or null when the shown number stays the same.
export function change(s) {
  if (s.p_raw == null || pc(s.p_raw) === pc(s.p_final)) return null;
  return { from: `${pc(s.p_raw)}%`, to: `${pc(s.p_final)}%` };
}

const NAME = { metabolic: 'Blood sugar', cardiovascular: 'Heart and circulation', vision: 'Signs of diabetic retinopathy' };
export const describe = (l) => ({ source: NAME[l.source], sourceRisk: `${pc(l.p_source)}%`, target: NAME[l.target], from: `${pc(l.before)}%`, to: `${pc(l.after)}%` });

// One link in words, as [source, text, target, text] so the names can be set in bold.
export function sentence(l) {
  const d = describe(l), target = d.target.toLowerCase();
  return d.from === d.to ? [d.source, ` at ${d.sourceRisk} also points to `, target, `, which was already at ${d.to}.`]
    : [d.source, ` at ${d.sourceRisk} raised `, target, ` from ${d.from} to ${d.to}.`];
}

export function spoken(f) {
  const lines = sections(f).checked.map((s) => {
    const c = change(s);
    return s.level ? `${s.name}: ${s.level}, ${pc(s.p_final)} percent${c ? `, raised from ${pc(s.p_raw)}` : ''}.` : `${s.name}: ${s.unsure ? 'not sure, closest match' : 'most like'} ${pretty(s.finding)}.`;
  });
  return [f.summary, ...lines, ...f.recommendations.map((r) => r.text), 'This is not a diagnosis. Please see a doctor about any health concern.'].join(' ');
}

export const fuseBody = (results) => ({ scans: Object.values(results).map(({ module, label, probabilities, unsure }) => ({ module, label, probabilities, ...(unsure ? { unsure } : {}) })) });
