// App shell and hash router: #/path?query
import { session, verifySession } from './api.js';
import { DISCLAIMER } from './content.js';
import { clear, h } from './ui/dom.js';
import { icon } from './ui/icon.js';
import { reduced } from './ui/motion.js';

const routes = [];
export function route(pattern, view) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ rx, keys, view });
}

export function go(path) { location.hash = '#' + path; }

function parse() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

let main, renderId = 0;

async function render() {
  const id = ++renderId;
  const { path, query } = parse();
  let match = null;
  for (const r of routes) {
    const m = path.match(r.rx);
    if (m) { match = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }; break; }
  }
  if (!match) { go('/'); return; }

  let node;
  try { node = await match.r.view({ ...match.params, query }); }
  catch (e) { console.error(e); node = h('div', { class: 'wrap' }, h('h1', {}, 'Something went wrong'), h('p', { class: 'muted' }, 'Please reload the page.')); }
  if (id !== renderId) return;            // a newer navigation started

  const swap = () => {
    clear(main).append(node);
    main.classList.remove('view-enter');
    if (!document.startViewTransition || reduced() || document.visibilityState !== 'visible') { void main.offsetWidth; main.classList.add('view-enter'); }
    window.scrollTo(0, 0);
    const h1 = main.querySelector('h1');
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    markNav(path);
  };
  const animate = document.startViewTransition && !reduced() && document.visibilityState === 'visible';
  if (animate) {
    const t = document.startViewTransition(swap);
    t.ready.catch(() => {}); t.finished.catch(() => {});
  } else swap();
}

/* ---------- shell ---------- */
let nav;
function markNav(path) {
  nav.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href').slice(1);
    a.toggleAttribute('aria-current', href !== '/' && path.startsWith(href.split('?')[0]));
    if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'page');
  });
  nav.classList.remove('is-open');
}

function buildNav() {
  clear(nav);
  nav.append(h('a', { href: '#/scan' }, 'Scans'));
  if (session.user) {
    nav.append(
      h('a', { href: '#/scan', class: 'who' }, session.user.name.split(' ')[0]),
      h('a', { href: '#/', onclick: (e) => { e.preventDefault(); session.signOut(); go('/'); } }, 'Sign out'));
  } else {
    nav.append(h('a', { href: '#/signin' }, 'Sign in'));
  }
}

function shell() {
  nav = h('nav', { class: 'nav', id: 'nav', 'aria-label': 'Main' });
  const menu = h('button', { class: 'btn btn-quiet btn-icon menu-btn', 'aria-label': 'Menu', 'aria-controls': 'nav', 'aria-expanded': 'false',
    onclick: () => { const open = nav.classList.toggle('is-open'); menu.setAttribute('aria-expanded', String(open)); } }, icon('menu'));
  const top = h('header', { class: 'topbar' },
    h('div', { class: 'wrap' },
      h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-mark' }, icon('layers', 16)), 'Hybrid DX'),
      menu, nav));
  main = h('main', { id: 'main', tabindex: '-1' });
  const foot = h('footer', { class: 'footer' },
    h('div', { class: 'wrap' }, h('span', {}, DISCLAIMER), h('span', {}, 'Hybrid DX · 2026')));
  document.body.append(h('a', { class: 'sr-only', href: '#main' }, 'Skip to content'), top, main, foot);
  window.addEventListener('scroll', () => top.classList.toggle('is-scrolled', window.scrollY > 4), { passive: true });
  buildNav();
  session.onChange(buildNav);
}

export async function start() {
  shell();
  await verifySession();
  window.addEventListener('hashchange', render);
  render();
}
