// A whole page that says one thing, and the usual reasons a saved record will not open.
import { h } from './dom.js';

export const message = (heading, ...text) => h('div', { class: 'wrap' }, h('div', { class: 'page-intro' }, h('h1', {}, heading), h('p', { class: 'lead' }, text)));

// what: "report" or "scan"; path: where to come back to after signing in; missing: the way on when it does not exist.
export function cannotOpen(e, what, path, missing) {
  if (e.status === 401) return signInFirst(`Sign in to see this ${what}`, path);
  if (e.status === 403) return message(`You cannot open this ${what}`, 'It belongs to a patient who is not assigned to you.');
  if (e.status === 404 || e.status === 422) return message(`${what[0].toUpperCase()}${what.slice(1)} not found`, missing);
  return message(`The ${what} could not be loaded`, 'Check your connection and reload the page.');
}

export const signInFirst = (heading, path) => message(heading, h('a', { class: 'btn btn-primary', href: `#/signin?next=${encodeURIComponent(path)}` }, 'Sign in'));
