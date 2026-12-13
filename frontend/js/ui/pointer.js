// Things that answer the cursor. All of it is extra: nothing depends on it,
// and it stays off for touch screens and for people who asked for less motion.
import { canHover, motionOn } from './clip.js';

const live = () => canHover() && motionOn();

// Buttons fill from where the cursor enters; cards light up under it.
export function trackPointer() {
  const place = (el, e) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--x', `${e.clientX - r.left}px`);
    el.style.setProperty('--y', `${e.clientY - r.top}px`);
  };
  const edge = (e) => {
    const b = e.target.closest && e.target.closest('.btn');
    if (b && !(e.relatedTarget instanceof Node && b.contains(e.relatedTarget))) place(b, e);
  };
  document.addEventListener('pointerover', edge);
  document.addEventListener('pointerout', edge);
  let held = null, tilted = null;
  document.addEventListener('pointermove', (e) => {
    const on = e.target.closest ? e.target : null;
    const c = on && on.closest('.tile, .drop');
    if (c) place(c, e);
    if (e.pointerType !== 'mouse' || !live()) return;
    // Big buttons lean a few pixels towards the cursor.
    const b = on && on.closest('.btn-lg:not(:disabled)');
    if (held && held !== b) { held.style.translate = ''; held = null; }
    if (b) {
      const r = b.getBoundingClientRect();
      held = b;
      b.style.translate = `${((e.clientX - r.left) / r.width - 0.5) * 10}px ${((e.clientY - r.top) / r.height - 0.5) * 8}px`;
    }
    // Scan cards tip as if pressed on that corner.
    const t = on && on.closest('a.tile');
    if (tilted && tilted !== t) { tilted.style.transform = ''; tilted = null; }
    if (t) {
      const r = t.getBoundingClientRect();
      tilted = t;
      t.style.transform = `perspective(900px) rotateX(${((e.clientY - r.top) / r.height - 0.5) * -5}deg) rotateY(${((e.clientX - r.left) / r.width - 0.5) * 5}deg)`;
    }
  }, { passive: true });
}

// Ease a set of numbers towards their targets, one frame loop, asleep when settled.
export function chase(start, draw, speed = 0.12) {
  const now = { ...start }, goal = { ...start };
  let frame = 0;
  const step = () => {
    let far = false;
    for (const k of Object.keys(goal)) {
      now[k] += (goal[k] - now[k]) * speed;
      if (Math.abs(goal[k] - now[k]) > 0.05) far = true; else now[k] = goal[k];
    }
    draw(now, goal);
    frame = far ? requestAnimationFrame(step) : 0;
  };
  return (next, jump = false) => {
    Object.assign(goal, next);
    if (jump) Object.assign(now, next);
    if (!frame) frame = requestAnimationFrame(step);
  };
}

// Layers slide by different amounts as the cursor crosses the area.
// layers: [[element, pixels]], negative pixels move against the cursor
export function parallax(area, layers) {
  const to = chase({ x: 0, y: 0 }, ({ x, y }) => {
    for (const [el, px] of layers) el.style.translate = `${(x * px) / 100}px ${(y * px) / 260}px`;
  }, 0.07);
  area.addEventListener('pointermove', (e) => {
    if (!live()) return;
    const r = area.getBoundingClientRect();
    to({ x: ((e.clientX - r.left) / r.width - 0.5) * 200, y: ((e.clientY - r.top) / r.height - 0.5) * 200 });
  }, { passive: true });
  area.addEventListener('pointerleave', () => to({ x: 0, y: 0 }));
}
