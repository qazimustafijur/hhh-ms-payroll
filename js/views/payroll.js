/**
 * js/views/payroll.js
 * Salary Sheet, Payroll/Check/Cash split editing, Loan deductions, and Maker → Checker → Approver actions.
 * Permission rule:
 * - Maker: ALWAYS view-only on individual employee totals/splits.
 * - Checker: Can edit totals/splits UNTIL cycle is APPROVED_LOCKED.
 * - Approver & Admin: Can edit totals/splits anytime (including AFTER approval).
 */
window.Views = window.Views || {};
window.Views.payroll = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const cyc = st.activeCycle;
  if (!cyc) {
    container.innerHTML = `<div class="card"><p class="muted">Select or create a pay cycle from <strong>Dashboard &amp; Cycles</strong> first.</p></div>`;
    return;
  }

  cyc.payrollOverrides = cyc.payrollOverrides || {};
  const emps = st.employees.filter(e => e.company === cyc.company && e.status === 'Active');
  const lines = emps.map(e => window.RulesEngine.computePayrollLine(e, cyc.timecards, st.rules, st.loans, cyc.payrollOverrides[e.empId]));

  const totals = lines.reduce((a, l) => ({
    gross: a.gross + l.gross,
    adj: a.adj + l.manualAdj - l.loanDeduct,
    payable: a.payable + l.payable,
    payroll: a.payroll + l.payroll,
    check: a.check + l.check,
    cash: a.cash + l.cash
  }), { gross: 0, adj: 0, payable: 0, payroll: 0, check: 0, cash: 0 });
  cyc.totals = totals;

  const isApproved = cyc.status === 'APPROVED_LOCKED';
  const canEditTotals = window.Auth.canEditCycle(cyc);
  const canSubmit = window.Auth.hasRole('MAKER') && cyc.status === 'DRAFT';
  const canCheck = window.Auth.hasRole('CHECKER') && (cyc.status === 'DRAFT' || cyc.status === 'SUBMITTED');
  const canApprove = window.Auth.hasRole('APPROVER') && (cyc.status === 'CHECKED' || cyc.status === 'SUBMITTED' || cyc.status === 'DRAFT');
  const canReturn = window.Auth.hasRole('CHECKER') && cyc.status !== 'DRAFT';

  const editBadge = !canEditTotals
    ? (isApproved
        ? 'Approved & Locked (Approver/Admin only)'
        : 'Submitted to Checker (Maker is view-only)')
    : '';

  container.innerHTML = `
    <div class="kpi-grid mb-sm">
      <div class="kpi-card"><div class="kpi-label">Gross Salary</div><div class="kpi-value">${f.money(totals.gross)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Adj / Loans</div><div class="kpi-value">${f.money(totals.adj)}</div></div>
      <div class="kpi-card green"><div class="kpi-label">Net Payable</div><div class="kpi-value">${f.money(totals.payable)}</div></div>
      <div class="kpi-card sky"><div class="kpi-label">Payroll / Check / Cash</div><div class="kpi-value" style="font-size:15px;">${f.money(totals.payroll)} / ${f.money(totals.check)} / ${f.money(totals.cash)}</div></div>
    </div>

    <div class="card mb-sm">
      <div class="row between wrap gap-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Payroll &amp; Payment Splits — ${f.esc(cyc.cycleId)}</h3>
          <div class="tiny muted">Workflow: Maker → Checker (edit until approved) → Approver (edit anytime) · Status: ${window.Views._statusPill(cyc.status)}</div>
        </div>
        <div class="row gap-xs wrap">
          ${!canEditTotals ? `<span class="pill pill-amber">${f.esc(editBadge)}</span>` : `<button id="savePayrollBtn" class="btn btn-soft btn-sm">Save Splits</button>`}
          ${canReturn ? `<button id="returnBtn" class="btn btn-danger btn-sm">Return to Draft</button>` : ''}
          ${canSubmit ? `<button id="submitCycleBtn" class="btn btn-primary btn-sm">Submit to Checker</button>` : ''}
          ${canCheck ? `<button id="markCheckedBtn" class="btn btn-sky btn-sm">Mark Checked</button>` : ''}
          ${canApprove ? `<button id="approveCycleBtn" class="btn btn-primary btn-sm">Approve &amp; Lock</button>` : ''}
          <button id="exportSalaryCsvBtn" class="btn btn-soft btn-sm">Export QBO CSV</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Employee</th><th>Type</th><th class="num">Hours / Days</th><th class="num">Rate</th>
              <th class="num">Gross</th><th class="num">Adjustment</th><th class="num">Loan Ded.</th>
              <th class="num">Payable</th><th class="num">Payroll</th><th class="num">Check</th><th class="num">Cash</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map(l => `
              <tr>
                <td><strong>${f.esc(l.emp.fullName)}</strong><div class="tiny muted">${f.esc(l.emp.shiftType)} · ${f.esc(l.emp.paymentMethod)}</div></td>
                <td>${f.esc(l.emp.designation)}</td>
                <td class="num">${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d</td>
                <td class="num">${f.money(l.emp.rate)}</td>
                <td class="num">${f.money(l.gross)}</td>
                <td class="num"><input type="number" step="0.01" class="input input-sm" style="width:82px;text-align:right;" data-po="${f.esc(l.emp.empId)}" data-f="adjustment" value="${l.manualAdj}" ${!canEditTotals ? 'disabled' : ''} /></td>
                <td class="num"><input type="number" step="0.01" class="input input-sm" style="width:74px;text-align:right;" data-po="${f.esc(l.emp.empId)}" data-f="loanDeduct" value="${l.loanDeduct}" ${!canEditTotals ? 'disabled' : ''} /></td>
                <td class="num"><strong>${f.money(l.payable)}</strong></td>
                <td class="num"><input type="number" step="0.01" class="input input-sm" style="width:82px;text-align:right;" data-po="${f.esc(l.emp.empId)}" data-f="payroll" value="${l.payroll}" ${!canEditTotals ? 'disabled' : ''} /></td>
                <td class="num"><input type="number" step="0.01" class="input input-sm" style="width:82px;text-align:right;" data-po="${f.esc(l.emp.empId)}" data-f="check" value="${l.check}" ${!canEditTotals ? 'disabled' : ''} /></td>
                <td class="num"><strong>${f.money(l.cash)}</strong></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  if (canEditTotals) {
    document.querySelectorAll('[data-po]').forEach(el => {
      el.addEventListener('change', () => {
        const id = el.dataset.po;
        cyc.payrollOverrides[id] = cyc.payrollOverrides[id] || {};
        cyc.payrollOverrides[id][el.dataset.f] = Number(el.value || 0);
        window.Views.payroll(container);
      });
    });
  }

  document.getElementById('savePayrollBtn')?.addEventListener('click', () => window.App.saveActiveCycle());

  const doTransition = async (status) => {
    const note = prompt(`Optional note for changing status to ${status}:`) || '';
    try {
      if (canEditTotals) await window.App.saveActiveCycle(true);
      await window.API.call('transitionCycleStatus', { cycleId: cyc.cycleId, status, note });
      await window.App.refreshBootstrap();
      await window.App.openCycle(cyc.cycleId, 'payroll');
      f.toast('Cycle status updated: ' + status);
    } catch (e) { f.toast(e.message, true); }
  };

  document.getElementById('submitCycleBtn')?.addEventListener('click', () => doTransition('SUBMITTED'));
  document.getElementById('markCheckedBtn')?.addEventListener('click', () => doTransition('CHECKED'));
  document.getElementById('approveCycleBtn')?.addEventListener('click', () => doTransition('APPROVED_LOCKED'));
  document.getElementById('returnBtn')?.addEventListener('click', () => doTransition('DRAFT'));

  document.getElementById('exportSalaryCsvBtn')?.addEventListener('click', () => {
    window.PdfExport.downloadCSV(
      `${cyc.cycleId}_Payroll_QBO_Summary.csv`,
      ['EmpID', 'Employee', 'Company', 'Shift', 'Designation', 'Gross', 'Adjustment', 'LoanDeduct', 'Payable', 'Payroll', 'Check', 'Cash'],
      lines.map(l => [l.emp.empId, l.emp.fullName, l.emp.company, l.emp.shiftType, l.emp.designation, l.gross, l.manualAdj, l.loanDeduct, l.payable, l.payroll, l.check, l.cash])
    );
  });
};
