// Find a scan by saying what you notice. Opens from the top bar, the home page,
// or with Ctrl+K. The order comes from the same rule as the symptom checker.
import { go } from '../app.js';
import { api, getModules } from '../api.js';
import { MODULES } from '../content.js';
import { search } from '../lib/search.js';
import { clear, h } from './dom.js';
import { icon } from './icon.js';
import { flip } from './motion.js';

const IDEAS = ['Always thirsty', 'Blurred vision', 'A spot that itches or bleeds', 'Thinning hair', 'Racing or uneven heartbeat', 'Frequent headaches'];

let data = null;                 // { symptoms, ready }
export function symptomData() {
  data ||= Promise.all([api('/api/symptoms'), getModules()])
    .then(([symptoms, mods]) => ({ symptoms, ready: new Set(mods.filter((m) => m.ready).map((m) => m.id)) }))
    .catch((e) => { data = null; throw e; });
  return data;
}

let box = null;
export function openFinder() {
  if (!box) box = build();
  if (!box.el.open) box.el.showModal();
  box.input.value = '';
  box.input.focus();
  box.update();
}

function build() {
  const input = h('input', { type: 'text', class: 'find-input', placeholder: 'What do you notice?', autocomplete: 'off', spellcheck: 'false', maxlength: 80,
    'aria-label': 'What do you notice?', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'find-list', 'aria-autocomplete': 'list' });
  const list = h('div', { class: 'find-list', id: 'find-list', role: 'listbox', 'aria-label': 'Scans' });
  const note = h('div', { class: 'find-note', 'aria-live': 'polite' });
  const el = h('dialog', { class: 'finder', 'aria-label': 'Find a scan' },
    h('div', { class: 'find-top' }, icon('search', 22), input,
      h('button', { type: 'button', class: 'find-close', 'aria-label': 'Close', onclick: () => el.close() }, icon('x', 20))),
    note, list);
  const rows = new Map();
  let known = null, at = 0, shown = [];

  function pick(i) {
    at = i;
    shown.forEach((r, j) => r.setAttribute('aria-selected', String(j === i)));
    if (shown[i]) input.setAttribute('aria-activedescendant', shown[i].id); else input.removeAttribute('aria-activedescendant');
  }

  function row(id) {
    if (!rows.has(id)) {
      const why = h('span', { class: 'small muted' });
      const r = h('button', { type: 'button', class: 'find-row', role: 'option', id: `find-${id}`, tabindex: '-1',
        onclick: () => { el.close(); go(`/scan/${id}`); } },
        h('span', { class: 'find-mark' }, icon(MODULES[id].icon, 22)),
        h('span', { class: 'find-text' }, h('b', {}, MODULES[id].name), why), icon('arrow-right', 18));
      r.addEventListener('pointermove', () => pick(shown.indexOf(r)));
      rows.set(id, { r, why });
    }
    return rows.get(id);
  }

  async function update() {
    try { known ||= await symptomData(); }
    catch { clear(note).append(h('p', { class: 'small' }, 'The scans could not be loaded. Check your connection and try again.')); return; }
    const text = input.value.trim(), { hits, urgent } = search(text, known);
    const next = hits.map(([id, reason]) => { const x = row(id); x.why.textContent = reason; return x.r; });

    clear(note);
    if (urgent.length) {
      note.append(h('p', { class: 'notice error' }, icon('alert', 18),
        h('span', {}, `${urgent[0]} can be serious. If it is happening now, get medical help first. A scan here can wait.`)));
    }
    if (!text) {
      note.append(h('p', { class: 'small muted' }, 'Say it in a few words, or start with one of these.'),
        h('div', { class: 'chips' }, IDEAS.filter((t) => known.symptoms.some((s) => s.text === t)).map((t) =>
          h('button', { type: 'button', class: 'chip', onclick: () => { input.value = t; input.focus(); update(); } }, t))));
    } else if (!next.length) {
      note.append(h('p', { class: 'muted' }, 'No scan here matches that. Try another word, such as “mole”, “vision” or “thirsty”. If you are worried, see a doctor.'));
    }
    flip([...new Set([...shown, ...next])], () => list.replaceChildren(...next));
    shown = next;
    input.setAttribute('aria-expanded', String(!!next.length));
    pick(0);
  }

  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && shown.length) {
      e.preventDefault();
      pick((at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    } else if (e.key === 'Enter' && shown[at]) { e.preventDefault(); shown[at].click(); }
  });
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  window.addEventListener('hashchange', () => { if (el.open) el.close(); });
  document.body.append(el);
  return { el, input, update };
}

// The search box on the home page. Its hint types real symptoms, one after another.
export function findBar(allowed) {
  const hint = h('span', { class: 'find-hint' }, 'Blurred vision');
  const el = h('button', { type: 'button', class: 'find-bar', 'aria-label': 'Say what you notice and find the right scan', onclick: openFinder },
    icon('search', 20), hint, h('span', { class: 'find-go' }, 'Find a scan'));
  hint.setAttribute('aria-hidden', 'true');
  symptomData()
    .then(({ symptoms }) => typeHints(hint, ['Blurred vision', ...symptoms.filter((s) => !s.urgent && s.text.length < 24 && s.text !== 'Blurred vision').map((s) => s.text)], allowed))
    .catch(() => { /* the hint simply stays still */ });
  return el;
}

function typeHints(hint, texts, allowed) {
  let i = 0, n = texts[0].length, back = true, rest = 30, seen = false;
  const t = setInterval(() => {
    if (!hint.isConnected) { if (seen) clearInterval(t); return; }
    seen = true;
    if (!allowed() || document.visibilityState !== 'visible') return;
    if (rest > 0) { rest--; return; }
    n += back ? -1 : 1;
    if (back && n <= 0) { back = false; i = (i + 1) % texts.length; n = 1; }
    else if (!back && n >= texts[i].length) { back = true; rest = 32; n = texts[i].length; }
    hint.textContent = texts[i].slice(0, n);
  }, 55);
}
