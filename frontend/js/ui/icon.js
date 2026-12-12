import { h } from './dom.js';

export function icon(name, size = 20) {
  return h('svg:svg', { class: 'icon', width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    h('svg:use', { href: `assets/icons.svg#i-${name}` }));
}
