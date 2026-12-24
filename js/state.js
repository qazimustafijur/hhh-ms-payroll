/**
 * js/state.js
 * Shared reactive state container, formatting helpers (incl. rounded HH:MM time),
 * and reusable clickable column-sorting utility.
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
  pendingImportPreview: null,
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
  roundTimeHHMM(str) {
    if (!str) return '';
    const s = String(str).trim().toUpperCase();
    const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/);
    let h, m, sec = 0;
    if (ampm) {
      h = parseInt(ampm[1], 10);
      m = parseInt(ampm[2], 10);
      sec = ampm[3] ? parseInt(ampm[3], 10) : 0;
      if (ampm[4] === 'PM' && h < 12) h += 12;
      if (ampm[4] === 'AM' && h === 12) h = 0;
    } else {
      const hm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
      if (!hm) return String(str).trim();
      h = parseInt(hm[1], 10);
      m = parseInt(hm[2], 10);
      sec = hm[3] ? parseInt(hm[3], 10) : 0;
    }
    let total = h * 60 + m + (sec >= 30 ? 1 : 0);
    total = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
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

window.TableSort = {
  state: {},
  toggle(tableKey, colKey) {
    const cur = this.state[tableKey];
    if (cur && cur.col === colKey) {
      this.state[tableKey] = { col: colKey, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
    } else {
      this.state[tableKey] = { col: colKey, dir: 'asc' };
    }
  },
  apply(rows, tableKey, getters) {
    const cur = this.state[tableKey];
    if (!cur || !getters || !getters[cur.col]) return rows;
    const get = getters[cur.col];
    const dir = cur.dir === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  },
  th(label, tableKey, colKey, cls = '') {
    const cur = this.state[tableKey];
    const active = cur && cur.col === colKey;
    const ind = active ? (cur.dir === 'asc' ? '&#9650;' : '&#9660;') : '&#8645;';
    return `<th class="sortable ${active ? 'sort-active' : ''} ${cls}" data-sort-tbl="${tableKey}" data-sort-col="${colKey}">${label}<span class="sort-ind">${ind}</span></th>`;
  },
  bind(container, tableKey, rerender) {
    container.querySelectorAll(`th[data-sort-tbl="${tableKey}"]`).forEach(th => {
      th.addEventListener('click', () => {
        this.toggle(tableKey, th.dataset.sortCol);
        rerender();
      });
    });
  }
};

window.CycleUndo = {
  stacks: {},
  max: 25,
  push(cyc) {
    if (!cyc || !cyc.cycleId) return;
    const k = cyc.cycleId;
    this.stacks[k] = this.stacks[k] || [];
    const snap = {
      timecards: JSON.parse(JSON.stringify(cyc.timecards || [])),
      payrollOverrides: JSON.parse(JSON.stringify(cyc.payrollOverrides || {}))
    };
    this.stacks[k].push(snap);
    if (this.stacks[k].length > this.max) this.stacks[k].shift();
  },
  pop(cyc) {
    if (!cyc || !cyc.cycleId) return false;
    const stack = this.stacks[cyc.cycleId];
    if (!stack || !stack.length) return false;
    const snap = stack.pop();
    cyc.timecards = snap.timecards;
    cyc.payrollOverrides = snap.payrollOverrides;
    return true;
  },
  count(cyc) {
    if (!cyc || !cyc.cycleId) return 0;
    return (this.stacks[cyc.cycleId] || []).length;
  }
};
