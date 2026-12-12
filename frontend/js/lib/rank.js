// Symptom ranking for instant updates. Same rule as backend/routing.py; keep both in step.
const MIN_WEIGHT = 2;                   // one weak hint is not enough to suggest a scan
const NUDGE_AGE = 45, NUDGED = ['heart', 'diabetes'];

export function rank(catalogue, ids, ready, age = null) {
  const wanted = new Set(ids);
  const picked = catalogue.filter((s) => wanted.has(s.id));
  const totals = {}, reasons = {};
  for (const s of picked) {
    for (const [module, weight] of Object.entries(s.weights)) {
      totals[module] = (totals[module] || 0) + weight;
      (reasons[module] ||= []).push([weight, s.text]);
    }
  }
  if (age != null && age > NUDGE_AGE) for (const m of NUDGED) if (m in totals) totals[m] += 1;

  const suggested = Object.entries(totals)
    .filter(([m, total]) => total >= MIN_WEIGHT && ready.has(m))
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .map(([module, total]) => ({
      module,
      score: Math.min(1, total / (3 * picked.length)),
      because: reasons[module].sort((a, b) => b[0] - a[0]).map(([, text]) => text)
    }));
  return { suggested, urgent: picked.filter((s) => s.urgent).map((s) => s.text) };
}
