/**
 * js/app.js
 * Application router, modal helper, sidebar collapse toggle, and bootstrapper.
 */
window.App = {
  VIEW_TITLES: {
    dashboard: 'Dashboard & Cycles',
    employees: 'Employees Directory',
    timesheet: 'Timesheet Editor',
    payroll: 'Payroll & Payment Splits',
    reports: 'Timecard Reports',
    leaveReports: 'Leave Reports (Summary & Individual)',
    approvals: 'Approvals & Audit Log',
    rules: 'Rules & Database Setup'
  },

  init() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => this.go(btn.dataset.view));
    });
    document.getElementById('companyFilter').addEventListener('change', e => {
      window.AppState.companyFilter = e.target.value;
      this.render();
    });
    document.getElementById('yearSelector').addEventListener('change', async e => {
      window.AppState.year = e.target.value;
      window.AppState.activeCycle = null;
      window.AppState.pendingImportPreview = null;
      await this.refreshBootstrap();
    });
    document.getElementById('signOutBtn').addEventListener('click', () => window.Auth.signOut());
    document.getElementById('saveCycleBtn').addEventListener('click', () => this.saveActiveCycle());
    document.getElementById('modalCloseBtn').addEventListener('click', () => this.closeModal());

    const shell = document.getElementById('appShell');
    const toggleBtn = document.getElementById('sidebarToggleBtn');
    if (localStorage.getItem('pgo_sidebar_collapsed') === '1') {
      shell.classList.add('sidebar-collapsed');
    }
    toggleBtn?.addEventListener('click', () => {
      shell.classList.toggle('sidebar-collapsed');
      localStorage.setItem('pgo_sidebar_collapsed', shell.classList.contains('sidebar-collapsed') ? '1' : '0');
    });

    window.Auth.init();
  },

  async enterApp() {
    await this.refreshBootstrap();
    document.getElementById('authGate').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    document.getElementById('modePill').textContent = window.AppState.isDemoMode ? 'DEMO MODE' : 'LIVE SHEETS API';
    if (window.AppState.cycles.length && !window.AppState.activeCycle) {
      await this.openCycle(window.AppState.cycles[0].CycleID, 'dashboard');
    } else {
      this.render();
    }
  },

  async refreshBootstrap() {
    const data = await window.API.call('getBootstrap');
    const st = window.AppState;
    if (data.user) st.user = data.user;
    st.years = data.years?.length ? data.years : [st.year];
    st.rules = data.rules || {};
    st.cycles = data.cycles || [];
    st.employees = data.employees || [];
    st.pendingChanges = data.pendingChanges || [];
    st.loans = data.loans || [];
    st.leaveLedger = data.leaveLedger || [];
    st.documents = data.documents || [];
    st.users = data.users || [];
    st.auditLog = data.auditLog || [];
    st.reportShowCalc = st.rules.show_exec_calc_default !== false;

    const cf = document.getElementById('companyFilter');
    const scope = String(st.user?.companyScope || 'BOTH').toUpperCase();
    if (st.user?.role !== 'ADMIN' && (scope === 'HHH' || scope === 'MS')) {
      st.companyFilter = scope;
      cf.value = scope;
      cf.disabled = true;
      cf.title = 'Locked to your assigned company (' + scope + ')';
    } else {
      cf.disabled = false;
      cf.title = 'Filter company view';
    }

    const ys = document.getElementById('yearSelector');
    ys.innerHTML = st.years.map(y => `<option value="${y}" ${y === st.year ? 'selected' : ''}>${y}</option>`).join('');
    document.getElementById('userLabel').textContent = `${st.user?.name || ''} (${st.user?.role || ''} · ${scope})`;

    const pendingCount = st.pendingChanges.filter(p => p.status === 'PENDING').length;
    const badge = document.getElementById('pendingBadge');
    badge.textContent = pendingCount;
    badge.classList.toggle('hidden', pendingCount === 0);
    this.render();
  },

  async openCycle(cycleId, targetView = 'timesheet') {
    const data = await window.API.call('loadCycle', { cycleId });
    if (!data) return window.Fmt.toast('Unable to load cycle ' + cycleId, true);
    window.AppState.activeCycle = data;
    window.AppState.pendingImportPreview = null;
    this.go(targetView);
  },

  async saveActiveCycle(silent = false) {
    const cyc = window.AppState.activeCycle;
    if (!cyc) return;
    try {
      const st = window.AppState;
      const emps = (st.employees || []).filter(e => e.company === cyc.company);
      const loans = (st.loans || []).filter(l => l.Company === cyc.company);
      const ovs = cyc.payrollOverrides || {};
      const lines = emps.map(e => window.RulesEngine.computePayrollLine(e, cyc.timecards || [], st.rules, loans, ovs[e.empId] || {}));
      const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
      const totals = lines.reduce((acc, l) => ({
        gross: r2(acc.gross + l.gross),
        adj: r2(acc.adj + (l.manualAdj - l.loanDeduct)),
        payable: r2(acc.payable + l.payable),
        payroll: r2(acc.payroll + l.payroll),
        check: r2(acc.check + l.check),
        cash: r2(acc.cash + l.cash)
      }), { gross: 0, adj: 0, payable: 0, payroll: 0, check: 0, cash: 0 });
      cyc.totals = totals;
      const res = await window.API.call('saveCycle', Object.assign({}, cyc, { totals }));
      if (res && res.status === 'PENDING_APPROVAL') {
        await this.refreshBootstrap();
        if (!silent) {
          window.Fmt.toast(`Edit submitted for Approver approval (${res.requestId}). Not live until approved.`);
        }
      } else {
        // Fast in-memory sync: avoid full 8-tab refreshBootstrap() re-read on direct save
        const idxRow = (st.cycles || []).find(c => c.CycleID === cyc.cycleId);
        if (idxRow) {
          idxRow.TotalGross = totals.gross;
          idxRow.TotalAdj = totals.adj;
          idxRow.TotalPayable = totals.payable;
          idxRow.TotalPayroll = totals.payroll;
          idxRow.TotalCheck = totals.check;
          idxRow.TotalCash = totals.cash;
        }
        cyc.updatedAt = new Date().toISOString();
        if (!silent) {
          this.render();
          window.Fmt.toast('Cycle saved to sheet tab.');
        }
      }
    } catch (e) { window.Fmt.toast(e.message, true); }
  },

  go(view) {
    window.AppState.activeView = view;
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    this.render();
  },

  render() {
    const st = window.AppState;
    document.getElementById('pageTitle').textContent = this.VIEW_TITLES[st.activeView] || 'Payroll';
    const cycBar = document.getElementById('activeCycleBar');
    const saveBtn = document.getElementById('saveCycleBtn');
    if (st.activeCycle) {
      cycBar.textContent = `Active Cycle: ${st.activeCycle.cycleId} (${st.activeCycle.status})`;
      saveBtn.classList.toggle('hidden', !window.Auth.canEditCycle(st.activeCycle));
    } else {
      cycBar.textContent = 'No cycle selected';
      saveBtn.classList.add('hidden');
    }
    const fn = window.Views[st.activeView];
    if (fn) fn(document.getElementById('viewContainer'));
  },

  openModal(title, bodyHtml, buttons = []) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = bodyHtml;
    const foot = document.getElementById('modalFoot');
    foot.innerHTML = '';
    buttons.forEach(b => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.cls || 'btn-soft');
      btn.textContent = b.label;
      btn.addEventListener('click', b.onClick);
      foot.appendChild(btn);
    });
    document.getElementById('modalBackdrop').classList.remove('hidden');
  },

  closeModal() {
    document.getElementById('modalBackdrop').classList.add('hidden');
  }
};

document.addEventListener('DOMContentLoaded', () => window.App.init());
