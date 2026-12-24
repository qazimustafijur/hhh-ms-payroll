/**
 * js/state.js
 * Shared reactive state container & formatting helpers.
 */
window.AppState = {
  user: null,
  idToken: null,
  year: window.APP_CONFIG.DEFAULT_YEAR,
  years: [window.APP_CONFIG.DEFAULT_YEAR],
  companyFilter: 'ALL',
  activeView: 'dashboard',
  rules: {},
  employees: [],
  cycles: [],
  activeCycle: null,
  pendingImportPreview: null, // Holds parsed daily attendance CSV rows before submitting for approval
  pendingChanges: [],
  loans: [],
  leaveLedger: [],
  users: [],
  auditLog: [],
  reportShowCalc: true,
  isDemoMode: !window.APP_CONFIG.API_URL
};

window.Fmt = {
  money(val) {
    const n = Number(val || 0);
    return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },
  minToHHMM(min, signed = false) {
    const m = Math.round(Number(min || 0));
    const sign = signed ? (m < 0 ? '-' : (m > 0 ? '+' : '')) : (m < 0 ? '-' : '');
    const abs = Math.abs(m);
    const h = Math.floor(abs / 60);
    const r = abs % 60;
    return `${sign}${String(h).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  },
  dateWithDay(iso) {
    if (!iso) return '';
    const m = String(iso).match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(iso);
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
    return `${m[2]}-${m[3]}-${m[1]} (${day})`;
  },
  esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  },
  toast(msg, isError = false) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast' + (isError ? ' error' : '');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }
};
