// The combined report: one answer first, then each part of the body, then why.
import { api, session } from '../api.js';
import { go } from '../app.js';
import { MODULES } from '../content.js';
import { clearCheck, getCheck } from '../lib/check-store.js';
import { change, fuseBody, match, sections, sentence, spoken, title } from '../lib/report.js';
import { bodyReport } from '../ui/bodymap.js';
import { arrow } from '../ui/button.js';
import { h, pct } from '../ui/dom.js';
import { reportPdf } from '../ui/download.js';
import { icon } from '../ui/icon.js';
import { cannotOpen, message } from '../ui/message.js';
import { stagger } from '../ui/motion.js';
import { noteBlock } from '../ui/notes.js';
import { disclaimer, readAloud } from '../ui/result.js';

const LEVEL = { high: ['High', 'level-high'], moderate: ['Moderate', 'level-mod'], low: ['Low', 'level-low'] };

// A guest's report is made from the results kept in this browser and is not stored.
export async function guestReport() {
  const check = getCheck();
  if (!check || !Object.keys(check.results).length) { location.replace('#/check'); return null; }
  try { return renderReport(await api('/api/fuse', { json: fuseBody(check.results) })); }
  catch { return message('The report could not be made', 'Check your connection and reload the page. Your results are still here. ', h('a', { href: '#/check/scans' }, 'Back to your scans')); }
}

export async function savedReport({ id }) {
  try {
    const report = await api(`/api/reports/${encodeURIComponent(id)}`);
    return renderReport(report.fusion, { report });
  } catch (e) { return cannotOpen(e, 'report', `/report/${id}`, session.user?.role === 'doctor' ? h('a', { href: '#/patients' }, 'Back to your patients') : h('a', { href: '#/check' }, 'Start a new check')); }
}

export function renderReport(f, { report = null } = {}) {
  const { checked, missing } = sections(f), check = getCheck();
  const mine = !report || (session.user && session.user.id === report.patient.id);
  const open = check && (report ? check.sessionId === report.session_id : true);     // still the check in this tab
  const notes = report && noteBlock({ report_id: report.id }, report.notes), doctor = session.user?.role === 'doctor';
  const map = bodyReport(checked, f.links);
  const rows = checked.map((s) => row(s, f, map));

  const el = h('div', { class: 'wrap check report' },
    h('div', { class: 'check-map' }, map.el),
    h('div', { class: 'check-main' },
      h('div', { class: 'page-intro' },
        open ? h('a', { class: 'back', href: '#/check/scans' }, icon('arrow-right', 18), 'Your scans')
          : report && mine ? h('a', { class: 'back', href: '#/history' }, icon('arrow-right', 18), 'Your history')
            : report && doctor ? h('a', { class: 'back', href: `#/patients/${report.patient.id}` }, icon('arrow-right', 18), report.patient.name) : null,
        h('h1', {}, title(f.overall)),
        h('p', { class: 'lead' }, f.summary),
        report ? h('p', { class: 'small muted' }, [report.patient.name, new Date(report.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })].join(', '),
          report.symptoms.length ? [h('br'), `Noticed: ${report.symptoms.join(', ').toLowerCase()}`] : null) : null),
      h('section', { 'aria-label': 'Results by part of the body' }, h('ul', { class: 'systems' }, rows),
        missing.length ? h('p', { class: 'small muted not-checked' }, `Not checked: ${missing.map((s) => s.name).join(', ')}. `,
          open ? h('a', { href: '#/check/scans' }, 'Add a scan') : null) : null),
      h('section', { class: 'todo' }, h('h2', {}, 'What to do next'), h('ul', {}, f.recommendations.map((r) => {
        const s = f.systems.find((x) => x.id === r.system);
        return h('li', {}, icon(MODULES[s.module].icon, 24), h('p', {}, h('b', {}, s.name), h('br'), r.text));
      }))),
      notes ? h('section', { class: 'todo' }, h('h2', {}, mine ? 'Notes from your doctor' : 'Notes'), notes) : null,
      h('details', { class: 'disclosure', open: f.links.length > 0 }, h('summary', {}, 'How this was combined', icon('chevron-down', 18)),
        h('div', { class: 'body stack' }, f.links.length ? [h('ul', { class: 'links' }, f.links.map((l) => link(l, map))),
          h('p', { class: 'small muted' }, 'These links follow known medical relationships. Their strength was set by hand, not learned from data. A link can only raise a risk, never lower it.')]
          : h('p', { class: 'muted' }, 'No results affected each other.'))),
      h('div', { class: 'row wrap-row' }, readAloud(spoken(f)), report ? reportPdf(report.id) : null,
        mine ? h('button', { type: 'button', class: 'btn btn-quiet btn-sm', onclick: () => { clearCheck(); go('/check'); } }, 'Start a new check', arrow(16)) : null),
      report ? null : h('p', { class: 'small muted' }, 'This report is not saved.', session.user ? null : [' ', h('a', { href: '#/signin' }, 'Sign in'), ' before your next check to keep it and get a PDF.']),
      disclaimer()));
  requestAnimationFrame(() => stagger(rows, 70));
  return el;
}

function row(s, f, map) {
  const c = change(s), [word, tone] = LEVEL[s.level] || ['Finding', 'neutral'];
  const raw = h('i'), more = h('i', { class: 'more' });
  if (s.level) requestAnimationFrame(() => requestAnimationFrame(() => { raw.style.width = pct(s.p_raw, 1); more.style.width = pct(s.p_final - s.p_raw, 1); }));
  const from = [...new Set(f.links.filter((l) => l.target === s.id).map((l) => f.systems.find((x) => x.id === l.source).name.toLowerCase()))];
  const el = h('li', { class: 'system' },
    h('span', { class: 'tile-mark' }, icon(MODULES[s.module].icon, 30)),
    h('div', { class: 'system-text' }, h('h2', {}, s.name),
      MODULES[s.module].fields ? null : h('p', { class: 'small muted' }, match(s)),
      c ? h('p', { class: 'small' }, `Raised from ${c.from} to ${c.to} by the ${from.join(' and ')} result.`) : null),
    h('div', { class: `system-risk ${tone}` },
      s.level ? h('p', {}, h('b', {}, word), h('span', { class: 'num' }, c ? [h('s', {}, c.from), ` ${c.to}`] : pct(s.p_final))) : h('p', {}, h('b', {}, 'No risk score')),
      s.level ? h('div', { class: 'system-bar', 'aria-hidden': 'true' }, raw, more) : null));
  el.addEventListener('pointerenter', () => map.point([s.id]));
  el.addEventListener('pointerleave', () => map.point(null));
  return el;
}

function link(l, map) {
  const [source, verb, target, rest] = sentence(l);
  const el = h('li', {}, h('p', {}, h('b', {}, source), verb, h('b', {}, target), rest),
    h('p', { class: 'small muted' }, l.reason));
  el.addEventListener('pointerenter', () => map.point([l.source, l.target]));
  el.addEventListener('pointerleave', () => map.point(null));
  return el;
}
