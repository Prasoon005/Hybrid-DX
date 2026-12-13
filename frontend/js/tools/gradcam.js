// Grad-CAM heatmap: which parts of the image pushed the model to its answer.
import { h } from '../ui/dom.js';

export const name = 'Heatmap';

function heat(t) {
  const stops = [[0, 49, 92, 73], [0.35, 122, 152, 112], [0.6, 236, 212, 138], [0.8, 222, 138, 62], [1, 168, 36, 26]];
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const a = stops[i - 1], b = stops[i], k = (t - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
    }
  }
  return stops[stops.length - 1].slice(1);
}

export function camCanvas(cam) {
  const n = cam.length, m = cam[0].length, c = document.createElement('canvas');
  c.width = m; c.height = n;
  const x = c.getContext('2d'), img = x.createImageData(m, n);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const t = cam[i][j], rgb = heat(t), k = (i * m + j) * 4;
    img.data[k] = rgb[0]; img.data[k + 1] = rgb[1]; img.data[k + 2] = rgb[2]; img.data[k + 3] = Math.round(255 * t ** 0.7);
  }
  x.putImageData(img, 0, 0);
  return c;
}

export function drawOverlay(canvas, image, cam, alpha) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (!cam) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(camCanvas(cam), 0, 0, canvas.width, canvas.height);
  ctx.restore();
}

export function mount(el, { result, image }) {
  if (!image || !result.cam) { el.append(h('p', { class: 'muted' }, 'No heatmap for this result.')); return; }
  const k = Math.min(520 / image.naturalWidth, 380 / image.naturalHeight, 1);
  const canvas = h('canvas', { class: 'tool-canvas', width: Math.round(image.naturalWidth * k), height: Math.round(image.naturalHeight * k),
    role: 'img', 'aria-label': 'Image with heatmap overlay' });
  const slider = h('input', { type: 'range', min: 0, max: 100, value: 55, 'aria-label': 'Heatmap strength' });
  const draw = () => drawOverlay(canvas, image, result.cam, slider.value / 100);
  slider.addEventListener('input', draw);
  draw();
  el.append(
    h('div', { class: 'tool-split' },
      canvas,
      h('div', { class: 'stack' },
        h('p', {}, 'Warm colours show the areas that pushed the model towards ', h('b', {}, 'its answer'), '.'),
        h('p', { class: 'small muted' }, 'If the heat sits on the lesion or tumour itself, the model is looking at the right thing. Heat on the background is a warning sign.'),
        h('label', { class: 'field' }, h('span', { class: 'small' }, 'Strength'), slider),
        h('div', { class: 'heat-legend', 'aria-hidden': 'true' }, h('span', { class: 'xs muted' }, 'Low'), h('i'), h('span', { class: 'xs muted' }, 'High')))));
}
