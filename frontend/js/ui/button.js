import { h } from './dom.js';
import { icon } from './icon.js';

// Arrow that slides out to the right while a second one follows it in.
export const arrow = (size = 18) => h('span', { class: 'arrow', 'aria-hidden': 'true' }, icon('arrow-right', size), icon('arrow-right', size));
