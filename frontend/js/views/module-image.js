// Image modules: pick a photo, check it, analyse, show the answer.
import { go } from '../app.js';
import { api } from '../api.js';
import { MODULES, pretty, rightScan, whyUnsure } from '../content.js';
import { arrow } from '../ui/button.js';
import { clear, h, pct } from '../ui/dom.js';
import { scanPdf } from '../ui/download.js';
import { icon } from '../ui/icon.js';
import { bigNumber, disclaimer, ranking, readAloud } from '../ui/result.js';
import { copyButton, nextScans, tabStatus, waiting } from '../ui/scan-parts.js';
import { checkList, viewer } from '../ui/viewer.js';
import { addHistory, historyFor } from './history-store.js';

let carried = null;          // a file handed over by "Open the right scan"
const KIND = { skin: 'a skin lesion photo', brain: 'a brain MRI scan', eye: 'a retinal fundus photo',
  hair: 'a scalp photo', xray: 'a chest X-ray', other: 'an unrelated photo' };

export function mountImage(frame) {
  const { mod, input, result } = frame;
  let file = null, img = null, busy = false, view = null, url = null;
  const gone = new AbortController();      // removes page-wide listeners when you leave this scan
  window.addEventListener('hashchange', () => { gone.abort(); tabStatus(null); if (url) URL.revokeObjectURL(url); }, { once: true });

  const fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only', id: `file-${mod.id}` });
  const drop = h('label', { class: 'drop', for: fileInput.id, tabindex: '0' },
    h('span', { class: 'drop-mark' }, icon('upload', 30)),
    h('span', { class: 'drop-title' }, 'Drop a picture anywhere, or browse'),
    h('span', { class: 'xs muted' }, frame.content.hint),
    h('span', { class: 'xs muted' }, 'JPG or PNG, up to 10 MB. You can also paste.'));
  const picked = h('div', { class: 'picked', hidden: true });
  const quality = h('div', { class: 'quality small', 'aria-live': 'polite' });
  const go_ = h('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: () => analyse(false) }, h('span', {}, 'Analyse image'), arrow());
  const label = go_.firstChild;

  clear(input).append(fileInput, drop, picked, quality, h('div', { class: 'row' }, go_));
  idle();

  fileInput.addEventListener('change', () => fileInput.files[0] && take(fileInput.files[0]));
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
  // The whole page takes a dropped picture, not only the box.
  const over = (on) => input.classList.toggle('is-over', on);
  const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragover', (e) => { if (files(e)) { e.preventDefault(); over(true); } }, { signal: gone.signal });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); }, { signal: gone.signal });
  document.addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); over(false); if (!busy && e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); }, { signal: gone.signal });
  const onPaste = (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item && !busy) { e.preventDefault(); take(item.getAsFile()); }
  };
  document.addEventListener('paste', onPaste, { signal: gone.signal });

  if (carried) { const f = carried; carried = null; take(f); }

  function idle() {
    clear(result).append(waiting(mod.id, 'Your result will appear here'));
  }

  async function take(f) {
    if (!f.type.startsWith('image/')) { quality.replaceChildren(icon('alert', 16), ' That file is not an image. Choose a JPG or PNG.'); quality.className = 'quality small is-bad'; return; }
    const mine = URL.createObjectURL(f);
    const next = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = mine; });
    if (gone.signal.aborted) { URL.revokeObjectURL(mine); return; }
    if (!next) { URL.revokeObjectURL(mine); quality.replaceChildren(icon('alert', 16), ' That image could not be opened.'); quality.className = 'quality small is-bad'; go_.disabled = !file; return; }
    if (url) URL.revokeObjectURL(url);
    file = f; img = next; url = mine;         // set together, so a second fast pick cannot mix two photos
    view = viewer(img, url);
    drop.hidden = true;
    clear(picked).append(
      view,
      h('div', { class: 'row between' },
        h('span', { class: 'xs muted picked-name' }, f.name || 'Pasted image'),
        h('button', { class: 'btn btn-text btn-sm', type: 'button', onclick: reset }, 'Change')));
    picked.hidden = false;
    const q = checkQuality(img, f);
    const bad = q.filter((x) => x.problem).length;
    quality.className = 'quality-list small';
    quality.replaceChildren(h('p', {}, bad ? 'You can still analyse it, but a better photo gives a better answer.' : 'This photo looks good to go.'), checkList(q));
    go_.disabled = false; label.textContent = 'Analyse image';
    frame.step(1);
    idle();
    frame.hideTools();
  }

  function reset() {
    file = img = null; fileInput.value = '';
    drop.hidden = false; picked.hidden = true; quality.textContent = ''; go_.disabled = true;
    quality.className = 'quality small'; label.textContent = 'Analyse image'; view = null;
    idle(); frame.hideTools(); frame.step(0);
  }

  async function analyse(force) {
    if (!file || busy) return;
    busy = true; go_.disabled = true; label.textContent = 'Analysing…';
    const seen = view;
    seen.heat(null); seen.scanning(true); tabStatus('Scanning');
    const stages = h('ol', { class: 'stages' },
      ['Checking image type', 'Preparing image', 'Running the model'].map((s) => h('li', {}, h('span', { class: 'dot' }), s)));
    clear(result).append(h('div', { class: 'working' }, h('p', { class: 'label' }, 'Reading your picture'), stages,
      h('ul', { class: 'weighing small', 'aria-hidden': 'true' }, Object.keys(frame.content.conditions).map((c) => h('li', {}, pretty(c), h('i', {}))))));
    let k = 0;
    const tick = setInterval(() => { stages.children[Math.min(k, 2)].classList.add('is-on'); k++; }, 350);
    stages.children[0].classList.add('is-on');
    const form = new FormData(); form.append('file', file);
    const t0 = performance.now();
    try {
      const r = await api(frame.url('image', force ? { force: true } : {}), { method: 'POST', form });
      if (gone.signal.aborted) return;
      show(r, Math.round(performance.now() - t0));
      seen.heat(r.cam);
      frame.step(2); tabStatus('Result ready');
    } catch (e) {
      if (gone.signal.aborted) return;
      tabStatus(null);
      if (e.status === 422 && e.detail && e.detail.code === 'wrong_image') wrong(e.detail);
      else frame.failed(e);
    } finally {
      clearInterval(tick); busy = false; go_.disabled = !file; label.textContent = 'Analyse again'; seen.scanning(false);
    }
  }

  function show(r, ms) {
    const top = r.probabilities[0], doubt = whyUnsure(r);
    const stab = r.stability && r.stability.total ? r.stability : null;
    clear(result).append(
      h('div', { class: 'answer' },
        h('p', { class: 'small muted' }, doubt ? 'Not sure, closest match' : 'Most likely'),
        h('h2', { class: 'answer-label' }, pretty(top.label)),
        h('div', { class: 'answer-stats' },
          h('div', {}, bigNumber(top.probability * 100), h('span', { class: 'xs muted' }, 'confidence')),
          stab ? h('div', {}, h('span', { class: 'big num' }, `${stab.agree}/${stab.total}`), h('span', { class: 'xs muted' }, 'views agree')) : null)),
      doubt ? h('p', { class: 'notice warn' }, icon('alert', 18), h('span', {}, h('b', {}, 'The model is not sure about this picture. '), doubt,
        ' Do not rely on this answer. Try the original picture file, not a screenshot, or show the picture to a doctor.')) : null,
      ranking(r.probabilities, 3),
      h('p', { class: 'small muted' }, `Answered in ${(ms / 1000).toFixed(1)} seconds.`),
      h('div', { class: 'row wrap-row' }, readAloud(`${doubt ? 'The model is not sure about this picture. The closest match' : 'The most likely result'} is ${pretty(top.label)}, with ${Math.round(top.probability * 100)} percent confidence. ${stab ? `${stab.agree} of ${stab.total} changed versions of the image gave the same answer.` : ''} This is not a diagnosis. Please see a doctor about any health concern.`),
        copyButton(`Hybrid DX, ${MODULES[mod.id].name} scan: ${pretty(top.label)}, ${(top.probability * 100).toFixed(1)}% confidence. ${doubt ? 'The model was not sure. ' : ''}Not a diagnosis.`), scanPdf(r.scan_id)),
      top.label === 'diabetic_retinopathy' ? nextScans(mod.id, frame.ready, frame.base) : null,
      frame.kept(r),
      disclaimer());
    addHistory(mod.id, { t: Date.now(), label: top.label, p: top.probability, probabilities: r.probabilities.slice(0, 3), thumb: thumb(img), scan_id: r.scan_id || null });
    frame.showTools({ module: mod, result: r, image: img, values: null, history: historyFor(mod.id), ms });
  }

  function wrong(d) {
    const target = rightScan(d.detected, frame.ready);
    const what = KIND[d.detected] || 'a different kind of image';
    clear(result).append(h('div', { class: 'wrong' },
      h('span', { class: 'tile-icon lg warn-icon' }, icon('alert', 24)),
      h('h2', {}, 'This looks like a different kind of image'),
      h('p', { class: 'muted' }, `It looks most like ${what} (${pct(d.scores[d.detected] || 0)} match). The ${MODULES[mod.id].name.toLowerCase()} model only understands its own kind of image.`),
      h('div', { class: 'row wrap-row' },
        target ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { carried = file; go(`${frame.base}/${target}`); } }, `Open ${MODULES[target].name}`) : null,
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: reset }, 'Choose another image'),
        h('button', { class: 'btn btn-text', type: 'button', onclick: () => analyse(true) }, 'Analyse anyway'))));
  }
}

