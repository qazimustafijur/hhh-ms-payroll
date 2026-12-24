/**
 * js/views/payroll.js
 * Salary Sheet with:
 * - Bigger bold employee names (.emp-name)
 * - Clickable sorting on every column
 * - Real Excel (.xlsx) Export via SheetJS (grouped Final Salary Sheet + subtotals + grand totals + PaperlessGo)
 * - PDF Final Salary Sheet, Print Salary Sheet, and QBO CSV Export
 */
window.Views = window.Views || {};
window.Views.payroll = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const cyc = st.activeCycle;
  if (!cyc) {
    container.innerHTML = `<div class="card"><p class="muted">Select or create a pay cycle from <strong>Dashboard &amp; Cycles</strong> first.</p></div>`;
    return;
  }

  cyc.payrollOverrides = cyc.payrollOverrides || {};
  const emps = st.employees.filter(e => e.company === cyc.company && e.status === 'Active');
  const rawLines = emps.map(e => window.RulesEngine.computePayrollLine(e, cyc.timecards, st.rules, st.loans, cyc.payrollOverrides[e.empId]));

  const lines = S.apply(rawLines, 'payroll', {
    employee: l => l.emp.fullName,
    designation: l => l.emp.designation,
    hours: l => Number(l.summary.totalWorkMin || 0),
    rate: l => Number(l.emp.rate || 0),
    gross: l => Number(l.gross || 0),
    adjustment: l => Number(l.manualAdj || 0),
    loanDeduct: l => Number(l.loanDeduct || 0),
    payable: l => Number(l.payable || 0),
    payroll: l => Number(l.payroll || 0),
    check: l => Number(l.check || 0),
    cash: l => Number(l.cash || 0)
  });

  const totals = rawLines.reduce((a, l) => ({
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
          <button id="exportSalaryXlsxBtn" class="btn btn-primary btn-sm">Export Excel (.xlsx)</button>
          <button id="finalSalaryPdfBtn" class="btn btn-sky btn-sm">Final Salary Sheet (PDF)</button>
          <button id="printSalarySheetBtn" class="btn btn-soft btn-sm">Print Salary Sheet</button>
          <button id="exportSalaryCsvBtn" class="btn btn-soft btn-sm">Export QBO CSV</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${S.th('Employee', 'payroll', 'employee')}
              ${S.th('Type', 'payroll', 'designation')}
              ${S.th('Hours / Days', 'payroll', 'hours', 'num')}
              ${S.th('Rate', 'payroll', 'rate', 'num')}
              ${S.th('Gross', 'payroll', 'gross', 'num')}
              ${S.th('Adjustment', 'payroll', 'adjustment', 'num')}
              ${S.th('Loan Ded.', 'payroll', 'loanDeduct', 'num')}
              ${S.th('Payable', 'payroll', 'payable', 'num')}
              ${S.th('Payroll', 'payroll', 'payroll', 'num')}
              ${S.th('Check', 'payroll', 'check', 'num')}
              ${S.th('Cash', 'payroll', 'cash', 'num')}
            </tr>
          </thead>
          <tbody>
            ${lines.map(l => `
              <tr>
                <td><span class="emp-name">${f.esc(l.emp.fullName)}</span><div class="tiny muted">${f.esc(l.emp.shiftType)} · ${f.esc(l.emp.paymentMethod)}</div></td>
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

  S.bind(container, 'payroll', () => window.Views.payroll(container));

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

  const buildFinalSalaryGroups = () => {
    const isExec = l => /executive|management/i.test(String(l.emp.designation || ''));
    const isFixed = l => !isExec(l) && ['CycleFixed', 'Fixed', 'Monthly'].includes(String(l.emp.payType || ''));
    const groups = [
      { title: '1. Management & Executives', rows: rawLines.filter(isExec) },
      { title: '2. Fixed Salary Workers', rows: rawLines.filter(isFixed) },
      { title: '3. Hourly Workers', rows: rawLines.filter(l => !isExec(l) && !isFixed(l)) }
    ].filter(g => g.rows.length > 0);
    return groups.map(g => ({
      title: g.title,
      rows: g.rows,
      sub: g.rows.reduce((a, l) => ({
        gross: a.gross + l.gross, adj: a.adj + l.manualAdj, loan: a.loan + l.loanDeduct,
        payable: a.payable + l.payable, payroll: a.payroll + l.payroll, check: a.check + l.check, cash: a.cash + l.cash
      }), { gross: 0, adj: 0, loan: 0, payable: 0, payroll: 0, check: 0, cash: 0 })
    }));
  };

  document.getElementById('exportSalaryXlsxBtn')?.addEventListener('click', () => {
    const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
    const groups = buildFinalSalaryGroups();
    const grandAdj = rawLines.reduce((s, l) => s + l.manualAdj, 0);
    const grandLoan = rawLines.reduce((s, l) => s + l.loanDeduct, 0);
    const round2 = v => Math.round(Number(v || 0) * 100) / 100;

    const aoa = [
      [`${coFull} — Final Salary & Wages Sheet`],
      [`Cycle: ${f.dateWithDay(cyc.startDate)} to ${f.dateWithDay(cyc.endDate)}`, '', '', `Pay Date: ${cyc.payDate ? f.dateWithDay(cyc.payDate) : 'TBD'}`, '', '', `Status: ${cyc.status}`],
      []
    ];
    groups.forEach(g => {
      aoa.push([g.title]);
      aoa.push(['Emp ID', 'Employee', 'Shift', 'Type', 'Hours / Days', 'Rate', 'Gross', 'Adjustment', 'Loan Ded.', 'Payable', 'Payroll', 'Check', 'Cash']);
      g.rows.forEach(l => {
        aoa.push([
          l.emp.empId, l.emp.fullName, l.emp.shiftType, l.emp.designation,
          `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`,
          round2(l.emp.rate), round2(l.gross), round2(l.manualAdj), round2(l.loanDeduct),
          round2(l.payable), round2(l.payroll), round2(l.check), round2(l.cash)
        ]);
      });
      aoa.push([
        '', 'Subtotal', '', '', '', '',
        round2(g.sub.gross), round2(g.sub.adj), round2(g.sub.loan),
        round2(g.sub.payable), round2(g.sub.payroll), round2(g.sub.check), round2(g.sub.cash)
      ]);
      aoa.push([]);
    });
    aoa.push([
      '', 'GRAND TOTAL', '', '', '', '',
      round2(totals.gross), round2(grandAdj), round2(grandLoan),
      round2(totals.payable), round2(totals.payroll), round2(totals.check), round2(totals.cash)
    ]);
    aoa.push([]);
    aoa.push(['PaperlessGo', '', 'Prepared by: ________________', '', '', 'Checked by: ________________', '', '', 'Approved by: ________________']);

    const filename = `${cyc.cycleId}_Final_Salary_Sheet.xlsx`;
    if (window.XLSX) {
      const ws = window.XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 10 }, { wch: 24 }, { wch: 8 }, { wch: 14 }, { wch: 14 },
        { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 11 }, { wch: 12 },
        { wch: 12 }, { wch: 12 }, { wch: 12 }
      ];
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Final Salary Sheet');
      window.XLSX.writeFile(wb, filename);
      f.toast('Excel salary sheet exported: ' + filename);
    } else {
      window.PdfExport.downloadCSV(
        filename.replace('.xlsx', '.csv'),
        ['EmpID', 'Employee', 'Shift', 'Type', 'Hours/Days', 'Rate', 'Gross', 'Adj', 'LoanDed', 'Payable', 'Payroll', 'Check', 'Cash'],
        rawLines.map(l => [l.emp.empId, l.emp.fullName, l.emp.shiftType, l.emp.designation, `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`, l.emp.rate, l.gross, l.manualAdj, l.loanDeduct, l.payable, l.payroll, l.check, l.cash])
      );
      f.toast('SheetJS unavailable offline; exported CSV fallback instead.');
    }
  });

  document.getElementById('finalSalaryPdfBtn')?.addEventListener('click', () => {
    const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
    const groups = buildFinalSalaryGroups();
    const tables = groups.map(g => ({
      heading: g.title,
      head: ['Employee', 'Type', 'Hours / Days', 'Rate', 'Gross', 'Adj.', 'Loan Ded.', 'Payable', 'Payroll', 'Check', 'Cash'],
      body: g.rows.map(l => [
        `${l.emp.fullName} (${l.emp.shiftType})`, l.emp.designation,
        `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`, f.money(l.emp.rate),
        f.money(l.gross), f.money(l.manualAdj), f.money(l.loanDeduct), f.money(l.payable),
        f.money(l.payroll), f.money(l.check), f.money(l.cash)
      ]),
      foot: ['Subtotal', '', '', '', f.money(g.sub.gross), f.money(g.sub.adj), f.money(g.sub.loan), f.money(g.sub.payable), f.money(g.sub.payroll), f.money(g.sub.check), f.money(g.sub.cash)]
    }));
    const grandLoan = rawLines.reduce((s, l) => s + l.loanDeduct, 0);
    const grandAdj = rawLines.reduce((s, l) => s + l.manualAdj, 0);
    window.PdfExport.downloadEmployeePDF({
      filename: `${cyc.cycleId}_Final_Salary_Sheet.pdf`,
      title: `${coFull} — Final Salary & Wages Sheet`,
      subtitle: `Cycle: ${f.dateWithDay(cyc.startDate)} to ${f.dateWithDay(cyc.endDate)} | Pay Date: ${cyc.payDate ? f.dateWithDay(cyc.payDate) : 'TBD'} | Status: ${cyc.status}`,
      tables,
      summaryLines: [
        { label: 'Total Gross Salary', value: f.money(totals.gross) },
        { label: 'Total Adjustments', value: f.money(grandAdj) },
        { label: 'Total Loan Deductions', value: f.money(-grandLoan) },
        { label: 'Net Payable', value: f.money(totals.payable) },
        { label: 'Split — Payroll / Check / Cash', value: `${f.money(totals.payroll)} / ${f.money(totals.check)} / ${f.money(totals.cash)}` }
      ],
      landscape: true
    });
  });

  document.getElementById('printSalarySheetBtn')?.addEventListener('click', () => {
    const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
    const groups = buildFinalSalaryGroups();
    const html = `
      <h1>${f.esc(coFull)} — Final Salary &amp; Wages Sheet</h1>
      <div class="meta"><strong>Cycle:</strong> ${f.esc(f.dateWithDay(cyc.startDate))} to ${f.esc(f.dateWithDay(cyc.endDate))} · <strong>Pay Date:</strong> ${cyc.payDate ? f.esc(f.dateWithDay(cyc.payDate)) : 'TBD'} · <strong>Status:</strong> ${f.esc(cyc.status)}</div>
      ${groups.map(g => `
        <h2 style="margin-top:14px;">${f.esc(g.title)}</h2>
        <table>
          <thead><tr><th>Employee</th><th>Type</th><th class="num">Hours / Days</th><th class="num">Rate</th><th class="num">Gross</th><th class="num">Adj.</th><th class="num">Loan Ded.</th><th class="num">Payable</th><th class="num">Payroll</th><th class="num">Check</th><th class="num">Cash</th></tr></thead>
          <tbody>${g.rows.map(l => `<tr><td><span class="emp-name">${f.esc(l.emp.fullName)}</span> (${f.esc(l.emp.shiftType)})</td><td>${f.esc(l.emp.designation)}</td><td class="num">${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d</td><td class="num">${f.money(l.emp.rate)}</td><td class="num">${f.money(l.gross)}</td><td class="num">${f.money(l.manualAdj)}</td><td class="num">${f.money(l.loanDeduct)}</td><td class="num"><strong>${f.money(l.payable)}</strong></td><td class="num">${f.money(l.payroll)}</td><td class="num">${f.money(l.check)}</td><td class="num"><strong>${f.money(l.cash)}</strong></td></tr>`).join('')}</tbody>
          <tfoot><tr><th colspan="4">Subtotal</th><th class="num">${f.money(g.sub.gross)}</th><th class="num">${f.money(g.sub.adj)}</th><th class="num">${f.money(g.sub.loan)}</th><th class="num">${f.money(g.sub.payable)}</th><th class="num">${f.money(g.sub.payroll)}</th><th class="num">${f.money(g.sub.check)}</th><th class="num">${f.money(g.sub.cash)}</th></tr></tfoot>
        </table>`).join('')}
      <div class="calc-box" style="margin-top:16px;">
        <div class="calc-row"><span><strong>Grand Total Gross</strong></span><strong>${f.money(totals.gross)}</strong></div>
        <div class="calc-row"><span><strong>Grand Total Net Payable</strong></span><strong>${f.money(totals.payable)}</strong></div>
        <div class="calc-row calc-total"><span>Payroll / Check / Cash</span><strong>${f.money(totals.payroll)} / ${f.money(totals.check)} / ${f.money(totals.cash)}</strong></div>
      </div>
      <div style="margin-top:26px;padding-top:10px;border-top:1px solid #d1d5db;">
        <div style="font-weight:700;color:#16a34a;margin-bottom:14px;">PaperlessGo</div>
        <div style="display:flex;justify-content:space-between;gap:24px;font-size:12px;">
          <div style="flex:1;border-top:1px solid #9ca3af;padding-top:4px;">Prepared by</div>
          <div style="flex:1;border-top:1px solid #9ca3af;padding-top:4px;">Checked by</div>
          <div style="flex:1;border-top:1px solid #9ca3af;padding-top:4px;">Approved by</div>
        </div>
      </div>`;
    window.PdfExport.openPrintDocument(`${cyc.cycleId} Final Salary Sheet`, html, true);
  });

  document.getElementById('exportSalaryCsvBtn')?.addEventListener('click', () => {
    window.PdfExport.downloadCSV(
      `${cyc.cycleId}_Payroll_QBO_Summary.csv`,
      ['EmpID', 'Employee', 'Company', 'Shift', 'Designation', 'Gross', 'Adjustment', 'LoanDeduct', 'Payable', 'Payroll', 'Check', 'Cash'],
      rawLines.map(l => [l.emp.empId, l.emp.fullName, l.emp.company, l.emp.shiftType, l.emp.designation, l.gross, l.manualAdj, l.loanDeduct, l.payable, l.payroll, l.check, l.cash])
    );
  });
};
