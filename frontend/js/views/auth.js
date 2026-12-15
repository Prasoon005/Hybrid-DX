import { go } from '../app.js';
import { api, session } from '../api.js';
import { backdrop } from '../ui/backdrop.js';
import { arrow } from '../ui/button.js';
import { h } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { every, swapText } from '../ui/motion.js';
import { parallax } from '../ui/pointer.js';
import { greeting } from '../ui/scan-parts.js';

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
  const input = h('input', { id, class: 'input', ...attrs });
  if (attrs.type !== 'password') return h('div', { class: 'field' }, h('label', { for: id }, label), input);
  const show = h('button', { class: 'reveal', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Show password', onclick: () => {
    const on = input.type === 'password';
    input.type = on ? 'text' : 'password';
    show.textContent = on ? 'Hide' : 'Show';
    show.setAttribute('aria-pressed', String(on));
  } }, 'Show');
  const caps = h('p', { class: 'xs caps', hidden: true }, 'Caps Lock is on.');
  const look = (e) => { if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); };
  input.addEventListener('keydown', look); input.addEventListener('keyup', look);
  input.addEventListener('blur', () => { caps.hidden = true; });
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'with-reveal' }, input, show), caps);
}

// Ticks itself as you type. Length is the only rule the server has, so it is the only
// one that must pass; the others are honest advice.
function passwordGuide(input) {
  const rules = [['At least 8 characters', (v) => v.length >= 8], ['Longer is safer, 12 or more', (v) => v.length >= 12], ['Letters with a number or symbol', (v) => /\p{L}/u.test(v) && /[^\p{L}]/u.test(v)]];
  const items = rules.map(([t]) => h('li', {}, h('span', { class: 'tick' }, icon('check', 13)), t));
  const el = h('ul', { class: 'pass-guide small' }, items);
  input.addEventListener('input', () => {
    const met = rules.map(([, ok]) => ok(input.value));
    items.forEach((li, i) => li.classList.toggle('is-met', met[i]));
    el.style.setProperty('--met', String(met.filter(Boolean).length / rules.length));
  });
  return el;
}

// The words beside the form: one sentence whose middle keeps changing, and a
// line underneath saying what an account really does.
const PARTS = [['skin', 'skin'], ['eye', 'eyes'], ['brain', 'brain'], ['scalp', 'scalp'], ['drop', 'sugar'], ['heart', 'heart']];
const PROMISES = [
  ['shield', 'Only you, and a doctor you are assigned to, can open your scans.'],
  ['layers', 'Every scan you run while signed in is kept for you.'],
  ['user', 'Your password is stored scrambled. Nobody can read it, including us.']
];
function story() {
  const word = h('span', {}, PARTS[0][1]), mark = h('span', { class: 'story-mark' }, icon(PARTS[0][0], 34));
  const parts = h('div', { class: 'story-parts' }, PARTS.map(([ic]) => h('i', {}, icon(ic, 18))));
  const line = h('p', { class: 'story-line' }, PROMISES[0][1]);
  const el = h('div', { class: 'story', 'aria-hidden': 'true' }, mark,
    h('p', { class: 'story-words' }, 'Your ', h('span', { class: 'story-word' }, word), h('br'), 'in one place.'), parts, line);
  let i = 0, p = 0;
  const show = () => {
    swapText(word, PARTS[i][1]); mark.replaceChildren(icon(PARTS[i][0], 34));
    [...parts.children].forEach((n, j) => n.classList.toggle('is-on', j === i));
  };
  show();
  every(2000, el, () => { i = (i + 1) % PARTS.length; show(); if (i % 3 === 0) { p = (p + 1) % PROMISES.length; swapText(line, PROMISES[p][1]); } });
  return el;
}

function form({ title, sub, fields, submit, alt, onSubmit, ready }) {
  const error = h('p', { class: 'notice error', role: 'alert', hidden: true });
  const btn = h('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, submit, arrow());
  const heading = h('h1', {}, title), card = h('div', { class: 'auth-card' });
  const f = h('form', { class: 'stack', novalidate: true }, fields, error, btn);
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.hidden = true;
    btn.disabled = true;
    try { await onSubmit(new FormData(f)); }
    catch (e) {
      error.textContent = message(e); error.hidden = false;
      card.classList.remove('is-wrong'); void card.offsetWidth; card.classList.add('is-wrong');
    }
    finally { btn.disabled = false; }
  });
  card.append(heading, h('p', { class: 'muted' }, sub), f, h('p', { class: 'small muted' }, alt));
  if (ready) ready(f, heading);
  const back = backdrop('dna', { veil: 0, from: 'none', at: '78% 50%' });
  const page = h('div', { class: 'has-backdrop auth' }, back, h('div', { class: 'wrap auth-grid' }, card, story()));
  parallax(page, [[back.querySelector('.clip'), -22]]);
  return page;
}

function done(res, query, home = () => '/scan') {
  session.signIn(res.token, res.user);
  const next = query.next && query.next.startsWith('/') && !query.next.startsWith('//') ? query.next : home(res.user);
  go(next);
}

export function signin({ query }) {
  return form({
    title: greeting(), sub: 'Sign in to save your scans and pick up where you left off.', submit: 'Sign in',
    fields: [field('email', 'Email', { name: 'email', type: 'email', autocomplete: 'email', required: true }),
      field('password', 'Password', { name: 'password', type: 'password', autocomplete: 'current-password', required: true })],
    alt: ['New here? ', h('a', { href: '#/register' }, 'Create an account')],
    onSubmit: async (d) => done(await api('/api/auth/login', { method: 'POST', json: { email: d.get('email'), password: d.get('password') } }), query,
      (user) => ({ patient: '/history', doctor: '/patients', admin: '/admin' })[user.role] || '/scan')
  });
}

export function register({ query }) {
  return form({
    title: 'Create your account', sub: 'It takes a minute, and your scans are saved from then on.', submit: 'Create account',
    fields: [field('name', 'Full name', { name: 'name', autocomplete: 'name', required: true, maxlength: 80 }),
      field('email', 'Email', { name: 'email', type: 'email', autocomplete: 'email', required: true }),
      field('password', 'Password', { name: 'password', type: 'password', autocomplete: 'new-password', required: true, minlength: 8 })
    ],
    ready: (f, heading) => {
      const pass = f.elements.password, name = f.elements.name;
      pass.closest('.field').after(passwordGuide(pass));
      name.addEventListener('input', () => {
        const first = name.value.trim().split(/\s+/)[0].slice(0, 14);
        heading.textContent = first.length > 1 ? `Hello, ${first}` : 'Create your account';
      });
    },
    alt: ['Already have an account? ', h('a', { href: '#/signin' }, 'Sign in')],
    onSubmit: async (d) => done(await api('/api/auth/register', {
      method: 'POST', json: { name: d.get('name'), email: d.get('email'), password: d.get('password') } }), query)
  });
}
