// Eye: the Amsler grid, a standard home check for problems in central vision.
import { h } from '../ui/dom.js';

export const name = 'Amsler grid';

const N = 20, S = 400;
const state = { eye: 'Left', marks: { Left: new Set(), Right: new Set() }, done: {} };

export function mount(el) {
  const cv = h('canvas', { class: 'tool-canvas amsler', width: S, height: S, role: 'img',
    'aria-label': 'Amsler grid. Tap squares where lines look wavy, blurred or missing.' });
  const status = h('div', { class: 'stack' });
  const eyes = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Eye being tested' });
  const save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { state.done[state.eye] = true; update(); } });

  function draw() {
    const x = cv.getContext('2d'), c = S / N;
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
    x.fillStyle = 'rgba(179,38,30,.35)';
    state.marks[state.eye].forEach((k) => { const [i, j] = k.split(',').map(Number); x.fillRect(i * c, j * c, c, c); });
    x.strokeStyle = '#16181d'; x.lineWidth = 1; x.beginPath();
    for (let i = 0; i <= N; i++) { x.moveTo(i * c + 0.5, 0); x.lineTo(i * c + 0.5, S); x.moveTo(0, i * c + 0.5); x.lineTo(S, i * c + 0.5); }
    x.stroke();
    x.fillStyle = '#16181d'; x.beginPath(); x.arc(S / 2, S / 2, 5, 0, Math.PI * 2); x.fill();
  }
  let painting = null;
  const cell = (e) => {
    const r = cv.getBoundingClientRect();
    const i = Math.min(N - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * N)));
    const j = Math.min(N - 1, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * N)));
    return `${i},${j}`;
  };
  const paint = (k) => { const m = state.marks[state.eye]; if (painting) m.add(k); else m.delete(k); draw(); };
  cv.addEventListener('pointerdown', (e) => { const k = cell(e); painting = !state.marks[state.eye].has(k); cv.setPointerCapture(e.pointerId); paint(k); });
  cv.addEventListener('pointermove', (e) => { if (painting !== null) paint(cell(e)); });
  cv.addEventListener('pointerup', () => { painting = null; });

  function update() {
    eyes.replaceChildren(...['Left', 'Right'].map((e) => h('button', { type: 'button', 'aria-pressed': String(state.eye === e),
      onclick: () => { state.eye = e; update(); } }, `${e} eye`)));
    save.textContent = `Save ${state.eye.toLowerCase()} eye`;
    const lines = ['Left', 'Right'].map((e) => {
      const n = state.marks[e].size;
      return h('p', { class: 'small' }, h('b', {}, `${e} eye: `), !state.done[e] ? 'not tested yet' : n ? `${n} square${n > 1 ? 's' : ''} marked` : 'no problems marked');
    });
    const marked = ['Left', 'Right'].some((e) => state.done[e] && state.marks[e].size);
    const both = state.done.Left && state.done.Right;
    status.replaceChildren(...lines,
      ...(marked ? [h('p', { class: 'notice' }, 'Wavy, blurred or missing areas can be an early sign of a problem in the macula. Book an eye examination, sooner if this is new.')]
        : both ? [h('p', { class: 'small level-low' }, 'No distortion reported in either eye. Repeat every few weeks, especially if you have diabetes.')] : []));
    draw();
  }

  el.append(
    h('ol', { class: 'small steps-list' },
      h('li', {}, 'Wear your reading glasses and hold the screen about 35 cm away.'),
      h('li', {}, 'Cover one eye and look only at the centre dot.'),
      h('li', {}, 'Without moving your eye, tap squares where lines look wavy, blurred, bent or missing.'),
      h('li', {}, 'Save that eye, then repeat with the other one.')),
    h('div', { class: 'tool-split' }, cv,
      h('div', { class: 'stack' }, eyes,
        h('div', { class: 'row wrap-row' }, save,
          h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: () => { state.marks[state.eye].clear(); delete state.done[state.eye]; update(); } }, 'Clear')),
        status)));
  update();
}
