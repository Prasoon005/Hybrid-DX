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

// Stagger children in (used for tiles and result rows).
export function stagger(nodes, gap = 40) {
  if (reduced()) return;
  nodes.forEach((n, i) => n.animate(
    [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, delay: i * gap, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
}
