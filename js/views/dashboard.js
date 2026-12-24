/**
 * js/views/dashboard.js
 * Dashboard, yearly cycle list with clickable sorting, create new cycle, and restore past cycle tab.
 */
window.Views = window.Views || {};
window.Views.dashboard = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const rawCycles = st.cycles.filter(c => st.companyFilter === 'ALL' || c.Company === st.companyFilter);
  const cycles = S.apply(rawCycles, 'dashboard', {
    cycleId: c => c.CycleID,
    company: c => c.Company,
    periodType: c => c.PeriodType || 'biweekly',
    dates: c => c.StartDate || '',
    payDate: c => c.PayDate || '',
    status: c => c.Status || '',
    payable: c => Number(c.TotalPayable || 0),
    payroll: c => Number(c.TotalPayroll || 0),
    check: c => Number(c.TotalCheck || 0),
    cash: c => Number(c.TotalCash || 0)
  });

  const pendingCount = st.pendingChanges.filter(p => p.status === 'PENDING').length;
  const totalPayable = rawCycles.reduce((a, c) => a + Number(c.TotalPayable || 0), 0);
  const canCreate = window.Auth.hasRole('MAKER');

  container.innerHTML = `
    <div class="kpi-grid mb-sm">
      <div class="kpi-card green">
        <div class="kpi-label">Active Employees</div>
        <div class="kpi-value">${st.employees.filter(e => e.status === 'Active' && (st.companyFilter === 'ALL' || e.company === st.companyFilter)).length}</div>
      </div>
      <div class="kpi-card sky">
        <div class="kpi-label">Cycles (${f.esc(st.year)})</div>
        <div class="kpi-value">${rawCycles.length}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pending Approvals</div>
        <div class="kpi-value">${pendingCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Recorded Payable</div>
        <div class="kpi-value">${f.money(totalPayable)}</div>
      </div>
    </div>

    <div class="card">
      <div class="row between wrap gap-sm mb-sm">
        <h3 class="card-title" style="margin:0;">Pay Cycles — ${f.esc(st.year)} (One Tab Per Cycle)</h3>
        ${canCreate ? `<button id="newCycleBtn" class="btn btn-primary btn-sm">+ New Pay Cycle</button>` : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${S.th('Cycle ID', 'dashboard', 'cycleId')}
              ${S.th('Company', 'dashboard', 'company')}
              ${S.th('Type', 'dashboard', 'periodType')}
              ${S.th('Dates', 'dashboard', 'dates')}
              ${S.th('Pay Date', 'dashboard', 'payDate')}
              ${S.th('Status', 'dashboard', 'status')}
              ${S.th('Payable', 'dashboard', 'payable', 'num')}
              ${S.th('Payroll', 'dashboard', 'payroll', 'num')}
              ${S.th('Check', 'dashboard', 'check', 'num')}
              ${S.th('Cash', 'dashboard', 'cash', 'num')}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${cycles.length === 0 ? `<tr><td colspan="11" class="muted">No cycles found for this filter.</td></tr>` :
              cycles.map(c => `
                <tr>
                  <td><strong>${f.esc(c.CycleID)}</strong></td>
                  <td><span class="pill ${c.Company === 'MS' ? 'pill-sky' : 'pill-green'}">${f.esc(c.Company)}</span></td>
                  <td>${f.esc(c.PeriodType || 'biweekly')}</td>
                  <td>${f.esc(c.StartDate)} → ${f.esc(c.EndDate)}</td>
                  <td>${f.esc(c.PayDate || '-')}</td>
                  <td>${window.Views._statusPill(c.Status)}</td>
                  <td class="num">${f.money(c.TotalPayable)}</td>
                  <td class="num">${f.money(c.TotalPayroll)}</td>
                  <td class="num">${f.money(c.TotalCheck)}</td>
                  <td class="num">${f.money(c.TotalCash)}</td>
                  <td><button class="btn btn-sm btn-soft" data-open-cycle="${f.esc(c.CycleID)}">${c.Status === 'APPROVED_LOCKED' ? 'View / Restore' : 'Open'}</button></td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  S.bind(container, 'dashboard', () => window.Views.dashboard(container));

  document.querySelectorAll('[data-open-cycle]').forEach(btn => {
    btn.addEventListener('click', () => window.App.openCycle(btn.dataset.openCycle));
  });

  const newBtn = document.getElementById('newCycleBtn');
  if (newBtn) newBtn.addEventListener('click', () => {
    window.App.openModal('Create New Pay Cycle', `
      <div class="form-grid">
        <div class="field"><label>Company</label>
          <select id="ncCompany" class="input"><option value="HHH">HHH Distribution LLC</option><option value="MS">MS Produce Corp</option></select>
        </div>
        <div class="field"><label>Report / Cycle Type</label>
          <select id="ncType" class="input"><option value="biweekly">Biweekly (14 days)</option><option value="weekly">Weekly (7 days)</option></select>
        </div>
        <div class="field"><label>Start Date</label><input id="ncStart" type="date" class="input" value="${st.year}-12-21" /></div>
        <div class="field"><label>End Date</label><input id="ncEnd" type="date" class="input" value="${st.year}-12-31" /></div>
        <div class="field"><label>Pay Date</label><input id="ncPay" type="date" class="input" value="${st.year}-12-31" /></div>
      </div>
      <p class="tiny muted mt-sm">Creates a new isolated tab inside the private <strong>${f.esc(st.year)}</strong> Google Sheet cloned from your active employees &amp; rules.</p>
    `, [
      { label: 'Cancel', cls: 'btn-soft', onClick: () => window.App.closeModal() },
      { label: 'Create Cycle', cls: 'btn-primary', onClick: async () => {
        try {
          const payload = {
            company: document.getElementById('ncCompany').value,
            periodType: document.getElementById('ncType').value,
            startDate: document.getElementById('ncStart').value,
            endDate: document.getElementById('ncEnd').value,
            payDate: document.getElementById('ncPay').value
          };
          const res = await window.API.call('createCycle', payload);
          window.App.closeModal();
          await window.App.refreshBootstrap();
          await window.App.openCycle(res.cycleId);
          f.toast('Cycle created: ' + res.cycleId);
        } catch (e) { f.toast(e.message, true); }
      }}
    ]);
  });
};

window.Views._statusPill = function (s) {
  const m = {
    DRAFT: 'pill-amber',
    CHECKED: 'pill-sky',
    APPROVED_LOCKED: 'pill-green',
    PENDING: 'pill-amber',
    APPROVED: 'pill-green',
    REJECTED: 'pill-red'
  };
  return `<span class="pill ${m[s] || 'pill-sky'}">${window.Fmt.esc(String(s || '').replace(/_/g, ' '))}</span>`;
};
