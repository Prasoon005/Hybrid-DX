// App shell and hash router: #/path?query
import { session, verifySession } from './api.js';
import { DISCLAIMER } from './content.js';
import { decode } from './lib/path.js';
import { shortName } from './lib/people.js';
import { clear, h } from './ui/dom.js';
import { icon } from './ui/icon.js';
import { applyComfort, comfort, themeButton } from './ui/comfort.js';
import { openFinder } from './ui/finder.js';
import { connection, liveTopbar, statusLine } from './ui/shell-live.js';
import { reduced } from './ui/motion.js';
import { trackPointer } from './ui/pointer.js';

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

let main, renderId = 0, topReset = () => {};

async function render() {
  const id = ++renderId;
  const { path, query } = parse();
  let match = null;
  for (const r of routes) {
    const m = path.match(r.rx);
    if (m) { match = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decode(m[i + 1])])) }; break; }
  }
  if (!match) { go('/'); return; }

  let node;
  try { node = await match.r.view({ ...match.params, query }); }
  catch (e) { console.error(e); node = h('div', { class: 'wrap' }, h('h1', {}, 'Something went wrong'), h('p', { class: 'muted' }, 'Please reload the page.')); }
  if (id !== renderId || !node) return;   // a newer navigation started, or the view sent us elsewhere

  const swap = () => {
    clear(main).append(node);
    document.title = 'Hybrid DX';
    main.classList.remove('view-enter');
    if (!document.startViewTransition || reduced() || document.visibilityState !== 'visible') { void main.offsetWidth; main.classList.add('view-enter'); }
    window.scrollTo({ top: 0, behavior: 'instant' });
    topReset();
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
let nav, theme;
// Screens that belong to a link without starting with its address. A doctor opens reports from a patient.
const INSIDE = { '/check': /^\/report$/, '/history': /^\/(record|report)\//, '/patients': /^\/(record|report)\// };
function markNav(path) {
  nav.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href').slice(1);
    const here = !a.dataset.action && (href === '/' ? path === '/' : path.startsWith(href.split('?')[0]) || INSIDE[href]?.test(path));
    if (here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  nav.classList.remove('is-open');
  slidePill(null);
}

// A soft pill slides along the bar to whichever link the cursor is on.
function slidePill(link) {
  if (link) {
    const resting = !nav.classList.contains('has-pill');
    nav.classList.toggle('no-slide', resting);      // first time: appear in place instead of flying in
    nav.style.setProperty('--pill-x', `${link.offsetLeft}px`);
    nav.style.setProperty('--pill-w', `${link.offsetWidth}px`);
    if (resting) void nav.offsetWidth;
  }
  nav.classList.toggle('has-pill', !!link);
}

function buildNav() {
  clear(nav);
  const keys = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  nav.append(h('button', { class: 'find-open', type: 'button', onclick: openFinder, 'aria-label': 'Find a scan' }, icon('search', 17), h('span', { class: 'find-word' }, 'Find a scan'), h('kbd', { 'aria-hidden': 'true' }, keys)),
    h('a', { href: '#/', class: 'nav-home' }, 'Home'), h('a', { href: '#/check' }, 'Symptom check'), h('a', { href: '#/scan' }, 'Scans'),
    { patient: h('a', { href: '#/history' }, 'My history'), doctor: h('a', { href: '#/patients' }, 'My patients'), admin: h('a', { href: '#/admin' }, 'Admin') }[session.user?.role] || h('a', { href: '#/about' }, 'How it works'), theme);
  if (session.user) {
    nav.append(
      h('span', { class: 'who', title: session.user.email },
        h('span', { class: 'who-mark', 'aria-hidden': 'true' }, shortName(session.user.name).split(' ').at(-1).charAt(0).toUpperCase()), shortName(session.user.name)),
      h('a', { href: '#/', 'data-action': 'signout', onclick: (e) => { e.preventDefault(); session.signOut(); go('/'); } }, 'Sign out'));
  } else {
    nav.append(h('a', { href: '#/signin', class: 'btn btn-quiet btn-sm' }, 'Sign in'));
  }
}

function shell() {
  theme = themeButton();
  nav = h('nav', { class: 'nav', id: 'nav', 'aria-label': 'Main' });
  const menu = h('button', { class: 'btn btn-quiet btn-icon menu-btn', 'aria-label': 'Menu', 'aria-controls': 'nav', 'aria-expanded': 'false',
    onclick: () => { const open = nav.classList.toggle('is-open'); menu.setAttribute('aria-expanded', String(open)); } }, icon('menu'));
  const top = h('header', { class: 'topbar' },
    h('div', { class: 'wrap' },
      h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-mark' }, icon('layers', 16)), 'Hybrid DX'),
      menu, nav));
  main = h('main', { id: 'main', tabindex: '-1' });
  const foot = h('footer', { class: 'footer' },
    h('div', { class: 'wrap' },
      h('div', { class: 'foot-about' }, h('b', {}, 'Hybrid DX'), h('p', {}, DISCLAIMER), statusLine()),
      h('nav', { class: 'foot-links', 'aria-label': 'Footer' },
        h('a', { href: '#/check' }, 'Symptom check'), h('a', { href: '#/scan' }, 'Scans'), h('a', { href: '#/about' }, 'How it works')), comfort()));
  document.body.append(h('a', { class: 'sr-only', href: '#main', onclick: (e) => { e.preventDefault(); main.focus(); } }, 'Skip to content'), top, main, foot);
  topReset = liveTopbar(top);
  connection();
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openFinder(); }
  });
  // A scan's name travels from the list to the top of its own page.
  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('a[href^="#/scan/"],a[href^="#/check/scan/"]');
    if (!link) return;
    document.querySelectorAll('.title-part').forEach((n) => { n.style.viewTransitionName = ''; });
    const name = link.querySelector('.title-part');
    if (name && !main.querySelector('h1.title-part')) name.style.viewTransitionName = 'scan-title';
  });
  buildNav();
  session.onChange(buildNav);
  nav.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') slidePill(e.target.closest('a:not(.btn)')); });
  nav.addEventListener('pointerleave', () => slidePill(null));
  trackPointer();
}

export async function start() {
  applyComfort();
  shell();
  await verifySession();
  window.addEventListener('hashchange', render);
  render();
}
