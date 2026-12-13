// Reading comfort: larger text, stronger contrast, still backgrounds. Remembered on this device.
import { motionOn, setMotion } from './clip.js';
import { h } from './dom.js';
import { icon } from './icon.js';
import { reduced } from './motion.js';

const KEY = 'hdx-comfort';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const state = { large: saved.large === true, contrast: saved.contrast === true };

export function applyComfort() {
  document.documentElement.classList.toggle('text-large', state.large);
  document.documentElement.classList.toggle('more-contrast', state.contrast);
}

function set(key, on) {
  state[key] = on;
  applyComfort();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: lasts until reload */ }
}

function toggle(text, get, put) {
  const b = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(get()) }, h('span', {}, text), h('i', { 'aria-hidden': 'true' }));
  const show = () => b.setAttribute('aria-checked', String(get()));
  b.addEventListener('click', () => { put(!get()); show(); });
  document.addEventListener('themechange', show);
  return b;
}

// Both themes are the same page in a different light, so they cross-fade.
export const isDark = () => window.hdxTheme.get() === 'dark';
export function setDark(on) {
  const swap = () => window.hdxTheme.set(on ? 'dark' : 'light');
  if (document.startViewTransition && !reduced()) { const t = document.startViewTransition(swap); t.ready.catch(() => {}); t.finished.catch(() => {}); }
  else swap();
}

export function themeButton() {
  const b = h('button', { class: 'theme-btn', type: 'button', onclick: () => setDark(!isDark()) });
  const draw = () => {
    const text = isDark() ? 'Switch to light theme' : 'Switch to dark theme';
    b.replaceChildren(icon(isDark() ? 'sun' : 'moon', 19), h('span', { class: 'theme-word' }, isDark() ? 'Light theme' : 'Dark theme'));
    b.setAttribute('aria-label', text); b.title = text;
  };
  document.addEventListener('themechange', draw);
  draw();
  return b;
}

export function comfort() {
  return h('div', { class: 'comfort', role: 'group', 'aria-label': 'Reading comfort' },
    toggle('Dark theme', isDark, setDark),
    toggle('Larger text', () => state.large, (v) => set('large', v)),
    toggle('Stronger contrast', () => state.contrast, (v) => set('contrast', v)),
    toggle('Moving backgrounds', motionOn, setMotion));
}
