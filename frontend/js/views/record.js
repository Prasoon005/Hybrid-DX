// One saved scan, opened again: what was checked, what the model said, and any notes.
import { api, session } from '../api.js';
import { level, MODULES, pretty, whyUnsure } from '../content.js';
import { readings } from '../lib/history.js';
import { arrow } from '../ui/button.js';
import { h } from '../ui/dom.js';
import { scanPdf } from '../ui/download.js';
import { icon } from '../ui/icon.js';
import { cannotOpen } from '../ui/message.js';
import { noteBlock } from '../ui/notes.js';
import { bigNumber, disclaimer, ranking } from '../ui/result.js';
import { riskRing } from '../ui/ring.js';
import { viewer } from '../ui/viewer.js';

export async function record({ id }) {
  const path = `/api/scans/${encodeURIComponent(id)}`;
  let scan, notes;
  try { [scan, notes] = await Promise.all([api(path), api(`${path}/notes`)]); }
  catch (e) { return cannotOpen(e, 'scan', `/record/${id}`, back()); }
  const c = MODULES[scan.module], block = noteBlock({ scan_id: scan.id }, notes), mine = session.user && session.user.id === scan.patient_id;
  return h('div', { class: 'wrap record' },
    h('div', { class: 'page-intro' }, mine ? h('a', { class: 'back', href: '#/history' }, icon('arrow-right', 18), 'Your history')
      : doctor() ? h('a', { class: 'back', href: `#/patients/${scan.patient_id}` }, icon('arrow-right', 18), scan.patient_name) : null,
      h('h1', {}, `${c.name} scan`),
      h('p', { class: 'lead' }, mine ? '' : `${scan.patient_name}, `, new Date(scan.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }))),
    h('div', { class: 'record-grid' },
      c.fields ? readingList(scan) : picture(scan, path),
      h('div', { class: 'stack record-result' }, c.fields ? risk(scan) : finding(scan),
        block ? h('section', { class: 'stack' }, h('h2', {}, mine ? 'Notes from your doctor' : 'Notes'), block) : null,
        h('div', { class: 'row wrap-row' }, scanPdf(scan.id), mine ? h('a', { class: 'btn btn-quiet btn-sm', href: `#/scan/${scan.module}` }, 'Scan again', arrow(16)) : null),
        disclaimer())));
}

const doctor = () => session.user?.role === 'doctor';
const back = () => (doctor() ? h('a', { href: '#/patients' }, 'Back to your patients') : h('a', { href: '#/history' }, 'Back to your history'));

function readingList(scan) {
  const rows = readings(scan.module, scan.inputs);
  return h('section', {}, h('h2', {}, 'Readings'), rows.length
    ? h('dl', { class: 'reading-list' }, rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', { class: 'num' }, v))))
    : h('p', { class: 'muted' }, 'No readings were saved with this scan.'));
}

function risk(scan) {
  const lv = level(scan.risk);
  return h('div', { class: 'risk-head' }, riskRing(scan.risk, { size: 156 }),
    h('div', { class: 'stack' }, h('p', { class: 'small muted' }, `${MODULES[scan.module].name} risk`), h('h2', { class: `risk-level level-${lv.id}` }, lv.name)));
}

function finding({ result, unsure }) {
  const top = result.probabilities[0], views = result.stability, doubt = whyUnsure({ confidence: top.probability, ...result, unsure });
  return h('div', { class: 'stack' },
    h('div', { class: 'answer' }, h('p', { class: 'small muted' }, doubt ? 'Not sure, closest match' : 'Most likely'), h('h2', { class: 'answer-label' }, pretty(result.label)),
      h('div', { class: 'answer-stats' }, h('div', {}, bigNumber(top.probability * 100), h('span', { class: 'xs muted' }, 'confidence')),
        views && views.total ? h('div', {}, h('span', { class: 'big num' }, `${views.agree}/${views.total}`), h('span', { class: 'xs muted' }, 'views agree')) : null)),
    doubt ? h('p', { class: 'notice warn' }, icon('alert', 18), h('span', {}, h('b', {}, 'The model was not sure about this picture. '), doubt, ' Do not rely on this answer. Show the picture to a doctor.')) : null,
    ranking(result.probabilities, 3));
}

// The picture needs the sign-in token, so it is fetched, shown from memory, and
// let go of when you leave.
function picture(scan, path) {
  const el = h('div', { class: 'record-picture' }, h('div', { class: 'skeleton' }));
  const say = (text) => el.replaceChildren(h('p', { class: 'notice' }, icon('info', 18), text));
  if (!scan.has_image) { say('The picture is no longer stored.'); return el; }
  let url = null, left = false;
  window.addEventListener('hashchange', () => { left = true; if (url) URL.revokeObjectURL(url); }, { once: true });
  (async () => {
    try {
      const blob = await (await api(`${path}/image`, { raw: true })).blob();
      if (left) return;
      url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      await img.decode();
      if (left) return;
      const view = viewer(img, url);
      view.heat(scan.result.cam);
      el.replaceChildren(view);
    } catch (e) {
      if (!left) say(e.status === 404 || e.name === 'EncodingError' ? 'The picture is no longer stored.' : 'The picture could not be loaded. Check your connection and reload the page.');
    }
  })();
  return el;
}
