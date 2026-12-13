import { getModules } from '../api.js';
import { linkedEye } from '../lib/link.js';
import { backdrop } from '../ui/backdrop.js';
import { arrow } from '../ui/button.js';
import { clip, motionOn } from '../ui/clip.js';
import { h } from '../ui/dom.js';
import { findBar } from '../ui/finder.js';
import { human } from '../ui/human.js';
import { stagger } from '../ui/motion.js';
import { parallax } from '../ui/pointer.js';
import { scanIndex } from '../ui/scan-index.js';
import { liveSteps } from '../ui/steps-live.js';

export async function landing() {
  let live = [];
  try { live = await getModules(); } catch { /* still show the page */ }
  const byId = Object.fromEntries(live.map((m) => [m.id, m]));

  const figure = h('section', { class: 'wrap section', id: 'human' },
    h('div', { class: 'section-head' },
      h('h2', {}, 'Where does it bother you?'),
      h('p', { class: 'lead' }, 'Point to the spot. We will show you the scan for it.')),
    human(live));

  const checks = h('section', { class: 'wrap section' },
    h('div', { class: 'section-head' },
      h('h2', {}, 'What it can check'),
      h('p', { class: 'lead' }, 'Five scans read a picture. Two read numbers from a check-up.')),
    scanIndex(byId));

  const how = h('section', { class: 'wrap section how' },
    h('div', { class: 'section-head' },
      h('h2', {}, 'From a worry to a clear next step'),
      h('p', {}, h('a', { class: 'btn btn-quiet', href: '#/about' }, 'How it works', arrow()))),
    liveSteps());

  return h('div', { class: 'landing' }, hero(), figure, checks, linked(), how);
}

function hero() {
  const dna = backdrop('dna', { veil: 0.1, className: 'hero-dna' });
  const avatar = clip('hero-avatar', { priority: true, className: 'hero-avatar' });
  const copy = h('div', { class: 'hero-copy' },
    h('h1', {}, 'Seven health checks.', h('br'), 'One clear answer.'),
    h('p', { class: 'lead' },
      'Tell us what you notice, run the scans that matter, and get one report that shows how the results connect.'),
    findBar(motionOn),
    h('div', { class: 'row hero-actions' },
      h('a', { class: 'btn btn-primary btn-lg', href: '#/check' }, 'Start a check', arrow()),
      h('a', { class: 'btn btn-quiet btn-lg', href: '#/scan' }, 'Choose a scan')),
    h('p', { class: 'small muted' }, 'Free to try. No account needed.'));
  const el = h('section', { class: 'hero' },
    h('div', { class: 'hero-stage' }, dna, avatar),
    h('div', { class: 'wrap hero-in' }, copy));
  parallax(el, [[dna, -34], [avatar, 16]]);
  requestAnimationFrame(() => stagger([...copy.children], 70));
  return el;
}

// Live example: the same rule the report uses, with the eye result held at 41%.
function linked() {
  const EYE = 0.41;
  const risk = h('output', { class: 'link-num', for: 'demo-risk' });
  const eye = h('output', { class: 'link-num', for: 'demo-risk' });
  const was = h('i', { class: 'was' }), now = h('i', { class: 'now' });
  const note = h('p', { class: 'link-note', 'aria-live': 'polite' });
  const range = h('input', { type: 'range', id: 'demo-risk', min: 0, max: 100, step: 1, value: 68 });
  was.style.width = `${EYE * 100}%`;

  function update() {
    const d = Number(range.value), e = Math.round(linkedEye(EYE, d / 100) * 100), up = e - Math.round(EYE * 100);
    range.style.setProperty('--fill', `${d}%`);
    risk.textContent = `${d}%`;
    eye.textContent = `${e}%`;
    now.style.width = `${e}%`;
    note.textContent = up
      ? `${up} ${up === 1 ? 'point' : 'points'} higher, because diabetes can damage the small blood vessels in the eye.`
      : 'No change. A low diabetes risk never hides an eye warning.';
  }
  range.addEventListener('input', update);
  update();

  // It moves once by itself when first seen, to show that it can be moved.
  let touched = false;
  for (const t of ['pointerdown', 'keydown']) range.addEventListener(t, () => { touched = true; }, { once: true });
  const watch = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    watch.disconnect();
    if (!motionOn()) return;
    const t0 = performance.now();
    const move = (now) => {
      if (touched || !range.isConnected) return;
      const k = Math.min(1, (now - t0) / 2800);
      range.value = Math.round(68 - Math.sin(k * Math.PI * 2) * 30);
      update();
      if (k < 1) requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  }, { threshold: 0.8 });
  watch.observe(range);

  return h('section', { class: 'band' },
    clip('backgrounds/neural-dark', { className: 'band-film', still: matchMedia('(max-width: 760px)').matches }),
    h('div', { class: 'wrap linked' },
      h('div', { class: 'linked-copy' },
        h('h2', {}, 'One result can change another'),
        h('p', { class: 'lead' }, 'Some conditions lead to others, so results are read together. This example uses the real rule. Move the slider.')),
      h('div', { class: 'linked-demo' },
        h('div', { class: 'link-row' }, h('label', { for: 'demo-risk' }, 'Diabetes risk'), risk), range,
        h('div', { class: 'link-row' }, h('span', {}, 'Signs of eye damage'), eye),
        h('div', { class: 'link-bar' }, now, was),
        note)));
}
