// Interactive figure: the body video is the picture, real links on top are the controls.
// Positions are percentages of the video frame, so they stay on the body at any size.
import { go } from '../app.js';
import { AREAS, MODULES } from '../content.js';
import { canHover, clip, motionOn } from './clip.js';
import { clear, h } from './dom.js';
import { every } from './motion.js';

export const SPOTS = [   // dot = point on the body, label = where its button starts, glow = highlighted area
  { area: 'scalp',   name: 'Scalp',      dot: [50, 6.5],   label: [60.5, 6.5],  side: 'right', glow: [4.6, 5.5] },
  { area: 'head',    name: 'Brain',      dot: [46.8, 13],  label: [40.5, 13],   side: 'left',  glow: [4.6, 7] },
  { area: 'eyes',    name: 'Eyes',       dot: [52.3, 21],  label: [60.5, 21],   side: 'right', glow: [5, 4] },
  { area: 'skin',    name: 'Skin',       dot: [47.2, 27.5], label: [40.5, 29],  side: 'left',  glow: [4.4, 7] },
  { area: 'chest',   name: 'Chest',      dot: [54.5, 55],  label: [61.5, 55],   side: 'right', glow: [9, 18] },
  { area: 'general', name: 'Whole body', dot: [45.5, 78],  label: [40.5, 78],   side: 'left',  glow: [15, 48] }
];
const X = 16, Y = 9;       // percent -> drawing units of the 1600 x 900 overlay

// The drawing over the film. spot() adds one marker and returns its group.
export function spotArt() {
  const art = h('svg:svg', { class: 'human-art', viewBox: '0 0 1600 900', 'aria-hidden': 'true' },
    h('svg:defs', {}, h('svg:radialGradient', { id: 'human-glow' },
      h('svg:stop', { offset: '0%', 'stop-color': '#8fa58b', 'stop-opacity': '.55' }),
      h('svg:stop', { offset: '100%', 'stop-color': '#8fa58b', 'stop-opacity': '0' }))));
  art.spot = (s) => {
    const [dx, dy] = [s.dot[0] * X, s.dot[1] * Y], [lx, ly] = [s.label[0] * X, s.label[1] * Y];
    const group = h('svg:g', { class: 'spot' },
      h('svg:ellipse', { class: 'glow', cx: dx, cy: s.area === 'general' ? 480 : dy, rx: s.glow[0] * X, ry: s.glow[1] * Y, fill: 'url(#human-glow)' }),
      h('svg:line', { class: 'leader', x1: dx, y1: dy, x2: lx, y2: ly }),
      h('svg:circle', { class: 'halo', cx: dx, cy: dy, r: 15 }),
      h('svg:circle', { class: 'dot', cx: dx, cy: dy, r: 6.5 }),
      h('svg:circle', { class: 'hit', cx: dx, cy: dy, r: 24 }));
    art.append(group);
    return group;
  };
  // A line from one marker to another: one result raising another.
  art.arc = (a, b) => {
    const [ax, ay, bx, by] = [a.dot[0] * X, a.dot[1] * Y, b.dot[0] * X, b.dot[1] * Y];
    const d = `M${ax} ${ay} Q${(ax + bx) / 2 + (by - ay) * 0.28} ${(ay + by) / 2 - (bx - ax) * 0.28} ${bx} ${by}`;
    const line = h('svg:path', { class: 'arc', d, pathLength: 1 });
    art.append(line);
    return line;
  };
  return art;
}

export function human(live) {
  const ready = (id) => live.some((m) => m.id === id && m.ready);
  const target = (area) => {
    const mods = AREAS[area].modules;
    return mods.length === 1 ? `/scan/${mods[0]}` : `/scan?area=${area}`;
  };

  const art = spotArt();
  const frame = h('div', { class: 'human-frame' }, clip('chest-scan'), art);
  const panel = h('div', { class: 'human-panel' });
  const nodes = {};
  let current = null, timer = 0;

  for (const s of SPOTS) {
    const group = art.spot(s);
    const link = h('a', { class: `spot-label ${s.side}`, href: `#${target(s.area)}`, style: { left: `${s.label[0]}%`, top: `${s.label[1]}%` } },
      s.name, h('span', { class: 'spot-tip', 'aria-hidden': 'true' }, AREAS[s.area].tip));
    nodes[s.area] = { group, link };

    const hit = group.querySelector('.hit');
    const choose = (e) => {               // touch: first tap shows the area, the panel then opens the scan
      if (!canHover()) { e.preventDefault(); show(s.area); }
      else if (e.currentTarget === hit) go(target(s.area));
    };
    for (const el of [hit, link]) {
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') later(s.area); });
      el.addEventListener('pointerleave', () => { clearTimeout(timer); mark(current); });
      el.addEventListener('click', choose);
    }
    link.addEventListener('focus', () => show(s.area));
    frame.append(link);
  }

  // Short pause so sweeping the mouse across the body does not load every video.
  function later(area) {
    mark(area);
    clearTimeout(timer);
    timer = setTimeout(() => show(area), 90);
  }
  function mark(area) {
    for (const [id, n] of Object.entries(nodes)) {
      n.group.classList.toggle('is-on', id === area);
      n.link.classList.toggle('is-on', id === area);
    }
  }
  function show(area) {
    mark(area);
    if (area === current) return;
    current = area;
    const mods = AREAS[area].modules, first = MODULES[mods[0]];
    clear(panel).append(
      clip(first.video, { className: 'human-clip' }),
      h('h3', {}, SPOTS.find((s) => s.area === area).name),
      h('ul', { class: 'human-scans' }, mods.map((id) => h('li', {},
        h('p', { class: 'muted' }, MODULES[id].line),
        ready(id) ? h('a', { class: 'btn btn-primary btn-sm', href: `#/scan/${id}` }, MODULES[id].action)
          : h('span', { class: 'small muted' }, `${MODULES[id].name} is coming soon.`)))),
      h('a', { class: 'small', href: `#/check?area=${area}` }, 'Not sure? Start with your symptoms'));
    panel.classList.remove('is-new'); void panel.offsetWidth; panel.classList.add('is-new');
  }
  show('eyes');

  // It shows itself around until someone takes over; only then is it read out.
  const el = h('div', { class: 'human' }, h('div', { class: 'human-stage' }, frame), panel);
  let mine = false, seen = false;
  for (const t of ['pointerenter', 'pointerdown', 'focusin']) {
    el.addEventListener(t, () => { mine = true; panel.setAttribute('aria-live', 'polite'); }, { once: true });
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.5 }).observe(el);
  every(3600, el, () => {
    if (seen && !mine) show(SPOTS[(SPOTS.findIndex((s) => s.area === current) + 1) % SPOTS.length].area);
  }, motionOn);
  return el;
}
