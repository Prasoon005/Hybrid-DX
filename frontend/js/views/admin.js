// The admin's two screens: how the site is used, and who is a doctor for whom.
// Counts and accounts only, never anyone's results.
import { api, session } from '../api.js';
import { MODULES, ORDER } from '../content.js';
import { findUser, loss } from '../lib/people.js';
import { headline } from '../lib/stats.js';
import { barRows, dayLine, dayTable, levelSplit } from '../ui/chart.js';
import { h, toast } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { message, signInFirst } from '../ui/message.js';

const RANGES = [['7d', '7 days'], ['30d', '30 days'], ['all', 'All']];
const ROLE = { patient: 'Patient', doctor: 'Doctor', admin: 'Admin' };
const BECOME = { patient: 'Make a patient', doctor: 'Make a doctor', admin: 'Make an admin' };
const FILTER_FROM = 9;
const count = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

async function asAdmin(path, page) {
  const ask = () => signInFirst('Sign in to run the site', path);
  if (!session.user) return ask();
  if (session.user.role !== 'admin') return message('Only the admin can open this', h('a', { href: '#/' }, 'Go to the home page'));
  try { return await page(); }
  catch (e) {
    if (e.status === 401) return ask();
    if (e.status === 403) return message('Only the admin can open this', h('a', { href: '#/' }, 'Go to the home page'));
    return message('This page could not be loaded', 'Check your connection and reload the page.');
  }
}

const switcher = (here) => h('nav', { class: 'admin-switch', 'aria-label': 'Admin' },
  [['/admin', 'Activity'], ['/admin/people', 'People']].map(([href, word]) =>
    h('a', { href: `#${href}`, ...(href === here ? { 'aria-current': 'page' } : {}) }, word)));

/* ---------- activity ---------- */
const ask = (range) => api(`/api/admin/stats?range=${range}&tz=${-new Date().getTimezoneOffset()}`);

export const activityPage = () => asAdmin('/admin', async () => {
  let range = '7d';
  const first = await ask(range);
  const title = h('h1', { class: 'admin-headline' }), lead = h('p', { class: 'lead' }), body = h('div', { class: 'admin-body', 'aria-live': 'polite' });
  const error = h('p', { class: 'notice error', role: 'alert', hidden: true });
  const choice = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Time' }, RANGES.map(([id, word]) =>
    h('button', { type: 'button', 'data-r': id, 'aria-pressed': String(id === range), onclick: () => pick(id) }, word)));
  let asking = 0;

  async function pick(id) {
    if (id === range) return;
    const mine = ++asking;
    [...choice.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.r === id)));
    body.classList.add('is-busy');
    try {
      const s = await ask(id);
      if (mine !== asking) return;
      range = id;
      error.hidden = true;
      show(s);
    } catch (e) {
      if (mine !== asking) return;
      [...choice.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.r === range)));
      error.textContent = e.status === 401 || e.status === 403 ? 'Your sign-in has ended. Reload the page and sign in again.' : 'Those numbers could not be loaded. Check your connection.';
      error.hidden = false;
    } finally { if (mine === asking) body.classList.remove('is-busy'); }
  }

  function show(s) {
    title.textContent = headline(s, range);
    const { patients, reports } = s.totals;
    lead.textContent = `${count(patients, 'patient has', 'patients have')} an account. ${count(reports, 'combined report', 'combined reports')} ${range === 'all' ? 'so far' : 'in this time'}.`;
    const mods = [...s.modules].sort((a, b) => b.scans - a.scans || ORDER.indexOf(a.module) - ORDER.indexOf(b.module));
    body.replaceChildren(
      part('Scans each day', dayLine(s.days), h('details', { class: 'disclosure' }, h('summary', {}, 'See the numbers', icon('chevron-down', 18)), dayTable(s.days))),
      part('By scan', barRows(mods.map((m) => ({ name: MODULES[m.module]?.name || m.module, value: m.scans,
        note: m.wrong_images ? `${count(m.wrong_images, 'picture', 'pictures')} turned away` : '' })))),
      part('How reports came out', levelSplit(s.levels)));
  }
  show(first);
  return h('div', { class: 'wrap past admin' },
    h('div', { class: 'page-intro' }, switcher('/admin'), title, lead, choice), error, body);
});

const part = (heading, ...content) => h('section', { class: 'month admin-part' }, h('h2', {}, heading), h('div', { class: 'admin-part-body' }, content));

