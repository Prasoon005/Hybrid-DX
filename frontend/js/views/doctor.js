// A doctor's patients, the ones who need a look first at the top, and one
// patient's whole history with room to write a note.
import { api, session } from '../api.js';
import { about, because, byName, groups } from '../lib/people.js';
import { ago } from '../lib/history.js';
import { h } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { message, signInFirst } from '../ui/message.js';
import { historyBody } from './history.js';

const LEVEL = { high: ['High risk', 'level-high'], moderate: ['Moderate risk', 'level-mod'], low: ['Low risk', 'level-low'] };
const FILTER_FROM = 9;          // a shorter list is quicker to read than to search

// Runs a doctor's page, or says why it cannot be shown.
async function asDoctor(path, page) {
  const ask = () => signInFirst('Sign in to see your patients', path);
  if (!session.user) return ask();
  if (session.user.role !== 'doctor') return message('Only doctors have patients here', h('a', { href: '#/' }, 'Go to the home page'));
  try { return await page(); }
  catch (e) {
    if (e.status === 401) return ask();
    if (e.status === 403 || e.status === 422 || e.status === 404) return message('This patient is not assigned to you', h('a', { href: '#/patients' }, 'Your patients'));
    return message('This page could not be loaded', 'Check your connection and reload the page.');
  }
}

export const patientsPage = () => asDoctor('/patients', async () => {
  const patients = await api('/api/doctor/patients');
  if (!patients.length) return message('No patients yet', 'An admin can assign them to you.');
  const list = h('div', { class: 'ward' }), none = h('p', { class: 'muted', role: 'status' });
  const find = h('input', { class: 'input', id: 'find-patient', type: 'search', autocomplete: 'off', oninput: draw });

  function draw() {
    const found = byName(patients, find.value);
    list.replaceChildren(...groups(found).map(({ level, patients: rows }) => {
      const [word, tone] = LEVEL[level] || ['Nothing to judge yet', 'muted'];
      return h('section', { class: 'month ward-level' }, h('h2', { class: tone }, word), h('ul', {}, rows.map(row)));
    }));
    none.textContent = found.length ? '' : `Nobody called "${find.value.trim()}".`;
  }
  draw();
  return h('div', { class: 'wrap past' },
    h('div', { class: 'page-intro' }, h('h1', {}, 'Your patients'), h('p', { class: 'lead' }, 'Sorted by their latest results. A risky scan counts even before a combined report.')),
    patients.length >= FILTER_FROM ? h('div', { class: 'field ward-find' }, h('label', { for: find.id }, 'Find by name'), find) : null, list, none);
});

const row = (p) => h('li', {}, h('a', { class: 'entry patient', href: `#/patients/${p.id}` },
  h('span', { class: 'entry-text' }, h('b', {}, p.name), h('span', { class: 'small muted' }, [about(p), because(p)].filter(Boolean).join('. '))),
  h('span', { class: 'small muted' }, p.last_scan_at ? `Last scan ${ago(p.last_scan_at)}` : 'No scans yet'), icon('arrow-right', 18)));

export const patientPage = ({ id }) => asDoctor(`/patients/${id}`, async () => {
  const data = await api(`/api/doctor/patients/${encodeURIComponent(id)}`);
  return h('div', { class: 'wrap past' },
    h('div', { class: 'page-intro' }, h('a', { class: 'back', href: '#/patients' }, icon('arrow-right', 18), 'Your patients'),
      h('h1', {}, data.patient.name), h('p', { class: 'lead' }, about(data.patient))),
    historyBody(data, { doctor: true }));
});
