// Shared result pieces used by image and readings modules.
import { session, verifySession } from '../api.js';
import { DISCLAIMER, pretty } from '../content.js';
import { h, pct, toast } from './dom.js';
import { icon } from './icon.js';
import { countUp, fill, stagger } from './motion.js';

export function ranking(probabilities, n = 3) {
  const rows = probabilities.slice(0, n).map((p, i) => {
    const meter = h('div', { class: `meter ${i === 0 ? 'accent' : ''}` }, h('i'));
    const val = h('span', { class: 'num small' }, '0%');
    const row = h('div', { class: 'rank-row' },
      h('div', { class: 'row between' }, h('span', { class: i === 0 ? 'label' : '' }, pretty(p.label)), val), meter);
    fill(meter, p.probability);
    countUp(val, p.probability * 100, { fmt: (x) => `${x.toFixed(1)}%` });
    return row;
  });
  requestAnimationFrame(() => stagger(rows, 60));
  return h('div', { class: 'ranking' }, rows);
}

export function savedNote(scanId) {
  const signIn = (text) => h('a', { href: `#/signin?next=${encodeURIComponent(location.hash.slice(1))}` }, text);
  if (scanId) { toast('Saved to your history'); return null; }
  if (session.user && session.user.role === 'patient') {
    // A patient's result should have been saved: their sign-in has expired.
    verifySession();
    return h('p', { class: 'notice' }, icon('alert', 18),
      h('span', {}, 'This result was not saved because your sign-in has expired. ', signIn('Sign in again'), ' and run it once more to keep it.'));
  }
  if (session.user) return null;                       // doctors/admins: results are not saved
  return h('p', { class: 'small muted' }, signIn('Sign in'), ' to save results to your history.');
}

export function disclaimer() {
  return h('p', { class: 'notice' }, icon('info', 18), h('span', {}, DISCLAIMER));
}

export function bigNumber(value, { suffix = '%', digits = 1 } = {}) {
  const el = h('span', { class: 'big num' }, '0');
  countUp(el, value, { fmt: (x) => `${x.toFixed(digits)}${suffix}` });
  return el;
}

export { pct };

// "Read aloud" button; null where the browser cannot speak.
export function readAloud(text) {
  if (!('speechSynthesis' in window)) return null;
  const btn = h('button', { class: 'btn btn-quiet btn-sm', type: 'button', 'aria-pressed': 'false' }, icon('volume', 16), 'Read aloud');
  const stop = () => { speechSynthesis.cancel(); btn.setAttribute('aria-pressed', 'false'); };
  btn.addEventListener('click', () => {
    if (speechSynthesis.speaking) { stop(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95; u.onend = u.onerror = () => btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-pressed', 'true');
    speechSynthesis.speak(u);
  });
  window.addEventListener('hashchange', stop, { once: true });
  return btn;
}