/* ---------- people ---------- */
export const peoplePage = () => asAdmin('/admin/people', async () => {
  let users = await api('/api/admin/users');
  let open = null;                                  // the id of the row that is open
  const list = h('ul', { class: 'people' }), none = h('p', { class: 'muted', role: 'status' }), lead = h('p', { class: 'lead' });
  const find = h('input', { class: 'input', id: 'find-person', type: 'search', autocomplete: 'off', oninput: draw });
  const field = h('div', { class: 'field ward-find' }, h('label', { for: find.id }, 'Find by name or email'), find);

  async function reload() {
    users = await api('/api/admin/users');
    draw();
  }

  function draw() {
    const n = (role) => users.filter((u) => u.role === role).length;
    lead.textContent = `${count(n('patient'), 'patient', 'patients')}, ${count(n('doctor'), 'doctor', 'doctors')} and ${count(n('admin'), 'admin', 'admins')}.`;
    field.hidden = users.length < FILTER_FROM;
    const found = findUser(users, find.value);
    list.replaceChildren(...found.map(row));
    none.textContent = found.length ? '' : `Nobody matches "${find.value.trim()}".`;
  }

  const names = (ids) => ids.map((id) => users.find((u) => u.id === id)?.name).filter(Boolean);
  function summary(u) {
    if (u.role === 'patient') return u.doctor_ids.length ? `Doctors: ${names(u.doctor_ids).join(', ')}` : 'No doctor yet';
    if (u.role === 'doctor') {
      const mine = users.filter((p) => p.doctor_ids.includes(u.id)).length;
      return mine ? `Looks after ${count(mine, 'patient', 'patients')}` : 'No patients yet';
    }
    return '';
  }

  function row(u) {
    const isOpen = open === u.id, panelId = `person-${u.id}`;
    const head = h('button', { class: 'person-head', type: 'button', 'aria-expanded': String(isOpen), 'aria-controls': panelId,
      onclick: () => { open = isOpen ? null : u.id; draw(); list.querySelector(`[aria-controls="${panelId}"]`)?.focus(); } },
    h('span', { class: 'entry-text' }, h('b', {}, u.name), h('span', { class: 'small muted' }, u.email)),
    h('span', { class: 'person-role' }, ROLE[u.role], h('span', { class: 'small muted' }, summary(u))), icon('chevron-down', 18));
    return h('li', { class: `person ${isOpen ? 'is-open' : ''}` }, head, isOpen ? panel(u, panelId) : null);
  }

  function panel(u, id) {
    const box = h('div', { class: 'person-panel', id });
    if (u.id === session.user.id) {
      box.append(h('p', { class: 'muted' }, 'This is your account. Another admin can change your role.'));
      return box;
    }
    const note = h('p', { class: 'notice error', role: 'alert', hidden: true });
    const confirm = h('div', { class: 'person-confirm', hidden: true });
    const roles = h('div', { class: 'segmented', role: 'group', 'aria-label': `Role of ${u.name}` }, Object.entries(ROLE).map(([r, word]) =>
      h('button', { type: 'button', 'aria-pressed': String(r === u.role), onclick: () => propose(r) }, word)));

    function propose(r) {
      [...roles.children].forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(ROLE)[i] === r)));
      if (r === u.role) { confirm.hidden = true; return; }
      const lost = loss(u, users);
      const go = h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => change(r, go) }, BECOME[r]);
      confirm.replaceChildren(h('p', {}, lost || `${u.name} will become ${r === 'admin' ? 'an admin' : `a ${r}`}.`),
        h('div', { class: 'person-actions' }, go, h('button', { class: 'btn btn-text', type: 'button', onclick: () => propose(u.role) }, 'Keep as is')));
      confirm.hidden = false;
      go.focus();
    }

    async function change(r, button) {
      button.disabled = true;
      note.hidden = true;
      try {
        await api(`/api/admin/users/${u.id}`, { method: 'PATCH', json: { role: r } });
        toast(`${u.name} is now ${r === 'admin' ? 'an admin' : `a ${r}`}.`);
        await reload();
        list.querySelector(`[aria-controls="${id}"]`)?.focus();
      } catch (e) {
        button.disabled = false;
        note.textContent = failure(e);
        note.hidden = false;
      }
    }

    box.append(h('div', { class: 'field' }, h('span', { class: 'person-label' }, 'Role'), roles), confirm);
    if (u.role === 'patient') box.append(doctorsOf(u, note));
    box.append(note);
    return box;
  }

  function doctorsOf(u, note) {
    const doctors = users.filter((d) => d.role === 'doctor');
    const set = h('fieldset', { class: 'person-doctors' }, h('legend', { class: 'person-label' }, 'Doctors'));
    if (!doctors.length) { set.append(h('p', { class: 'muted small' }, 'No doctors yet. Make someone a doctor first.')); return set; }
    set.append(...doctors.map((d) => {
      const box = h('input', { type: 'checkbox', id: `tick-${u.id}-${d.id}`, checked: u.doctor_ids.includes(d.id) });
      box.addEventListener('change', async () => {
        box.disabled = true;
        note.hidden = true;
        try {
          await api('/api/admin/assign', { json: { doctor_id: d.id, patient_id: u.id, assigned: box.checked } });
          toast(box.checked ? `${d.name} can now see ${u.name}.` : `${d.name} can no longer see ${u.name}.`);
          await reload();
          document.getElementById(box.id)?.focus();
        } catch (e) {
          box.checked = !box.checked;
          box.disabled = false;
          note.textContent = failure(e);
          note.hidden = false;
        }
      });
      return h('label', { class: 'doctor-tick', for: box.id }, box, h('span', {}, d.name));
    }));
    return set;
  }

  draw();
  return h('div', { class: 'wrap past admin' },
    h('div', { class: 'page-intro' }, switcher('/admin/people'), h('h1', {}, 'People'), lead), field, list, none);
});

function failure(e) {
  if (e.status === 401 || e.status === 403) return 'Your sign-in has ended. Reload the page and sign in again.';
  if (e.status === 404) return 'This account no longer exists. Reload the page.';
  if (e.status === 409 || e.status === 422) return typeof e.detail === 'string' ? e.detail : 'That change is not allowed.';
  return 'Nothing was changed. Check your connection and try again.';
}
