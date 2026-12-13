// Turn a few typed words into scans. Symptoms are ranked by the shared rule in rank.js;
// scan names and the conditions they know are matched as well.
import { MODULES, ORDER, spots } from '../content.js';
import { rank } from './rank.js';

const SKIP = new Set(['a', 'i', 'my', 'the', 'is', 'am', 'are', 'have', 'has', 'in', 'on', 'of', 'and', 'or', 'with', 'to', 'it',
  'me', 'for', 'feel', 'feeling', 'very', 'that', 'not', 'will', 'been', 'get', 'getting', 'some', 'when', 'most', 'days', 'over']);
const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 1 && !SKIP.has(w));

// "itchy" should find "itches": longer words count as alike when they start the same.
const alike = (typed, w) => w.startsWith(typed) || (typed.length > 4 && w.length > 4 && w.startsWith(typed.slice(0, 4)));

export function search(text, { symptoms, ready }) {
  const typed = words(text);
  if (!typed.length) return { hits: [], urgent: [] };
  const score = (s) => { const w = words(s); return typed.filter((t) => w.some((x) => alike(t, x))).length; };

  const scored = symptoms.map((s) => [s, score(s.text)]).filter(([, n]) => n);
  const best = Math.max(0, ...scored.map(([, n]) => n));
  const matched = scored.filter(([, n]) => n === best).map(([s]) => s.id);
  const ranked = rank(symptoms, matched, ready);

  const found = new Map(ranked.suggested.map((r) => [r.module, r.because.slice(0, 2).join(', ')]));
  for (const id of ORDER) {
    if (!ready.has(id) || found.has(id)) continue;
    const condition = spots(id).find(([name]) => score(name));
    if (score(MODULES[id].name)) found.set(id, MODULES[id].line);
    else if (condition) found.set(id, `${condition[0]}: ${condition[1]}`);
  }
  return { hits: [...found].slice(0, 5), urgent: ranked.urgent };
}
