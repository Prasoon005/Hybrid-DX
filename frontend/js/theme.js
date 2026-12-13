// Runs before the first paint, so a dark page never flashes white.
// The visitor's own choice wins; otherwise the page follows the device.
(() => {
  const KEY = 'hdx-theme', root = document.documentElement, device = matchMedia('(prefers-color-scheme: dark)');
  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let choice = read();
  const now = () => (choice === 'dark' || choice === 'light' ? choice : device.matches ? 'dark' : 'light');
  function apply() {
    root.dataset.theme = now();
    document.querySelector('meta[name=theme-color]').content = now() === 'dark' ? '#17221d' : '#f4f1e9';
    document.dispatchEvent(new Event('themechange'));
  }
  window.hdxTheme = {
    get: now,
    set(v) { choice = v; try { localStorage.setItem(KEY, v); } catch { /* private mode: lasts until reload */ } apply(); }
  };
  device.addEventListener('change', apply);
  apply();
})();
