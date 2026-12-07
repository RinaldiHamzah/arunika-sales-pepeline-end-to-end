/** Titik masuk aplikasi. Siapkan kontrol sebelum meminta data agar kegagalan tidak menonaktifkan navigasi. */
import { bindEvents, loadDashboard } from './interactions.js';

const copyrightYear = document.querySelector('[data-current-year]');
if (copyrightYear) {
  copyrightYear.textContent = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());
}

bindEvents();
loadDashboard();
