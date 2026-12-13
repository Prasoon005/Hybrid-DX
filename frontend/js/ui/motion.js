// Small animation helpers. Everything is instant under prefers-reduced-motion.

const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => mq.matches;

const easeOut = (t) => 1 - Math.pow(1 - t, 3);

export function countUp(el, to, { ms = 600, from = 0, fmt = (n) => String(Math.round(n)) } = {}) {
  if (reduced()) { el.textContent = fmt(to); return; }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    el.textContent = fmt(from + (to - from) * easeOut(t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Animate a .meter bar (child <i>) or a ring to a fraction 0..1 on the next frame.
export function fill(el, frac) {
  const f = Math.max(0, Math.min(1, frac));
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const bar = el.querySelector(':scope > i');
    if (bar) bar.style.width = `${f * 100}%`;
    const ring = el.querySelector('.value');
    if (ring) ring.style.strokeDashoffset = String(ring.getTotalLength() * (1 - f));
  }));
}

// Rearrange elements and let each one glide from its old place to its new one.
export function flip(nodes, rearrange) {
  const before = new Map(nodes.map((n) => [n, n.isConnected && !n.hidden ? n.getBoundingClientRect() : null]));
  rearrange();
  if (reduced()) return;
  for (const n of nodes) {
    if (n.hidden || !n.isConnected) continue;
    const a = before.get(n), b = n.getBoundingClientRect();
    if (!a) { n.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' }); continue; }
    const dx = a.left - b.left, dy = a.top - b.top;
    if (dx || dy) n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
}

// Swap the text of an element with a small vertical slide.
export function swapText(el, text) {
  if (el.textContent === text) return;
  el.textContent = text;
  if (!reduced()) el.animate([{ opacity: 0, transform: 'translateY(.5em)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' });
}

// Run fn every ms while el is on the page and motion is allowed; stops by itself
// once el has been shown and then removed.
export function every(ms, el, fn, allowed = () => !reduced()) {
  let seen = false;
  const t = setInterval(() => {
    if (!el.isConnected) { if (seen) clearInterval(t); return; }
    seen = true;
    if (allowed() && document.visibilityState === 'visible') fn();
  }, ms);
  setTimeout(() => { if (!seen && !el.isConnected) clearInterval(t); }, 20000);
  return () => clearInterval(t);
}

// Stagger children in (used for tiles and result rows).
export function stagger(nodes, gap = 40) {
  if (reduced()) return;
  nodes.forEach((n, i) => n.animate(
    [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, delay: i * gap, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
}
