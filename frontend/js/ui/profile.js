// The three details that are printed on PDF reports, and changing them.
import { api, session } from '../api.js';
import { h, toast } from './dom.js';

const SEX = { M: 'Male', F: 'Female' };

export function profile(person) {
  const el = h('section', { class: 'profile', 'aria-label': 'Your details' });

  function view(focus = false) {
    const edit = h('button', { class: 'btn btn-quiet btn-sm', type: 'button', onclick: form }, 'Edit your details');
    el.replaceChildren(h('h2', {}, person.name),
      h('dl', {}, [['Sex', SEX[person.sex]], ['Birth year', person.birth_year]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v || 'Not given')))),
      h('p', { class: 'small muted' }, 'Printed on your PDF reports.'), edit);
    if (focus) edit.focus();
  }

  function form() {
    const name = h('input', { class: 'input', id: 'p-name', autocomplete: 'name', maxlength: 80, value: person.name });
    const sex = h('select', { class: 'input', id: 'p-sex' }, [['', 'Not given'], ...Object.entries(SEX)].map(([v, t]) => h('option', { value: v, selected: v === (person.sex || '') }, t)));
    const thisYear = new Date().getFullYear();
    const year = h('input', { class: 'input', id: 'p-year', type: 'number', inputmode: 'numeric', min: 1900, max: thisYear, value: person.birth_year ?? '' });
    const error = h('p', { class: 'notice error', role: 'alert', hidden: true }), save = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Save');
    const fail = (text, at) => { error.textContent = text; error.hidden = false; if (at) at.focus(); };
    async function submit(e) {
      e.preventDefault();
      error.hidden = true;
      if (!name.value.trim()) { fail('Enter your name.', name); return; }
      if (!year.validity.valid) { fail(`Enter a birth year from 1900 to ${thisYear}.`, year); return; }
      save.disabled = true;
      try {
        const user = await api('/api/auth/me', { method: 'PATCH', json: { name: name.value, sex: sex.value || null, birth_year: year.value === '' ? null : +year.value } });
        Object.assign(person, { name: user.name, sex: user.sex, birth_year: user.birth_year });
        session.signIn(session.token, user);            // the top bar shows the name too
        view(true);
        toast('Your details are saved');
      } catch (err) {
        fail(err.status === 401 ? 'Your sign-in has expired. Sign in again to save this.'
          : err.status === 422 ? 'Please check your details.' : 'Your details were not saved. Check your connection and try again.');
      } finally { save.disabled = false; }
    }
    el.replaceChildren(h('h2', {}, 'Your details'), h('form', { class: 'stack', novalidate: true, onsubmit: submit },
      [['Full name', name], ['Sex', sex], ['Birth year', year]].map(([label, input]) => h('div', { class: 'field' }, h('label', { for: input.id }, label), input)),
      error, h('div', { class: 'row' }, save, h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: () => view(true) }, 'Cancel'))));
    name.focus();
  }
  view();
  return el;
}
