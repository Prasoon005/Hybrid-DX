import { getModules } from '../api.js';
import { MODULES, ORDER } from '../content.js';
import { backdrop } from '../ui/backdrop.js';
import { arrow } from '../ui/button.js';
import { clear, h } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { countUp, swapText } from '../ui/motion.js';

const STEPS = [
  ['You give it one thing to look at', 'A photo, a scan image, or the numbers from a check-up. You can try every scan without an account.', giveScene],
  ['It checks that the picture makes sense', 'A brain MRI in the skin scan gets stopped, and you are sent to the right place. This check is good, not perfect.', checkScene],
  ['The model compares it with what it has learned', 'Each scan has its own model, trained on thousands of images or hundreds of patient records.', compareScene],
  ['You see the answer and the reason', 'For pictures, a heatmap shows where the model looked. For numbers, you see which reading mattered most.', answerScene]
];

export async function about() {
  let live = [];
  try { live = await getModules(); } catch { /* the scores section says so below */ }
  const byId = Object.fromEntries(live.map((m) => [m.id, m]));
  const ready = ORDER.filter((id) => byId[id] && byId[id].ready);
  const walk = walkthrough();

  return h('div', { class: 'about' },
    h('section', { class: 'has-backdrop about-hero' },
      backdrop('cells', { veil: 0.25, at: '100% 0' }),
      h('div', { class: 'wrap' }, h('div', { class: 'page-intro' },
        h('h1', {}, 'A second look, explained in plain words'),
        h('p', { class: 'lead' }, 'Hybrid DX is a student research project. It uses machine learning to screen for common conditions, and it always shows you how sure it is.'),
        h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => walk.scrollIntoView({ block: 'start' }) }, 'Follow one photo through', arrow())))),
    walk,
    scores(ready, byId),
    privacy(),
    h('section', { class: 'wrap about-end' },
      h('h2', {}, 'It is a guide, never a diagnosis'),
      h('p', { class: 'lead' }, 'The models can be wrong in both directions. If something worries you, see a doctor, whatever the screen says.'),
      h('a', { class: 'btn btn-primary btn-lg', href: '#/scan' }, 'Choose a scan', arrow())));
}

/* One photo travels through the four steps. The picture stays in place and
   changes as the step beside it reaches the middle of the screen. */
function walkthrough() {
  const narrow = window.matchMedia('(max-width: 860px)').matches;      // the picture sits above the words
  const scenes = STEPS.map(([, , make]) => h('div', { class: 'stage-scene' }, make()));
  const bar = h('i', {});
  const stage = h('div', { class: 'stage', 'aria-hidden': 'true' },
    h('div', { class: 'stage-photo' }, h('img', { src: 'assets/videos/skin-analysis.webp', alt: '', width: 1280, height: 720 }),
      h('i', { class: 'stage-heat' }), h('i', { class: 'sweep' }),
      ['tl', 'tr', 'bl', 'br'].map((c) => h('b', { class: `corner ${c}` }))),
    h('div', { class: 'stage-info' }, scenes),
    h('div', { class: 'stage-bar' }, bar));
  const items = STEPS.map(([t, d], i) => h('li', {}, h('button', { type: 'button', class: 'walk-step', onclick: () => {
    items[i].scrollIntoView({ block: narrow ? 'end' : 'center' }); show(i);
  } }, h('h3', {}, t)), h('p', { class: 'muted' }, d)));
  const list = h('ol', { class: 'walk' }, items);

  let on = -1;
  function show(i) {
    if (i === on) return;
    on = i;
    stage.dataset.step = String(i + 1);
    bar.style.width = `${((i + 1) / items.length) * 100}%`;
    items.forEach((li, j) => { li.classList.toggle('is-on', j === i); li.classList.toggle('is-done', j < i); });
    scenes.forEach((s, j) => s.classList.toggle('is-on', j === i));
  }
  show(0);
  const watch = new IntersectionObserver((seen) => seen.forEach((e) => { if (e.isIntersecting) show(items.indexOf(e.target)); }),
    { rootMargin: narrow ? '-76% 0px -22% 0px' : '-48% 0px -48% 0px' });
  items.forEach((li) => watch.observe(li));

  return h('section', { class: 'wrap walk-section' }, h('h2', {}, 'How it works'), h('div', { class: 'walk-grid' }, stage, list));
}

function giveScene() {
  return [h('b', {}, 'Your photo'), h('p', { class: 'small' }, 'Added from your phone or computer')];
}

function checkScene() {
  return [h('b', {}, 'Is this the right kind of picture?'),
    h('ul', { class: 'kinds' }, [['skin', 'Skin'], ['brain', 'Brain'], ['eye', 'Eye'], ['scalp', 'Scalp']].map(([ic, name], i) =>
      h('li', { class: i === 0 ? 'is-match' : '' }, icon(ic, 20), name, i === 0 ? icon('check', 16) : null)))];
}

