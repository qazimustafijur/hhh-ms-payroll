/**
 * js/views/payroll.js
 * Salary Sheet with:
 * - Richly formatted Excel (.xlsx) export via ExcelJS with LIVE Excel formulas (=ROUND, =SUM),
 *   borders, PGO light green/sky fills, currency formatting, auto widths, landscape print setup
 * - Negative Cash over-split safety guard (red row highlight + banner + blocks Approve & Lock)
 * - Select All + row checkboxes + Batch Edit (Adjustment / Loan Ded / Reset Overrides)
 * - Automatic 1-click Undo button (CycleUndo stack)
 * - Bigger bold .emp-name & clickable sorting on every column
 */
window.Views = window.Views || {};
window.Views.payroll = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const U = window.CycleUndo;
  const cyc = st.activeCycle;
  if (!cyc) {
    container.innerHTML = `<div class="card"><p class="muted">Select or create a pay cycle from <strong>Dashboard &amp; Cycles</strong> first.</p></div>`;
    return;
  }

  cyc.payrollOverrides = cyc.payrollOverrides || {};
  window._prSelected = window._prSelected instanceof Set ? window._prSelected : new Set();
  const prSel = window._prSelected;

  const emps = st.employees.filter(e => e.company === cyc.company && e.status === 'Active');
  const effRules = window.RulesEngine.getCycleRules(cyc, st.rules);
  const isFrozen = window.RulesEngine.isCycleFrozen(cyc);
  const rawLines = emps.map(e => window.RulesEngine.computePayrollLine(e, cyc.timecards, effRules, st.loans, cyc.payrollOverrides[e.empId]));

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

  const overSplits = rawLines.filter(l => l.cash < -0.005);
  const visibleIds = lines.map(l => String(l.emp.empId));
  const selectedVisible = visibleIds.filter(id => prSel.has(id));
  const allSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;
  const undoCount = U.count(cyc);

  const isApproved = cyc.status === 'APPROVED_LOCKED';
  const canEditTotals = window.Auth.canEditCycle(cyc);
  const canSubmit = window.Auth.hasRole('MAKER') && cyc.status === 'DRAFT';
  const canCheck = window.Auth.hasRole('CHECKER') && (cyc.status === 'DRAFT' || cyc.status === 'SUBMITTED');
  const canApprove = window.Auth.hasRole('APPROVER') && (cyc.status === 'CHECKED' || cyc.status === 'SUBMITTED' || cyc.status === 'DRAFT');
  const canReturn = window.Auth.hasRole('CHECKER') && cyc.status !== 'DRAFT';
  const cycleNotes = String((cyc.payrollOverrides.__CYCLE_NOTES__ && cyc.payrollOverrides.__CYCLE_NOTES__.text) || '');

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

    ${overSplits.length > 0 ? `
      <div class="warn-banner">
        Over-split warning: ${overSplits.length} employee${overSplits.length > 1 ? 's have' : ' has'} negative Cash (${overSplits.map(l => f.esc(l.emp.fullName)).join(', ')}). Fix Payroll/Check amounts before approving.
      </div>
    ` : ''}

    <div class="card mb-sm">
      <div class="row between wrap gap-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Payroll &amp; Payment Splits — ${f.esc(cyc.cycleId)}</h3>
          <div class="tiny muted">Workflow: Maker → Checker (edit until approved) → Approver (edit anytime) · Status: ${window.Views._statusPill(cyc.status)}</div>
        </div>
        <div class="row gap-xs wrap">
          ${canEditTotals && undoCount > 0 ? `<button id="prUndoBtn" class="btn btn-soft btn-sm">Undo (${undoCount})</button>` : ''}
          ${isFrozen ? `<span class="pill pill-sky" title="Rules &amp; holidays are frozen for this cycle; global changes will not affect it.">Rules Frozen</span>` : ''}
          ${!canEditTotals ? `<span class="pill pill-amber">${f.esc(editBadge)}</span>` : `<button id="savePayrollBtn" class="btn btn-soft btn-sm">Save Splits</button>`}
          ${canReturn ? `<button id="returnBtn" class="btn btn-danger btn-sm">Return to Draft</button>` : ''}
          ${canSubmit ? `<button id="submitCycleBtn" class="btn btn-primary btn-sm">Submit to Checker</button>` : ''}
          ${canCheck ? `<button id="markCheckedBtn" class="btn btn-sky btn-sm">Mark Checked</button>` : ''}
          ${canEditTotals ? `<button id="autoLeaveAdjBtn" class="btn btn-sky btn-sm" title="Calculate Extra Hrs vs Late/Early/Exempt vs Leave before finalizing">Auto-Adjust Leave &amp; Extra Hrs</button>` : ''}
          ${canApprove ? `<button id="approveCycleBtn" class="btn btn-primary btn-sm" ${overSplits.length > 0 ? 'title="Fix negative Cash over-splits first"' : ''}>Approve &amp; Lock</button>` : ''}
          <button id="exportSalaryXlsxBtn" class="btn btn-primary btn-sm">Export Excel (.xlsx)</button>
          <button id="finalSalaryPdfBtn" class="btn btn-sky btn-sm">Final Salary Sheet (PDF)</button>
          <button id="printSalarySheetBtn" class="btn btn-soft btn-sm">Print Salary Sheet</button>
          <button id="cycleDocsBtn" class="btn btn-sky btn-sm">Cycle Docs${(() => { const n = window.DocsHelper.matching({ cycleId: cyc.cycleId }).length; return n ? ' (' + n + ')' : ''; })()}</button>
          <button id="prPendingDocsBtn" class="btn btn-soft btn-sm">Pending Docs${(() => { const n = window.DocsHelper.pendingDocs().length; return n ? ' (' + n + ')' : ''; })()}</button>
          <button id="exportSalaryCsvBtn" class="btn btn-soft btn-sm">Export QBO CSV</button>
        </div>
      </div>
    </div>

    <div class="card">
      ${canEditTotals && selectedVisible.length > 0 ? `
        <div class="batch-bar">
          <span class="tiny"><strong>${selectedVisible.length} selected</strong></span>
          <input type="number" step="0.01" id="prBatchAdj" class="input input-sm" style="width:110px;" placeholder="Adj. ($)" />
          <button id="prBatchAdjBtn" class="btn btn-sky btn-sm">Set Adj.</button>
          <input type="number" step="0.01" id="prBatchLoan" class="input input-sm" style="width:110px;" placeholder="Loan Ded. ($)" />
          <button id="prBatchLoanBtn" class="btn btn-sky btn-sm">Set Loan</button>
          <button id="prBatchResetBtn" class="btn btn-danger btn-sm">Reset Overrides to Saved Split</button>
          <button id="prBatchClearBtn" class="btn btn-soft btn-sm">Clear Selection</button>
        </div>
      ` : ''}

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${canEditTotals ? `<th style="width:32px;"><input type="checkbox" id="prSelectAll" title="Select All" ${allSelected ? 'checked' : ''} /></th>` : ''}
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
              <th>Remarks / Calculation</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map(l => {
              const neg = l.cash < -0.005;
              return `
              <tr class="${neg ? 'row-danger' : ''}">
                ${canEditTotals ? `<td><input type="checkbox" data-pr-sel="${f.esc(l.emp.empId)}" ${prSel.has(String(l.emp.empId)) ? 'checked' : ''} /></td>` : ''}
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
                <td class="num"><strong>${f.money(l.cash)}</strong>${neg ? `<div><span class="pill pill-red">Over-split</span></div>` : ''}</td>
                <td style="min-width:205px;max-width:290px;">
                  ${l.calcRemarks ? `<div class="tiny muted" style="margin-bottom:4px;">${f.esc(l.calcRemarks)}</div>` : ''}
                  <input type="text" class="input input-sm" style="width:100%;" data-po-text="${f.esc(l.emp.empId)}" data-f="remarks" placeholder="Add remark..." value="${f.esc(l.remarks || '')}" ${!canEditTotals ? 'disabled' : ''} />
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card mt-sm">
      <h3 class="card-title" style="margin-bottom:8px;">Salary Sheet Notes</h3>
      <textarea id="prCycleNotes" class="input" rows="3" style="width:100%;resize:vertical;" placeholder="Write general notes for this pay cycle (e.g. holiday details, bonus approvals, pending adjustments)..." ${!canEditTotals ? 'disabled' : ''}>${f.esc(cycleNotes)}</textarea>
      <div class="tiny muted mt-xs">Saved for this pay cycle only. Included at the bottom of exported Excel, PDF, and printed Final Salary Sheets.</div>
    </div>
  `;

  S.bind(container, 'payroll', () => window.Views.payroll(container));

  document.getElementById('prUndoBtn')?.addEventListener('click', () => {
    if (U.pop(cyc)) {
      prSel.clear();
      window.Views.payroll(container);
      f.toast('Undid last payroll change.');
    }
  });

  if (canEditTotals) {
    document.getElementById('prSelectAll')?.addEventListener('change', (ev) => {
      if (ev.target.checked) visibleIds.forEach(id => prSel.add(id));
      else visibleIds.forEach(id => prSel.delete(id));
      window.Views.payroll(container);
    });
    document.querySelectorAll('[data-pr-sel]').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) prSel.add(cb.dataset.prSel); else prSel.delete(cb.dataset.prSel);
        window.Views.payroll(container);
      });
    });
    document.getElementById('prBatchClearBtn')?.addEventListener('click', () => {
      prSel.clear();
      window.Views.payroll(container);
    });
    document.getElementById('prBatchAdjBtn')?.addEventListener('click', () => {
      const raw = document.getElementById('prBatchAdj').value.trim();
      if (raw === '') return f.toast('Enter an adjustment amount.', true);
      U.push(cyc);
      selectedVisible.forEach(id => {
        cyc.payrollOverrides[id] = cyc.payrollOverrides[id] || {};
        cyc.payrollOverrides[id].adjustment = Number(raw);
      });
      window.Views.payroll(container);
      f.toast(`Set adjustment to ${f.money(raw)} for ${selectedVisible.length} employee(s).`);
    });
    document.getElementById('prBatchLoanBtn')?.addEventListener('click', () => {
      const raw = document.getElementById('prBatchLoan').value.trim();
      if (raw === '') return f.toast('Enter a loan deduction amount.', true);
      U.push(cyc);
      selectedVisible.forEach(id => {
        cyc.payrollOverrides[id] = cyc.payrollOverrides[id] || {};
        cyc.payrollOverrides[id].loanDeduct = Number(raw);
      });
      window.Views.payroll(container);
      f.toast(`Set loan deduction to ${f.money(raw)} for ${selectedVisible.length} employee(s).`);
    });
    document.getElementById('prBatchResetBtn')?.addEventListener('click', () => {
      if (!confirm(`Reset overrides for ${selectedVisible.length} selected employee(s) back to saved defaults?`)) return;
      U.push(cyc);
      selectedVisible.forEach(id => { delete cyc.payrollOverrides[id]; });
      window.Views.payroll(container);
      f.toast(`Reset ${selectedVisible.length} employee(s) to saved split defaults.`);
    });

    document.querySelectorAll('[data-po]').forEach(el => {
      el.addEventListener('change', () => {
        U.push(cyc);
        const id = el.dataset.po;
        cyc.payrollOverrides[id] = cyc.payrollOverrides[id] || {};
        cyc.payrollOverrides[id][el.dataset.f] = Number(el.value || 0);
        window.Views.payroll(container);
      });
    });
    document.querySelectorAll('[data-po-text]').forEach(el => {
      el.addEventListener('change', () => {
        U.push(cyc);
        const id = el.dataset.poText;
        cyc.payrollOverrides[id] = cyc.payrollOverrides[id] || {};
        cyc.payrollOverrides[id][el.dataset.f] = String(el.value || '').trim();
        f.toast('Remark updated (click Save Splits to save to Sheet).');
      });
    });
    document.getElementById('prCycleNotes')?.addEventListener('change', (ev) => {
      U.push(cyc);
      cyc.payrollOverrides.__CYCLE_NOTES__ = { text: String(ev.target.value || '').trim() };
      f.toast('Notes updated (click Save Splits to save to Sheet).');
    });
  }

  document.getElementById('savePayrollBtn')?.addEventListener('click', () => window.App.saveActiveCycle());

  const doTransition = async (status) => {
    if (status === 'APPROVED_LOCKED' && overSplits.length > 0) {
      return f.toast(`Cannot approve: ${overSplits.length} employee(s) have negative Cash (over-split).`, true);
    }
    const note = prompt(`Optional note for changing status to ${status}:`) || '';
    try {
      if (status === 'APPROVED_LOCKED' && !cyc.payrollOverrides.__FROZEN_RULES__) {
        cyc.payrollOverrides.__FROZEN_RULES__ = {
          rules: JSON.parse(JSON.stringify(st.rules || {})),
          frozenAt: new Date().toISOString()
        };
      }
      if (canEditTotals || status === 'APPROVED_LOCKED') await window.App.saveActiveCycle(true);
      await window.API.call('transitionCycleStatus', { cycleId: cyc.cycleId, status, note });
      // Fast in-memory state update (skips redundant full refreshBootstrap + openCycle round-trips)
      cyc.status = status;
      const idxRow = (st.cycles || []).find(c => c.CycleID === cyc.cycleId);
      if (idxRow) idxRow.Status = status;
      window.App.render();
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
    const execRank = l => {
      const d = String(l.emp.designation || '').toLowerCase();
      if (d === 'management' || d.includes('management')) return 0;
      if (d === 'executive') return 1;
      return 2;
    };
    const execRows = rawLines.filter(isExec).sort((a, b) => execRank(a) - execRank(b) || String(a.emp.fullName || '').localeCompare(String(b.emp.fullName || '')));
    const groups = [
      { title: '1. Management & Executives', rows: execRows },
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

  // Richly formatted Excel (.xlsx) with LIVE formulas via ExcelJS
  document.getElementById('exportSalaryXlsxBtn')?.addEventListener('click', async () => {
    const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
    const groups = buildFinalSalaryGroups();
    const grandAdj = rawLines.reduce((s, l) => s + l.manualAdj, 0);
    const grandLoan = rawLines.reduce((s, l) => s + l.loanDeduct, 0);
    const r2 = v => Math.round(Number(v || 0) * 100) / 100;
    const filename = `${cyc.cycleId}_Final_Salary_Sheet.xlsx`;

    if (window.ExcelJS) {
      const wb = new window.ExcelJS.Workbook();
      wb.creator = 'PaperlessGo Payroll';
      wb.created = new Date();
      const ws = wb.addWorksheet('Final Salary Sheet', {
        pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
        views: [{ showGridLines: true }]
      });

      ws.columns = [
        { width: 10 }, { width: 26 }, { width: 9 }, { width: 15 }, { width: 15 },
        { width: 12 }, { width: 13 }, { width: 13 }, { width: 12 }, { width: 13 },
        { width: 13 }, { width: 13 }, { width: 13 }, { width: 38 }
      ];

      const thin = { style: 'thin', color: { argb: 'FFB7C9C4' } };
      const borderAll = { top: thin, left: thin, bottom: thin, right: thin };
      const moneyFmt = '$#,##0.00;($#,##0.00);"-"';
      const fontBase = (opts = {}) => Object.assign({ name: 'Calibri', size: 10, color: { argb: 'FF1F2D2A' } }, opts);

      // Title Banner
      ws.mergeCells('A1:N1');
      const titleCell = ws.getCell('A1');
      titleCell.value = `${coFull} — Final Salary & Wages Sheet`;
      titleCell.font = fontBase({ size: 15, bold: true, color: { argb: 'FF1F5135' } });
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4EA' } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(1).height = 28;

      // Subtitle Meta Row
      ws.mergeCells('A2:N2');
      const subCell = ws.getCell('A2');
      subCell.value = `Cycle: ${f.dateWithDay(cyc.startDate)} to ${f.dateWithDay(cyc.endDate)}   |   Pay Date: ${cyc.payDate ? f.dateWithDay(cyc.payDate) : 'TBD'}   |   Status: ${cyc.status}`;
      subCell.font = fontBase({ size: 10, bold: true, color: { argb: 'FF1E7BB8' } });
      subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F3FB' } };
      subCell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(2).height = 20;

      let rIdx = 4;
      const subtotalRows = [];
      const sumCols = ['G', 'H', 'I', 'J', 'K', 'L', 'M'];
      const headers = ['Emp ID', 'Employee Name', 'Shift', 'Type', 'Hours / Days', 'Rate', 'Gross', 'Adjustment', 'Loan Ded.', 'Payable', 'Payroll', 'Check', 'Cash', 'Remarks'];

      groups.forEach(g => {
        // Group header
        ws.mergeCells(`A${rIdx}:N${rIdx}`);
        const gh = ws.getCell(`A${rIdx}`);
        gh.value = g.title;
        gh.font = fontBase({ size: 11, bold: true, color: { argb: 'FF155E75' } });
        gh.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9EDF7' } };
        gh.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        ws.getRow(rIdx).height = 22;
        for (let c = 1; c <= 14; c++) ws.getCell(rIdx, c).border = borderAll;
        rIdx++;

        // Column headers
        const hr = ws.getRow(rIdx);
        hr.values = headers;
        hr.height = 20;
        hr.eachCell((cell, colNum) => {
          cell.font = fontBase({ bold: true });
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCFEAD9' } };
          cell.border = borderAll;
          cell.alignment = { horizontal: (colNum >= 6 && colNum <= 13) ? 'right' : 'left', vertical: 'middle', wrapText: colNum === 14 };
        });
        rIdx++;

        const startRow = rIdx;
        g.rows.forEach((l, idx) => {
          const isNeg = l.cash < -0.005;
          const row = ws.getRow(rIdx);
          row.values = [
            l.emp.empId,
            l.emp.fullName,
            l.emp.shiftType,
            l.emp.designation,
            `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`,
            r2(l.emp.rate),
            r2(l.gross),
            r2(l.manualAdj),
            r2(l.loanDeduct),
            { formula: `ROUND(G${rIdx}+H${rIdx}-I${rIdx},2)`, result: r2(l.payable) },
            r2(l.payroll),
            r2(l.check),
            { formula: `ROUND(J${rIdx}-K${rIdx}-L${rIdx},2)`, result: r2(l.cash) },
            l.fullRemarks || l.calcRemarks || ''
          ];
          row.height = 19;
          const zebra = idx % 2 === 1 ? 'FFF7FBFA' : 'FFFFFFFF';
          row.eachCell((cell, colNum) => {
            cell.border = borderAll;
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isNeg ? 'FFFEE2E2' : zebra } };
            cell.font = fontBase({ bold: colNum === 2 || colNum === 10 || colNum === 13, color: { argb: (isNeg && colNum === 13) ? 'FFB91C1C' : 'FF1F2D2A' } });
            cell.alignment = { horizontal: (colNum >= 6 && colNum <= 13) ? 'right' : 'left', vertical: 'middle', wrapText: colNum === 14 };
            if (colNum >= 6 && colNum <= 13) cell.numFmt = moneyFmt;
            if (colNum === 14) cell.font = fontBase({ size: 8.5, color: { argb: 'FF475569' } });
          });
          rIdx++;
        });
        const endRow = rIdx - 1;

        // Group Subtotal Row (live SUM formulas)
        const sr = ws.getRow(rIdx);
        sr.getCell(2).value = 'Subtotal';
        sumCols.forEach(col => {
          const keyMap = { G: 'gross', H: 'adj', I: 'loan', J: 'payable', K: 'payroll', L: 'check', M: 'cash' };
          sr.getCell(col).value = { formula: `SUM(${col}${startRow}:${col}${endRow})`, result: r2(g.sub[keyMap[col]]) };
        });
        sr.height = 20;
        for (let c = 1; c <= 14; c++) {
          const cell = sr.getCell(c);
          cell.font = fontBase({ bold: true });
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4EA' } };
          cell.border = { top: thin, left: thin, right: thin, bottom: { style: 'medium', color: { argb: 'FF2E8B57' } } };
          cell.alignment = { horizontal: (c >= 6 && c <= 13) ? 'right' : 'left', vertical: 'middle' };
          if (c >= 7 && c <= 13) cell.numFmt = moneyFmt;
        }
        subtotalRows.push(rIdx);
        rIdx += 2;
      });

      // Grand Total Row (live formula summing group subtotals)
      const gr = ws.getRow(rIdx);
      gr.getCell(2).value = 'GRAND TOTAL';
      const grandRes = { G: totals.gross, H: grandAdj, I: grandLoan, J: totals.payable, K: totals.payroll, L: totals.check, M: totals.cash };
      sumCols.forEach(col => {
        const expr = subtotalRows.map(srNum => `${col}${srNum}`).join('+');
        gr.getCell(col).value = { formula: expr || '0', result: r2(grandRes[col]) };
      });
      gr.height = 24;
      for (let c = 1; c <= 14; c++) {
        const cell = gr.getCell(c);
        cell.font = fontBase({ size: 11, bold: true, color: { argb: 'FF14532D' } });
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB7DFC4' } };
        cell.border = { top: { style: 'medium', color: { argb: 'FF2E8B57' } }, left: thin, right: thin, bottom: { style: 'double', color: { argb: 'FF14532D' } } };
        cell.alignment = { horizontal: (c >= 6 && c <= 13) ? 'right' : 'left', vertical: 'middle' };
        if (c >= 7 && c <= 13) cell.numFmt = moneyFmt;
      }

      // Cycle Notes (ExcelJS)
      const latestNotes = String(document.getElementById('prCycleNotes')?.value ?? cycleNotes ?? '').trim();
      if (latestNotes) {
        rIdx += 2;
        ws.mergeCells(`A${rIdx}:N${rIdx}`);
        const nh = ws.getCell(`A${rIdx}`);
        nh.value = 'Notes';
        nh.font = fontBase({ size: 11, bold: true, color: { argb: 'FF1F5135' } });
        nh.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4EA' } };
        for (let c = 1; c <= 14; c++) ws.getCell(rIdx, c).border = borderAll;
        rIdx++;
        ws.mergeCells(`A${rIdx}:N${rIdx}`);
        const nb = ws.getCell(`A${rIdx}`);
        nb.value = latestNotes;
        nb.font = fontBase({ size: 10 });
        nb.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
        ws.getRow(rIdx).height = Math.max(30, Math.ceil(latestNotes.length / 95) * 16);
        for (let c = 1; c <= 14; c++) ws.getCell(rIdx, c).border = borderAll;
      }

      // PaperlessGo Signature Footer
      rIdx += 3;
      const pgoRow = ws.getRow(rIdx);
      pgoRow.getCell(1).value = 'PaperlessGo';
      pgoRow.getCell(1).font = fontBase({ size: 11, bold: true, color: { argb: 'FF16A34A' } });
      rIdx += 2;
      const sigSpecs = [
        ['A', 'C', 'Prepared by'],
        ['E', 'H', 'Checked by'],
        ['J', 'N', 'Approved by']
      ];
      sigSpecs.forEach(([c1, c2, lbl]) => {
        ws.mergeCells(`${c1}${rIdx}:${c2}${rIdx}`);
        const cell = ws.getCell(`${c1}${rIdx}`);
        cell.value = lbl;
        cell.font = fontBase({ size: 10, bold: true, color: { argb: 'FF475569' } });
        cell.alignment = { horizontal: 'center', vertical: 'top' };
        const startC = ws.getColumn(c1).number;
        const endC = ws.getColumn(c2).number;
        for (let c = startC; c <= endC; c++) {
          ws.getCell(rIdx, c).border = { top: { style: 'thin', color: { argb: 'FF64748B' } } };
        }
      });

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      f.toast('Formatted Excel (.xlsx) with live formulas exported!');
    } else if (window.XLSX) {
      const aoa = [
        [`${coFull} — Final Salary & Wages Sheet`],
        ['Emp ID', 'Employee', 'Shift', 'Type', 'Hours / Days', 'Rate', 'Gross', 'Adjustment', 'Loan Ded.', 'Payable', 'Payroll', 'Check', 'Cash', 'Remarks'],
        ...rawLines.map(l => [l.emp.empId, l.emp.fullName, l.emp.shiftType, l.emp.designation, `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`, r2(l.emp.rate), r2(l.gross), r2(l.manualAdj), r2(l.loanDeduct), r2(l.payable), r2(l.payroll), r2(l.check), r2(l.cash), l.fullRemarks || l.calcRemarks || ''])
      ];
      const ws = window.XLSX.utils.aoa_to_sheet(aoa);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Final Salary Sheet');
      window.XLSX.writeFile(wb, filename);
      f.toast('ExcelJS offline; exported basic .xlsx via SheetJS.');
    } else {
      window.PdfExport.downloadCSV(
        filename.replace('.xlsx', '.csv'),
        ['EmpID', 'Employee', 'Shift', 'Type', 'Hours/Days', 'Rate', 'Gross', 'Adj', 'LoanDed', 'Payable', 'Payroll', 'Check', 'Cash', 'Remarks'],
        rawLines.map(l => [l.emp.empId, l.emp.fullName, l.emp.shiftType, l.emp.designation, `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`, l.emp.rate, l.gross, l.manualAdj, l.loanDeduct, l.payable, l.payroll, l.check, l.cash, l.fullRemarks || l.calcRemarks || ''])
      );
      f.toast('Excel libraries offline; exported CSV fallback.');
    }
  });

  document.getElementById('finalSalaryPdfBtn')?.addEventListener('click', () => {
    const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
    const groups = buildFinalSalaryGroups();
    const tables = groups.map(g => ({
      heading: g.title,
      head: ['Employee', 'Type', 'Hours / Days', 'Rate', 'Gross', 'Adj.', 'Loan Ded.', 'Payable', 'Payroll', 'Check', 'Cash', 'Remarks'],
      body: g.rows.map(l => [
        `${l.emp.fullName} (${l.emp.shiftType})`, l.emp.designation,
        `${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d`, f.money(l.emp.rate),
        f.money(l.gross), f.money(l.manualAdj), f.money(l.loanDeduct), f.money(l.payable),
        f.money(l.payroll), f.money(l.check), f.money(l.cash), l.fullRemarks || l.calcRemarks || ''
      ]),
      foot: ['Subtotal', '', '', '', f.money(g.sub.gross), f.money(g.sub.adj), f.money(g.sub.loan), f.money(g.sub.payable), f.money(g.sub.payroll), f.money(g.sub.check), f.money(g.sub.cash), '']
    }));
    const latestNotes = String(document.getElementById('prCycleNotes')?.value ?? cycleNotes ?? '').trim();
    const grandLoan = rawLines.reduce((s, l) => s + l.loanDeduct, 0);
    const grandAdj = rawLines.reduce((s, l) => s + l.manualAdj, 0);
    const summaryLines = [
      { label: 'Total Gross Salary', value: f.money(totals.gross) },
      { label: 'Total Adjustments', value: f.money(grandAdj) },
      { label: 'Total Loan Deductions', value: f.money(-grandLoan) },
      { label: 'Net Payable', value: f.money(totals.payable) },
      { label: 'Split — Payroll / Check / Cash', value: `${f.money(totals.payroll)} / ${f.money(totals.check)} / ${f.money(totals.cash)}` }
    ];
    if (latestNotes) summaryLines.push({ label: 'Notes', value: latestNotes });
    window.PdfExport.downloadEmployeePDF({
      filename: `${cyc.cycleId}_Final_Salary_Sheet.pdf`,
      title: `${coFull} — Final Salary & Wages Sheet`,
      subtitle: `Cycle: ${f.dateWithDay(cyc.startDate)} to ${f.dateWithDay(cyc.endDate)} | Pay Date: ${cyc.payDate ? f.dateWithDay(cyc.payDate) : 'TBD'} | Status: ${cyc.status}`,
      tables,
      summaryLines,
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
          <thead><tr><th>Employee</th><th>Type</th><th class="num">Hours / Days</th><th class="num">Rate</th><th class="num">Gross</th><th class="num">Adj.</th><th class="num">Loan Ded.</th><th class="num">Payable</th><th class="num">Payroll</th><th class="num">Check</th><th class="num">Cash</th><th>Remarks</th></tr></thead>
          <tbody>${g.rows.map(l => `<tr><td><span class="emp-name">${f.esc(l.emp.fullName)}</span> (${f.esc(l.emp.shiftType)})</td><td>${f.esc(l.emp.designation)}</td><td class="num">${f.minToHHMM(l.summary.totalWorkMin)} / ${l.summary.workedDays}d</td><td class="num">${f.money(l.emp.rate)}</td><td class="num">${f.money(l.gross)}</td><td class="num">${f.money(l.manualAdj)}</td><td class="num">${f.money(l.loanDeduct)}</td><td class="num"><strong>${f.money(l.payable)}</strong></td><td class="num">${f.money(l.payroll)}</td><td class="num">${f.money(l.check)}</td><td class="num"><strong>${f.money(l.cash)}</strong></td><td style="font-size:10px;color:#475569;">${f.esc(l.fullRemarks || l.calcRemarks || '')}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th colspan="4">Subtotal</th><th class="num">${f.money(g.sub.gross)}</th><th class="num">${f.money(g.sub.adj)}</th><th class="num">${f.money(g.sub.loan)}</th><th class="num">${f.money(g.sub.payable)}</th><th class="num">${f.money(g.sub.payroll)}</th><th class="num">${f.money(g.sub.check)}</th><th class="num">${f.money(g.sub.cash)}</th><th></th></tr></tfoot>
        </table>`).join('')}
      <div class="calc-box" style="margin-top:16px;">
        <div class="calc-row"><span><strong>Grand Total Gross</strong></span><strong>${f.money(totals.gross)}</strong></div>
        <div class="calc-row"><span><strong>Grand Total Net Payable</strong></span><strong>${f.money(totals.payable)}</strong></div>
        <div class="calc-row calc-total"><span>Payroll / Check / Cash</span><strong>${f.money(totals.payroll)} / ${f.money(totals.check)} / ${f.money(totals.cash)}</strong></div>
      </div>
      ${(() => {
        const latestNotes = String(document.getElementById('prCycleNotes')?.value ?? cycleNotes ?? '').trim();
        return latestNotes ? `<div style="margin-top:14px;padding:10px 12px;border:1px solid #d1d5db;border-radius:6px;background:#f8fafc;"><div style="font-weight:700;font-size:12px;margin-bottom:4px;">Notes</div><div style="white-space:pre-wrap;font-size:11px;color:#334155;">${f.esc(latestNotes)}</div></div>` : '';
      })()}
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

  document.getElementById('cycleDocsBtn')?.addEventListener('click', () => {
    window.DocsHelper.openModal({ cycleId: cyc.cycleId, company: cyc.company });
  });
  document.getElementById('prPendingDocsBtn')?.addEventListener('click', () => {
    window.DocsHelper.openPendingModal(cyc.company);
  });
  document.getElementById('exportSalaryCsvBtn')?.addEventListener('click', () => {
    window.PdfExport.downloadCSV(
      `${cyc.cycleId}_Payroll_QBO_Summary.csv`,
      ['EmpID', 'Employee', 'Company', 'Shift', 'Designation', 'Gross', 'Adjustment', 'LoanDeduct', 'Payable', 'Payroll', 'Check', 'Cash'],
      rawLines.map(l => [l.emp.empId, l.emp.fullName, l.emp.company, l.emp.shiftType, l.emp.designation, l.gross, l.manualAdj, l.loanDeduct, l.payable, l.payroll, l.check, l.cash])
    );
  });

  document.getElementById('autoLeaveAdjBtn')?.addEventListener('click', () => {
    const items = window.RulesEngine.computeCycleEndLeaveAdjustments(cyc, st.employees, effRules, st.leaveLedger);
    if (!items.length) {
      f.toast('No end-of-cycle leave/extra-hour adjustments needed for this cycle.');
      return;
    }
    const existing = document.getElementById('autoLeaveAdjModal');
    if (existing) existing.remove();
    const overlay = document.createElement('div');
    overlay.id = 'autoLeaveAdjModal';
    overlay.className = 'modal-backdrop';
    overlay.innerHTML = `
      <div class="modal" style="max-width:960px;width:96%;">
        <div class="row between mb-sm">
          <div>
            <h3 style="margin:0;">End-of-Cycle Auto-Adjustment Preview (${f.esc(cyc.cycleId)})</h3>
            <div class="tiny muted">Formula: <strong>Extra Hrs &minus; Late &minus; Early + Exempt Waiver</strong>. Positive extra hours reduce applied leave first (<code>LWP &rarr; PTO &rarr; SL</code>). Shortfalls draw from remaining balance (<code>PTO &rarr; SL &rarr; LWP</code>).</div>
          </div>
          <button class="btn btn-soft btn-sm" id="autoAdjCloseBtn">&times;</button>
        </div>
        <div class="table-wrap" style="max-height:58vh;overflow:auto;">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th class="num">Extra</th>
                <th class="num">Late+Early</th>
                <th class="num">Exempt</th>
                <th class="num">Net</th>
                <th class="num">Before (PTO / SL / LWP)</th>
                <th class="num">After (PTO / SL / LWP)</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(it => {
                const netPill = it.netAdjMin >= 0
                  ? `<span class="pill pill-green">${f.minToHHMM(it.netAdjMin, true)}</span>`
                  : `<span class="pill pill-red">${f.minToHHMM(it.netAdjMin, true)}</span>`;
                const actPill = it.actionType === 'OFFSET_LEAVE'
                  ? `<span class="pill pill-green">${f.esc(it.deltaDesc)}</span>`
                  : `<span class="pill pill-amber">${f.esc(it.deltaDesc)}</span>`;
                return `<tr>
                  <td><strong>${f.esc(it.fullName)}</strong><div class="tiny muted">${f.esc(it.empId)}</div></td>
                  <td class="num">${f.minToHHMM(it.extraMin)}</td>
                  <td class="num">${f.minToHHMM(it.lateMin + it.earlyMin)}</td>
                  <td class="num">${f.minToHHMM(it.exemptMin)}</td>
                  <td class="num">${netPill}</td>
                  <td class="num">${f.minToHHMM(it.beforePto)} / ${f.minToHHMM(it.beforeSl)} / ${f.minToHHMM(it.beforeLwp)}</td>
                  <td class="num"><strong>${f.minToHHMM(it.afterPto)} / ${f.minToHHMM(it.afterSl)} / ${f.minToHHMM(it.afterLwp)}</strong></td>
                  <td>${actPill}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="row between mt-sm">
          <span class="tiny muted">${items.length} employee(s) affected. Supports 1-click Undo after applying.</span>
          <div class="row gap-xs">
            <button class="btn btn-soft btn-sm" id="autoAdjCancelBtn">Cancel</button>
            <button class="btn btn-primary btn-sm" id="autoAdjConfirmBtn">Confirm &amp; Apply Adjustments</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    document.getElementById('autoAdjCloseBtn').onclick = close;
    document.getElementById('autoAdjCancelBtn').onclick = close;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    document.getElementById('autoAdjConfirmBtn').onclick = () => {
      U.push(cyc);
      // Clear any previous auto-adj marker rows first so re-running stays clean
      cyc.timecards = (cyc.timecards || []).filter(t => !String(t.remarks || '').startsWith('[AUTO-ADJ]'));

      items.forEach(it => {
        if (it.actionType === 'OFFSET_LEAVE') {
          let rem = it.offsetMin;
          const rows = cyc.timecards.filter(t => String(t.empId) === it.empId);
          // Reduce LWP first, then PTO, then SL across existing rows
          for (const key of ['lwpMin', 'ptoMin', 'slMin']) {
            for (const row of rows) {
              if (rem <= 0) break;
              const cur = Number(row[key] || 0);
              if (cur <= 0) continue;
              const take = Math.min(cur, rem);
              row[key] = cur - take;
              rem -= take;
              const tag = `[Extra hrs offset -${f.minToHHMM(take)} ${key.replace('Min', '').toUpperCase()}]`;
              row.remarks = row.remarks ? `${row.remarks} ${tag}` : tag;
            }
          }
        } else if (it.actionType === 'COVER_SHORTFALL') {
          cyc.timecards.push({
            empId: it.empId,
            fullName: it.fullName,
            company: it.company,
            date: cyc.endDate,
            shiftType: 'Day',
            clockIn: '',
            clockOut: '',
            status: it.addPto > 0 ? 'PTO' : (it.addSl > 0 ? 'SL' : 'LWP'),
            ptoMin: it.addPto,
            slMin: it.addSl,
            lwpMin: it.addLwp,
            remarks: `[AUTO-ADJ] ${it.deltaDesc}`
          });
        }
      });

      close();
      f.toast(`Applied auto-adjustments for ${items.length} employee(s). Review and click Save Splits or Approve & Lock.`);
      window.Views.payroll(container);
    };
  });
};
