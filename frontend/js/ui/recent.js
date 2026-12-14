// The signed-in person's latest scans, each opening the saved result.
import { api, session } from '../api.js';
import { level, MODULES } from '../content.js';
import { answer } from '../lib/history.js';
import { h } from './dom.js';
import { icon } from './icon.js';

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function ago(iso) {
  const s = (new Date(iso) - Date.now()) / 1000;
  for (const [unit, n] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), unit);
  return 'just now';
}

export async function recent() {
  if (!session.user || session.user.role !== 'patient') return null;
  let rows;
  try { rows = (await api('/api/history')).scans; } catch { return null; }
  rows = rows.filter((s) => MODULES[s.module]).slice(0, 4);
  if (!rows.length) return null;
  return h('section', { class: 'recent' }, h('h2', {}, 'Your latest scans'), h('ul', {}, rows.map((s) => {
    const c = MODULES[s.module], lv = c.fields && s.risk != null ? level(s.risk) : null;
    return h('li', {}, h('a', { href: `#/record/${s.id}` }, icon(c.icon, 24), h('b', {}, c.name),
      h('span', { class: lv ? `level-${lv.id}` : '' }, answer(s)),
      h('span', { class: 'small muted' }, ago(s.created_at))));
  })), h('a', { href: '#/history' }, 'See your whole history'));
}
