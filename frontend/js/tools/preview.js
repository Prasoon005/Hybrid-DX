// What the model sees: original → resized to 224 × 224 → colour-normalised.
import { h } from '../ui/dom.js';

export const name = 'What the model sees';
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], S = 224;

export function mount(el, { image, ms }) {
  if (!image) return;
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = S; c.className = 'prep'; return c; };
  const orig = canvas(), ox = orig.getContext('2d');
  const k = Math.min(S / image.naturalWidth, S / image.naturalHeight);
  ox.fillStyle = '#16181d'; ox.fillRect(0, 0, S, S);
  ox.drawImage(image, (S - image.naturalWidth * k) / 2, (S - image.naturalHeight * k) / 2, image.naturalWidth * k, image.naturalHeight * k);

  const rez = canvas(), rx = rez.getContext('2d', { willReadFrequently: true });
  rx.drawImage(image, 0, 0, S, S);
  const d = rx.getImageData(0, 0, S, S).data;
  const nor = canvas(), nx = nor.getContext('2d'), out = nx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    for (let ch = 0; ch < 3; ch++) {
      const z = (d[i * 4 + ch] / 255 - MEAN[ch]) / STD[ch];
      out.data[i * 4 + ch] = Math.max(0, Math.min(255, ((z + 2.5) / 5) * 255));
    }
    out.data[i * 4 + 3] = 255;
  }
  nx.putImageData(out, 0, 0);

  const fig = (c, cap) => h('figure', { class: 'prep-fig' }, c, h('figcaption', { class: 'xs muted' }, cap));
  el.append(
    h('div', { class: 'prep-row' },
      fig(orig, `Original ${image.naturalWidth} × ${image.naturalHeight}`),
      fig(rez, 'Resized to 224 × 224'),
      fig(nor, 'Colour-normalised')),
    h('p', { class: 'small muted' }, 'The network is EfficientNet-B0, fine-tuned on medical images. ',
      ms ? `This answer took ${ms} ms, round trip.` : ''));
}
