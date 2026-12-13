// Decorative video behind a page section. The parent needs class "has-backdrop".
//   veil: how much page colour lies over the picture, 0 to 1 (phones always get more)
//   from: which side the text is on, so the picture fades out under it ('left' or 'none')
//   at:   object-position, the part of the frame to keep when it is cropped
import { clip } from './clip.js';
import { h } from './dom.js';

const small = () => window.matchMedia('(max-width: 760px)').matches;

export function backdrop(name, { veil = 0.15, from = 'left', at = '100% 30%', priority = true, className = '' } = {}) {
  const media = clip(`backgrounds/${name}`, { priority, still: small() });
  const el = h('div', { class: `backdrop from-${from} ${className}`, 'aria-hidden': 'true' }, media, h('div', { class: 'backdrop-veil' }));
  el.style.setProperty('--veil', String(veil));
  el.style.setProperty('--at', at);
  return el;
}
