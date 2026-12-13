// Small behaviours of the page frame: reading progress, a top bar that steps
// aside, connection notices and the live status line.
import { api } from '../api.js';
import { h, toast } from './dom.js';

export function liveTopbar(top) {
  const line = h('i', { class: 'progress', 'aria-hidden': 'true' });
  top.append(line);
  let last = 0, frame = 0;
  function draw() {
    frame = 0;
    const y = Math.max(0, window.scrollY), room = document.documentElement.scrollHeight - window.innerHeight;
    line.style.transform = `scaleX(${room > 400 ? Math.min(1, y / room) : 0})`;
    top.classList.toggle('is-scrolled', y > 4);
    if (Math.abs(y - last) > 6) {
      top.classList.toggle('is-away', y > last && y > 320 && !top.contains(document.activeElement) && !top.querySelector('.nav.is-open'));
      last = y;
    }
  }
  window.addEventListener('scroll', () => { frame ||= requestAnimationFrame(draw); }, { passive: true });
  top.addEventListener('focusin', () => top.classList.remove('is-away'));
  return () => { last = 0; top.classList.remove('is-away'); draw(); };
}

export function connection() {
  window.addEventListener('offline', () => toast('You are offline. Scans will work again once you reconnect.', 6000));
  window.addEventListener('online', () => toast('You are back online.'));
}

// What is really running right now, asked each time the footer comes into view.
export function statusLine() {
  const text = h('span', {}, 'Checking the scans'), el = h('p', { class: 'status' }, h('i', { 'aria-hidden': 'true' }), text);
  async function ask() {
    try {
      const s = await api('/api/status');
      el.className = 'status is-up';
      text.textContent = `${s.ready} of ${s.total} scans are working right now`;
    } catch {
      el.className = 'status is-down';
      text.textContent = 'The scans cannot be reached right now';
    }
  }
  new IntersectionObserver(([e]) => { if (e.isIntersecting) ask(); }).observe(el);
  return el;
}
