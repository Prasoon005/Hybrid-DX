// Hair: tick symptoms, see which of the ten conditions they match.
import { MODULES } from '../content.js';
import { h } from '../ui/dom.js';

export const name = 'Symptom match';

const GROUPS = [
  ['Pattern of hair loss', [
    ['Round, smooth bald patches', { 'Alopecia Areata': 3 }],
    ['Even thinning all over the head', { 'Telogen Effluvium': 3 }],
    ['Receding temples or thinning crown', { 'Male Pattern Baldness': 3 }],
    ['Patches with scaly skin or broken hairs', { 'Tinea Capitis': 3 }],
    ['Patches with redness or scarring', { 'Lichen Planus': 3 }]]],
  ['Scalp symptoms', [
    ['Itching', { 'Head Lice': 1, 'Seborrheic Dermatitis': 1, 'Contact Dermatitis': 1, Psoriasis: 1, 'Tinea Capitis': 1 }],
    ['Greasy, yellowish flakes', { 'Seborrheic Dermatitis': 3 }],
    ['Thick, silvery scales', { Psoriasis: 3 }],
    ['Red bumps or pus spots around hairs', { Folliculitis: 3 }],
    ['Tiny white specks stuck to hairs', { 'Head Lice': 3 }],
    ['Rash after a new hair product or dye', { 'Contact Dermatitis': 3 }]]],
  ['In the last 2 to 4 months', [
    ['Illness or high fever', { 'Telogen Effluvium': 2 }],
    ['Major stress', { 'Telogen Effluvium': 2, 'Alopecia Areata': 1 }],
    ['Childbirth or crash dieting', { 'Telogen Effluvium': 2 }],
    ['Shared combs, or close contact with someone who had it', { 'Head Lice': 1, 'Tinea Capitis': 1 }]]],
  ['Background', [
    ['Baldness runs in the family', { 'Male Pattern Baldness': 2 }],
    ['An autoimmune condition, such as thyroid disease or vitiligo', { 'Alopecia Areata': 1, 'Lichen Planus': 1 }]]]
];
const ticked = new Set();

export function mount(el, { result }) {
  const info = MODULES.hair.conditions;
  const out = h('div', { class: 'stack' });
  el.append(h('p', { class: 'small muted' }, 'Tick what applies. Your answers are matched against the ten conditions the image model knows.'),
    ...GROUPS.map(([title, opts]) => h('div', { class: 'stack' },
      h('p', { class: 'small' }, h('b', {}, title)),
      h('div', { class: 'chips' }, opts.map(([text]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ticked.has(text)),
        onclick: (e) => { if (ticked.has(text)) ticked.delete(text); else ticked.add(text); e.currentTarget.setAttribute('aria-pressed', String(ticked.has(text))); score(); } }, text))))),
    out);

  function score() {
    const pts = {}, why = {};
    for (const [, opts] of GROUPS) for (const [text, w] of opts) {
      if (!ticked.has(text)) continue;
      for (const [c, n] of Object.entries(w)) { pts[c] = (pts[c] || 0) + n; (why[c] = why[c] || []).push(text.toLowerCase()); }
    }
    const ranked = Object.keys(pts).sort((a, b) => pts[b] - pts[a]).slice(0, 3);
    if (!ranked.length) { out.replaceChildren(h('p', { class: 'small muted' }, 'Tick at least one answer to see which conditions match.')); return; }
    out.replaceChildren(h('p', { class: 'small' }, h('b', {}, 'Best matches for your answers')),
      ...ranked.map((c) => h('div', { class: 'match-card' },
        h('div', { class: 'row between' }, h('b', {}, c),
          result && result.label === c ? h('span', { class: 'badge level-low' }, 'Matches the photo result') : null),
        h('p', { class: 'small muted' }, info[c] || ''),
        h('p', { class: 'xs muted' }, `Because: ${why[c].join(', ')}.`))),
      result && !ranked.includes(result.label)
        ? h('p', { class: 'notice' }, `The photo suggested ${result.label}, which differs from your answers. A dermatologist can tell them apart.`) : null,
      h('p', { class: 'xs muted' }, 'A guide based on typical patterns, not a diagnosis.'));
  }
  score();
}