function compareScene() {
  return [h('b', {}, 'Seven possible answers'),
    h('ul', { class: 'race' }, Object.keys(MODULES.skin.conditions).map((k, i) => h('li', {}, h('i', { class: `r${i + 1}` }))))];
}

function answerScene() {
  return [h('b', {}, 'Ordinary mole'), h('p', { class: 'small' }, 'The warm area is what led to this answer. This is an example, not a real result.')];
}

/* A hundred dots, one per test. Wrong answers stand apart from the right ones. */
function scores(ready, byId) {
  const head = h('div', { class: 'section-head' }, h('h2', {}, 'How often it is right'),
    h('p', { class: 'lead' }, 'Each dot is one of every hundred tests, on images and records the model never saw while learning.'));
  if (!ready.length) return h('section', { class: 'wrap score-section' }, head, h('p', { class: 'muted' }, 'The test scores could not be loaded. Reload the page to try again.'));

  const dots = Array.from({ length: 100 }, (_, i) => { const d = h('i', {}); d.style.setProperty('--d', `${(i % 10) * 18 + Math.floor(i / 10) * 18}ms`); return d; });
  const grid = h('div', { class: 'dots', role: 'img' }, dots);
  const big = h('b', { class: 'score-big' }), said = h('p', { class: 'lead' }), size = h('p', { class: 'small muted' }), limit = h('p', { class: 'notice' });
  const link = h('a', { class: 'btn btn-quiet' });
  const buttons = ready.map((id) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => show(id) }, icon(MODULES[id].icon, 18), MODULES[id].name));
  let last = 0;

  function show(id) {
    const c = MODULES[id], m = byId[id].metrics || {}, acc = m.test_accuracy, sure = acc && !c.scoreTooHigh, n = sure ? Math.round(acc * 100) : 0;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(ready[i] === id)));
    grid.setAttribute('aria-label', sure ? `${n} of 100 dots filled` : 'No reliable score');
    dots.forEach((d, i) => d.classList.toggle('is-right', i < n));
    big.classList.toggle('is-words', !sure);
    if (sure) countUp(big, acc * 100, { from: last, fmt: (x) => (big.classList.contains('is-words') ? big.textContent : `${x.toFixed(1)}%`) });
    else big.textContent = acc ? 'Not reliable yet' : 'Not measured';
    last = sure ? acc * 100 : 0;
    swapText(said, !acc ? 'This scan has no test score yet.' : c.scoreTooHigh ? 'It scored almost perfectly, and that is the problem. We do not count it until it passes a fairer test.' : `Right about ${n} times in 100, and wrong about ${100 - n}.`);
    size.textContent = m.test_size ? `Measured on ${m.test_size.toLocaleString('en')} tests.` : '';
    limit.replaceChildren(icon('info', 18), h('span', {}, c.limits[0]));
    link.href = `#/scan/${id}`;
    link.replaceChildren(c.action, arrow());
  }
  const el = h('section', { class: 'wrap score-section' }, head, h('div', { class: 'chips', role: 'group', 'aria-label': 'Choose a scan' }, buttons),
    h('div', { class: 'score-grid' }, grid, h('div', { class: 'score-side' }, big, said, size, limit, link)));
  // Fill the dots when they come into view, not before.
  const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) { watch.disconnect(); show(ready[0]); } }, { threshold: 0.25 });
  watch.observe(grid);
  return el;
}

/* Where a photo goes, as a guest and with an account. */
const PATHS = {
  guest: [['user', 'You', 'You add a photo or your numbers.'], ['layers', 'The model', 'It reads them and gives an answer.'],
    ['x', 'Nothing kept', 'Your result is shown to you and is not saved to any history.']],
  account: [['user', 'You', 'You add a photo or your numbers.'], ['layers', 'The model', 'It reads them and gives an answer.'],
    ['shield', 'Your history', 'Only you, and a doctor you are assigned to, can open it.']]
};
function privacy() {
  const path = h('ol', { class: 'path' });
  const options = [['guest', 'As a guest'], ['account', 'With an account']];
  const buttons = options.map(([id, text]) => h('button', { type: 'button', onclick: () => show(id) }, text));
  function show(id) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === id)));
    clear(path).append(...PATHS[id].map(([ic, t, d]) => h('li', {}, h('span', { class: 'path-mark' }, icon(ic, 24)), h('h3', {}, t), h('p', { class: 'muted' }, d))));
  }
  show('guest');
  return h('section', { class: 'wrap path-section' },
    h('div', { class: 'section-head is-row' }, h('h2', {}, 'What happens to your data'),
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'How you use the site' }, buttons)),
    path,
    h('p', { class: 'small muted' }, 'Passwords are stored only as a scrambled hash, so nobody can read yours, including us.'));
}
