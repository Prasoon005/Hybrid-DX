import { go } from '../app.js';
import { api, session } from '../api.js';
import { h } from '../ui/dom.js';

function message(e) {
  if (Array.isArray(e.detail)) {          // validation errors from the server
    const f = e.detail[0] || {};
    const field = (f.loc || []).slice(-1)[0];
    if (field === 'password') return 'Use at least 8 characters for your password.';
    if (field === 'email') return 'Enter a valid email address.';
    return 'Please check the form.';
  }
  return e.message || 'Something went wrong. Try again.';
}

function field(id, label, attrs) {
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('input', { id, class: 'input', ...attrs }));
}

function form({ title, sub, fields, submit, alt, onSubmit }) {
  const error = h('p', { class: 'notice error', role: 'alert', hidden: true });
  const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, submit);
  const f = h('form', { class: 'stack', novalidate: true }, fields, error, btn);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.hidden = true;
    btn.disabled = true;
    try { await onSubmit(new FormData(f)); }
    catch (e) { error.textContent = message(e); error.hidden = false; }
    finally { btn.disabled = false; }
  });
  return h('div', { class: 'wrap auth' },
    h('div', { class: 'card auth-card' }, h('h1', {}, title), h('p', { class: 'muted' }, sub), f,
      h('p', { class: 'small muted' }, alt)));
}

function done(res, query) {
  session.signIn(res.token, res.user);
  const next = query.next && query.next.startsWith('/') && !query.next.startsWith('//') ? query.next : '/scan';
  go(next);
}

export function signin({ query }) {
  return form({
    title: 'Welcome back', sub: 'Sign in to save scans and see your history.', submit: 'Sign in',
    fields: [field('email', 'Email', { name: 'email', type: 'email', autocomplete: 'email', required: true }),
      field('password', 'Password', { name: 'password', type: 'password', autocomplete: 'current-password', required: true })],
    alt: ['New here? ', h('a', { href: '#/register' }, 'Create an account')],
    onSubmit: async (d) => done(await api('/api/auth/login', { method: 'POST', json: { email: d.get('email'), password: d.get('password') } }), query)
  });
}

export function register({ query }) {
  return form({
    title: 'Create your account', sub: 'Your scans are saved so you can track changes over time.', submit: 'Create account',
    fields: [field('name', 'Full name', { name: 'name', autocomplete: 'name', required: true, maxlength: 80 }),
      field('email', 'Email', { name: 'email', type: 'email', autocomplete: 'email', required: true }),
      field('password', 'Password', { name: 'password', type: 'password', autocomplete: 'new-password', required: true, minlength: 8 }),
      h('p', { class: 'xs muted' }, 'At least 8 characters.')],
    alt: ['Already have an account? ', h('a', { href: '#/signin' }, 'Sign in')],
    onSubmit: async (d) => done(await api('/api/auth/register', {
      method: 'POST', json: { name: d.get('name'), email: d.get('email'), password: d.get('password') } }), query)
  });
}
