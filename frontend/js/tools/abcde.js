// Skin: the ABCDE self-check dermatologists use for moles.
import { pretty } from '../content.js';
import { h, pct } from '../ui/dom.js';

export const name = 'ABCDE check';

const Q = [
  ['A', 'Asymmetry', 'One half does not match the other half.'],
  ['B', 'Border', 'The edge is ragged, notched or blurred.'],
  ['C', 'Colour', 'Several colours, or uneven shades of brown, black, red, white or blue.'],
  ['D', 'Diameter', 'Wider than 6 mm, about the size of a pencil eraser.'],
  ['E', 'Evolving', 'It has changed in size, shape or colour, or started to itch or bleed.']
];
const answers = {};   // kept while the page is open

export function mount(el, { result }) {
  const out = h('div', { class: 'stack' });
  const rows = Q.map(([k, title, text]) => {
    const seg = h('div', { class: 'segmented', role: 'group', 'aria-label': title },
      ['Yes', 'No', 'Not sure'].map((o) => h('button', { type: 'button', 'aria-pressed': String(answers[k] === o), onclick: (e) => {
        answers[k] = o;
        seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        verdict();
      } }, o)));
    return h('li', { class: 'q-row' }, h('span', { class: 'q-letter' }, k), h('div', {}, h('b', {}, title), h('p', { class: 'small muted' }, text)), seg);
  });
  el.append(h('p', { class: 'small muted' }, 'Answer for the spot you scanned. These five signs help decide whether a mole needs a closer look.'),
    h('ol', { class: 'questions' }, rows), out);

  function verdict() {
    const yes = Q.filter(([k]) => answers[k] === 'Yes').length, answered = Object.keys(answers).length;
    if (!answered) { out.replaceChildren(h('p', { class: 'small muted' }, 'Answer the questions to see the advice.')); return; }
    const tone = answers.E === 'Yes' || yes >= 3 ? 'high' : yes ? 'mod' : 'low';
    out.replaceChildren(
      h('div', { class: `verdict level-${tone}` },
        h('span', { class: 'big num' }, `${yes}/5`),
        h('div', {},
          h('b', {}, tone === 'high' ? 'Show this spot to a doctor soon' : tone === 'mod' ? 'Keep a close eye on it' : 'No warning signs ticked'),
          h('p', { class: 'small' }, answers.E === 'Yes' ? 'Change over time is the most important warning sign of melanoma.'
            : tone === 'high' ? 'Several warning signs together deserve a professional check.'
            : tone === 'mod' ? 'Photograph it next to a ruler and compare in a month. See a doctor if it changes.'
            : 'Keep checking your skin once a month.'))),
      result ? h('p', { class: 'xs muted' }, `The image model's top result was ${pretty(result.label)} at ${pct(result.probabilities[0].probability)}.`) : null,
      h('p', { class: 'xs muted' }, 'Also watch for an "ugly duckling": a mole that looks different from all your others.'));
  }
  verdict();
}
