// The picked photo as an instrument: zoom glass, scan beam while the model works,
// and afterwards a heat layer with a lens that shows the skin (or scan) beneath.
import { camCanvas } from '../tools/gradcam.js';
import { h } from './dom.js';
import { icon } from './icon.js';

const ZOOM = 2.6;

export function viewer(img, url) {
  const ratio = img.naturalWidth / img.naturalHeight;
  const glass = h('div', { class: 'glass', 'aria-hidden': 'true' });
  const heat = h('div', { class: 'heat', 'aria-hidden': 'true' });
  const pane = h('div', { class: 'view-pane' },
    h('img', { src: url, alt: 'Your image', class: 'view-img', draggable: 'false' }), heat, glass,
    h('i', { class: 'sweep', 'aria-hidden': 'true' }),
    ['tl', 'tr', 'bl', 'br'].map((c) => h('b', { class: `corner ${c}`, 'aria-hidden': 'true' })));
  pane.style.aspectRatio = String(ratio);
  pane.style.maxWidth = `${Math.round(380 * ratio)}px`;
  glass.style.backgroundImage = `url("${url}")`;

  const modes = h('div', { class: 'segmented view-modes', role: 'group', 'aria-label': 'Picture view' });
  const tip = h('p', { class: 'xs muted view-tip' });
  const el = h('div', { class: 'viewer' }, h('div', { class: 'view-stage' }, pane), h('div', { class: 'row between wrap-row' }, modes, tip));
  let mode = 'zoom';

  const TIPS = { plain: 'Your photo as you added it.', zoom: 'Move over the photo to look closer.', heat: 'Warm areas led to the answer. Move over them to see what is beneath.' };
  function set(m) {
    mode = m;
    pane.dataset.mode = m;
    tip.textContent = TIPS[m];
    modes.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  }
  const button = (m, text) => h('button', { type: 'button', 'data-m': m, onclick: () => set(m) }, text);
  modes.append(button('plain', 'Photo'), button('zoom', 'Zoom'));
  set('zoom');

  function move(e) {
    const r = pane.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const inside = x >= 0 && y >= 0 && x <= r.width && y <= r.height;
    pane.classList.toggle('is-over', inside);
    pane.style.setProperty('--x', `${x}px`);
    pane.style.setProperty('--y', `${y}px`);
    const g = glass.offsetWidth / 2;
    glass.style.backgroundSize = `${r.width * ZOOM}px ${r.height * ZOOM}px`;
    glass.style.backgroundPosition = `${g - x * ZOOM}px ${g - y * ZOOM}px`;
  }
  pane.addEventListener('pointermove', move);
  pane.addEventListener('pointerdown', move);
  pane.addEventListener('pointerleave', () => pane.classList.remove('is-over'));

  el.scanning = (on) => { pane.classList.toggle('is-scanning', on); pane.classList.toggle('is-done', !on && !!heat.firstChild); };
  el.heat = (cam) => {
    heat.replaceChildren();
    modes.querySelector('[data-m=heat]')?.remove();
    if (!cam) { set('zoom'); return; }
    heat.append(camCanvas(cam));
    modes.append(button('heat', 'What it looked at'));
    set('heat');
  };
  return el;
}

// The picture checks, ticked off one by one.
export function checkList(checks) {
  return h('ul', { class: 'checks' }, checks.map((c, i) => {
    const li = h('li', { class: c.problem ? 'is-warn' : 'is-ok' }, icon(c.problem ? 'alert' : 'check', 15),
      h('span', {}, c.name), h('b', {}, c.problem || c.value));
    li.style.setProperty('--i', String(i));
    return li;
  }));
}
