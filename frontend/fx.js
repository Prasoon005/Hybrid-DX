/* Shared visual effects for the landing page and the detector.

   HDXFx.network(parent, opts)  a drifting "neural network" of points and links that
                                reaches toward the cursor (canvas, pointer-events none)
   HDXFx.glow(parent)           a soft light that follows the cursor
   HDXFx.magnet(selector)       buttons lean a few pixels toward the cursor
   HDXFx.spotlight(selector)    panels light up under the cursor (sets --sx / --sy)

   All of it is skipped when the visitor prefers reduced motion. */
(function(){
  "use strict";
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var mouse = { x: -1e4, y: -1e4, on: false };
  window.addEventListener('pointermove', function(e){
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true;
  }, { passive: true });
  document.addEventListener('pointerleave', function(){ mouse.on = false; mouse.x = mouse.y = -1e4; });

  function network(parent, opts){
    if (RM || !parent) return null;
    opts = opts || {};
    var c = document.createElement('canvas'), x = c.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.className = 'fx-net'; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:' + (opts.position || 'fixed') + ';inset:0;width:100%;height:100%;pointer-events:none;z-index:' + (opts.z == null ? -1 : opts.z);
    if (opts.before) parent.insertBefore(c, opts.before); else parent.appendChild(c);
    var W, H, pts = [], LINK = opts.link || 130, REACH = opts.reach || 170, alpha = opts.alpha || 1;
    function size(){
      W = c.clientWidth; H = c.clientHeight; c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(opts.max || 70, W * H / (opts.density || 20000)));
      while (pts.length < n) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25, r: Math.random() * 1.4 + .6 });
      pts.length = n;
    }
    size(); window.addEventListener('resize', size);
    var running = true;
    document.addEventListener('visibilitychange', function(){ running = !document.hidden; if (running) requestAnimationFrame(frame); });
    function frame(){
      if (!running) return;
      x.clearRect(0, 0, W, H);
      var r = c.getBoundingClientRect(), mx = mouse.x - r.left, my = mouse.y - r.top;
      for (var i = 0; i < pts.length; i++){
        var p = pts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;
        var dx = mx - p.x, dy = my - p.y, d = Math.sqrt(dx * dx + dy * dy);
        if (mouse.on && d < REACH){                      /* gentle pull toward the cursor */
          p.x += dx / d * .35; p.y += dy / d * .35;
          x.strokeStyle = 'rgba(232,209,203,' + (0.35 * (1 - d / REACH) * alpha).toFixed(3) + ')';
          x.lineWidth = 1; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(mx, my); x.stroke();
        }
        for (var j = i + 1; j < pts.length; j++){
          var q = pts[j], ex = p.x - q.x, ey = p.y - q.y, e = ex * ex + ey * ey;
          if (e < LINK * LINK){
            x.strokeStyle = 'rgba(200,215,240,' + (0.13 * (1 - Math.sqrt(e) / LINK) * alpha).toFixed(3) + ')';
            x.lineWidth = .8; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); x.stroke();
          }
        }
        x.fillStyle = 'rgba(232,209,203,' + (0.5 * alpha).toFixed(3) + ')';
        x.beginPath(); x.arc(p.x, p.y, p.r, 0, Math.PI * 2); x.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return c;
  }

  function glow(parent, z){
    if (RM || !parent) return;
    var g = document.createElement('div'); g.className = 'fx-glow'; g.setAttribute('aria-hidden', 'true');
    g.style.cssText = 'position:fixed;left:0;top:0;width:520px;height:520px;margin:-260px 0 0 -260px;border-radius:50%;pointer-events:none;' +
      'z-index:' + (z == null ? 0 : z) + ';opacity:0;transition:opacity .6s;mix-blend-mode:screen;' +
      'background:radial-gradient(circle,rgba(232,209,203,.10),rgba(232,209,203,.04) 35%,transparent 65%)';
    parent.appendChild(g);
    var gx = 0, gy = 0;
    (function frame(){
      gx += (mouse.x - gx) * .12; gy += (mouse.y - gy) * .12;
      g.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
      g.style.opacity = mouse.on ? '1' : '0';
      requestAnimationFrame(frame);
    })();
  }

  function magnet(selector, strength){
    if (RM) return;
    var k = strength || 0.25, held = null;
    document.addEventListener('pointermove', function(e){
      if (e.pointerType !== 'mouse') return;
      var b = e.target.closest && e.target.closest(selector);
      if (held && held !== b){ held.style.translate = ''; held = null; }
      if (!b || b.disabled) return;
      if (!b.dataset.mg){   /* add a smooth translate without replacing the button's own transitions */
        b.dataset.mg = '1';
        var t = getComputedStyle(b).transition;
        b.style.transition = (t && t.indexOf('all 0s') !== 0 ? t + ', ' : '') + 'translate .3s cubic-bezier(.22,.61,.36,1)';
      }
      held = b;
      var r = b.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      b.style.translate = (dx * k).toFixed(1) + 'px ' + (dy * k).toFixed(1) + 'px';
    }, { passive: true });
  }

  function spotlight(selector){
    if (RM) return;
    var lit = null;
    document.addEventListener('pointermove', function(e){
      if (e.pointerType !== 'mouse') return;
      var p = e.target.closest && e.target.closest(selector);
      if (lit && lit !== p) lit.classList.remove('lit');
      if (!p){ lit = null; return; }
      lit = p; p.classList.add('lit');
      var r = p.getBoundingClientRect();
      p.style.setProperty('--sx', e.clientX - r.left + 'px'); p.style.setProperty('--sy', e.clientY - r.top + 'px');
    }, { passive: true });
  }

  window.HDXFx = { network: network, glow: glow, magnet: magnet, spotlight: spotlight, reduced: RM };
})();
