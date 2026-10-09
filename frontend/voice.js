/* Voice guide for Hybrid DX, using the browser's built-in speech engine
   (no audio files).

   - The visitor is asked once whether they want the guide; the answer is
     remembered, and the Audio buttons switch it on or off later.
   - A male voice that runs on this computer is preferred: local voices start
     instantly, online ones stall between requests.
   - Browsers refuse speech until the visitor has clicked or pressed a key on
     the page. Narration that should not be lost (a greeting, a module intro)
     is passed with {queue:true} and plays on the first click instead. */
(function(){
  "use strict";
  var synth = window.speechSynthesis, KEY = 'hdx-voice-guide', voice = null;

  var MALE = /\b(david|mark|guy|george|ravi|prabhat|james|ryan|richard|daniel|thomas|alex|fred|male|man|christopher|eric|roger|william|liam|brian|aaron|arthur|oliver|rishi|kunal|madhur|sean|connor|mitchell)\b/i;
  var FEMALE = /(zira|hazel|heera|susan|female|woman|aria|jenny|neerja|libby|sonia|samantha|victoria|karen|moira|tessa|fiona|veena|lekha|catherine|emma|michelle|clara|natasha|swara)/i;
  var LANG = { 'en-IN': 30, 'en-GB': 20, 'en-US': 10 };

  function pickVoice(){
    if (!synth) return;
    var best = null, top = -1e9;
    synth.getVoices().forEach(function(v){
      if (!/^en/i.test(v.lang)) return;
      var s = (v.localService ? 100 : 0) + (MALE.test(v.name) ? 50 : 0) - (FEMALE.test(v.name) ? 50 : 0) +
              (LANG[v.lang.replace('_', '-')] || 0);
      if (s > top){ top = s; best = v; }
    });
    voice = best;
  }
  if (synth){
    pickVoice();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice);
  }

  /* ---------- preference ---------- */
  function read(){ try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function enabled(){ return read() === 'on'; }
  function asked(){ var v = read(); return v === 'on' || v === 'off'; }
  function setEnabled(on){
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
    if (!on){ pending = null; stop(); }
  }
  /* true the first time it is called for `name` in this browser tab */
  function firstTime(name){
    try {
      if (sessionStorage.getItem('hdx-' + name)) return false;
      sessionStorage.setItem('hdx-' + name, '1');
    } catch (e) {}
    return true;
  }

  /* ---------- user activation ---------- */
  var pending = null;
  function activated(){ return !navigator.userActivation || navigator.userActivation.hasBeenActive; }
  ['pointerdown', 'keydown', 'touchend'].forEach(function(t){
    window.addEventListener(t, function(){
      if (!pending) return;
      var p = pending; pending = null;
      setTimeout(function(){ speak(p.parts, p.opts); }, 0);
    }, true);
  });

  /* ---------- speaking ---------- */
  function stop(){ if (synth) synth.cancel(); }

  /* Local voices read a whole part in one go. Online voices cut off after
     about 15 seconds, so for them parts are cut into chunks of whole sentences. */
  function chunks(text){
    if (voice && voice.localService) return [String(text)];
    var out = [], buf = '';
    String(text).split(/(?<=[.!?])\s+/).forEach(function(s){
      if (buf && (buf + ' ' + s).length > 220){ out.push(buf); buf = s; }
      else buf = buf ? buf + ' ' + s : s;
    });
    if (buf) out.push(buf);
    return out;
  }

  /* parts: a string or a list of strings.
     opts.force    speak even when the guide is off (explicit Listen buttons)
     opts.queue    if the page has not been clicked yet, play on the first click
     opts.onstart  fires when speech actually begins
     opts.onpart(i) fires as part i starts; opts.onend after the last one */
  var run = 0;
  function speak(parts, opts){
    opts = opts || {};
    if (!synth || (!opts.force && !enabled())) return false;
    if (!activated()){
      if (opts.queue) pending = { parts: parts, opts: opts };
      return false;
    }
    pending = null;
    synth.cancel();
    var id = ++run, queue = [];
    [].concat(parts).forEach(function(text, i){
      chunks(text).forEach(function(s, j){
        if (s.trim()) queue.push({ text: s, part: i, first: j === 0 });
      });
    });
    if (opts.onstart) opts.onstart();
    queue.forEach(function(q, k){
      var u = new SpeechSynthesisUtterance(q.text);
      if (voice){ u.voice = voice; u.lang = voice.lang; } else { u.lang = 'en-IN'; }
      u.rate = 0.98; u.pitch = 0.95;
      if (q.first && opts.onpart) u.onstart = function(){ if (id === run) opts.onpart(q.part); };
      if (k === queue.length - 1) u.onend = function(){ if (id === run && opts.onend) opts.onend(); };
      u.onerror = function(){ if (id === run && opts.onend) opts.onend(); };
      synth.speak(u);
    });
    return true;
  }

  /* ---------- the "would you like a voice guide?" prompt ---------- */
  var CSS = '' +
    '.hdxv-back{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;' +
      'background:rgba(2,4,8,.5);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);animation:hdxvF .35s ease both}' +
    '.hdxv{position:relative;width:min(460px,100%);padding:28px 28px 24px;background:rgba(11,16,26,.9);color:#e6eaf5;' +
      '-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);' +
      'font-family:"Inter S",-apple-system,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;' +
      'clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px));' +
      'animation:hdxvU .6s cubic-bezier(.16,1,.3,1) both}' +
    '.hdxv .eb,.hdxv button{font-family:"Chakra S","Inter S",sans-serif;font-weight:700;font-size:11px;line-height:1;' +
      'letter-spacing:1.2px;text-transform:uppercase}' +
    '.hdxv .eb{display:flex;align-items:center;gap:10px;color:#e8d1cb}' +
    '.hdxv .eq{display:inline-flex;align-items:flex-end;gap:2px;height:11px}' +
    '.hdxv .eq i{width:2px;background:currentColor;animation:hdxvE .9s ease-in-out infinite}' +
    '.hdxv .eq i:nth-child(2){animation-delay:-.3s}.hdxv .eq i:nth-child(3){animation-delay:-.6s}' +
    '.hdxv h2{margin:16px 0 10px;font-size:22px;line-height:1.15;letter-spacing:1.2px;text-transform:uppercase;color:#fff}' +
    '.hdxv p{margin:0 0 22px;color:rgba(224,232,245,.75);font-size:14px;line-height:1.6}' +
    '.hdxv .row{display:flex;flex-wrap:wrap;gap:10px}' +
    '.hdxv button{height:42px;padding:0 22px;border:0;cursor:pointer;transition:opacity .25s,background .25s}' +
    '.hdxv .yes{background:#e8d1cb;color:#15131b;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,0 100%)}' +
    '.hdxv .yes:hover{opacity:.88}' +
    '.hdxv .no{background:transparent;color:#e6eaf5;border:1px solid rgba(255,255,255,.2)}' +
    '.hdxv .no:hover{background:rgba(255,255,255,.06)}' +
    '.hdxv button:focus-visible{outline:1.5px solid #e8d1cb;outline-offset:3px}' +
    '.hdxv small{display:block;margin-top:16px;color:rgba(232,238,250,.42);font-size:12px}' +
    '@keyframes hdxvF{from{opacity:0}}@keyframes hdxvU{from{opacity:0;transform:translateY(14px)}}' +
    '@keyframes hdxvE{0%,100%{height:3px}50%{height:11px}}' +
    '@media (prefers-reduced-motion:reduce){.hdxv-back,.hdxv,.hdxv .eq i{animation:none}}';

  function ask(onAnswer){
    if (!synth || document.querySelector('.hdxv-back')) return;
    if (!document.getElementById('hdxv-css')){
      var st = document.createElement('style'); st.id = 'hdxv-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    var back = document.createElement('div'); back.className = 'hdxv-back';
    var box = document.createElement('div'); box.className = 'hdxv';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'hdxv-t');
    box.innerHTML =
      '<div class="eb"><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>Voice guide</div>' +
      '<h2 id="hdxv-t">Would you like a voice guide?</h2>' +
      '<p>I can greet you, explain each model as you explore, walk you through how it works and read your results out loud.</p>' +
      '<div class="row"><button class="yes" type="button">Yes, turn on voice</button><button class="no" type="button">No thanks</button></div>' +
      '<small>You can switch it on or off any time with the Audio button.</small>';
    back.appendChild(box);
    document.body.appendChild(back);
    var prev = document.activeElement;
    function done(yes){
      setEnabled(yes);
      back.remove();
      document.removeEventListener('keydown', onKey, true);
      if (prev && prev.focus) try { prev.focus(); } catch (e) {}
      if (onAnswer) onAnswer(yes);
    }
    function onKey(e){
      if (e.key === 'Escape'){ e.preventDefault(); done(false); }
      if (e.key === 'Tab'){   /* keep focus inside the dialog */
        var b = box.querySelectorAll('button'), first = b[0], last = b[b.length - 1];
        if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
      }
    }
    box.querySelector('.yes').addEventListener('click', function(){ done(true); });
    box.querySelector('.no').addEventListener('click', function(){ done(false); });
    document.addEventListener('keydown', onKey, true);
    box.querySelector('.yes').focus();
  }

  function greeting(){
    var h = new Date().getHours();
    return (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
  }

  window.HDXVoice = {
    supported: !!synth,
    enabled: enabled,
    asked: asked,
    setEnabled: setEnabled,
    firstTime: firstTime,
    ask: ask,
    greeting: greeting,
    speak: speak,
    stop: stop,
    speaking: function(){ return !!synth && (synth.speaking || synth.pending); },
    voiceName: function(){ return voice ? voice.name : ''; }
  };
})();
