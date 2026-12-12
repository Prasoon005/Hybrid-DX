// Tiny element builder. Text always goes in as text nodes, never as HTML.

export function h(tag, attrs, ...children) {
  const el = tag.startsWith('svg:')
    ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4))
    : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'value' && 'value' in el) el.value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// Empty an element. Returns a handle whose append() skips null/false, so optional
// pieces can be passed inline (native append would print them as text).
export function clear(el) {
  el.replaceChildren();
  return { append: (...kids) => { el.append(...kids.flat().filter((k) => k != null && k !== false)); return el; } };
}

export const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;

export function toast(message, ms = 3200) {
  let host = document.querySelector('.toasts');
  if (!host) { host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(host); }
  const t = h('div', { class: 'toast' }, message);
  host.append(t);
  setTimeout(() => { t.classList.add('is-leaving'); setTimeout(() => t.remove(), 200); }, ms);
}
