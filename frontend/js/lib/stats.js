// Words and scales for the admin's activity screen.

const SPAN = { '7d': 'in the last 7 days', '30d': 'in the last 30 days', all: 'so far' };
const count = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// "42 scans in the last 7 days, 3 pictures turned away"
export function headline({ totals: { scans, wrong_images: wrong } }, range) {
  const said = `${scans ? count(scans, 'scan', 'scans') : 'No scans'} ${SPAN[range]}`;
  return wrong ? `${said}, ${count(wrong, 'picture', 'pictures')} turned away` : said;
}

// Evenly spaced whole numbers from 0 to at least `max`: a step of 1, 2 or 5 times a power of ten.
export function ticks(max) {
  const top = Math.max(1, Math.ceil(max));
  if (top <= 5) return Array.from({ length: top + 1 }, (_, i) => i);
  const raw = top / 4, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * power).find((s) => s >= raw);
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-12-01" is already the visitor's own day: read it as written, never through a time zone.
export function shortDay(date) {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}
