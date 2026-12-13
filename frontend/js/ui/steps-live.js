// Three steps that act themselves out. The line above each step fills, its
// picture plays, then the next one takes over. Pointing at a step holds it.

import { motionOn } from './clip.js';
import { h } from './dom.js';
import { icon } from './icon.js';

const MS = 4200;

export function liveSteps() {
  const steps = [
    ['Point to it', 'Choose the part of the body, or pick a scan yourself.', pointScene],
    ['Scan it', 'Add a photo or a few check-up numbers. It takes seconds.', scanScene],
    ['Read it', 'See how sure the model is and what drove its answer, in plain words.', readScene]
  ];
  let on = -1, held = false, timer = 0, visible = false;
  const items = steps.map(([title, text, scene], i) => {
    const li = h('li', { class: 'live-step' },
      h('div', { class: 'step-line', 'aria-hidden': 'true' }, h('i')),
      h('div', { class: 'step-scene', 'aria-hidden': 'true' }, scene()),
      h('h3', {}, title), h('p', { class: 'muted' }, text));
    // pointermove, not pointerenter: scrolling under a resting cursor should not hold it
    li.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !(held && on === i)) { held = true; show(i); } });
    li.addEventListener('pointerleave', () => { if (held) { held = false; show(i); } });
    li.addEventListener('click', () => show(i));
    return li;
  });
  const el = h('ol', { class: 'live-steps' }, items);
  el.style.setProperty('--step-ms', `${MS}ms`);

  function show(i) {
    clearTimeout(timer);
    if (i !== on) {
      on = i;
      items.forEach((li, j) => { li.classList.toggle('is-on', j === i); li.classList.toggle('is-done', j < i); });
    }
    el.classList.toggle('is-held', held || !motionOn());
    if (!held && visible && motionOn()) timer = setTimeout(() => show((on + 1) % items.length), MS);
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) show(Math.max(on, 0)); else clearTimeout(timer);
  }, { threshold: 0.35 }).observe(el);
  return el;
}

// A body outline with the marker travelling between areas.
function pointScene() {
  return h('div', { class: 'scene scene-point' },
    h('svg:svg', { viewBox: '60 4 240 200' },
      h('svg:ellipse', { cx: 180, cy: 48, rx: 27, ry: 33 }),
      h('svg:path', { d: 'M171 79 V92 M189 79 V92 M171 92 L140 103 Q124 108 121 124 L110 216 M189 92 L220 103 Q236 108 239 124 L250 216 M143 140 L147 216 M217 140 L213 216' }),
      h('svg:g', { class: 'marker' }, h('svg:circle', { class: 'marker-halo', r: 16 }), h('svg:circle', { class: 'marker-dot', r: 6 }))),
    h('span', { class: 'scene-tag tag-a' }, 'Eyes'), h('span', { class: 'scene-tag tag-b' }, 'Chest'), h('span', { class: 'scene-tag tag-c' }, 'Skin'));
}

function scanScene() {
  return h('div', { class: 'scene scene-scan' },
    h('div', { class: 'scan-photo' }, h('img', { src: 'assets/videos/skin-analysis.webp', alt: '', loading: 'lazy', width: 1280, height: 720 }), h('i', { class: 'sweep' }),
      h('b', { class: 'corner tl' }), h('b', { class: 'corner tr' }), h('b', { class: 'corner bl' }), h('b', { class: 'corner br' })));
}

function readScene() {
  return h('div', { class: 'scene scene-read' },
    h('p', { class: 'small muted' }, 'Example result'),
    h('p', { class: 'read-label' }, icon('check', 20), 'Ordinary mole'),
    ...[['w1'], ['w2'], ['w3']].map(([c]) => h('div', { class: 'read-bar' }, h('i', { class: c }))));
}
