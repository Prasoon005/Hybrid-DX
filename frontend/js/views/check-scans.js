// The scans in this check: run the ones that fit, skip any, add others.
import { api, getModules, session } from '../api.js';
import { go } from '../app.js';
import { MODULES, ORDER } from '../content.js';
import { clearCheck, getCheck, saveCheck } from '../lib/check-store.js';
import { bodyStatus } from '../ui/bodymap.js';
import { arrow } from '../ui/button.js';
import { clear, h } from '../ui/dom.js';
import { icon } from '../ui/icon.js';
import { flip } from '../ui/motion.js';

export async function checkScans() {
  const check = getCheck();
  if (!check || !check.modules.length) { location.replace('#/check'); return null; }
  let mods;
  try { mods = await getModules(); }
  catch {
    return h('div', { class: 'wrap' }, h('div', { class: 'page-intro' }, h('h1', {}, 'Your scans'), h('p', { class: 'notice error', role: 'alert' }, icon('alert', 18),
      h('span', {}, 'The scans could not be loaded. Check your connection and reload the page.'))));
  }
  const ready = new Set(mods.filter((m) => m.ready).map((m) => m.id));
  const list = check.modules.filter((id) => ready.has(id));

  const map = h('div', { class: 'check-map' }), rows = new Map(list.map((id) => [id, row(id)]));
  const fits = h('ol', { class: 'fits' }), more = h('div', { class: 'add-scan' });
  const bar = h('div', { class: 'fit-bar', 'aria-hidden': 'true' }), count = h('p', { class: 'small muted' });

  const dockText = h('span', { class: 'dock-text' }), problem = h('div', { role: 'alert' });
  const dockGo = h('button', { type: 'button', class: 'btn btn-primary', onclick: combine }, 'Get my report', arrow());
  const dock = h('div', { class: 'dock' }, dockText, dockGo);

  // A patient's report is made and kept on the server; anyone else's is made from this tab.
  async function combine() {
    if (dockGo.disabled) return;
    if (!check.sessionId) { go('/report'); return; }
    dockGo.disabled = true; clear(problem);
    try { go(`/report/${(await api(`/api/sessions/${check.sessionId}/report`, { method: 'POST' })).id}`); }
    catch (e) {
      const gone = e.status === 404 || e.status === 403;
      clear(problem).append(h('p', { class: 'notice error' }, icon('alert', 18), h('span', {},
        e.status === 401 ? ['Your sign-in has expired. ', h('a', { href: '#/signin?next=%2Fcheck%2Fscans' }, 'Sign in again'), ' to get your report.']
          : gone ? ['This check is no longer available. ', h('a', { href: '#/check' }, 'Start it again'), ' from your symptoms.']
            : 'The report could not be made. Check your connection and try again.')));
      dockGo.disabled = false;
    }
  }

  function row(id) {
    const c = MODULES[id], done = check.results[id];
    return h('li', { class: `fit ${done ? 'is-done' : ''}` },
      h('span', { class: 'tile-mark' }, icon(done ? 'check' : c.icon, 30)),
      h('div', { class: 'fit-text' }, h('h2', {}, h('span', { class: 'title-part' }, c.name)),
        done ? h('p', { class: 'fit-answer' }, done.headline) : h('p', {}, c.hint)),
      h('div', { class: 'fit-side' }, h('a', { class: 'btn btn-quiet', href: `#/check/scan/${id}`, 'aria-label': `${done ? 'Run again' : 'Start'}: ${c.name}` },
        done ? 'Run again' : ['Start', arrow()])));
  }

  function draw() {
    const n = list.filter((id) => check.results[id]).length, next = list.find((id) => !check.results[id]);
    flip([...rows.values()], () => fits.replaceChildren(...list.map((id) => rows.get(id))));
    for (const [id, el] of rows) {
      const b = el.querySelector('.btn');
      b.classList.toggle('btn-primary', id === next && !n);      // once there is a result, the report is the main step
      b.classList.toggle('btn-quiet', id !== next || n > 0);
    }
    bar.replaceChildren(...list.map((id) => h('i', { class: check.results[id] ? 'is-full' : null })));
    count.textContent = n === list.length ? `All ${n === 1 ? 'done' : `${n} done`}` : `${n} of ${list.length} done`;
    dock.hidden = !n;
    dockText.textContent = `${n} ${n === 1 ? 'result' : 'results'} ready`;
    map.replaceChildren(bodyStatus(list.map((id) => ({ area: MODULES[id].area, href: `#/check/scan/${id}`, name: MODULES[id].name, done: !!check.results[id] }))));
    const rest = ORDER.filter((id) => ready.has(id) && !list.includes(id));
    clear(more).append(rest.length ? h('h2', {}, 'Add another scan') : null, rest.length ? h('div', { class: 'chips' }, rest.map((id) =>
      h('button', { type: 'button', class: 'chip', onclick: () => {
        list.push(id); rows.set(id, row(id));
        saveCheck({ modules: [...check.modules.filter((m) => !list.includes(m)), ...list] });
        draw();
        rows.get(id).querySelector('.btn').focus({ preventScroll: true });
      } }, icon('plus', 16), MODULES[id].name))) : null);
  }
  draw();

  return h('div', { class: 'wrap check check-run' }, map,
    h('div', { class: 'check-main' },
      h('div', { class: 'page-intro' },
        h('a', { class: 'back', href: '#/check' }, icon('arrow-right', 18), 'Your symptoms'),
        h('h1', {}, 'Your scans'),
        h('p', { class: 'lead' }, 'Run them in any order. Skip any you do not have a picture or numbers for.'),
        h('div', { class: 'run-count' }, bar, count)),
      fits, more,
      h('div', { class: 'stack' },
        h('p', { class: 'small muted' }, session.user && session.user.role === 'patient' ? 'Each result is saved to your history.'
          : 'These results are not saved to an account. They stay in this browser tab until you close it.'),
        h('p', {}, h('button', { type: 'button', class: 'btn btn-text btn-sm', onclick: () => { clearCheck(); go('/check'); } }, 'Start a new check'))),
      h('div', { class: 'dock-wrap' }, problem, dock)));
}
