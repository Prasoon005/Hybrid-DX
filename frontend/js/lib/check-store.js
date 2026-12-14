// The check in progress, kept for this browser tab only. It remembers who it
// belongs to: signing in carries a guest's symptoms over but not their results,
// and nobody is ever shown another person's check.
import { session } from '../api.js';
import { headline } from '../content.js';

const KEY = 'hdx-check';
const EMPTY = { symptoms: [], areas: [], sessionId: null, modules: [], results: {} };
const me = () => (session.user ? session.user.id : null);
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

function read() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY));
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    return { symptoms: list(v.symptoms), areas: list(v.areas), modules: list(v.modules), sessionId: v.sessionId ?? null, owner: v.owner ?? null,
      results: v.results && typeof v.results === 'object' && !Array.isArray(v.results) ? v.results : {} };
  } catch { return null; }
}
function write(check) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...check, owner: me() })); } catch { /* storage unavailable */ } }

export function clearCheck() { try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ } }

export function getCheck() {
  const stored = read();
  if (!stored) return null;
  const { owner, ...check } = stored;
  if (owner === me()) return check;
  if (owner !== null) { clearCheck(); return null; }
  const kept = { ...EMPTY, symptoms: check.symptoms, areas: check.areas };
  write(kept);
  return kept;
}

export function saveCheck(patch) { write({ ...EMPTY, ...getCheck(), ...patch }); }

// Keep every probability: the combined report needs them all, not the top three.
export function addResult(module, r) {
  const check = getCheck();
  if (!check) return;
  saveCheck({ modules: [...new Set([...check.modules, module])], results: { ...check.results, [module]: {
    module, label: r.label, probabilities: r.probabilities.map((p) => ({ label: p.label, probability: p.probability })),
    headline: headline(module, r), scan_id: r.scan_id || null, ...(r.unsure ? { unsure: true } : {}) } } });
}

session.onChange(getCheck);             // settle it the moment someone signs in or out
