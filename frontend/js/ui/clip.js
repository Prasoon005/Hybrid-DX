// A silent looping video that costs nothing until it is needed: only the poster
// loads first, and the file is fetched when the clip is about to play.
// mode 'auto' plays while on screen; mode 'manual' plays when its owner asks.
import { h } from './dom.js';
import { reduced } from './motion.js';

const KEY = 'hdx-motion';
const NIGHT = /^(hero-avatar|chest-scan|backgrounds\/(dna|anatomy|cells))$/;   // clips that also exist as a dark film
const saveData = () => !!(navigator.connection && navigator.connection.saveData);
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let choice = stored();                        // 'on', 'off' or null (follow the device)

export const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
export const motionOn = () => (choice ? choice === 'on' : !reduced() && !saveData());

// One switch for every moving background on the site (it sits in the footer).
export function setMotion(on) {
  choice = on ? 'on' : 'off';
  try { localStorage.setItem(KEY, choice); } catch { /* private mode: lasts until reload */ }
  document.querySelectorAll('.clip').forEach((c) => c.sync());
}

document.addEventListener('themechange', () => document.querySelectorAll('.clip').forEach((c) => c.retheme()));

// still = never load the video, only the poster (backgrounds on phones)
export function clip(name, { mode = 'auto', priority = false, still = false, className = '' } = {}) {
  const source = () => `assets/videos/${name}${document.documentElement.dataset.theme === 'dark' && NIGHT.test(name) ? '-dark' : ''}`;
  let base = source();
  const poster = h('img', { class: 'clip-poster', src: `${base}.webp`, alt: '', width: 1280, height: 720,
    loading: priority ? 'eager' : 'lazy', fetchpriority: priority ? 'high' : null, decoding: 'async' });
  const el = h('div', { class: `clip ${className}` }, poster);
  let video = null, wanted = false;

  function load() {
    video = h('video', { class: 'clip-video', loop: true, playsinline: true, muted: true, preload: 'auto',
      tabindex: '-1', 'aria-hidden': 'true', disablepictureinpicture: true });
    video.muted = true;                       // the attribute alone does not mute elements made by script
    video.addEventListener('playing', () => el.classList.add('is-playing'));
    video.addEventListener('error', () => video.remove());   // keep the poster
    video.src = `${base}.mp4`;
    poster.after(video);
  }
  el.sync = () => {
    if (wanted && motionOn() && !still) {
      if (!video) load();
      video.play().catch(() => { /* autoplay refused: poster stays */ });
    } else if (video) video.pause();
  };
  el.retheme = () => {
    if (source() === base) return;
    base = source();
    poster.src = `${base}.webp`;
    el.classList.remove('is-playing');
    if (video) { video.remove(); video.removeAttribute('src'); video = null; }
    el.sync();
  };
  el.play = () => { wanted = true; el.sync(); };
  el.pause = () => { wanted = false; el.sync(); };
  if (mode === 'auto' && !still) {
    new IntersectionObserver(([e]) => (e.isIntersecting ? el.play() : el.pause()), { threshold: 0.1 }).observe(el);
  }
  return el;
}
