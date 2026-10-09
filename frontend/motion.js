/* Motion and live behaviour for the detector page.

   - scroll reveal: blocks, cards and list items rise in as they enter the view,
     and stat numbers count up
   - 3D tilt with a soft glare on cards; background footage drifts with the pointer
   - live status pill in the header (polls /api/status)
   - page transitions: a scan line sweeps the page and titles decode in
   - section navigation with scroll spy and a reading-progress bar
   - keyboard shortcuts (press ?) and toast notifications

   Everything respects prefers-reduced-motion. app.html calls HDXMotion.page(section)
   after each route change; any script may call HDXMotion.toast(text, kind). */
(function(){
  "use strict";
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var API = location.protocol === 'file:' ? 'http://localhost:8000' : '';
  var main = document.querySelector('main');
  function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------- toasts ---------- */
  var stack = el('div', 'toasts'); stack.setAttribute('aria-live', 'polite'); document.body.appendChild(stack);
  function toast(text, kind){
    var t = el('div', 'toast ' + (kind || ''));
    t.appendChild(el('i')); t.appendChild(el('span', '', text));
    stack.appendChild(t);
    while (stack.children.length > 3) stack.firstChild.remove();
    setTimeout(function(){ t.classList.add('out'); setTimeout(function(){ t.remove(); }, 400); }, 3200);
  }

  /* ---------- count-up numbers ---------- */
  function countUp(node){
    var m = /^([\d,]*\.?\d+)(.*)$/.exec(node.textContent.trim());
    if (!m || RM || node.dataset.counted) return;
    node.dataset.counted = '1';
    var raw = m[1], suffix = m[2], target = parseFloat(raw.replace(/,/g, '')), dec = (raw.split('.')[1] || '').length, comma = raw.indexOf(',') >= 0;
    var flag = node.querySelector('.flag'), t0 = performance.now(), dur = 1100, done = false;
    function fmt(v){ var s = v.toFixed(dec); return comma ? Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; }
    function put(text){ node.textContent = text; if (flag) node.appendChild(flag); }
    (function step(now){
      if (done) return;
      var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      put(fmt(target * e) + suffix);
      if (p < 1) requestAnimationFrame(step); else done = true;
    })(t0);
    setTimeout(function(){ if (!done){ done = true; put(raw + suffix); } }, dur + 400);   /* throttled frames still land on the value */
  }

  /* ---------- scroll reveal ---------- */
  var SEL = '.block, .stats li, .card, .fact, .classes li, .pipeline li, .limits li, .history li, .tool-tab, .work > .panel';
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function(entries){
    entries.forEach(function(e){
      if (!e.isIntersecting) return;
      var n = e.target; io.unobserve(n);
      n.classList.add('in');
      var v = n.querySelector && n.querySelector('.stats .v, .v');
      if (n.matches('.stats li') && v) countUp(v);
      /* hand the element back to its normal styles once it has arrived */
      setTimeout(function(){ n.classList.remove('rv', 'in'); n.style.removeProperty('--d'); }, 900 + (parseInt(n.style.getPropertyValue('--d')) || 0));
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 }) : null;

  function arm(root){
    if (RM || !io) return;
    [].forEach.call(root.querySelectorAll(SEL), function(n){
      if (n.dataset.rv) return;
      n.dataset.rv = '1';
      var i = n.parentNode ? [].indexOf.call(n.parentNode.children, n) : 0;
      n.style.setProperty('--d', (n.matches('.block') ? 0 : (i % 6) * 70) + 'ms');
      n.classList.add('rv');
      io.observe(n);
    });
  }
  var armT;
  if (main && 'MutationObserver' in window){
    new MutationObserver(function(){ clearTimeout(armT); armT = setTimeout(function(){ arm(main); }, 30); })
      .observe(main, { childList: true, subtree: true });
  }

  /* ---------- tilt + glare ---------- */
  var TILT = '.card, .fact, .tool-card, .tool-view';
  var tilted = null;
  function untilt(){ if (tilted){ tilted.style.transform = ''; tilted.classList.remove('tilt'); tilted = null; } }
  if (!RM){
    document.addEventListener('pointermove', function(e){
      if (e.pointerType !== 'mouse') return;
      var c = e.target.closest && e.target.closest(TILT);
      if (c !== tilted) untilt();
      if (!c) return;
      tilted = c; c.classList.add('tilt');
      var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%');
      c.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * 7).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * 9).toFixed(2) + 'deg) translateY(-3px)';
    }, { passive: true });
    document.addEventListener('pointerleave', untilt);
  }

  /* ---------- background drift ---------- */
  var bg = document.querySelector('.bg'), tx = 0, ty = 0, cx = 0, cy = 0, drifting = false;
  function drift(){
    cx += (tx - cx) * 0.05; cy += (ty - cy) * 0.05;
    bg.style.transform = 'translate3d(' + (-cx * 14).toFixed(2) + 'px,' + (-cy * 10).toFixed(2) + 'px,0) scale(1.04)';
    if (Math.abs(tx - cx) < 0.001 && Math.abs(ty - cy) < 0.001){ drifting = false; return; }
    requestAnimationFrame(drift);
  }
  if (bg && !RM){
    bg.style.transform = 'scale(1.04)';
    window.addEventListener('pointermove', function(e){
      if (e.pointerType !== 'mouse') return;
      tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1;
      if (!drifting){ drifting = true; requestAnimationFrame(drift); }
    }, { passive: true });
  }

  /* ---------- decode text (the landing page's label effect) ---------- */
  var CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function decode(node, dur){
    if (!node || RM) return;
    /* if a decode is still running and nobody has changed the text since, keep its target;
       otherwise the page has set new text, so decode that */
    var text = node._raf && node.textContent === node._shown ? node._text : node.textContent;
    var n = text.length, t0 = performance.now(), D = dur || 520;
    if (node._raf) cancelAnimationFrame(node._raf);
    clearTimeout(node._safety);
    node._text = text;
    /* if animation frames are throttled (background tab), still land on the real text */
    node._safety = setTimeout(function(){
      if (node._raf){ cancelAnimationFrame(node._raf); node._raf = 0; node.textContent = text; }
    }, D + 400);
    (function step(now){
      var p = Math.min(1, (now - t0) / D), front = p * n, out = '';
      for (var i = 0; i < n; i++){
        var c = text.charAt(i);
        out += i < front ? c : (i < front + 4 && c !== ' ') ? CH.charAt((Math.random() * 26) | 0) : (i < front + 4 ? ' ' : '');
      }
      node.textContent = node._shown = out;
      if (p < 1) node._raf = requestAnimationFrame(step); else { node.textContent = text; node._raf = 0; }
    })(t0);
  }

  /* ---------- page transition ---------- */
  var sweep = el('div', 'sweep'); sweep.setAttribute('aria-hidden', 'true'); document.body.appendChild(sweep);
  function page(section){
    if (!section) return;
    if (!RM){
      sweep.classList.remove('go'); void sweep.offsetWidth; sweep.classList.add('go');
      decode(section.querySelector('h1'));
      decode(section.querySelector('.eyebrow'), 380);
    }
    arm(section);
    buildNav(section);
  }

  /* ---------- section navigation + progress ---------- */
  var bar = el('div', 'progress'); bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar);
  var nav = el('nav', 'secnav lbl'); nav.setAttribute('aria-label', 'Sections on this page'); document.body.appendChild(nav);
  var targets = [];
  function slug(s){ return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function buildNav(section){
    nav.textContent = ''; targets = [];
    if (!section || section.id !== 'module'){ nav.classList.remove('on'); return; }
    var work = section.querySelector('.work');
    if (work){ work.id = work.id || 'analyse'; targets.push([work, 'Analyse']); }
    [].forEach.call(section.querySelectorAll('.block'), function(b){
      var h = b.querySelector('h2');
      if (!h || b.hidden) return;
      b.id = b.id || 'sec-' + slug(h.textContent);
      targets.push([b, h.textContent.replace(/ this session$/i, '')]);
    });
    targets.forEach(function(t){
      var a = el('a', '', t[1]); a.href = '#' + location.hash.slice(1);
      a.addEventListener('click', function(e){ e.preventDefault(); t[0].scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); });
      t.push(a); nav.appendChild(a);
    });
    onScroll();
  }
  function onScroll(){
    var h = document.documentElement, max = h.scrollHeight - innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, scrollY / max) : 0) + ')';
    nav.classList.toggle('on', targets.length > 0 && scrollY > 420);
    var cur = null;
    targets.forEach(function(t){ if (!t[0].hidden && t[0].getBoundingClientRect().top < innerHeight * 0.35) cur = t; });
    targets.forEach(function(t){ t[2].classList.toggle('now', t === cur); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  /* ---------- live status ---------- */
  var navBar = document.querySelector('.top nav');
  var pill = el('button', 'status lbl hide-s'); pill.type = 'button'; pill.setAttribute('aria-expanded', 'false');
  var dot = el('i'), txt = el('span', '', 'Connecting');
  pill.appendChild(dot); pill.appendChild(txt);
  var pop = el('div', 'status-pop'); pop.hidden = true;
  if (navBar){ navBar.insertBefore(pill, navBar.firstChild); document.body.appendChild(pop); }
  var lastOk = null, info = null;
  function fmtUp(s){ var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ' h ' + m + ' min' : m ? m + ' min' : s + ' s'; }
  function drawPop(){
    pop.textContent = '';
    pop.appendChild(el('p', 'lbl head', 'System status'));
    var rows = info ? [
      ['Server', 'Online'], ['Models ready', info.ready + ' / ' + info.total],
      ['Image type check', info.gate === 'ready' ? 'Ready' : info.gate === 'loading' ? 'Loading' : 'Unavailable'],
      ['Response time', info.ms + ' ms'], ['Uptime', fmtUp(info.uptime_s)],
      ['Checked', new Date(info.at).toLocaleTimeString()]
    ] : [['Server', 'Offline'], ['Last seen', lastOk ? new Date(lastOk).toLocaleTimeString() : 'never']];
    var dl = el('dl');
    rows.forEach(function(r){ dl.appendChild(el('dt', 'lbl', r[0])); dl.appendChild(el('dd', '', r[1])); });
    pop.appendChild(dl);
    var r = pill.getBoundingClientRect();
    pop.style.top = r.bottom + 10 + 'px'; pop.style.right = Math.max(12, innerWidth - r.right) + 'px';
  }
  function poll(){
    var t0 = performance.now();
    fetch(API + '/api/status', { cache: 'no-store' }).then(function(r){ return r.json(); }).then(function(s){
      var ms = Math.round(performance.now() - t0), wasDown = info === null && lastOk !== null;
      info = s; info.ms = ms; info.at = Date.now(); lastOk = Date.now();
      var all = s.ready === s.total && s.gate !== 'error';
      pill.className = 'status lbl hide-s ' + (all ? 'ok' : 'warn');
      txt.textContent = s.ready + '/' + s.total + ' online  ' + ms + ' ms';
      if (wasDown) toast('Server is back online', 'ok');
      if (!pop.hidden) drawPop();
    }).catch(function(){
      if (info !== null || lastOk === null){ if (lastOk !== null) toast('Lost connection to the server', 'bad'); }
      info = null; pill.className = 'status lbl hide-s bad'; txt.textContent = 'Offline';
      if (!pop.hidden) drawPop();
    });
  }
  pill.addEventListener('click', function(e){
    e.stopPropagation(); pop.hidden = !pop.hidden; pill.setAttribute('aria-expanded', String(!pop.hidden));
    if (!pop.hidden){ drawPop(); poll(); }
  });
  document.addEventListener('click', function(e){ if (!pop.hidden && !pop.contains(e.target)){ pop.hidden = true; pill.setAttribute('aria-expanded', 'false'); } });
  poll(); setInterval(poll, 15000);

  /* ---------- keyboard shortcuts ---------- */
  var KEYS = [['?', 'Show or hide this list'], ['M', 'All modules'], ['1 - 6', 'Open a module'], ['U', 'Upload an image'],
              ['S', 'Scan / analyse'], ['T', 'Jump to the toolkit'], ['A', 'Audio on or off'], ['Esc', 'Close']];
  var help = el('div', 'keys-back'); help.hidden = true;
  var card = el('div', 'keys'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Keyboard shortcuts');
  card.appendChild(el('p', 'lbl head', 'Keyboard shortcuts'));
  var list = el('dl');
  KEYS.forEach(function(k){ var dt = el('dt'); dt.appendChild(el('kbd', '', k[0])); list.appendChild(dt); list.appendChild(el('dd', '', k[1])); });
  card.appendChild(list); help.appendChild(card); document.body.appendChild(help);
  help.addEventListener('click', function(e){ if (e.target === help) help.hidden = true; });

  document.addEventListener('keydown', function(e){
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, typing = t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
    if (e.key === 'Escape'){ help.hidden = true; pop.hidden = true; return; }
    if (typing || document.querySelector('.hdxv-back')) return;
    var k = e.key.toLowerCase(), modBtns = document.querySelectorAll('#grid .card');
    if (e.key === '?'){ help.hidden = !help.hidden; e.preventDefault(); return; }
    if (k === 'm'){ location.hash = '#modules'; }
    else if (/^[1-6]$/.test(k)){ var c = modBtns[+k - 1]; if (c) location.hash = c.getAttribute('href'); }
    else if (k === 'u'){ var f = document.querySelector('#input input[type=file]'); if (f) f.click(); }
    else if (k === 's'){ var g = document.getElementById('go'); if (g && !g.disabled && !document.getElementById('module').hidden) g.click(); }
    else if (k === 't'){ var tk = document.getElementById('toolkit'); if (tk && !document.getElementById('module').hidden) tk.scrollIntoView({ behavior: RM ? 'auto' : 'smooth' }); }
    else if (k === 'a'){ var a = document.getElementById('audioToggle'); if (a && !a.hidden) a.click(); }
    else return;
    e.preventDefault();
  });

  window.HDXMotion = { toast: toast, page: page, decode: decode, countUp: countUp };
})();
