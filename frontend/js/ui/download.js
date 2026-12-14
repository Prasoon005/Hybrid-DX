// "Download PDF" button. The file needs the sign-in token, so it is fetched
// first and then handed to the browser to save.
import { api } from '../api.js';
import { h, toast } from './dom.js';
import { icon } from './icon.js';

export function pdfButton(path, filename) {
  const word = h('span', { 'aria-live': 'polite' }, 'Download PDF');
  const btn = h('button', { class: 'btn btn-quiet btn-sm', type: 'button', onclick: async () => {
    if (btn.getAttribute('aria-disabled') === 'true') return;
    btn.setAttribute('aria-disabled', 'true'); word.textContent = 'Preparing…';
    try {
      const url = URL.createObjectURL(await (await api(path, { raw: true })).blob());
      const a = h('a', { href: url, download: filename });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      word.textContent = 'Download PDF';
    } catch (e) {
      word.textContent = 'Try again';
      toast(e.status === 401 ? 'Your sign-in has expired. Sign in again to download the PDF.' : 'The PDF could not be made. Check your connection and try again.');
    } finally { btn.removeAttribute('aria-disabled'); }
  } }, icon('download', 16), word);
  return btn;
}
export const scanPdf = (id) => id ? pdfButton(`/api/scans/${id}/pdf`, `hybrid-dx-scan-${id}.pdf`) : null;
export const reportPdf = (id) => pdfButton(`/api/reports/${id}/pdf`, `hybrid-dx-report-${id}.pdf`);