function thumb(img) {
  const c = document.createElement('canvas'), s = 96, k = Math.min(s / img.naturalWidth, s / img.naturalHeight);
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

// Same checks as before the redesign: resolution, size, brightness, contrast, sharpness, shape.
export function checkQuality(img, file) {
  const S = 224, w = img.naturalWidth, hgt = img.naturalHeight;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data, n = S * S, g = new Float32Array(n);
  let sum = 0, sum2 = 0;
  for (let i = 0; i < n; i++) { const y = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; g[i] = y; sum += y; sum2 += y * y; }
  const mean = sum / n, contrast = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  let ls = 0, ls2 = 0, cnt = 0;
  for (let yy = 1; yy < S - 1; yy++) for (let xx = 1; xx < S - 1; xx++) {
    const p = yy * S + xx, lap = 4 * g[p] - g[p - 1] - g[p + 1] - g[p - S] - g[p + S];
    ls += lap; ls2 += lap * lap; cnt++;
  }
  const sharp = ls2 / cnt - (ls / cnt) ** 2, aspect = Math.max(w, hgt) / Math.min(w, hgt);
  return [
    { name: 'Resolution', value: `${w} × ${hgt}`, problem: Math.min(w, hgt) < S ? 'Smaller than 224 pixels' : null },
    { name: 'File size', value: `${Math.round(file.size / 1024)} KB`, problem: file.size > 10485760 ? 'Over the 10 MB limit' : null },
    { name: 'Brightness', value: `${Math.round(mean / 2.55)}%`, problem: mean < 45 ? 'Too dark' : mean > 215 ? 'Too bright' : null },
    { name: 'Contrast', value: String(Math.round(contrast)), problem: contrast < 25 ? 'Low contrast' : null },
    { name: 'Sharpness', value: String(Math.round(sharp)), problem: sharp < 15 ? 'Possibly blurry' : null },
    { name: 'Shape', value: `${aspect.toFixed(2)} : 1`, problem: aspect > 1.6 ? 'Very wide or tall, will be squashed' : null }
  ];
}
