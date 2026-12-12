// Brain: a small MRI viewer with brightness/contrast windowing, zoom, pan and the heatmap.
import { h } from '../ui/dom.js';
import { camCanvas } from './gradcam.js';

export const name = 'MRI viewer';

export function mount(el, { image, result }) {
  if (!image) return;
  const fresh = () => ({ level: 100, width: 100, invert: false, zoom: 1, px: 0, py: 0, cam: false });
  let st = fresh();
  const W = 440, H = Math.round(W * image.naturalHeight / image.naturalWidth);
  const cv = h('canvas', { class: 'tool-canvas mri', width: W, height: H, role: 'img', 'aria-label': 'MRI slice viewer' });
  const cam = result && result.cam ? camCanvas(result.cam) : null;

  function draw() {
    const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.save();
    x.translate(W / 2 + st.px, H / 2 + st.py); x.scale(st.zoom, st.zoom);
    x.filter = `brightness(${st.level}%) contrast(${st.width}%)${st.invert ? ' invert(1)' : ''}`;
    x.drawImage(image, -W / 2, -H / 2, W, H);
    x.filter = 'none';
    if (st.cam && cam) { x.globalAlpha = 0.55; x.drawImage(cam, -W / 2, -H / 2, W, H); }
    x.restore();
  }

  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = [e.clientX - st.px, e.clientY - st.py]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (drag) { st.px = e.clientX - drag[0]; st.py = e.clientY - drag[1]; draw(); } });
  cv.addEventListener('pointerup', () => { drag = null; });

  const slider = (label, key, min, max, step, fmt) => {
    const out = h('span', { class: 'num small' }, fmt(st[key]));
    const inp = h('input', { type: 'range', min, max, step, value: st[key], 'aria-label': label });
    inp.addEventListener('input', () => { st[key] = +inp.value; out.textContent = fmt(st[key]); draw(); });
    return { el: h('label', { class: 'field' }, h('span', { class: 'row between' }, h('span', { class: 'small' }, label), out), inp),
      reset: () => { inp.value = st[key]; out.textContent = fmt(st[key]); } };
  };
  const sliders = [
    slider('Brightness (window level)', 'level', 40, 180, 1, (v) => `${v}%`),
    slider('Contrast (window width)', 'width', 50, 300, 1, (v) => `${v}%`),
    slider('Zoom', 'zoom', 1, 4, 0.1, (v) => `${(+v).toFixed(1)}×`)
  ];
  const toggle = (label, key) => {
    const b = h('button', { class: 'btn btn-quiet btn-sm', type: 'button', 'aria-pressed': 'false', onclick: () => {
      st[key] = !st[key]; b.setAttribute('aria-pressed', String(st[key])); draw();
    } }, label);
    return b;
  };
  const toggles = [toggle('Invert', 'invert'), cam ? toggle('Heatmap', 'cam') : null].filter(Boolean);

  el.append(h('div', { class: 'tool-split' },
    cv,
    h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, 'Radiologists adjust brightness and contrast to bring out different tissue. Drag the image to move it when zoomed.'),
      sliders.map((s) => s.el),
      h('div', { class: 'row wrap-row' }, toggles,
        h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: () => {
          st = fresh(); sliders.forEach((s) => s.reset()); toggles.forEach((b) => b.setAttribute('aria-pressed', 'false')); draw();
        } }, 'Reset')),
      h('p', { class: 'xs muted' }, 'Tip: raise the contrast and lower the brightness to make tumour edges and fluid stand out.'))));
  draw();
}
