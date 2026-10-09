/* Toolkit for each module page: five tools per module.

   Image modules:   Heatmap, Stability, Adjust image, Compare, plus one of
                    ABCDE check (skin), MRI viewer (brain), Amsler grid (eye), Pattern check (hair)
   Risk modules:    What-if, Why this result, Calculators, Your ranges, Compare

   app.html calls HDXTools.init(app) once, open(module) when a module page opens,
   result(r, module, ctx) after every analysis and refresh() when history changes. */
(function(){
  "use strict";
  var A, tabsEl, panel, mod = null, active = null, last = null;

  var IMAGE_TOOLS = ['heatmap', 'stability', 'adjust', 'compare'];
  var RISK_TOOLS = ['whatif', 'impact', 'calc', 'ranges', 'compare'];
  var SPECIFIC = { skin: 'abcde', brain: 'mri', eye: 'amsler', hair: 'pattern' };
  var META = {
    heatmap:   ['Heatmap', 'Where the model looked'],
    stability: ['Stability', 'Does the answer hold up?'],
    adjust:    ['Adjust image', 'Crop, rotate and fix lighting'],
    compare:   ['Compare', 'Two results side by side'],
    abcde:     ['ABCDE check', 'The dermatologist\'s self-check'],
    mri:       ['MRI viewer', 'Window, invert and zoom'],
    amsler:    ['Amsler grid', 'A two-minute vision test'],
    pattern:   ['Pattern check', 'Match your symptoms'],
    whatif:    ['What-if', 'Change a reading, see the risk'],
    impact:    ['Why this result', 'What pushed the risk'],
    calc:      ['Calculators', 'Units and quick formulas'],
    ranges:    ['Your ranges', 'Readings vs clinical ranges']
  };

  /* ---------- small helpers ---------- */
  function el(tag, cls, text){ return A.el(tag, cls, text); }
  function pct(x, d){ return A.pct(x, d); }
  function note(parent, text, cls){ var p = el('p', 'tool-note' + (cls ? ' ' + cls : ''), text); parent.appendChild(p); return p; }
  function placeholder(text){ panel.appendChild(el('p', 'tool-empty', text)); }
  function head(title, sub){
    var h = el('div', 'tool-head');
    h.appendChild(el('h3', 'lbl', title));
    if (sub) h.appendChild(el('p', '', sub));
    panel.appendChild(h);
  }
  function slider(parent, label, min, max, step, value, fmt, onInput){
    var row = el('label', 'tool-slider'), top = el('span', 'row'), name = el('span', 'lbl', label), val = el('span', 'val');
    var inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
    function upd(){ val.textContent = fmt ? fmt(+inp.value) : inp.value; }
    inp.addEventListener('input', function(){ upd(); onInput(+inp.value); });
    upd();
    top.appendChild(name); top.appendChild(val); row.appendChild(top); row.appendChild(inp); parent.appendChild(row);
    return { input: inp, set: function(v){ inp.value = v; upd(); } };
  }
  function button(parent, text, cls, onClick){
    var b = el('button', 'ghost lbl sm' + (cls ? ' ' + cls : ''), text); b.type = 'button';
    b.addEventListener('click', onClick); parent.appendChild(b); return b;
  }
  function numberField(parent, label, value, onInput, step){
    var l = el('label', 'tool-field'), i = el('input');
    l.appendChild(el('span', 'lbl', label));
    i.type = 'number'; i.step = step || 'any'; i.value = value == null ? '' : value; i.inputMode = 'decimal';
    i.addEventListener('input', function(){ onInput(i.value === '' ? NaN : +i.value); });
    l.appendChild(i); parent.appendChild(l);
    return i;
  }
  function bar(parent, label, value, p, cls){
    var li = el('div', 'tool-bar' + (cls ? ' ' + cls : '')), row = el('div', 'row'), tr = el('div', 'track'), f = el('div', 'fill');
    row.appendChild(el('span', '', label)); row.appendChild(el('span', '', value));
    tr.appendChild(f); li.appendChild(row); li.appendChild(tr); parent.appendChild(li);
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ f.style.width = Math.max(0, Math.min(1, p)) * 100 + '%'; }); });
    return li;
  }
  function field(name){ return A.field(name); }

  /* jet-like colour map for heatmaps: transparent blue -> green -> yellow -> red */
  function heat(t){
    var stops = [[0, 30, 60, 255], [0.35, 0, 200, 255], [0.55, 80, 230, 90], [0.75, 255, 220, 0], [1, 255, 40, 20]];
    t = Math.max(0, Math.min(1, t));
    for (var i = 1; i < stops.length; i++){
      if (t <= stops[i][0]){
        var a = stops[i - 1], b = stops[i], k = (t - a[0]) / (b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
      }
    }
    return stops[stops.length - 1].slice(1);
  }
  function camCanvas(cam){
    var n = cam.length, m = cam[0].length, c = el('canvas'); c.width = m; c.height = n;
    var x = c.getContext('2d'), img = x.createImageData(m, n);
    for (var i = 0; i < n; i++) for (var j = 0; j < m; j++){
      var t = cam[i][j], rgb = heat(t), k = (i * m + j) * 4;
      img.data[k] = rgb[0]; img.data[k + 1] = rgb[1]; img.data[k + 2] = rgb[2]; img.data[k + 3] = Math.round(255 * Math.pow(t, 0.7));
    }
    x.putImageData(img, 0, 0);
    return c;
  }
  function fitCanvas(img, maxW, maxH){
    var c = el('canvas'), k = Math.min(maxW / img.naturalWidth, (maxH || maxW) / img.naturalHeight, 1);
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    return c;
  }
  function drawCam(ctx2d, cam, w, h, alpha){
    if (!cam) return;
    ctx2d.save(); ctx2d.globalAlpha = alpha; ctx2d.imageSmoothingEnabled = true; ctx2d.imageSmoothingQuality = 'high';
    ctx2d.drawImage(camCanvas(cam), 0, 0, w, h); ctx2d.restore();
  }

  /* ======================================================================
     IMAGE TOOLS
     ====================================================================== */
  var TOOLS = {};

  TOOLS.heatmap = function(){
    head('Where the model looked', 'Grad-CAM highlights the parts of the image that pushed the model towards its answer.');
    if (!last || !last.r.cam){ placeholder('Run a scan, then come back here to see the heatmap.'); return; }
    var pic = last.ctx.picture, wrap = el('div', 'tool-split');
    var f1 = el('figure', 'tool-fig'), base = fitCanvas(pic, 420, 360);
    base.getContext('2d').drawImage(pic, 0, 0, base.width, base.height);
    f1.appendChild(base); f1.appendChild(el('figcaption', 'lbl', 'Your image'));
    var f2 = el('figure', 'tool-fig'), over = fitCanvas(pic, 420, 360), alpha = 0.6;
    function paint(){
      var x = over.getContext('2d');
      x.clearRect(0, 0, over.width, over.height);
      x.drawImage(pic, 0, 0, over.width, over.height);
      drawCam(x, last.r.cam, over.width, over.height, alpha);
    }
    paint();
    f2.appendChild(over); f2.appendChild(el('figcaption', 'lbl', 'Focus for "' + A.pretty(last.r.label) + '"'));
    wrap.appendChild(f1); wrap.appendChild(f2); panel.appendChild(wrap);

    var ctl = el('div', 'tool-controls');
    slider(ctl, 'Heatmap strength', 0, 100, 1, 60, function(v){ return v + '%'; }, function(v){ alpha = v / 100; paint(); });
    var legend = el('div', 'tool-legend'); legend.appendChild(el('span', 'lbl', 'Low influence')); legend.appendChild(el('i'));
    legend.appendChild(el('span', 'lbl', 'High influence')); ctl.appendChild(legend);
    panel.appendChild(ctl);
    note(panel, 'If the hot area sits on the lesion, scan or structure you care about, the model is looking at the right thing. ' +
      'If it lights up the background, a ruler, text or the image border, be more sceptical of the result. ' +
      'The map is a 7 x 7 grid, so it shows broad areas rather than exact outlines.');
  };

  TOOLS.stability = function(){
    head('Does the answer hold up?', 'The server re-scanned your image mirrored, zoomed, rotated and brightened. A trustworthy answer should not change.');
    if (!last || !last.r.stability){ placeholder('Run a scan to test how stable its answer is.'); return; }
    var s = last.r.stability, ok = s.agree === s.total, mid = s.agree >= s.total - 1;
    var top = el('div', 'tool-verdict ' + (ok ? 'good' : mid ? 'fair' : 'poor'));
    top.appendChild(el('span', 'big', s.agree + ' / ' + s.total));
    var t = el('div');
    t.appendChild(el('b', '', ok ? 'Stable' : mid ? 'Mostly stable' : 'Unstable'));
    t.appendChild(el('p', '', ok ? 'Every version of the image gave the same answer.' :
      mid ? 'One version changed the answer. The result is probably right but not certain.' :
      'Small changes to the image flip the answer. Treat this result with caution and try a clearer photo.'));
    top.appendChild(t); panel.appendChild(top);

    var grid = el('div', 'tool-views'), pic = last.ctx.picture;
    s.views.forEach(function(v){
      var card = el('div', 'tool-view' + (v.label === last.r.label ? '' : ' differs'));
      var c = el('canvas'); c.width = c.height = 120; var x = c.getContext('2d'), w = pic.naturalWidth, h = pic.naturalHeight;
      x.save(); x.translate(60, 60);
      if (v.view.indexOf('Mirrored') === 0) x.scale(-1, 1);
      if (v.view.indexOf('Rotated') === 0) x.rotate(15 * Math.PI / 180);
      if (v.view.indexOf('Brighter') === 0) x.filter = 'brightness(120%)';
      if (v.view.indexOf('Zoomed') === 0) x.drawImage(pic, w * .075, h * .075, w * .85, h * .85, -60, -60, 120, 120);
      else x.drawImage(pic, -60, -60, 120, 120);
      x.restore();
      card.appendChild(c);
      card.appendChild(el('span', 'lbl', v.view));
      card.appendChild(el('b', '', A.pretty(v.label)));
      bar(card, A.pretty(last.r.label), pct(v.p_top, 0), v.p_top);
      grid.appendChild(card);
    });
    panel.appendChild(grid);
    note(panel, 'Average confidence in "' + A.pretty(last.r.label) + '" across all versions: ' + pct(s.mean_top, 0) + '.');
  };

  TOOLS.adjust = function(){
    head('Adjust image', 'Zoom in on the area that matters, straighten it and fix the lighting, then scan the edited image.');
    var pic = A.picture();
    if (!pic){ placeholder('Upload an image in the panel above first.'); return; }
    var st = { rot: 0, flip: false, zoom: 100, bri: 100, con: 100 }, preview = el('canvas', 'tool-canvas');
    function render(canvas, maxSide){
      var w = pic.naturalWidth, h = pic.naturalHeight, z = st.zoom / 100;
      var sw = w / z, sh = h / z, sx = (w - sw) / 2, sy = (h - sh) / 2, turned = st.rot % 180 !== 0;
      var ow = turned ? sh : sw, oh = turned ? sw : sh, k = Math.min(1, maxSide / Math.max(ow, oh));
      canvas.width = Math.round(ow * k); canvas.height = Math.round(oh * k);
      var x = canvas.getContext('2d');
      x.save(); x.filter = 'brightness(' + st.bri + '%) contrast(' + st.con + '%)';
      x.translate(canvas.width / 2, canvas.height / 2); x.rotate(st.rot * Math.PI / 180); if (st.flip) x.scale(-1, 1);
      x.drawImage(pic, sx, sy, sw, sh, -sw * k / 2, -sh * k / 2, sw * k, sh * k);
      x.restore();
    }
    function draw(){ render(preview, 420); }
    var wrap = el('div', 'tool-split'), fig = el('figure', 'tool-fig'), ctl = el('div', 'tool-controls');
    fig.appendChild(preview); wrap.appendChild(fig); wrap.appendChild(ctl); panel.appendChild(wrap);
    var btns = el('div', 'tool-buttons');
    button(btns, 'Rotate left', '', function(){ st.rot = (st.rot + 270) % 360; draw(); });
    button(btns, 'Rotate right', '', function(){ st.rot = (st.rot + 90) % 360; draw(); });
    button(btns, 'Flip', '', function(){ st.flip = !st.flip; draw(); });
    ctl.appendChild(btns);
    var zs = slider(ctl, 'Zoom (centre crop)', 100, 300, 5, 100, function(v){ return v + '%'; }, function(v){ st.zoom = v; draw(); });
    var bs = slider(ctl, 'Brightness', 50, 160, 1, 100, function(v){ return v + '%'; }, function(v){ st.bri = v; draw(); });
    var cs = slider(ctl, 'Contrast', 50, 200, 1, 100, function(v){ return v + '%'; }, function(v){ st.con = v; draw(); });
    var act = el('div', 'tool-buttons');
    button(act, 'Reset', '', function(){ st = { rot: 0, flip: false, zoom: 100, bri: 100, con: 100 }; zs.set(100); bs.set(100); cs.set(100); draw(); });
    var use = button(act, 'Use edited image', 'prime', function(){
      var out = el('canvas'); render(out, 1600);
      out.toBlob(function(blob){
        if (!blob) return;
        A.take(new File([blob], 'edited-' + (A.file() ? A.file().name.replace(/\.\w+$/, '') : 'image') + '.jpg', { type: 'image/jpeg' }));
        use.textContent = 'Loaded. Press Scan image';        document.getElementById('inputPanel').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 'image/jpeg', 0.92);
    });
    ctl.appendChild(act);
    draw();
  };

  TOOLS.compare = function(){
    head('Compare results', 'Put two analyses from this session side by side, for example the same spot photographed weeks apart.');
    var list = A.history(mod);
    if (list.length < 2){ placeholder('Run at least two analyses in this session to compare them.'); return; }
    var pick = el('div', 'tool-buttons'), cols = el('div', 'tool-split'), delta = el('div');
    function label(h, i){ return '#' + (list.length - i) + '  ' + h.label + '  (' + new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ')'; }
    function picker(def){
      var s = el('select', 'tool-select');
      list.forEach(function(h, i){ var o = el('option', '', label(h, i)); o.value = i; s.appendChild(o); });
      s.value = def; s.addEventListener('change', draw); pick.appendChild(s); return s;
    }
    var sa = picker(1), sb = picker(0);
    panel.appendChild(pick); panel.appendChild(cols); panel.appendChild(delta);
    function card(h, title){
      var c = el('div', 'tool-card');
      c.appendChild(el('span', 'lbl', title));
      if (h.thumb){ var im = el('img'); im.src = h.thumb; im.alt = ''; c.appendChild(im); }
      c.appendChild(el('b', 'v', h.label));
      c.appendChild(el('span', 'meta', pct(h.conf) + '  |  ' + new Date(h.t).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })));
      (h.top || []).forEach(function(t){ bar(c, t[0], pct(t[1]), t[1]); });
      return c;
    }
    function draw(){
      var a = list[+sa.value], b = list[+sb.value];
      cols.textContent = ''; delta.textContent = '';
      cols.appendChild(card(a, 'Earlier')); cols.appendChild(card(b, 'Later'));
      var pa = 0;
      (a.top || []).forEach(function(t){ if (t[0] === b.label) pa = t[1]; });
      if (a.label === b.label) pa = a.conf;
      var d = (b.conf - pa) * 100;
      note(delta, a.label === b.label ? 'Same top result. Confidence in "' + b.label + '" changed by ' + (d >= 0 ? '+' : '') + d.toFixed(1) + ' points.' :
        'The top result changed from "' + a.label + '" to "' + b.label + '".', a.label === b.label ? '' : 'warn');
      if (a.values && b.values){
        var diff = Object.keys(b.values).filter(function(k){ return String(a.values[k]) !== String(b.values[k]); });
        if (diff.length){
          var ul = el('ul', 'tool-list');
          diff.forEach(function(k){ ul.appendChild(el('li', '', field(k) + ': ' + a.values[k] + '  ->  ' + b.values[k])); });
          delta.appendChild(el('p', 'lbl tool-sub', 'Readings that changed')); delta.appendChild(ul);
        }
      }
    }
    draw();
  };

  /* ---------- skin: ABCDE ---------- */
  var abcde = {};
  TOOLS.abcde = function(){
    head('ABCDE self-check', 'Dermatologists use these five signs to decide whether a mole needs a closer look. Answer for the spot you scanned.');
    var Q = [
      ['A', 'Asymmetry', 'One half does not match the other half.'],
      ['B', 'Border', 'The edge is ragged, notched or blurred.'],
      ['C', 'Colour', 'Several colours, or uneven shades of brown, black, red, white or blue.'],
      ['D', 'Diameter', 'Wider than 6 mm, about the size of a pencil eraser.'],
      ['E', 'Evolving', 'It has changed in size, shape or colour, or started to itch or bleed.']
    ];
    var wrap = el('div', 'tool-q'), out = el('div');
    Q.forEach(function(q){
      var row = el('div', 'q-row'), letter = el('span', 'q-letter', q[0]), txt = el('div'), seg = el('div', 'seg');
      txt.appendChild(el('b', '', q[1])); txt.appendChild(el('p', '', q[2]));
      ['Yes', 'No', 'Not sure'].forEach(function(o){
        var b = el('button', 'lbl' + (abcde[q[0]] === o ? ' on' : ''), o); b.type = 'button';
        b.addEventListener('click', function(){ abcde[q[0]] = o; TOOLS.abcde.redraw(); });
        seg.appendChild(b);
      });
      row.appendChild(letter); row.appendChild(txt); row.appendChild(seg); wrap.appendChild(row);
    });
    panel.appendChild(wrap); panel.appendChild(out);
    var yes = Q.filter(function(q){ return abcde[q[0]] === 'Yes'; }).length, answered = Object.keys(abcde).length;
    if (!answered){ note(out, 'Answer the five questions to see the advice.'); }
    else {
      var level = abcde.E === 'Yes' || yes >= 3 ? 'poor' : yes ? 'fair' : 'good';
      var v = el('div', 'tool-verdict ' + level), t = el('div');
      v.appendChild(el('span', 'big', yes + ' / 5'));
      t.appendChild(el('b', '', level === 'poor' ? 'Show this spot to a doctor soon' : level === 'fair' ? 'Keep a close eye on it' : 'No warning signs ticked'));
      t.appendChild(el('p', '', abcde.E === 'Yes' ? 'Change over time is the most important warning sign of melanoma.' :
        level === 'poor' ? 'Several warning signs together deserve a professional check.' :
        level === 'fair' ? 'Photograph it next to a ruler and compare in a month. See a doctor if it changes.' :
        'Keep checking your skin once a month.'));
      v.appendChild(t); out.appendChild(v);
    }
    if (last) note(out, 'The image model\'s top result was "' + A.pretty(last.r.label) + '" at ' + pct(last.r.confidence) + '.');
    note(out, 'Also watch for an "ugly duckling": a mole that looks different from all your others.');
  };
  TOOLS.abcde.redraw = function(){ select('abcde'); };

  /* ---------- brain: MRI viewer ---------- */
  TOOLS.mri = function(){
    head('MRI viewer', 'Radiologists adjust brightness and contrast ("windowing") to bring out different tissue. Drag to pan when zoomed.');
    var pic = A.picture();
    if (!pic){ placeholder('Upload an MRI slice in the panel above first.'); return; }
    var st = { level: 100, width: 100, invert: false, zoom: 1, px: 0, py: 0, cam: false };
    var wrap = el('div', 'tool-split'), fig = el('figure', 'tool-fig'), cv = el('canvas', 'tool-canvas mri'), ctl = el('div', 'tool-controls');
    cv.width = 420; cv.height = Math.round(420 * pic.naturalHeight / pic.naturalWidth);
    function draw(){
      var x = cv.getContext('2d'), w = cv.width, h = cv.height;
      x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
      x.save();
      x.filter = 'brightness(' + st.level + '%) contrast(' + st.width + '%)' + (st.invert ? ' invert(1)' : '');
      x.translate(w / 2 + st.px, h / 2 + st.py); x.scale(st.zoom, st.zoom);
      x.drawImage(pic, -w / 2, -h / 2, w, h);
      x.filter = 'none';
      if (st.cam && last && last.r.cam){ x.translate(-w / 2, -h / 2); drawCam(x, last.r.cam, w, h, 0.55); }
      x.restore();
    }
    var drag = null;
    cv.addEventListener('pointerdown', function(e){ drag = [e.clientX - st.px, e.clientY - st.py]; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function(e){ if (!drag) return; st.px = e.clientX - drag[0]; st.py = e.clientY - drag[1]; draw(); });
    cv.addEventListener('pointerup', function(){ drag = null; });
    fig.appendChild(cv); fig.appendChild(el('figcaption', 'lbl', pic.naturalWidth + ' x ' + pic.naturalHeight + ' px'));
    wrap.appendChild(fig); wrap.appendChild(ctl); panel.appendChild(wrap);
    var sl = slider(ctl, 'Window level (brightness)', 40, 180, 1, 100, function(v){ return v + '%'; }, function(v){ st.level = v; draw(); });
    var sw = slider(ctl, 'Window width (contrast)', 50, 300, 1, 100, function(v){ return v + '%'; }, function(v){ st.width = v; draw(); });
    var sz = slider(ctl, 'Zoom', 1, 4, 0.1, 1, function(v){ return v.toFixed(1) + 'x'; }, function(v){ st.zoom = v; draw(); });
    var btns = el('div', 'tool-buttons');
    var inv = button(btns, 'Invert', '', function(){ st.invert = !st.invert; inv.classList.toggle('active', st.invert); draw(); });
    if (last && last.r.cam){
      var cb = button(btns, 'Show heatmap', '', function(){ st.cam = !st.cam; cb.classList.toggle('active', st.cam); draw(); });
    }
    button(btns, 'Reset', '', function(){
      st = { level: 100, width: 100, invert: false, zoom: 1, px: 0, py: 0, cam: false };
      sl.set(100); sw.set(100); sz.set(1); inv.classList.remove('active'); if (cb) cb.classList.remove('active'); draw();
    });
    ctl.appendChild(btns);
    note(ctl, 'Tip: raise the contrast and lower the brightness to make tumour edges and fluid stand out.');
    draw();
  };

  /* ---------- eye: Amsler grid ---------- */
  var amsler = { eye: 'Left', marks: { Left: {}, Right: {} }, done: {} };
  TOOLS.amsler = function(){
    head('Amsler grid test', 'A standard home check for problems in the centre of your vision, such as macular degeneration.');
    var steps = el('ol', 'tool-list');
    ['Wear your reading glasses and hold the screen at reading distance (about 35 cm).',
     'Cover one eye and look only at the centre dot.',
     'Without moving your eye, click any squares where lines look wavy, blurred, bent or missing.',
     'Press "Save" for that eye, then repeat with the other eye.'].forEach(function(s){ steps.appendChild(el('li', '', s)); });
    var wrap = el('div', 'tool-split'), fig = el('figure', 'tool-fig'), cv = el('canvas', 'tool-canvas amsler'), side = el('div', 'tool-controls');
    var N = 20, S = 400; cv.width = cv.height = S;
    function draw(){
      var x = cv.getContext('2d'), c = S / N, marks = amsler.marks[amsler.eye];
      x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
      Object.keys(marks).forEach(function(k){ var p = k.split(','); x.fillStyle = 'rgba(230,60,40,.45)'; x.fillRect(p[0] * c, p[1] * c, c, c); });
      x.strokeStyle = '#111'; x.lineWidth = 1;
      for (var i = 0; i <= N; i++){ x.beginPath(); x.moveTo(i * c + .5, 0); x.lineTo(i * c + .5, S); x.moveTo(0, i * c + .5); x.lineTo(S, i * c + .5); x.stroke(); }
      x.fillStyle = '#000'; x.beginPath(); x.arc(S / 2, S / 2, 5, 0, Math.PI * 2); x.fill();
    }
    var painting = null;
    function cell(e){ var r = cv.getBoundingClientRect(); return Math.floor((e.clientX - r.left) / r.width * N) + ',' + Math.floor((e.clientY - r.top) / r.height * N); }
    cv.addEventListener('pointerdown', function(e){
      var k = cell(e), marks = amsler.marks[amsler.eye]; painting = !marks[k];
      if (painting) marks[k] = 1; else delete marks[k];
      cv.setPointerCapture(e.pointerId); draw();
    });
    cv.addEventListener('pointermove', function(e){
      if (painting === null) return;
      var k = cell(e), marks = amsler.marks[amsler.eye];
      if (painting) marks[k] = 1; else delete marks[k]; draw();
    });
    cv.addEventListener('pointerup', function(){ painting = null; });
    fig.appendChild(cv); wrap.appendChild(fig); wrap.appendChild(side);
    panel.appendChild(steps); panel.appendChild(wrap);

    var seg = el('div', 'seg');
    ['Left', 'Right'].forEach(function(e){
      var b = el('button', 'lbl' + (amsler.eye === e ? ' on' : ''), e + ' eye'); b.type = 'button';
      b.addEventListener('click', function(){ amsler.eye = e; select('amsler'); });
      seg.appendChild(b);
    });
    side.appendChild(el('span', 'lbl tool-sub', 'Testing')); side.appendChild(seg);
    var btns = el('div', 'tool-buttons');
    button(btns, 'Clear', '', function(){ amsler.marks[amsler.eye] = {}; delete amsler.done[amsler.eye]; select('amsler'); });
    button(btns, 'Save ' + amsler.eye.toLowerCase() + ' eye', 'prime', function(){ amsler.done[amsler.eye] = true; select('amsler'); });
    side.appendChild(btns);
    ['Left', 'Right'].forEach(function(e){
      var n = Object.keys(amsler.marks[e]).length;
      side.appendChild(el('p', 'tool-sub', e + ' eye: ' + (!amsler.done[e] ? 'not tested yet' : n ? n + ' square' + (n > 1 ? 's' : '') + ' marked' : 'no problems marked')));
    });
    var anyMarked = ['Left', 'Right'].some(function(e){ return amsler.done[e] && Object.keys(amsler.marks[e]).length; });
    if (anyMarked) note(side, 'Wavy, blurred or missing areas can be an early sign of a problem in the macula. Book an eye examination, and sooner if this is new.', 'warn');
    else if (amsler.done.Left && amsler.done.Right) note(side, 'No distortion reported in either eye. Repeat the test every few weeks, especially if you have diabetes.');
    draw();
  };

  /* ---------- hair: pattern check ---------- */
  var hairAns = {};
  var HAIR_Q = [
    ['Pattern of hair loss', [
      ['Round, smooth bald patches', { 'Alopecia Areata': 3 }],
      ['Even thinning all over the head', { 'Telogen Effluvium': 3 }],
      ['Receding temples or thinning crown', { 'Male Pattern Baldness': 3 }],
      ['Patches with scaly skin or broken hairs', { 'Tinea Capitis': 3 }],
      ['Patches with redness or scarring', { 'Lichen Planus': 3 }]]],
    ['Scalp symptoms', [
      ['Itching', { 'Head Lice': 1, 'Seborrheic Dermatitis': 1, 'Contact Dermatitis': 1, 'Psoriasis': 1, 'Tinea Capitis': 1 }],
      ['Greasy, yellowish flakes', { 'Seborrheic Dermatitis': 3 }],
      ['Thick, silvery scales', { 'Psoriasis': 3 }],
      ['Red bumps or pus spots around hairs', { 'Folliculitis': 3 }],
      ['Tiny white specks stuck to hairs', { 'Head Lice': 3 }],
      ['Rash after a new hair product or dye', { 'Contact Dermatitis': 3 }]]],
    ['In the last 2 to 4 months', [
      ['Illness or high fever', { 'Telogen Effluvium': 2 }],
      ['Major stress', { 'Telogen Effluvium': 2, 'Alopecia Areata': 1 }],
      ['Childbirth or crash dieting', { 'Telogen Effluvium': 2 }],
      ['Close contact with children who had it, or shared combs', { 'Head Lice': 1, 'Tinea Capitis': 1 }]]],
    ['Background', [
      ['Baldness runs in the family', { 'Male Pattern Baldness': 2 }],
      ['Autoimmune condition (for example thyroid disease or vitiligo)', { 'Alopecia Areata': 1, 'Lichen Planus': 1 }]]]
  ];
  TOOLS.pattern = function(){
    head('Pattern check', 'Tick what applies. The check matches your answers with the ten conditions the image model knows.');
    var wrap = el('div', 'tool-q');
    HAIR_Q.forEach(function(group){
      wrap.appendChild(el('p', 'lbl tool-sub', group[0]));
      var chips = el('div', 'chips');
      group[1].forEach(function(opt){
        var b = el('button', 'chip' + (hairAns[opt[0]] ? ' on' : ''), opt[0]); b.type = 'button';
        b.setAttribute('aria-pressed', String(!!hairAns[opt[0]]));
        b.addEventListener('click', function(){ if (hairAns[opt[0]]) delete hairAns[opt[0]]; else hairAns[opt[0]] = 1; select('pattern'); });
        chips.appendChild(b);
      });
      wrap.appendChild(chips);
    });
    panel.appendChild(wrap);
    var score = {}, why = {};
    HAIR_Q.forEach(function(g){ g[1].forEach(function(opt){
      if (!hairAns[opt[0]]) return;
      Object.keys(opt[1]).forEach(function(c){ score[c] = (score[c] || 0) + opt[1][c]; (why[c] = why[c] || []).push(opt[0].toLowerCase()); });
    }); });
    var ranked = Object.keys(score).sort(function(a, b){ return score[b] - score[a]; }).slice(0, 3);
    if (!ranked.length){ note(panel, 'Tick at least one answer to see which conditions match.'); return; }
    panel.appendChild(el('p', 'lbl tool-sub', 'Best matches for your answers'));
    var info = (window.HDX_CONTENT.modules.hair || {}).classes || {};
    ranked.forEach(function(c){
      var card = el('div', 'tool-match');
      var h = el('div', 'row'); h.appendChild(el('b', '', c)); h.appendChild(el('span', 'lbl', score[c] + ' pts')); card.appendChild(h);
      card.appendChild(el('p', '', info[c] || ''));
      card.appendChild(el('p', 'why', 'Because: ' + why[c].join(', ') + '.'));
      if (last && last.r.label === c) card.appendChild(el('p', 'agree lbl', 'Matches the image model\'s result'));
      panel.appendChild(card);
    });
    if (last && ranked.indexOf(last.r.label) < 0)
      note(panel, 'The image model suggested "' + last.r.label + '", which differs from your answers. A dermatologist can tell them apart.', 'warn');
    note(panel, 'This is a guide based on typical patterns, not a diagnosis.');
  };

  /* ======================================================================
     RISK TOOLS
     ====================================================================== */
  var KEY = { diabetes: ['Glucose', 'BMI', 'Age', 'BloodPressure', 'Insulin'], heart: ['Cholesterol', 'RestingBP', 'MaxHR', 'Oldpeak', 'Age'] };
  function positive(r){
    var lab = mod.labels && mod.labels[1], p = null;
    r.probabilities.forEach(function(x){ if (x.label === lab) p = x.probability; });
    return p == null ? r.confidence : p;
  }
  function predict(values){
    return fetch(A.api + '/api/predict/tabular/' + mod.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) })
      .then(function(res){ return res.json().then(function(b){ if (!res.ok) throw new Error(typeof b.detail === 'string' ? b.detail : 'Rejected'); return b; }); });
  }

  TOOLS.whatif = function(){
    var outcome = (mod.labels && mod.labels[1]) || 'risk';
    head('What-if simulator', 'Move a slider to see how the estimated ' + outcome.toLowerCase() + ' risk would change. Your form is not touched until you copy the values.');
    var start = A.values(), now = Object.assign({}, start), seq = 0, timer, baseline = null;
    var wrap = el('div', 'tool-split'), ctl = el('div', 'tool-controls'), out = el('div', 'tool-gauge');
    var big = el('span', 'big', '...'), dlt = el('span', 'delta lbl', ''), track = el('div', 'track'), fill = el('div', 'fill'), mark = el('i', 'mark');
    track.appendChild(fill); track.appendChild(mark);
    out.appendChild(el('span', 'lbl', 'Estimated ' + outcome.toLowerCase() + ' probability')); out.appendChild(big); out.appendChild(dlt); out.appendChild(track);
    wrap.appendChild(ctl); wrap.appendChild(out); panel.appendChild(wrap);
    var sliders = {};
    (KEY[mod.id] || []).forEach(function(name){
      var f = mod.features.filter(function(x){ return x.name === name; })[0];
      if (!f) return;
      var step = f.step === 'any' ? +((f.max - f.min) / 100).toPrecision(2) : 1;
      var v = isNaN(+start[name]) ? f.default : +start[name];
      sliders[name] = slider(ctl, field(name), f.min, f.max, step, v, null, function(x){ now[name] = x; schedule(); });
    });
    function run(){
      var id = ++seq;
      predict(now).then(function(r){
        if (id !== seq) return;
        var p = positive(r);
        if (baseline == null) baseline = p;
        big.textContent = pct(p);
        var d = (p - baseline) * 100;
        dlt.textContent = Math.abs(d) < 0.05 ? 'Same as your readings' : (d > 0 ? '+' : '') + d.toFixed(1) + ' points vs your readings';
        dlt.className = 'delta lbl ' + (d > 0.05 ? 'up' : d < -0.05 ? 'down' : '');
        fill.style.width = p * 100 + '%'; mark.style.left = baseline * 100 + '%';
      }).catch(function(e){ big.textContent = '-'; dlt.textContent = e.message; });
    }
    function schedule(){ clearTimeout(timer); timer = setTimeout(run, 180); }
    var btns = el('div', 'tool-buttons');
    button(btns, 'Reset', '', function(){ Object.keys(sliders).forEach(function(k){ now[k] = +start[k]; sliders[k].set(+start[k]); }); run(); });
    button(btns, 'Copy to form', 'prime', function(){
      Object.keys(sliders).forEach(function(k){ A.setValue(k, now[k]); });
      if (window.HDXMotion) HDXMotion.toast('Simulator values copied to the form', 'ok');
    });
    ctl.appendChild(btns);
    note(panel, 'The white tick marks the risk for the readings in your form. Other readings stay as entered.');
    run();
  };

  TOOLS.impact = function(){
    head('Why this result', 'Each bar shows how much a reading moves the risk compared with a typical patient in the dataset.');
    var box = el('div'), btns = el('div', 'tool-buttons');
    button(btns, 'Explain my current readings', 'prime', load);
    panel.appendChild(btns); panel.appendChild(box);
    function load(){
      box.textContent = ''; box.appendChild(el('p', 'tool-empty', 'Calculating...'));
      fetch(A.api + '/api/explain/tabular/' + mod.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(A.values()) })
        .then(function(res){ return res.json().then(function(b){ if (!res.ok) throw new Error(typeof b.detail === 'string' ? b.detail : 'Rejected'); return b; }); })
        .then(function(e){
          box.textContent = '';
          var v = el('div', 'tool-verdict ' + (e.probability >= 0.5 ? 'poor' : e.probability >= 0.3 ? 'fair' : 'good')), t = el('div');
          v.appendChild(el('span', 'big', pct(e.probability, 0)));
          t.appendChild(el('b', '', e.outcome + ' probability'));
          t.appendChild(el('p', '', 'Red bars raise this risk, green bars lower it.'));
          v.appendChild(t); box.appendChild(v);
          var max = Math.max.apply(null, e.impacts.map(function(i){ return Math.abs(i.impact); }).concat([0.001]));
          var list = el('div', 'impacts');
          e.impacts.forEach(function(i){
            var row = el('div', 'impact'), name = el('div', 'name'), track = el('div', 'track'), f = el('div', 'fill ' + (i.impact >= 0 ? 'up' : 'down'));
            name.appendChild(el('b', '', field(i.name)));
            name.appendChild(el('span', '', 'yours ' + i.value + '  |  typical ' + i.typical));
            track.appendChild(f); row.appendChild(name); row.appendChild(track);
            row.appendChild(el('span', 'num lbl', (i.impact >= 0 ? '+' : '') + (i.impact * 100).toFixed(1)));
            list.appendChild(row);
            requestAnimationFrame(function(){ requestAnimationFrame(function(){
              f.style.width = Math.abs(i.impact) / max * 50 + '%';
              f.style.left = i.impact >= 0 ? '50%' : (50 - Math.abs(i.impact) / max * 50) + '%';
            }); });
          });
          box.appendChild(list);
          note(box, 'Method: each reading is swapped for the dataset median (or most common answer) one at a time, and the change in risk is measured. Numbers are percentage points.');
        }).catch(function(err){ box.textContent = ''; box.appendChild(el('p', 'tool-empty', err.message)); });
    }
    load();
  };

  TOOLS.calc = function(){
    head('Calculators', 'Quick conversions and formulas. "Use in form" copies the value into the readings above.');
    var grid = el('div', 'tool-calcs'); panel.appendChild(grid);
    var v = A.values();
    function card(title){ var c = el('div', 'tool-card'); c.appendChild(el('span', 'lbl', title)); grid.appendChild(c); return c; }
    function result(c){ var r = el('p', 'calc-out', '-'); c.appendChild(r); return r; }

    if (mod.id === 'diabetes'){
      var bmi = card('BMI calculator'), hcm = NaN, kg = NaN, outB = null, bmiVal = NaN;
      numberField(bmi, 'Height (cm)', '', function(x){ hcm = x; upd(); });
      numberField(bmi, 'Weight (kg)', '', function(x){ kg = x; upd(); });
      outB = result(bmi);
      var useB = button(bmi, 'Use in form', 'prime', function(){ if (!isNaN(bmiVal)) A.setValue('BMI', bmiVal.toFixed(1)); });
      useB.disabled = true;
      function upd(){
        bmiVal = kg / Math.pow(hcm / 100, 2);
        if (!isFinite(bmiVal) || bmiVal <= 0){ outB.textContent = '-'; useB.disabled = true; return; }
        outB.textContent = 'BMI ' + bmiVal.toFixed(1) + '  |  ' + (bmiVal < 18.5 ? 'Underweight' : bmiVal < 25 ? 'Healthy weight' : bmiVal < 30 ? 'Overweight' : 'Obese');
        useB.disabled = false;
      }
      var gl = card('Glucose units'), gm, gmg;
      gm = numberField(gl, 'mmol/L', '', function(x){ gmg.value = isNaN(x) ? '' : (x * 18.016).toFixed(0); });
      gmg = numberField(gl, 'mg/dL', '', function(x){ gm.value = isNaN(x) ? '' : (x / 18.016).toFixed(1); });
      button(gl, 'Use mg/dL in form', 'prime', function(){ if (gmg.value) A.setValue('Glucose', gmg.value); });
      note(gl, 'The model uses mg/dL. Many labs outside the US report mmol/L.');
    } else {
      var hr = card('Maximum heart rate'), outH = result(hr), age = +v.Age;
      var ageIn = numberField(hr, 'Age', isNaN(age) ? '' : age, function(x){ age = x; updH(); });
      function updH(){
        if (isNaN(age) || age <= 0){ outH.textContent = '-'; return; }
        var fox = 220 - age, tan = 208 - 0.7 * age, mhr = +A.values().MaxHR;
        outH.textContent = 'Predicted max ' + Math.round(fox) + ' bpm (220 - age), ' + Math.round(tan) + ' bpm (Tanaka)' +
          (isNaN(mhr) ? '' : '  |  your MaxHR ' + mhr + ' is ' + Math.round(mhr / fox * 100) + '% of predicted');
      }
      updH(); ageIn.title = 'Prefilled from the form';
      var bp = card('Blood pressure category'), outP = result(bp), sys = +v.RestingBP, dia = NaN;
      numberField(bp, 'Systolic (upper)', isNaN(sys) ? '' : sys, function(x){ sys = x; updP(); });
      numberField(bp, 'Diastolic (lower, optional)', '', function(x){ dia = x; updP(); });
      function updP(){
        if (isNaN(sys)){ outP.textContent = '-'; return; }
        var d = isNaN(dia) ? 0 : dia, c;
        if (sys >= 180 || d >= 120) c = 'Hypertensive crisis: seek care now';
        else if (sys >= 140 || d >= 90) c = 'Stage 2 high blood pressure';
        else if (sys >= 130 || d >= 80) c = 'Stage 1 high blood pressure';
        else if (sys >= 120) c = 'Elevated';
        else c = 'Normal';
        outP.textContent = c;
      }
      updP();
      note(bp, 'American Heart Association categories.');
      var ch = card('Cholesterol units'), cm, cmg;
      cm = numberField(ch, 'mmol/L', '', function(x){ cmg.value = isNaN(x) ? '' : (x * 38.67).toFixed(0); });
      cmg = numberField(ch, 'mg/dL', '', function(x){ cm.value = isNaN(x) ? '' : (x / 38.67).toFixed(2); });
      button(ch, 'Use mg/dL in form', 'prime', function(){ if (cmg.value) A.setValue('Cholesterol', cmg.value); });
    }
  };

  var RANGES = {
    diabetes: [
      ['Glucose', 'mg/dL, 2 h after glucose drink', 40, 300, [[140, 'Normal', 'ok'], [200, 'Prediabetes', 'mid'], [300, 'Diabetes range', 'bad']]],
      ['BMI', 'kg/m2', 15, 50, [[18.5, 'Underweight', 'mid'], [25, 'Healthy', 'ok'], [30, 'Overweight', 'mid'], [50, 'Obese', 'bad']]],
      ['BloodPressure', 'mm Hg, diastolic', 40, 120, [[80, 'Normal', 'ok'], [90, 'Stage 1', 'mid'], [120, 'Stage 2', 'bad']]]
    ],
    heart: [
      ['RestingBP', 'mm Hg, systolic', 80, 200, [[120, 'Normal', 'ok'], [130, 'Elevated', 'mid'], [140, 'Stage 1', 'mid'], [180, 'Stage 2', 'bad'], [200, 'Crisis', 'bad']]],
      ['Cholesterol', 'mg/dL, total', 100, 350, [[200, 'Desirable', 'ok'], [240, 'Borderline', 'mid'], [350, 'High', 'bad']]],
      ['Oldpeak', 'mm ST depression', 0, 4, [[1, 'Typical', 'ok'], [4, 'Significant (1 mm or more)', 'bad']]]
    ]
  };
  TOOLS.ranges = function(){
    head('Your ranges', 'Your readings placed on standard clinical ranges. They update as you edit the form.');
    var box = el('div', 'gauges'); panel.appendChild(box);
    function draw(){
      var v = A.values(); box.textContent = '';
      (RANGES[mod.id] || []).forEach(function(g){
        var name = g[0], val = +v[name], lo = g[2], hi = g[3], row = el('div', 'gauge');
        var top = el('div', 'row'); top.appendChild(el('b', '', field(name))); top.appendChild(el('span', 'lbl', g[1]));
        row.appendChild(top);
        var track = el('div', 'zones'), prev = lo, zone = null;
        g[4].forEach(function(z){
          var seg = el('span', 'z ' + z[2]); seg.style.flex = String(z[0] - prev); seg.title = z[1] + ' (' + prev + ' to ' + z[0] + ')';
          track.appendChild(seg);
          if (!isNaN(val) && val >= prev && (val < z[0] || z === g[4][g[4].length - 1])) zone = z;
          prev = z[0];
        });
        if (!isNaN(val) && val < lo) zone = g[4][0];
        var mk = el('i', 'mark'); mk.style.left = Math.max(0, Math.min(1, (val - lo) / (hi - lo))) * 100 + '%';
        if (!isNaN(val)) track.appendChild(mk);
        row.appendChild(track);
        var missing = name === 'Cholesterol' && val === 0;
        row.appendChild(el('p', 'gauge-out ' + (missing ? '' : zone ? zone[2] : ''), isNaN(val) ? 'No value entered' :
          missing ? '0 means "not measured" in this dataset' : 'Yours: ' + val + '  |  ' + (zone ? zone[1] : '')));
        box.appendChild(row);
      });
      if (mod.id === 'heart'){
        var age = +v.Age, mhr = +v.MaxHR, p = mhr / (220 - age);
        if (!isNaN(p)) box.appendChild(el('p', 'tool-note ' + (p >= 0.85 ? '' : 'warn'), 'Max heart rate ' + mhr + ' is ' + Math.round(p * 100) +
          '% of the age-predicted maximum. ' + (p >= 0.85 ? 'An exercise test that reaches 85% is considered adequate.' : 'Below 85% can mean the test was stopped early or the heart could not keep up.')));
        if (+v.FastingBS === 1) box.appendChild(el('p', 'tool-note warn', 'Fasting blood sugar above 120 mg/dL is a risk factor for heart disease.'));
      }
      note(box, 'Ranges: American Diabetes Association (glucose), WHO (BMI), American Heart Association (blood pressure), US National Cholesterol Education Program (cholesterol).');
    }
    draw();
    TOOLS.ranges.draw = draw;
  };

  /* ======================================================================
     shell
     ====================================================================== */
  function select(id){
    active = id;
    [].forEach.call(tabsEl.children, function(b){
      var on = b.dataset.tool === id;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    });
    panel.textContent = '';
    panel.setAttribute('aria-labelledby', 'tool-tab-' + id);
    try { TOOLS[id](); } catch (e){ panel.textContent = ''; placeholder('This tool could not start: ' + e.message); }
  }

  function open(m){
    mod = m; last = null;
    var ids = m.type === 'image' ? IMAGE_TOOLS.concat(SPECIFIC[m.id] ? [SPECIFIC[m.id]] : []) : RISK_TOOLS;
    tabsEl.textContent = '';
    ids.forEach(function(id, i){
      var b = el('button', 'tool-tab'); b.type = 'button'; b.id = 'tool-tab-' + id; b.dataset.tool = id;
      b.setAttribute('role', 'tab');
      b.appendChild(el('span', 'num lbl', '0' + (i + 1)));
      b.appendChild(el('b', '', META[id][0]));
      b.appendChild(el('span', 'sub', META[id][1]));
      b.addEventListener('click', function(){ select(id); });
      b.addEventListener('keydown', function(e){
        var k = ids.indexOf(active), n = e.key === 'ArrowRight' ? k + 1 : e.key === 'ArrowLeft' ? k - 1 : null;
        if (n == null) return;
        e.preventDefault(); n = (n + ids.length) % ids.length; select(ids[n]); tabsEl.children[n].focus();
      });
      tabsEl.appendChild(b);
    });
    select(ids[0]);
  }

  function result(r, m, ctx){
    last = { r: r, m: m, ctx: ctx };
    if (active && active !== 'adjust' && active !== 'amsler') select(active);
  }
  function refresh(){ if (active === 'compare' || active === 'adjust' || active === 'mri') select(active); }
  function show(id){ select(id); document.getElementById('toolkit').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  window.HDXTools = {
    init: function(app){
      A = app; tabsEl = document.getElementById('toolTabs'); panel = document.getElementById('toolPanel');
      /* "Your ranges" follows the form live */
      var form = document.getElementById('input');
      function onInput(){ if (active === 'ranges' && TOOLS.ranges.draw) TOOLS.ranges.draw(); }
      form.addEventListener('input', onInput); form.addEventListener('change', onInput);
    },
    open: open, result: result, refresh: refresh, show: show
  };
})();
