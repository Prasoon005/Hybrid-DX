/* Live behaviour for the landing page (loaded by the page that adapt_landing.py writes).

   - chapters advance on their own every 8 s, with a progress line on the rail;
     hovering or any interaction pauses it, and it never interrupts the voice
   - mouse wheel, swipe, arrow keys and 1-6 move between chapters
   - a live card shows the model behind the current chapter (accuracy ring,
     classes, training size, status) and the main button opens that model
   - particle network, cursor glow and magnetic buttons (fx.js) */
(function(){
  "use strict";
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var API = location.protocol === 'file:' ? 'http://localhost:8000' : '';
  var V = window.HDXVoice, FX = window.HDXFx;
  var stage = document.querySelector('.stage'), frame = document.querySelector('.frame');
  var links = [].slice.call(document.querySelectorAll('.index a'));
  if (!stage || !frame || !links.length) return;
  var ids = links.map(function(a){ return a.getAttribute('href').slice(1); });
  var MOD = { vision: null, expression: 'skin', craftsmanship: 'brain', refinement: 'eye', balance: 'hair', origin: 'vitals' };
  var CTA = { vision: ['OPEN THE DETECTOR', 'app.html'], skin: ['OPEN SKIN SCAN', 'app.html#skin'], brain: ['OPEN BRAIN SCAN', 'app.html#brain'],
              eye: ['OPEN EYE SCAN', 'app.html#eye'], hair: ['OPEN HAIR SCAN', 'app.html#hair'], vitals: ['OPEN VITALS', 'app.html#diabetes'] };
  function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------- styles ---------- */
  var css = el('style');
  css.textContent = [
    '.index li{position:relative}',
    '.index .adv{position:absolute;left:0;right:0;bottom:calc(3*var(--t));height:1px;background:rgba(232,209,203,.85);transform-origin:0 50%;transform:scaleX(0)}',
    '.index .adv.run{animation:advFill var(--dwell) linear forwards}',
    '.index.hold .adv{animation-play-state:paused}',
    '@keyframes advFill{to{transform:scaleX(1)}}',
    '.lcard{position:absolute;right:calc(34*var(--t));top:50%;transform:translateY(-50%);width:calc(214*var(--t));padding:calc(18*var(--t)) calc(18*var(--t)) calc(16*var(--t));',
    '  background:rgba(11,16,26,.5);-webkit-backdrop-filter:blur(calc(14*var(--t)));backdrop-filter:blur(calc(14*var(--t)));color:#e6eaf5;',
    '  clip-path:polygon(0 0,calc(100% - 14*var(--t)) 0,100% calc(14*var(--t)),100% 100%,calc(14*var(--t)) 100%,0 calc(100% - 14*var(--t)));',
    '  transition:opacity .35s ease,translate .45s cubic-bezier(.16,1,.3,1);font-family:"Inter S",-apple-system,Arial,sans-serif}',
    '.lcard.swap{opacity:0;translate:calc(10*var(--t)) 0}',
    '.lcard.hidden{opacity:0;pointer-events:none}',
    '.anim .lcard{animation:lcIn .8s cubic-bezier(.22,.61,.36,1) 1.15s both}',
    '@keyframes lcIn{from{opacity:0;translate:calc(14*var(--t)) 0}}',
    '.lcard .lbl{font-family:"Chakra S","Inter S",sans-serif;font-weight:700;font-size:calc(9*var(--t));letter-spacing:calc(1.1*var(--t));text-transform:uppercase;line-height:1}',
    '.lc-head{display:flex;justify-content:space-between;align-items:center;color:rgba(232,238,250,.5)}',
    '.lc-st{display:inline-flex;align-items:center;gap:calc(6*var(--t));color:#9fd8b8}',
    '.lc-st i{width:calc(6*var(--t));height:calc(6*var(--t));border-radius:50%;background:currentColor;animation:lcPing 2s infinite}',
    '.lc-st.off{color:#ffcf8a}.lc-st.off i{animation:none}',
    '@keyframes lcPing{0%{box-shadow:0 0 0 0 rgba(159,216,184,.55)}70%{box-shadow:0 0 0 calc(6*var(--t)) rgba(159,216,184,0)}100%{box-shadow:none}}',
    '.lc-name{margin:calc(12*var(--t)) 0 calc(14*var(--t));font-size:calc(19*var(--t));letter-spacing:calc(1.2*var(--t));text-transform:uppercase;color:#fff;font-weight:700}',
    '.lc-ring{display:flex;align-items:center;gap:calc(12*var(--t));margin-bottom:calc(14*var(--t))}',
    '.lc-ring svg{width:calc(58*var(--t));height:calc(58*var(--t));flex:none;transform:rotate(-90deg)}',
    '.lc-ring circle{fill:none;stroke-width:3}',
    '.lc-ring .bgc{stroke:rgba(255,255,255,.1)}',
    '.lc-ring .fg{stroke:#e8d1cb;stroke-linecap:round;transition:stroke-dashoffset 1.2s cubic-bezier(.16,1,.3,1)}',
    '.lc-ring b{display:block;font-size:calc(20*var(--t));color:#fff;line-height:1.1}',
    '.lc-ring span{color:rgba(232,238,250,.5)}',
    '.lc-rows{display:grid;grid-template-columns:auto 1fr;gap:calc(7*var(--t)) calc(10*var(--t));margin:0 0 calc(14*var(--t));font-size:calc(11*var(--t))}',
    '.lc-rows dt{color:rgba(232,238,250,.5)}',
    '.lc-rows dd{margin:0;color:#e6eaf5;text-align:right}',
    '.lc-bars{display:grid;gap:calc(10*var(--t));margin-bottom:calc(14*var(--t))}',
    '.lc-bar .row{display:flex;justify-content:space-between;font-size:calc(11*var(--t));color:#e6eaf5}',
    '.lc-bar .tr{height:2px;background:rgba(255,255,255,.1);margin-top:calc(5*var(--t))}',
    '.lc-bar .fl{height:100%;width:0;background:#e8d1cb;transition:width 1.1s cubic-bezier(.16,1,.3,1)}',
    '.lc-go{display:flex;justify-content:space-between;align-items:center;padding-top:calc(12*var(--t));border-top:1px solid rgba(255,255,255,.13);',
    '  color:#e8d1cb;text-decoration:none;transition:color .25s}',
    '.lc-go:hover{color:#fff}',
    '.lc-go svg{width:calc(10*var(--t));height:calc(8*var(--t));fill:none;stroke:currentColor;stroke-width:1.4;transition:transform .25s}',
    '.lc-go:hover svg{transform:translateX(calc(3*var(--t)))}',
    '.lc-dots{display:flex;gap:calc(5*var(--t));margin-top:calc(12*var(--t))}',
    '.lc-dots i{flex:1;height:2px;background:rgba(255,255,255,.12);transition:background .3s}',
    '.lc-dots i.on{background:#e8d1cb}',
    /* HUD row under the logo: clock + live ticker */
    '.hud{position:absolute;left:calc(24*var(--t));right:calc(24*var(--t));top:calc(62*var(--t));display:flex;align-items:center;gap:calc(16*var(--t));',
    '  font-family:"Chakra S","Inter S",sans-serif;font-weight:700;font-size:calc(9*var(--t));letter-spacing:calc(1.2*var(--t));text-transform:uppercase;',
    '  color:rgba(232,238,250,.55);pointer-events:none}',
    '.anim .hud{animation:fadeIn .6s linear 1s both}',
    '.hud-clock{flex:none;display:inline-flex;align-items:center;gap:calc(8*var(--t));color:rgba(232,209,203,.85)}',
    '.hud-clock i{width:calc(5*var(--t));height:calc(5*var(--t));border-radius:50%;background:#9fd8b8;animation:lcPing 2s infinite}',
    '.hud-tick{flex:1;overflow:hidden;white-space:nowrap;-webkit-mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}',
    '.hud-track{display:inline-block;animation:hudRoll var(--roll,40s) linear infinite}',
    '.hud-track span{margin:0 calc(14*var(--t))}',
    '.hud-track b{color:#e8d1cb;font-weight:700}',
    '@keyframes hudRoll{to{transform:translateX(-50%)}}',
    /* big outlined chapter number */
    '.ghost{position:absolute;right:calc(40*var(--t));bottom:calc(68*var(--t));font-family:"Inter S",sans-serif;font-weight:700;font-size:calc(116*var(--t));line-height:1;',
    '  color:transparent;-webkit-text-stroke:1px rgba(255,255,255,.16);letter-spacing:calc(-3*var(--t));pointer-events:none;user-select:none}',
    '.ghost small{font-family:"Chakra S","Inter S",sans-serif;font-size:calc(13*var(--t));letter-spacing:calc(1.4*var(--t));-webkit-text-stroke:0;color:rgba(232,238,250,.4);',
    '  vertical-align:top;margin-left:calc(8*var(--t))}',
    '.ghost.in{animation:ghostIn .9s cubic-bezier(.16,1,.3,1) both}',
    '@keyframes ghostIn{from{opacity:0;transform:translateY(calc(24*var(--t)));filter:blur(6px)}}',
    /* chapter change light sweep */
    '.lsweep{position:absolute;top:0;bottom:0;left:-20%;width:18%;z-index:0;pointer-events:none;opacity:0;',
    '  background:linear-gradient(90deg,transparent,rgba(232,209,203,.07) 70%,rgba(255,240,235,.55) 99%,#fff 100%)}',
    '.lsweep.go{animation:lsw 1.1s cubic-bezier(.45,0,.2,1) both}',
    '@keyframes lsw{0%{left:-20%;opacity:0}12%{opacity:1}85%{opacity:.9}100%{left:105%;opacity:0}}',
    /* scanner reticle + click ripples */
    '.reticle{position:fixed;left:0;top:0;width:64px;height:64px;margin:-32px 0 0 -32px;pointer-events:none;z-index:5;opacity:0;transition:opacity .3s}',
    '.reticle.on{opacity:1}',
    '.reticle i{position:absolute;width:12px;height:12px;border:1.5px solid rgba(232,209,203,.85);transition:all .35s cubic-bezier(.16,1,.3,1)}',
    '.reticle i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}.reticle i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}',
    '.reticle i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}.reticle i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}',
    '.reticle.lock i:nth-child(1){left:14px;top:14px}.reticle.lock i:nth-child(2){right:14px;top:14px}',
    '.reticle.lock i:nth-child(3){left:14px;bottom:14px}.reticle.lock i:nth-child(4){right:14px;bottom:14px}',
    '.reticle.lock i{border-color:#9fd8b8}',
    '.reticle em{position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px;background:#e8d1cb;border-radius:50%}',
    '.reticle span{position:absolute;left:74px;top:6px;white-space:nowrap;font:700 9px/1.6 "Chakra S","Inter S",sans-serif;letter-spacing:1.2px;color:rgba(232,238,250,.7);text-transform:uppercase}',
    '.reticle span b{display:block;color:#e8d1cb}',
    '.reticle.lock span b{color:#9fd8b8}',
    '.ripple{position:fixed;width:10px;height:10px;margin:-5px 0 0 -5px;border:1.5px solid rgba(232,209,203,.8);border-radius:50%;pointer-events:none;z-index:5;',
    '  animation:rip .9s cubic-bezier(.16,1,.3,1) forwards}',
    '@keyframes rip{to{transform:scale(18);opacity:0;border-width:.5px}}',
    '@media (max-width:960px),(max-height:600px){.lcard,.ghost,.reticle{display:none}}',
    '@media (max-width:830px){.hud{display:none}}',
    '@media (prefers-reduced-motion:reduce){.hud-track{animation:none}.lsweep,.reticle,.ripple{display:none}}',
    '@media (prefers-reduced-motion:reduce){.index .adv{display:none}}'
  ].join('\n');
  document.head.appendChild(css);

  /* ---------- effects ---------- */
  if (FX){
    FX.network(stage, { position: 'absolute', z: 0, before: frame, alpha: 0.75, density: 26000, max: 55 });
    FX.glow(stage, 0);
    FX.magnet('.cta, .enter, .lc-go', 0.22);
  }

  /* ---------- live data ---------- */
  var modules = {}, status = null;
  function load(){
    fetch(API + '/api/modules').then(function(r){ return r.json(); }).then(function(list){
      list.forEach(function(m){ modules[m.id] = m; }); render(current(), false); buildTicker();
    }).catch(function(){});
  }
  function poll(){
    var t0 = performance.now();
    fetch(API + '/api/status', { cache: 'no-store' }).then(function(r){ return r.json(); }).then(function(s){
      s.ms = Math.round(performance.now() - t0); status = s;
      buildTicker();
      if (current() === 'vision') render('vision', false);
    }).catch(function(){ status = null; if (current() === 'vision') render('vision', false); });
  }
  load(); poll(); setInterval(poll, 15000);

  /* ---------- the card ---------- */
  var card = el('aside', 'lcard'); card.setAttribute('aria-live', 'polite');
  frame.appendChild(card);
  var CIRC = 2 * Math.PI * 26;

  function ring(p, big, sub){
    var w = el('div', 'lc-ring'), NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 60 60'); s.setAttribute('aria-hidden', 'true');
    [['bgc', 0], ['fg', 1]].forEach(function(c){
      var ci = document.createElementNS(NS, 'circle');
      ci.setAttribute('cx', 30); ci.setAttribute('cy', 30); ci.setAttribute('r', 26); ci.setAttribute('class', c[0]);
      if (c[1]){ ci.setAttribute('stroke-dasharray', CIRC.toFixed(1)); ci.setAttribute('stroke-dashoffset', CIRC.toFixed(1)); }
      s.appendChild(ci);
    });
    var t = el('div'), b = el('b', '', '0'); t.appendChild(b); t.appendChild(el('span', 'lbl', sub));
    w.appendChild(s); w.appendChild(t);
    requestAnimationFrame(function(){ requestAnimationFrame(function(){
      s.querySelector('.fg').setAttribute('stroke-dashoffset', (CIRC * (1 - Math.max(0, Math.min(1, p)))).toFixed(1));
      count(b, big);
    }); });
    return w;
  }
  function count(node, text){
    var m = /^(\d+\.?\d*)(.*)$/.exec(text);
    if (!m || RM){ node.textContent = text; return; }
    var target = parseFloat(m[1]), dec = (m[1].split('.')[1] || '').length, t0 = performance.now(), done = false;
    (function step(now){
      if (done) return;
      var p = Math.min(1, (now - t0) / 1100), e = 1 - Math.pow(1 - p, 3);
      node.textContent = (target * e).toFixed(dec) + m[2];
      if (p < 1) requestAnimationFrame(step); else done = true;
    })(t0);
    setTimeout(function(){ done = true; node.textContent = text; }, 1500);   /* throttled frames still land on the value */
  }
  function rows(list){
    var dl = el('dl', 'lc-rows');
    list.forEach(function(r){ dl.appendChild(el('dt', 'lbl', r[0])); dl.appendChild(el('dd', '', r[1])); });
    return dl;
  }
  function pct(x){ return (x * 100).toFixed(1) + '%'; }
  function arrow(){
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 10 8'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', 'M0 4h9M6 1l3 3-3 3'); s.appendChild(p); return s;
  }

  function fill(chapter){
    var key = MOD[chapter], i = ids.indexOf(chapter);
    card.textContent = '';
    var head = el('div', 'lc-head lbl'), st = el('span', 'lc-st');
    st.appendChild(el('i'));
    if (!key){
      head.appendChild(el('span', '', 'System'));
      st.appendChild(document.createTextNode(status ? 'Live' : 'Offline')); if (!status) st.classList.add('off');
      head.appendChild(st); card.appendChild(head);
      card.appendChild(el('h3', 'lc-name', 'Hybrid DX'));
      var n = status ? status.ready : 0, tot = status ? status.total : 6;
      card.appendChild(ring(n / tot, n + '/' + tot, 'Models online'));
      card.appendChild(rows([['Image models', '4'], ['Risk models', '2'],
        ['Image check', status ? (status.gate === 'ready' ? 'Ready' : status.gate === 'loading' ? 'Loading' : 'Off') : '-'],
        ['Response', status ? status.ms + ' ms' : '-']]));
    } else if (key === 'vitals'){
      var d = modules.diabetes, h = modules.heart;
      head.appendChild(el('span', '', 'Modules 05 - 06 / Readings'));
      st.appendChild(document.createTextNode(d && h && d.ready && h.ready ? 'Ready' : 'Check')); head.appendChild(st); card.appendChild(head);
      card.appendChild(el('h3', 'lc-name', 'Vitals'));
      var bars = el('div', 'lc-bars');
      [d, h].forEach(function(m){
        if (!m) return;
        var acc = m.metrics && m.metrics.test_accuracy, b = el('div', 'lc-bar'), r = el('div', 'row'), tr = el('div', 'tr'), fl = el('div', 'fl');
        r.appendChild(el('span', '', m.name)); r.appendChild(el('span', '', acc != null ? pct(acc) : '-'));
        tr.appendChild(fl); b.appendChild(r); b.appendChild(tr); bars.appendChild(b);
        requestAnimationFrame(function(){ requestAnimationFrame(function(){ fl.style.width = (acc || 0) * 100 + '%'; }); });
      });
      card.appendChild(bars);
      card.appendChild(rows([['Diabetes model', d && d.metrics ? d.metrics.model : '-'], ['Heart model', h && h.metrics ? h.metrics.model : '-']]));
    } else {
      var m = modules[key], mt = (m && m.metrics) || {}, order = ['skin', 'brain', 'eye', 'hair'].indexOf(key) + 1;
      head.appendChild(el('span', '', 'Module 0' + order + ' / Image'));
      st.appendChild(document.createTextNode(m && m.ready ? 'Ready' : 'Not trained')); if (!(m && m.ready)) st.classList.add('off');
      head.appendChild(st); card.appendChild(head);
      card.appendChild(el('h3', 'lc-name', m ? m.name : key));
      if (mt.test_accuracy != null) card.appendChild(ring(mt.test_accuracy, pct(mt.test_accuracy) + (mt.test_accuracy >= 0.999 ? '*' : ''), 'Test accuracy'));
      card.appendChild(rows([['Classes', String(Object.keys(mt.recall || {}).length || '-')],
        ['Training images', mt.train_size ? Number(mt.train_size).toLocaleString('en-US') : '-'], ['Model', mt.model || '-']]));
    }
    var c = CTA[key || 'vision'], go = el('a', 'lc-go lbl'); go.href = c[1];
    go.appendChild(el('span', '', c[0].replace('OPEN ', 'Open ').toLowerCase().replace(/^open/, 'Open'))); go.appendChild(arrow());
    card.appendChild(go);
    var dots = el('div', 'lc-dots'); ids.forEach(function(_, k){ dots.appendChild(el('i', k === i ? 'on' : '')); });
    card.appendChild(dots);
  }

  var swapT;
  function render(chapter, animate){
    clearTimeout(swapT);
    if (!animate || RM){ fill(chapter); return; }
    card.classList.add('swap');
    swapT = setTimeout(function(){ fill(chapter); card.classList.remove('swap'); }, 260);
  }

  /* ---------- the main button follows the chapter ---------- */
  var cta = document.querySelector('.cta'), ctaLabel = cta && cta.querySelector('.t');
  var CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function setCta(chapter){
    if (!cta || !ctaLabel) return;
    var c = CTA[MOD[chapter] || 'vision'];
    cta.href = c[1];
    if (ctaLabel.dataset.text === c[0]) return;
    ctaLabel.dataset.text = c[0];               /* the page's own hover decode reads this */
    if (RM){ ctaLabel.textContent = c[0]; return; }
    var text = c[0], n = text.length, t0 = performance.now();
    (function step(now){
      var p = Math.min(1, (now - t0) / 420), front = p * n, out = '';
      for (var i = 0; i < n; i++){ var ch = text.charAt(i); out += i < front ? ch : (i < front + 3.6 ? (ch === ' ' ? ' ' : CH.charAt((Math.random() * 26) | 0)) : ''); }
      ctaLabel.textContent = out;
      if (p < 1) requestAnimationFrame(step); else ctaLabel.textContent = text;
    })(t0);
    setTimeout(function(){ ctaLabel.textContent = ctaLabel.dataset.text; }, 900);
  }

  /* ---------- chapter control ---------- */
  function current(){
    for (var i = 0; i < links.length; i++) if (links[i].parentNode.classList.contains('on')) return ids[i];
    return ids[0];
  }
  function go(i, auto){
    var a = links[(i + links.length) % links.length];
    if (auto) a.dataset.auto = '1';
    a.click();
    delete a.dataset.auto;
  }
  links.forEach(function(a, i){
    a.addEventListener('click', function(){
      setTimeout(function(){ render(ids[i], true); setCta(ids[i]); }, 0);
      if (!a.dataset.auto) userActed();
      schedule();
    });
  });

  /* ---------- auto-advance ---------- */
  var DWELL = 8000, timer = null, holdUntil = 0, hovering = false, index = document.querySelector('.index');
  index.style.setProperty('--dwell', DWELL + 'ms');
  function progress(){
    [].forEach.call(index.querySelectorAll('.adv'), function(n){ n.remove(); });
    if (RM || Date.now() < holdUntil) return;
    var li = links[ids.indexOf(current())].parentNode, bar = el('span', 'adv'); bar.setAttribute('aria-hidden', 'true');
    li.appendChild(bar); void bar.offsetWidth; bar.classList.add('run');
  }
  function busy(){ return hovering || document.hidden || Date.now() < holdUntil || (V && V.speaking && V.speaking()) || document.querySelector('.hdxv-back'); }
  function schedule(){
    clearTimeout(timer);
    if (RM) return;
    progress();
    timer = setTimeout(function tick(){
      if (busy()){ timer = setTimeout(tick, 1500); return; }
      go(ids.indexOf(current()) + 1, true);
    }, Math.max(DWELL, holdUntil - Date.now()));
  }
  function userActed(){ holdUntil = Date.now() + 20000; }
  [index, card, document.querySelector('.hero')].forEach(function(n){
    if (!n) return;
    n.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse'){ hovering = true; index.classList.add('hold'); } });
    n.addEventListener('pointerleave', function(){ hovering = false; index.classList.remove('hold'); });
  });

  /* ---------- wheel, swipe and keys ---------- */
  var wheelAcc = 0, wheelAt = 0, wheelIdle;
  stage.addEventListener('wheel', function(e){
    if (document.querySelector('.hdxv-back')) return;
    wheelAcc += e.deltaY;
    var now = Date.now();
    if (Math.abs(wheelAcc) > 40 && now - wheelAt > 850){
      wheelAt = now; go(ids.indexOf(current()) + (wheelAcc > 0 ? 1 : -1), false); wheelAcc = 0;
    }
    clearTimeout(wheelIdle); wheelIdle = setTimeout(function(){ wheelAcc = 0; }, 200);
  }, { passive: true });
  var touch = null;
  stage.addEventListener('touchstart', function(e){ var t = e.touches[0]; touch = [t.clientX, t.clientY]; }, { passive: true });
  stage.addEventListener('touchend', function(e){
    if (!touch) return;
    var t = e.changedTouches[0], dx = t.clientX - touch[0], dy = t.clientY - touch[1]; touch = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 55 || document.querySelector('.nav-open')) return;
    var dir = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 1 : -1) : (dx < 0 ? 1 : -1);
    go(ids.indexOf(current()) + dir, false);
  }, { passive: true });
  document.addEventListener('keydown', function(e){
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.hdxv-back')) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    var i = ids.indexOf(current());
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight'){ go(i + 1, false); e.preventDefault(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft'){ go(i - 1, false); e.preventDefault(); }
    else if (/^[1-6]$/.test(e.key)){ go(+e.key - 1, false); e.preventDefault(); }
  });

  /* ---------- HUD: greeting clock + live ticker ---------- */
  var hud = el('div', 'hud'), clock = el('span', 'hud-clock'), clockText = el('span'), tickBox = el('div', 'hud-tick'), track = el('div', 'hud-track');
  hud.setAttribute('aria-hidden', 'true');
  clock.appendChild(el('i')); clock.appendChild(clockText); tickBox.appendChild(track); hud.appendChild(clock); hud.appendChild(tickBox);
  frame.appendChild(hud);
  function z2(n){ return (n < 10 ? '0' : '') + n; }
  function tickClock(){
    var d = new Date(), h = d.getHours();
    clockText.textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + '  ' + z2(h) + ':' + z2(d.getMinutes()) + ':' + z2(d.getSeconds());
  }
  tickClock(); setInterval(tickClock, 1000);
  function buildTicker(){
    var items = [], imgs = 0;
    ['skin', 'brain', 'eye', 'hair', 'diabetes', 'heart'].forEach(function(k){
      var m = modules[k], a = m && m.metrics && m.metrics.test_accuracy;
      if (m && m.type === 'image' && m.metrics) imgs += m.metrics.train_size || 0;
      if (a != null) items.push([m.name, pct(a) + (a >= 0.999 ? '*' : '')]);
    });
    if (imgs) items.push(['Training images', imgs.toLocaleString('en-US')]);
    items.push(['Image check', 'CLIP'], ['Explainability', 'Grad-CAM'], ['Stability', '5 views']);
    if (status) items.push(['Models online', status.ready + '/' + status.total]);
    var sig = JSON.stringify(items);
    if (sig === buildTicker.sig) return;     /* rebuilding restarts the scroll, so only do it on real changes */
    buildTicker.sig = sig;
    track.textContent = '';
    for (var rep = 0; rep < 2; rep++) items.forEach(function(it){   /* two copies so the loop is seamless */
      var s = el('span'); s.appendChild(document.createTextNode(it[0] + ' ')); s.appendChild(el('b', '', it[1])); track.appendChild(s);
    });
    track.style.setProperty('--roll', Math.max(30, items.length * 4) + 's');
  }

  /* ---------- big chapter number + light sweep ---------- */
  var ghost = el('div', 'ghost'); ghost.setAttribute('aria-hidden', 'true'); frame.appendChild(ghost);
  var sweep = el('div', 'lsweep'); sweep.setAttribute('aria-hidden', 'true'); stage.insertBefore(sweep, frame);
  function chapterFx(chapter, animate){
    var i = ids.indexOf(chapter);
    ghost.textContent = z2(i + 1); ghost.appendChild(el('small', '', '/ ' + z2(ids.length)));
    if (!animate || RM) return;
    ghost.classList.remove('in'); void ghost.offsetWidth; ghost.classList.add('in');
    sweep.classList.remove('go'); void sweep.offsetWidth; sweep.classList.add('go');
  }

  /* ---------- preload the next chapter's footage so auto-play never waits ---------- */
  function preloadNext(chapter){
    var next = ids[(ids.indexOf(chapter) + 1) % ids.length];
    var v = document.querySelector('.bg video[data-chapter="' + next + '"]');
    if (v && !v.getAttribute('src') && v.dataset.src){ v.preload = 'auto'; v.src = v.dataset.src; }
  }

  links.forEach(function(a, i){
    a.addEventListener('click', function(){ chapterFx(ids[i], true); setTimeout(function(){ preloadNext(ids[i]); }, 1500); });
  });

  /* ---------- scanner reticle, click ripples and depth parallax ---------- */
  if (!RM){
    var ret = el('div', 'reticle'), read = el('span'), title = el('b', '', 'Scanning');
    ret.setAttribute('aria-hidden', 'true');
    for (var q = 0; q < 4; q++) ret.appendChild(el('i'));
    ret.appendChild(el('em')); read.appendChild(title); read.appendChild(el('span')); ret.appendChild(read);
    document.body.appendChild(ret);
    var coords = read.lastChild, hero = document.querySelector('.hero'), rail = index;
    var mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my, inScene = false, moving = false;
    var UI = 'a, button, .lcard, .index, .hero, .masthead, .dock, .logo, .hdxv-back, .navset';
    window.addEventListener('pointermove', function(e){
      if (e.pointerType !== 'mouse') return;
      mx = e.clientX; my = e.clientY;
      inScene = !(e.target.closest && e.target.closest(UI));
      if (!moving){ moving = true; requestAnimationFrame(follow); }
    }, { passive: true });
    document.addEventListener('pointerleave', function(){ inScene = false; ret.classList.remove('on'); });
    function follow(){
      rx += (mx - rx) * 0.22; ry += (my - ry) * 0.22;
      ret.style.transform = 'translate3d(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px,0)';
      ret.classList.toggle('on', inScene);
      var nx = mx / innerWidth, ny = my / innerHeight;
      /* the stone structure sits near the middle of the frame */
      var lock = Math.abs(nx - 0.5) < 0.09 && ny > 0.25 && ny < 0.62;
      ret.classList.toggle('lock', lock);
      title.textContent = lock ? 'Target acquired' : 'Scanning';
      coords.textContent = 'X ' + nx.toFixed(3) + '  Y ' + ny.toFixed(3);
      /* depth: near layers move more than far ones */
      var px = nx * 2 - 1, py = ny * 2 - 1;
      if (hero) hero.style.translate = (-px * 6).toFixed(1) + 'px ' + (-py * 4).toFixed(1) + 'px';
      rail.style.translate = (-px * 3).toFixed(1) + 'px ' + (-py * 3).toFixed(1) + 'px';
      ghost.style.translate = (px * 12).toFixed(1) + 'px ' + (py * 9).toFixed(1) + 'px';
      if (Math.abs(mx - rx) > 0.3 || Math.abs(my - ry) > 0.3) requestAnimationFrame(follow); else moving = false;
    }
    stage.addEventListener('click', function(e){
      if (e.target.closest && e.target.closest(UI)) return;
      var r = el('div', 'ripple'); r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r); setTimeout(function(){ r.remove(); }, 1000);
    });
  }

  /* ---------- start ---------- */
  chapterFx(current(), false); preloadNext(current());
  fill(current()); setCta(current());
  setTimeout(schedule, RM ? 0 : 2400);   /* after the entrance animation */
})();
