/* Interface sounds for Hybrid DX, synthesised live with the Web Audio API
   (no audio files). Pages only call these while the Audio setting is on.

   scan(theme)  'scanner', 'mri', 'cinematic', 'ambient' or 'monitor'; returns { stop(ok) } where
            ok=true ends on a chime, ok=false on a low tone, no argument fades out
   preview(theme)  plays 2.5 seconds of a theme
   report() a short rising "processing" figure, then a chime; returns a
            Promise that resolves when the figure is done */
(function(){
  "use strict";
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null;
  var ARP = [440, 523.25, 659.25, 783.99, 880, 783.99, 659.25, 523.25];   /* A minor pentatonic, up and down */

  function ac(){
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /* master bus with a short echo, removed a few seconds after it falls silent */
  function bus(c, level){
    var master = c.createGain(), input = c.createGain(), delay = c.createDelay(), fb = c.createGain(), wet = c.createGain();
    master.gain.value = level;
    delay.delayTime.value = 0.27; fb.gain.value = 0.3; wet.gain.value = 0.35;
    input.connect(master); input.connect(delay);
    delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
    master.connect(c.destination);
    return { master: master, input: input, release: function(ms){ setTimeout(function(){ master.disconnect(); }, ms); } };
  }

  function note(c, dest, freq, t, len, vol, type){
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + len + 0.05);
  }

  function chime(){
    var c = ac(); if (!c) return;
    var b = bus(c, 0.55), t = c.currentTime + 0.03;
    [659.25, 987.77, 1318.51].forEach(function(f, k){ note(c, b.input, f, t + k * 0.09, 1.2, 0.12); });
    b.release(3500);
  }
  function fail(){
    var c = ac(); if (!c) return;
    var b = bus(c, 0.5), t = c.currentTime + 0.03;
    note(c, b.input, 329.63, t, 0.35, 0.1, 'triangle');
    note(c, b.input, 220, t + 0.18, 0.6, 0.1, 'triangle');
    b.release(2500);
  }

  /* a looping tone that lives as long as the theme; returned so it can be stopped */
  function drone(c, dest, freq, type, vol, t0){
    var o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    o.connect(g); g.connect(dest); o.start(t0);
    return o;
  }
  var noiseBuf = null;
  function noise(c){
    if (!noiseBuf){
      noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    return s;
  }

  /* Each theme builds its sound on bus b, schedules ahead from tick(), and
     returns the sources to stop. tick(until) is called every 60 ms. */
  var THEMES = {
    /* Scanner: a filtered-noise sweep that rises and falls with the on-screen
       beam (1.25 s each way), a radar ping at each turn, data chirps and a low hum */
    scanner: function(c, b, t0){
      var src = noise(c), bp = c.createBiquadFilter(), sg = c.createGain();
      bp.type = 'bandpass'; bp.Q.value = 6; bp.frequency.value = 400; sg.gain.value = 0.12;
      src.connect(bp); bp.connect(sg); sg.connect(b.input); src.start(t0);
      var hum = [drone(c, b.input, 55, 'sine', 0.09, t0), drone(c, b.input, 82.41, 'sine', 0.04, t0)];
      var half = 1.25, nextTurn = t0, up = true, nextChirp = t0 + 0.2;
      return {
        sources: [src].concat(hum),
        tick: function(until){
          while (nextTurn < until){
            bp.frequency.setValueAtTime(up ? 380 : 2600, nextTurn);
            bp.frequency.exponentialRampToValueAtTime(up ? 2600 : 380, nextTurn + half);
            note(c, b.input, 1760, nextTurn, 0.5, 0.06);           /* ping */
            note(c, b.input, 880, nextTurn, 0.7, 0.025);
            nextTurn += half; up = !up;
          }
          while (nextChirp < until){
            if (Math.random() < 0.45) note(c, b.input, 2000 + Math.random() * 1600, nextChirp, 0.04, 0.012, 'square');
            nextChirp += 0.07;
          }
        }
      };
    },

    /* Ambient: detuned saws through a slowly sweeping filter, with a soft arpeggio */
    ambient: function(c, b, t0){
      var lp = c.createBiquadFilter(), lfo = c.createOscillator(), depth = c.createGain(), pad = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 750; lp.Q.value = 5;
      lfo.frequency.value = 0.4; depth.gain.value = 450;
      lfo.connect(depth); depth.connect(lp.frequency); lfo.start(t0);
      pad.gain.value = 0.06; lp.connect(pad); pad.connect(b.input);
      var oscs = [110, 110.7, 164.81].map(function(f){ return drone(c, lp, f, 'sawtooth', 1, t0); });
      var next = t0 + 0.1, i = 0;
      return {
        sources: oscs.concat(lfo),
        tick: function(until){
          while (next < until){
            note(c, b.input, ARP[i % ARP.length] * (Math.floor(i / 16) % 2 ? 1.122 : 1), next, 0.16, 0.05, 'triangle');
            next += 0.16; i++;
          }
        }
      };
    },

    /* MRI: the rhythmic knocking of an MRI scanner, softened through a low-pass
       filter, over a low hum. The knock pitch changes every two bars like a new sequence. */
    mri: function(c, b, t0){
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 2; lp.connect(b.input);
      var hum = [drone(c, b.input, 49, 'sine', 0.1, t0), drone(c, b.input, 98, 'sine', 0.025, t0)];
      var PITCH = [523.25, 440, 587.33, 392], PATTERN = [1, 0, 1, 1, 0, 1, 1, 1];   /* eighth-note grid */
      var next = t0 + 0.1, i = 0;
      return {
        sources: hum,
        tick: function(until){
          while (next < until){
            if (PATTERN[i % 8]) note(c, lp, PITCH[Math.floor(i / 16) % PITCH.length], next, 0.07, 0.05, 'square');
            if (i % 8 === 0) note(c, b.input, 65.41, next, 0.4, 0.12);          /* soft downbeat thump */
            next += 0.15; i++;
          }
        }
      };
    },

    /* Cinematic: Am - F - C - G pads that swell in, with a quiet pulse on the root */
    cinematic: function(c, b, t0){
      var CHORDS = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(b.input);
      var bar = 1.6, nextBar = t0 + 0.05, nextPulse = t0 + 0.05, k = 0, p = 0;
      function pad(freq, t){
        var o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
        o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq * 2.003;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.045, t + 0.5);
        g.gain.exponentialRampToValueAtTime(0.0001, t + bar + 0.6);
        o.connect(g); o2.connect(g); g.connect(lp);
        o.start(t); o2.start(t); o.stop(t + bar + 0.7); o2.stop(t + bar + 0.7);
      }
      return {
        sources: [],
        tick: function(until){
          while (nextBar < until){
            CHORDS[k % CHORDS.length].forEach(function(f){ pad(f, nextBar); });
            nextBar += bar; k++;
          }
          while (nextPulse < until){
            var root = CHORDS[Math.floor(p / 8) % CHORDS.length][0];
            note(c, b.input, root / 2, nextPulse, 0.18, p % 2 ? 0.03 : 0.06, 'triangle');
            nextPulse += 0.2; p++;
          }
        }
      };
    },

    /* Monitor: a patient-monitor beep at 80 bpm over a quiet two-note pad */
    monitor: function(c, b, t0){
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.connect(b.input);
      var pad = [drone(c, lp, 130.81, 'triangle', 0.05, t0), drone(c, lp, 196, 'triangle', 0.035, t0)];
      var next = t0 + 0.1;
      return {
        sources: pad,
        tick: function(until){
          while (next < until){
            note(c, b.input, 1000, next, 0.11, 0.07);
            note(c, b.input, 2000, next, 0.06, 0.012);
            next += 0.75;
          }
        }
      };
    }
  };

  function scan(theme){
    var c = ac();
    if (!c) return { stop: function(){} };
    var b = bus(c, 0), t0 = c.currentTime;
    b.master.gain.linearRampToValueAtTime(0.5, t0 + 0.4);
    var th = (THEMES[theme] || THEMES.scanner)(c, b, t0);
    th.tick(t0 + 0.25);
    var timer = setInterval(function(){ th.tick(c.currentTime + 0.25); }, 60);

    var done = false;
    return {
      stop: function(ok){
        if (done) return; done = true;
        clearInterval(timer);
        var t = c.currentTime;
        b.master.gain.cancelScheduledValues(t);
        b.master.gain.setValueAtTime(b.master.gain.value, t);
        b.master.gain.linearRampToValueAtTime(0, t + 0.35);
        th.sources.forEach(function(s){ try { s.stop(t + 0.4); } catch (e) {} });
        b.release(2000);
        if (ok === true) chime(); else if (ok === false) fail();
      }
    };
  }

  /* a 2.5 second sample of a theme, for the picker */
  var previewing = null;
  function preview(theme){
    if (previewing) previewing.stop();
    var p = previewing = scan(theme);
    setTimeout(function(){ p.stop(); if (previewing === p) previewing = null; }, 2500);
  }

  function report(){
    var c = ac();
    if (!c) return new Promise(function(r){ setTimeout(r, 600); });
    var b = bus(c, 0.5), t = c.currentTime + 0.03;
    [523.25, 587.33, 659.25, 783.99, 880, 1046.5].forEach(function(f, k){ note(c, b.input, f, t + k * 0.11, 0.12, 0.05, 'triangle'); });
    b.release(3000);
    return new Promise(function(r){ setTimeout(function(){ chime(); r(); }, 760); });
  }

  window.HDXSound = { supported: !!AC, scan: scan, preview: preview, report: report, chime: chime, fail: fail,
                      themes: ['scanner', 'mri', 'cinematic', 'ambient', 'monitor'] };
})();
