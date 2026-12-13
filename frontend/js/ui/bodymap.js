// The body film as a filter: each label is a switch, and an area lights up when
// something in it has been picked or is being pointed at.
import { AREAS, MODULES } from '../content.js';
import { clip } from './clip.js';
import { h } from './dom.js';
import { icon } from './icon.js';
import { SPOTS, spotArt } from './human.js';

// The same film during a check: each scan is a link on the body, ticked once it is done.
export function bodyStatus(scans) {
  const art = spotArt(), frame = h('div', { class: 'human-frame' }, clip('chest-scan', { priority: true }), art);
  for (const s of SPOTS) {
    const here = scans.filter((x) => x.area === s.area);
    if (!here.length) continue;
    art.spot(s).classList.add('is-on');
    const left = here.find((x) => !x.done) || here[0];
    frame.append(h('a', { class: `spot-label ${s.side} ${left.done ? 'is-on' : ''}`, href: left.href, style: { left: `${s.label[0]}%`, top: `${s.label[1]}%` } },
      left.name, left.done ? h('span', { class: 'spot-count' }, icon('check', 12), h('span', { class: 'sr-only' }, ' done')) : null));
  }
  return h('div', { class: 'bodymap' }, frame);
}

// The film in a report: each result sits on the body in its level's colour, and a
// line runs from a result to the one it raised. The rows beside it say the same in words.
export function bodyReport(systems, links) {
  const art = spotArt(), frame = h('div', { class: 'human-frame' }, clip('chest-scan', { priority: true }), art), parts = [];
  const spotOf = (id) => { const s = systems.find((x) => x.id === id); return SPOTS.find((p) => p.area === MODULES[s.module].area); };
  for (const l of links) parts.push({ ids: [l.source, l.target], el: art.arc(spotOf(l.source), spotOf(l.target)) });
  for (const s of systems) {
    const p = spotOf(s.id), group = art.spot(p);
    const label = h('span', { class: `spot-label ${p.side} tone-${s.level || 'none'}`, style: { left: `${p.label[0]}%`, top: `${p.label[1]}%` } },
      s.level ? `${MODULES[s.module].name} ${Math.round(s.p_final * 100)}%` : s.name);
    group.classList.add('is-on', `tone-${s.level || 'none'}`);
    parts.push({ ids: [s.id], el: group }, { ids: [s.id], el: label });
    frame.append(label);
  }
  return { el: h('div', { class: 'bodymap body-report', 'aria-hidden': 'true' }, frame),
    point(ids) { for (const x of parts) x.el.classList.toggle('is-dim', !!ids && !x.ids.some((i) => ids.includes(i))); } };
}

export function bodyMap({ selected = [], onChange }) {
  const set = new Set(selected), nodes = {}, art = spotArt();
  const frame = h('div', { class: 'human-frame' }, clip('chest-scan', { priority: true }), art);

  for (const s of SPOTS) {
    const group = art.spot(s), count = h('span', { class: 'spot-count', hidden: true });
    const label = h('button', { type: 'button', class: `spot-label ${s.side}`, 'aria-pressed': 'false', style: { left: `${s.label[0]}%`, top: `${s.label[1]}%` } }, AREAS[s.area].name, count);
    const toggle = () => { if (set.has(s.area)) set.delete(s.area); else set.add(s.area); sync(); onChange([...set]); };
    for (const el of [group.querySelector('.hit'), label]) {
      el.addEventListener('click', toggle);
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') point(s.area); });
      el.addEventListener('pointerleave', () => point(null));
    }
    nodes[s.area] = { group, label, count, picked: 0 };
    frame.append(label);
  }
  const el = h('div', { class: 'bodymap', role: 'group', 'aria-label': 'Show only these parts of the body' }, frame);

  function sync(hot = null) {
    for (const [area, n] of Object.entries(nodes)) {
      n.label.classList.toggle('is-on', set.has(area));
      n.label.setAttribute('aria-pressed', String(set.has(area)));
      n.group.classList.toggle('is-on', set.has(area) || n.picked > 0 || area === hot);
      n.count.hidden = !n.picked;
      n.count.replaceChildren(String(n.picked), h('span', { class: 'sr-only' }, ' picked'));
    }
  }
  const point = (area) => sync(area);
  sync();

  return { el, point,
    count(totals) { for (const a of Object.keys(AREAS)) nodes[a].picked = totals[a] || 0; sync(); },
    select(areas) { set.clear(); areas.forEach((a) => set.add(a)); sync(); } };
}
