import { MODULES } from '../content.js';

// Names, ages and the order of a doctor's patients.

const ORDER = ['high', 'moderate', 'low', null];
const SEX = { M: 'Male', F: 'Female' };
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const newest = (a, b) => new Date(b.last_scan_at || 0) - new Date(a.last_scan_at || 0);

// Who needs a look first: by their worst newest result (the server decides it),
// newest scan first within each. Patients with nothing to judge come last.
export const groups = (patients) => ORDER.map((level) => ({ level, patients: patients.filter((p) => (p.attention?.level ?? null) === level).sort(newest) }))
  .filter((g) => g.patients.length);

// Where that level came from: "Diabetes scan, 80%" or the combined report.
export function because({ attention: a }) {
  if (!a) return '';
  return a.module ? `${MODULES[a.module].name} scan, ${Math.round(a.risk * 100)}%` : 'Latest combined report';
}

export const byName = (patients, typed) => patients.filter((p) => plain(p.name).includes(plain(typed)));

// "Male, about 35". Only the birth year is known, so the age can be one year off.
export function about({ sex, birth_year }, year = new Date().getFullYear()) {
  const words = [SEX[sex], birth_year && `about ${year - birth_year}`].filter(Boolean).join(', ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The first name, kept together with a title: "Dr. Meera".
export function shortName(name) {
  const parts = name.trim().split(/\s+/);
  return parts.slice(0, /^dr\.?$/i.test(parts[0]) ? 2 : 1).join(' ');
}
