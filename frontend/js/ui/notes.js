// What a doctor wrote, always with their name and the day, and writing a new one.
import { api, session } from '../api.js';
import { day } from '../lib/history.js';
import { h, toast } from './dom.js';
import { icon } from './icon.js';

const LONGEST = 1000;

// Unfinished notes, kept while this page is open: a failed save, a filter or
// another screen never loses them. Another person signing in clears them.
const drafts = new Map();
let owner = session.user && session.user.id;
session.onChange((user) => { if (!user || user.id !== owner) drafts.clear(); owner = user && user.id; });

const one = (n) => h('li', {}, h('p', { class: 'note-text' }, n.text), h('p', { class: 'small muted' }, `${n.doctor}, ${day(n.created_at)}`));

// The notes about one report or scan; a doctor can also add to them.
// about: { report_id } or { scan_id }. notes is added to as well, so a list drawn again still has them.
export function noteBlock(about, notes) {
  const list = h('ul', { class: 'notes', hidden: !notes.length }, notes.map(one));
  if (session.user?.role !== 'doctor') return notes.length ? list : null;

  const key = JSON.stringify(about), place = h('div', {});
  const add = h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: () => open(true) }, icon('plus', 16), 'Add a note');
  const close = (focus) => { place.replaceChildren(add); if (focus) add.focus(); };
  function open(focus) {
    const form = noteForm(about, key, {
      onSaved(note) { notes.push(note); list.append(one(note)); list.hidden = false; close(true); },
      onCancel: () => close(true)
    });
    place.replaceChildren(form);
    if (focus) form.querySelector('textarea').focus();
  }
  if (drafts.has(key)) open(false); else close(false);
  return h('div', { class: 'note-block' }, list, place);
}

function noteForm(about, key, { onSaved, onCancel }) {
  const id = `note-${Object.values(about)[0]}-${Object.keys(about)[0]}`;
  const text = h('textarea', { class: 'input', id, rows: 4, maxlength: LONGEST, value: drafts.get(key) || '' });
  const left = h('span', { class: 'small muted num', 'aria-live': 'polite' });
  const error = h('p', { class: 'notice error', role: 'alert', hidden: true }), save = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save note');
  const typed = () => {
    if (text.value) drafts.set(key, text.value); else drafts.delete(key);
    save.disabled = !text.value.trim();
    const room = LONGEST - text.value.length;
    left.textContent = room <= 200 ? `${room} characters left` : '';
  };
  text.addEventListener('input', typed);
  typed();

  async function submit(e) {
    e.preventDefault();
    if (save.disabled) return;
    error.hidden = true; save.disabled = true; text.readOnly = true;
    try {
      const note = await api('/api/notes', { json: { ...about, text: text.value } });
      drafts.delete(key);
      onSaved(note);
      toast('Note saved. The patient can read it now.');
    } catch (err) {
      const again = h('a', { href: `#/signin?next=${encodeURIComponent(location.hash.slice(1))}` }, 'Sign in again');
      error.replaceChildren(h('span', {}, ...(err.status === 403 ? ['This patient is no longer assigned to you, so the note was not saved.']
        : err.status === 401 ? ['Your sign-in has expired. ', again, ' and your text will still be here.']
          : ['The note was not saved. Your text is still here. Check your connection and try again.'])));
      error.hidden = false; save.disabled = false;
    } finally { text.readOnly = false; }
  }
  return h('form', { class: 'stack note-form', onsubmit: submit }, h('div', { class: 'field' }, h('label', { for: id }, 'Your note'), text),
    h('p', { class: 'small muted' }, 'The patient will see this with your name. It cannot be changed after saving.'), error,
    h('div', { class: 'row' }, save, h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: () => { drafts.delete(key); onCancel(); } }, 'Cancel'), left));
}
