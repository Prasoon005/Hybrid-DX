// What a doctor wrote, always with their name and the day.
import { day } from '../lib/history.js';
import { h } from './dom.js';

export const noteList = (notes) => h('ul', { class: 'notes' }, notes.map((n) => h('li', {},
  h('p', { class: 'note-text' }, n.text), h('p', { class: 'small muted' }, `${n.doctor}, ${day(n.created_at)}`))));
