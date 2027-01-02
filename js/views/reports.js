/**
 * js/views/reports.js
 * Dynamic Timecard & Discrepancy Report Generator:
 * - Dynamic Column Selection (skip/include any column before generating, including PTO/SL/LWP presets)
 * - Generation Modes: Single Employee, Batch (All Matching), By Type (multi-select designations)
 * - Shift Filter: All Shifts, Day Shift Only, Night Shift Only
 * - Date Range: From / To
 * - Report Types:
 *   1. Timecard Report (Single / Batch / By Type, with toggleable Executive Total Calc box BELOW)
 *   2. Executive Discrepancy Report (exact 3 parts)
 *   3. Worker Discrepancy Report (exact 3 parts)
 *   4. Workers Timesheet Report (End-of-cycle grid + Hourly HH:MM / Fixed HH:MM, N days)
 *   5. All Staff Attendance Matrix
 */
window.Views = window.Views || {};
window.Views.reports = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const cyc = st.activeCycle;
  const effRules = window.RulesEngine.getCycleRules(cyc, st.rules);
  const getEmpWaivedDays = (empId) => (cyc && cyc.payrollOverrides && cyc.payrollOverrides[empId] && cyc.payrollOverrides[empId].waivedDays) || {};
  const getDayWaive = (empId, date) => getEmpWaivedDays(empId)[date] || '';
  if (!cyc) {
    container.innerHTML = `<div class="card"><p class="muted">Select or create a pay cycle from <strong>Dashboard &amp; Cycles</strong> first.</p></div>`;
    return;
  }

  const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
  const coPrefix = cyc.company === 'MS' ? 'MSHR001' : 'HHHHR001';
  const reportType = window._reportType || 'individual';
  const genMode = window._reportGenMode || 'single'; // single | batch | by_type
  const shiftFilter = window._reportShift || 'ALL';
  const dateFrom = window._reportFrom || cyc.startDate;
  const dateTo = window._reportTo || cyc.endDate;
  const showCalc = st.reportShowCalc !== false;

  const shiftMatches = (itemShift) => {
    if (shiftFilter === 'ALL') return true;
    return String(itemShift || 'Day').toLowerCase() === shiftFilter.toLowerCase();
  };
  const shiftLabel = shiftFilter === 'ALL' ? '' : ` — ${shiftFilter} Shift`;

  const empsAll = st.employees.filter(e => e.company === cyc.company);
  const empsByShift = empsAll.filter(e => shiftMatches(e.shiftType));
  const availableTypes = [...new Set(empsAll.map(e => String(e.designation || 'Worker')))].sort();

  // Persisted multi-select designation types
  if (!window._reportSelectedTypes) {
    window._reportSelectedTypes = new Set(availableTypes);
  }
  const selectedTypes = window._reportSelectedTypes;

  // Dynamic column definitions per report type
  const TIMECARD_COLS = [
    { key: 'date', label: 'Date', cls: '' },
    { key: 'shift', label: 'Shift', cls: '' },
    { key: 'clockIn', label: 'Clock In', cls: '' },
    { key: 'clockOut', label: 'Clock Out', cls: '' },
    { key: 'status', label: 'Status', cls: '' },
    { key: 'total', label: 'Total', cls: 'num' },
    { key: 'extra', label: 'Extra', cls: 'num' },
    { key: 'late', label: 'Late In', cls: 'num' },
    { key: 'early', label: 'Early Out', cls: 'num' },
    { key: 'pto', label: 'PTO', cls: 'num' },
    { key: 'sl', label: 'SL', cls: 'num' },
    { key: 'lwp', label: 'LWP', cls: 'num' },
    { key: 'remarks', label: 'Remarks', cls: '' }
  ];

  const EXEC_DISC_COLS = [
    { key: 'fullName', label: 'Full name', cls: '' },
    { key: 'date', label: 'Date', cls: '' },
    { key: 'clockIn', label: 'Clock In', cls: '' },
    { key: 'clockOut', label: 'Clock Out', cls: '' },
    { key: 'total', label: 'Total Hours', cls: 'num' },
    { key: 'extra', label: 'Extra Hours', cls: 'num' },
    { key: 'late', label: 'Late In', cls: 'num' },
    { key: 'early', label: 'Early Out', cls: 'num' },
    { key: 'remarks', label: 'Remarks / Comments', cls: '' }
  ];

  const WORKER_DISC_COLS = [
    { key: 'fullName', label: 'Full name', cls: '' },
    { key: 'date', label: 'Date', cls: '' },
    { key: 'clockIn', label: 'Clock In', cls: '' },
    { key: 'clockOut', label: 'Clock Out', cls: '' },
    { key: 'total', label: 'Total Hours', cls: 'num' },
    { key: 'remarks', label: 'Comments', cls: '' }
  ];

  window._reportColState = window._reportColState || {};
  const getColSet = (key, defs) => {
    if (!window._reportColState[key]) {
      window._reportColState[key] = new Set(defs.map(d => d.key));
    }
    return window._reportColState[key];
  };

  const activeColDefs = reportType === 'exec_disc'
    ? EXEC_DISC_COLS
    : reportType === 'worker_disc'
      ? WORKER_DISC_COLS
      : reportType === 'individual'
        ? TIMECARD_COLS
        : [];
  const activeColSet = activeColDefs.length ? getColSet(reportType, activeColDefs) : new Set();

  const selectedEmpId = window._reportEmpId || (empsByShift[0]?.empId || empsAll[0]?.empId || '');
  const selectedEmp = empsAll.find(e => e.empId === selectedEmpId) || empsAll[0];

  // Employees included when generating timecards
  const targetEmps = (() => {
    if (genMode === 'single') return selectedEmp ? [selectedEmp] : [];
    if (genMode === 'by_type') return empsByShift.filter(e => selectedTypes.has(String(e.designation || 'Worker')));
    return empsByShift; // batch = all matching shift
  })();

  const isExecEmp = (e) => e && /executive|management/i.test(String(e.designation || ''));
  const formatMMDDYYYY = (iso) => {
    const m = String(iso || '').match(/(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[2]}-${m[3]}-${m[1]}` : String(iso || '');
  };
  const formatDayShort = (iso) => {
    const m = String(iso || '').match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(iso || '');
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]}, ${m[2]}-${m[3]}`;
  };
  const enumerateDates = (startIso, endIso) => {
    const out = [];
    const s = new Date(startIso + 'T00:00:00');
    const e = new Date(endIso + 'T00:00:00');
    if (isNaN(s) || isNaN(e) || s > e) return out;
    for (let cur = new Date(s); cur <= e && out.length <= 31; cur.setDate(cur.getDate() + 1)) {
      out.push(`${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`);
    }
    return out;
  };

  const tcsInRange = (cyc.timecards || []).filter(t => {
    if (dateFrom && t.date < dateFrom) return false;
    if (dateTo && t.date > dateTo) return false;
    return shiftMatches(t.shiftType);
  });

  const dateTag = dateFrom === dateTo ? f.dateWithDay(dateFrom) : `${f.dateWithDay(dateFrom)} to ${f.dateWithDay(dateTo)}`;

  const renderCalcBox = (summary, emp) => `
    <div class="calc-summary-box calc-box">
      <h4>Total Hours Calculation Summary (${f.esc(emp.fullName)})</h4>
      ${summary.totalMealDeductMin > 0 ? `<div class="calc-row"><span>Meal / Break Deduction (${summary.mealDeductDays}d &times; ${summary.mealDeductMinPerDay}m)</span><strong>-${f.minToHHMM(summary.totalMealDeductMin)}</strong></div>
      <div class="calc-row"><span>Net Worked Hours (after meal ded.)</span><strong>${f.minToHHMM(summary.netWorkMin)}</strong></div>` : ''}
      <div class="calc-row"><span>Total Extra Hours (&ge; ${effRules.extra_work_min_minutes || 30} min/day)</span><strong>+${f.minToHHMM(summary.totalExtraMin)}</strong></div>
      <div class="calc-row"><span>Total Late In</span><strong>-${f.minToHHMM(summary.totalLateMin)}</strong></div>
      <div class="calc-row"><span>Total Early Out</span><strong>-${f.minToHHMM(summary.totalEarlyMin)}</strong></div>
      <div class="calc-row"><span>Per-Cycle Exempt Waiver (cushion)</span><strong>+${f.minToHHMM(summary.appliedExemptMin)}</strong></div>
      <div class="calc-row total"><span>Adjusted Hours</span><strong>${f.minToHHMM(Number(summary.adjustedMin || 0) - Number(summary.totalMealDeductMin || 0), true)}</strong></div>
      <div class="calc-row"><span>Calculated Deduction</span><strong>${(Number(summary.deductionAmount || 0) + Number(summary.mealDeductionAmount || 0)) > 0 ? f.money(-(Number(summary.deductionAmount || 0) + Number(summary.mealDeductionAmount || 0))) : '$0.00'}</strong></div>
    </div>
  `;

  const pgoFooter = () => `
    <div style="margin-top:20px;padding-top:10px;border-top:1px solid #d1d5db;">
      <div style="font-weight:700;color:#16a34a;margin-bottom:14px;">PaperlessGo</div>
      <div style="display:flex;justify-content:space-between;gap:24px;font-size:12px;">
        <div style="flex:1;border-top:1px solid #9ca3af;padding-top:4px;">Prepared by</div>
        <div style="flex:1;border-top:1px solid #9ca3af;padding-top:4px;">Checked by</div>
        <div style="flex:1;border-top:1px solid #9ca3af;padding-top:4px;">Approved by</div>
      </div>
    </div>
  `;

  const renderSingleTimecard = (emp, isLast) => {
    const cols = TIMECARD_COLS.filter(c => activeColSet.has(c.key));
    const rows = tcsInRange.filter(t => String(t.empId) === String(emp.empId));
    const summary = window.RulesEngine.computeExecutiveSummary(rows, emp, effRules, getEmpWaivedDays(emp.empId));
    const totalPto = rows.reduce((s, r) => s + Number(r.ptoMin || 0), 0);
    const totalSl = rows.reduce((s, r) => s + Number(r.slMin || 0), 0);
    const totalLwp = rows.reduce((s, r) => s + Number(r.lwpMin || 0), 0);

    const cellVal = (r, c, key) => {
      switch (key) {
        case 'date': return f.esc(f.dateWithDay(r.date));
        case 'shift': return f.esc(r.shiftType);
        case 'clockIn': return f.esc(r.clockIn ? f.roundTimeHHMM(r.clockIn) : '-');
        case 'clockOut': return f.esc(r.clockOut ? f.roundTimeHHMM(r.clockOut) : '-');
        case 'status': return f.esc(c.status);
        case 'total': return f.minToHHMM(c.totalMin);
        case 'extra': return c.extraMin ? f.minToHHMM(c.extraMin) : '-';
        case 'late': return c.lateMin ? f.minToHHMM(c.lateMin) : '-';
        case 'early': return c.earlyMin ? f.minToHHMM(c.earlyMin) : '-';
        case 'pto': return r.ptoMin ? f.minToHHMM(r.ptoMin) : '-';
        case 'sl': return r.slMin ? f.minToHHMM(r.slMin) : '-';
        case 'lwp': return r.lwpMin ? f.minToHHMM(r.lwpMin) : '-';
        case 'remarks': {
          const baseText = String(r.remarks || '').trim();
          const rowDocs = window.DocsHelper ? window.DocsHelper.matching({ empId: emp.empId, cycleId: cyc.cycleId, date: r.date }) : [];
          if (!rowDocs.length) return f.esc(baseText);
          if (rowDocs.length === 1 && rowDocs[0].driveUrl) {
            const label = baseText || rowDocs[0].category || rowDocs[0].fileName || 'Doc';
            return `<a href="${f.esc(rowDocs[0].driveUrl)}" target="_blank" rel="noopener" title="${f.esc(rowDocs[0].fileName || label)}" style="color:#000000;text-decoration:underline;">${f.esc(label)}</a>`;
          }
          const linksHtml = rowDocs.filter(d => d.driveUrl).map(d =>
            `<a href="${f.esc(d.driveUrl)}" target="_blank" rel="noopener" title="${f.esc(d.fileName || '')}" style="color:#000000;text-decoration:underline;">${f.esc(d.category || d.fileName || 'Doc')}</a>`
          ).join(', ');
          return baseText ? `${f.esc(baseText)} (${linksHtml})` : linksHtml;
        }
        default: return '';
      }
    };

    const footVal = (key, idx) => {
      if (idx === 0) return `Total (${summary.workedDays}d)`;
      if (key === 'total') return f.minToHHMM(summary.totalWorkMin);
      if (key === 'extra') return f.minToHHMM(summary.totalExtraMin);
      if (key === 'late') return f.minToHHMM(summary.totalLateMin);
      if (key === 'early') return f.minToHHMM(summary.totalEarlyMin);
      if (key === 'pto') return totalPto ? f.minToHHMM(totalPto) : '-';
      if (key === 'sl') return totalSl ? f.minToHHMM(totalSl) : '-';
      if (key === 'lwp') return totalLwp ? f.minToHHMM(totalLwp) : '-';
      return '';
    };

    return `
      <div style="${isLast ? '' : 'page-break-after:always;margin-bottom:28px;padding-bottom:20px;border-bottom:2px dashed #d1d5db;'}">
        <h1 style="margin-bottom:2px;">${f.esc(coFull)} — ${f.esc(emp.fullName)}</h1>
        <div style="font-size:15px;font-weight:700;color:#1e7bb8;margin-bottom:6px;">Timecard Report${f.esc(shiftLabel)}</div>
        <div class="meta"><strong>Employee:</strong> <span class="emp-name">${f.esc(emp.fullName)}</span> (${f.esc(emp.empId)}) · <strong>Type:</strong> ${f.esc(emp.designation)} · <strong>Shift:</strong> ${f.esc(emp.shiftType)} · <strong>Period:</strong> ${f.esc(dateTag)} · <strong>Docs:</strong> ${window.DocsHelper.linksHtml({ empId: emp.empId, cycleId: cyc.cycleId })}</div>
        <table>
          <thead><tr>${cols.map(col => `<th class="${col.cls}">${f.esc(col.label)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.length ? rows.map(r => {
              const c = window.RulesEngine.computeRow(r, emp, effRules, getDayWaive(emp.empId, r.date));
              return `<tr>${cols.map(col => `<td class="${col.cls}">${cellVal(r, c, col.key)}</td>`).join('')}</tr>`;
            }).join('') : `<tr><td colspan="${cols.length}" class="muted">No timecard records for this period.</td></tr>`}
          </tbody>
          ${cols.length ? `<tfoot><tr>${cols.map((col, idx) => `<th class="${col.cls}">${footVal(col.key, idx)}</th>`).join('')}</tr></tfoot>` : ''}
        </table>
        ${showCalc && isExecEmp(emp) ? renderCalcBox(summary, emp) : ''}
        ${pgoFooter()}
      </div>`;
  };

  const buildReportBody = () => {
    // 1. Timecard Report (Single / Batch / By Type)
    if (reportType === 'individual') {
      if (!targetEmps.length) {
        return { title: 'Timecard Report', html: '<p class="muted">No employees match the current Shift / Type filter.</p>', landscape: activeColSet.size > 9 };
      }
      const html = targetEmps.map((emp, idx) => renderSingleTimecard(emp, idx === targetEmps.length - 1)).join('');
      const modeName = genMode === 'single' ? targetEmps[0].fullName : genMode === 'by_type' ? `ByType (${[...selectedTypes].join(', ')})` : 'Batch All';
      return { title: `${coFull} Timecard - ${modeName} (${dateTag})`, html, landscape: activeColSet.size > 9 };
    }

    // 2. Executive Discrepancy Report (3 Parts + Dynamic Columns)
    if (reportType === 'exec_disc') {
      const colsFull = EXEC_DISC_COLS.filter(c => activeColSet.has(c.key));
      const execRows = tcsInRange.map(r => {
        const emp = empsAll.find(e => String(e.empId).trim() === String(r.empId || '').trim());
        return { r, emp, c: window.RulesEngine.computeRow(r, emp, effRules, getDayWaive(r.empId, r.date)) };
      }).filter(x => isExecEmp(x.emp) && !x.c.noPunchRequired);

      const lateEarly = execRows.filter(x => x.c.status === 'Present' && (x.c.lateMin > 0 || x.c.earlyMin > 0));
      const isSinglePunch = (x) => ['In Punch Miss', 'Out Punch Miss', 'Missed Punch'].includes(x.c.status) || (!!x.r.clockIn !== !!x.r.clockOut);
      const singlePunch = execRows.filter(isSinglePunch);
      const absent = execRows.filter(x => x.c.status === 'Absent');

      const mapVal = ({ r, c }, key) => ({
        fullName: f.esc(r.fullName), date: f.esc(f.dateWithDay(r.date)), clockIn: f.esc(r.clockIn ? f.roundTimeHHMM(r.clockIn) : '-'),
        clockOut: f.esc(r.clockOut ? f.roundTimeHHMM(r.clockOut) : '-'), total: f.minToHHMM(c.totalMin),
        extra: c.extraMin ? f.minToHHMM(c.extraMin) : '-', late: c.lateMin ? f.minToHHMM(c.lateMin) : '-',
        early: c.earlyMin ? f.minToHHMM(c.earlyMin) : '-', remarks: f.esc(r.remarks || (['In Punch Miss','Out Punch Miss'].includes(c.status) ? c.status : ''))
      }[key] ?? '');

      const title = `${coPrefix}, Executive (${dateTag})${shiftLabel} Daily Attendance Discrepancy report`;
      const html = `
        <h1>Daily Attendance Discrepancy report - Executives${f.esc(shiftLabel)}</h1>
        <div class="meta"><strong>Company:</strong> ${f.esc(coFull)} · <strong>Date:</strong> ${f.esc(dateTag)} · <strong>File Format:</strong> ${f.esc(title)}</div>

        <h3 style="margin:14px 0 6px;">1. Late In &amp; Early Out</h3>
        <table>
          <thead><tr>${colsFull.map(col => `<th class="${col.cls}">${f.esc(col.label)}</th>`).join('')}</tr></thead>
          <tbody>${lateEarly.length ? lateEarly.map(x => `<tr>${colsFull.map(col => `<td class="${col.cls}">${mapVal(x, col.key)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${colsFull.length}" class="muted">No Late In / Early Out Issue.</td></tr>`}</tbody>
        </table>

        <h3 style="margin:18px 0 6px;">2. Single Punch Issue</h3>
        <table>
          <thead><tr>${colsFull.map(col => `<th class="${col.cls}">${f.esc(col.label)}</th>`).join('')}</tr></thead>
          <tbody>${singlePunch.length ? singlePunch.map(x => `<tr>${colsFull.map(col => `<td class="${col.cls}">${mapVal(x, col.key)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${colsFull.length}" class="muted">No Single Punch Issue</td></tr>`}</tbody>
        </table>

        <h3 style="margin:18px 0 6px;">3. Absent Issue</h3>
        <table>
          <thead><tr><th>Full name</th><th>Date</th><th>Comments</th></tr></thead>
          <tbody>${absent.length ? absent.map(({ r }) => `<tr><td>${f.esc(r.fullName)}</td><td>${f.esc(f.dateWithDay(r.date))}</td><td>${f.esc(r.remarks || '')}</td></tr>`).join('') : `<tr><td colspan="3" class="muted">No Absent Issue</td></tr>`}</tbody>
        </table>
        ${pgoFooter()}
      `;
      return { title, html, landscape: true };
    }

    // 3. Worker Discrepancy Report (3 Parts + Dynamic Columns)
    if (reportType === 'worker_disc') {
      const colsDaily = WORKER_DISC_COLS.filter(c => activeColSet.has(c.key));
      const workerRows = tcsInRange.map(r => {
        const emp = empsAll.find(e => String(e.empId).trim() === String(r.empId || '').trim());
        return { r, emp, c: window.RulesEngine.computeRow(r, emp, effRules, getDayWaive(r.empId, r.date)) };
      }).filter(x => x.emp && !isExecEmp(x.emp) && !x.c.noPunchRequired);

      const absent = workerRows.filter(x => x.c.status === 'Absent');
      const isSinglePunchW = (x) => ['In Punch Miss', 'Out Punch Miss', 'Missed Punch'].includes(x.c.status) || (!!x.r.clockIn !== !!x.r.clockOut);
      const singlePunch = workerRows.filter(isSinglePunchW);
      const dailyPresent = workerRows.filter(x => x.c.status === 'Present' && x.r.clockIn && x.r.clockOut);

      const mapVal = ({ r, c }, key) => ({
        fullName: f.esc(r.fullName), date: f.esc(f.dateWithDay(r.date)), clockIn: f.esc(r.clockIn ? f.roundTimeHHMM(r.clockIn) : '-'),
        clockOut: f.esc(r.clockOut ? f.roundTimeHHMM(r.clockOut) : '-'), total: f.minToHHMM(c.totalMin), remarks: f.esc(r.remarks || (['In Punch Miss','Out Punch Miss'].includes(c.status) ? c.status : ''))
      }[key] ?? '');

      const title = `${coPrefix}, Workers (${dateTag})${shiftLabel} Daily Attendance Discrepancy report`;
      const html = `
        <h1>Daily Attendance Discrepancy report - Workers${f.esc(shiftLabel)}</h1>
        <div class="meta"><strong>Company:</strong> ${f.esc(coFull)} · <strong>As of:</strong> ${f.esc(dateTag)} · <strong>File Format:</strong> ${f.esc(title)}</div>

        <h3 style="margin:14px 0 6px;">1. Absent Issue</h3>
        <table>
          <thead><tr><th>Full name</th><th>Date</th><th>Comments</th></tr></thead>
          <tbody>${absent.length ? absent.map(({ r }) => `<tr><td>${f.esc(r.fullName)}</td><td>${f.esc(f.dateWithDay(r.date))}</td><td>${f.esc(r.remarks || '')}</td></tr>`).join('') : `<tr><td colspan="3" class="muted">No Absent Issue</td></tr>`}</tbody>
        </table>

        <h3 style="margin:18px 0 6px;">2. Single Punch Issue</h3>
        <table>
          <thead><tr><th>Full name</th><th>Date</th><th>Clock In</th><th>Clock Out</th><th>Comment</th></tr></thead>
          <tbody>${singlePunch.length ? singlePunch.map(({ r, c }) => `<tr><td>${f.esc(r.fullName)}</td><td>${f.esc(f.dateWithDay(r.date))}</td><td>${f.esc(r.clockIn ? f.roundTimeHHMM(r.clockIn) : '-')}</td><td>${f.esc(r.clockOut ? f.roundTimeHHMM(r.clockOut) : '-')}</td><td>${f.esc(r.remarks ? `${c.status} — ${r.remarks}` : c.status)}</td></tr>`).join('') : `<tr><td colspan="5" class="muted">No Single Punch Issue</td></tr>`}</tbody>
        </table>

        <h3 style="margin:18px 0 6px;">3. Daily Attendance</h3>
        <table>
          <thead><tr>${colsDaily.map(col => `<th class="${col.cls}">${f.esc(col.label)}</th>`).join('')}</tr></thead>
          <tbody>${dailyPresent.length ? dailyPresent.map(x => `<tr>${colsDaily.map(col => `<td class="${col.cls}">${mapVal(x, col.key)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${colsDaily.length}" class="muted">No Daily Attendance records for this filter.</td></tr>`}</tbody>
        </table>
        ${pgoFooter()}
      `;
      return { title, html, landscape: false };
    }

    // 4. Workers Timesheet Report (Cycle Grid)
    if (reportType === 'worker_timesheet') {
      const workers = genMode === 'by_type'
        ? empsByShift.filter(e => selectedTypes.has(String(e.designation || 'Worker')))
        : empsByShift.filter(e => !isExecEmp(e));
      const dates = enumerateDates(dateFrom, dateTo);
      const title = `${coFull} Workers Time Sheet${shiftLabel} (${dateTag})`;
      const html = `
        <h1>${f.esc(coFull)}<br/>Workers Time Sheet${f.esc(shiftLabel)} — Duration: ${f.esc(dateTag)}</h1>
        <table>
          <thead><tr><th>Name</th><th>Types</th>${dates.map(d => `<th class="num">${f.esc(formatDayShort(d))}</th>`).join('')}<th class="num">Total Hours/Day</th></tr></thead>
          <tbody>
            ${workers.length ? workers.map(e => {
              let sumMin = 0, workedDays = 0;
              const isFixed = e.payType === 'CycleFixed' || e.payType === 'Fixed' || e.payType === 'Monthly';
              const cells = dates.map(d => {
                const rec = tcsInRange.find(t => String(t.empId) === String(e.empId) && t.date === d);
                if (!rec) return `<td class="num muted">OFF</td>`;
                const c = window.RulesEngine.computeRow(rec, e, effRules, getDayWaive(e.empId, rec.date));
                if (c.totalMin > 0) { sumMin += c.totalMin; workedDays += 1; return `<td class="num">${f.minToHHMM(c.totalMin)}</td>`; }
                const tag = c.status === 'Absent' ? 'ABSENT' : c.status === 'In Punch Miss' ? 'IN MP' : c.status === 'Out Punch Miss' ? 'OUT MP' : c.status === 'Missed Punch' ? 'MP' : c.status;
                return `<td class="num muted">${f.esc(tag)}</td>`;
              }).join('');
              return `<tr><td><span class="emp-name">${f.esc(e.fullName)}</span></td><td>${isFixed ? 'Fixed' : 'Hourly'}</td>${cells}<td class="num"><strong>${isFixed ? `${f.minToHHMM(sumMin)}, ${workedDays} days` : f.minToHHMM(sumMin)}</strong></td></tr>`;
            }).join('') : `<tr><td colspan="${dates.length + 3}" class="muted">No employees match this filter.</td></tr>`}
          </tbody>
        </table>
        ${pgoFooter()}
      `;
      return { title, html, landscape: true };
    }

    // 5. All Staff Attendance Matrix (sortable)
    const S = window.TableSort;
    const dates = [...new Set(tcsInRange.map(t => t.date))].sort();
    const list = genMode === 'by_type'
      ? empsByShift.filter(e => selectedTypes.has(String(e.designation || 'Worker')))
      : empsByShift;
    const matrixRows = list.map(e => {
      let sum = 0;
      const dayMap = {};
      dates.forEach(d => {
        const rec = tcsInRange.find(t => String(t.empId) === String(e.empId) && t.date === d);
        if (!rec) { dayMap[d] = { html: '<td style="text-align:center;">-</td>', sortVal: -1 }; return; }
        const c = window.RulesEngine.computeRow(rec, e, effRules, getDayWaive(e.empId, rec.date));
        sum += c.totalMin;
        const txt = c.totalMin > 0 ? f.minToHHMM(c.totalMin) : f.esc(c.status);
        dayMap[d] = { html: `<td class="num">${txt}</td>`, sortVal: c.totalMin > 0 ? c.totalMin : 0 };
      });
      return { emp: e, dayMap, totalMin: sum };
    });
    const matrixGetters = {
      emp: r => r.emp.fullName || '',
      type: r => r.emp.designation || '',
      shift: r => r.emp.shiftType || '',
      total: r => r.totalMin
    };
    dates.forEach(d => { matrixGetters['d_' + d] = r => r.dayMap[d].sortVal; });
    const sortedMatrix = S ? S.apply(matrixRows, 'matrix', matrixGetters) : matrixRows;
    const html = `
      <h1>Attendance Matrix Grid — ${f.esc(coFull)}${f.esc(shiftLabel)}</h1>
      <div class="meta">Period: ${f.esc(dateTag)}</div>
      <table><thead><tr>${S ? S.th('Employee', 'matrix', 'emp') : '<th>Employee</th>'}${S ? S.th('Type', 'matrix', 'type') : '<th>Type</th>'}${S ? S.th('Shift', 'matrix', 'shift') : '<th>Shift</th>'}${dates.map(d => S ? S.th(f.esc(d.slice(5)), 'matrix', 'd_' + d) : `<th>${f.esc(d.slice(5))}</th>`).join('')}${S ? S.th('Total Hrs', 'matrix', 'total', 'num') : '<th class="num">Total Hrs</th>'}</tr></thead>
      <tbody>${sortedMatrix.map(r => {
        const cells = dates.map(d => r.dayMap[d].html).join('');
        return `<tr><td><span class="emp-name">${f.esc(r.emp.fullName)}</span></td><td style="text-align:center;">${f.esc(r.emp.designation)}</td><td style="text-align:center;">${f.esc(r.emp.shiftType)}</td>${cells}<td class="num"><strong>${f.minToHHMM(r.totalMin)}</strong></td></tr>`;
      }).join('')}</tbody></table>
      ${pgoFooter()}`;
    return { title: `${cyc.cycleId}${shiftLabel} Attendance Grid`, html, landscape: true };
  };

  const preview = buildReportBody();

  container.innerHTML = `
    <div class="card mb-sm">
      <div class="row between wrap gap-sm mb-sm">
        <div class="row gap-sm wrap">
          <select id="rpType" class="input input-sm">
            <option value="individual" ${reportType === 'individual' ? 'selected' : ''}>Timecard Report (Single / Batch / By Type)</option>
            <option value="exec_disc" ${reportType === 'exec_disc' ? 'selected' : ''}>Executive Discrepancy Report (3 Parts)</option>
            <option value="worker_disc" ${reportType === 'worker_disc' ? 'selected' : ''}>Worker Discrepancy Report (3 Parts)</option>
            <option value="worker_timesheet" ${reportType === 'worker_timesheet' ? 'selected' : ''}>Workers Timesheet Report (Cycle Grid)</option>
            <option value="matrix" ${reportType === 'matrix' ? 'selected' : ''}>All Staff Attendance Matrix</option>
          </select>

          <select id="rpShift" class="input input-sm">
            <option value="ALL" ${shiftFilter === 'ALL' ? 'selected' : ''}>All Shifts</option>
            <option value="Day" ${shiftFilter === 'Day' ? 'selected' : ''}>Day Shift Only</option>
            <option value="Night" ${shiftFilter === 'Night' ? 'selected' : ''}>Night Shift Only</option>
          </select>

          <label class="row gap-xs tiny muted">From <input type="date" id="rpFrom" class="input input-sm" value="${f.esc(dateFrom)}" /></label>
          <label class="row gap-xs tiny muted">To <input type="date" id="rpTo" class="input input-sm" value="${f.esc(dateTo)}" /></label>
        </div>
        <div class="row gap-xs wrap">
          ${reportType === 'individual' ? `<button id="downloadSeparatePdfsBtn" class="btn btn-sky btn-sm">Download Separate PDF${targetEmps.length > 1 ? `s (${targetEmps.length})` : ''}</button>` : ''}
          <button id="printReportBtn" class="btn btn-primary btn-sm">Print Preview</button>
        </div>
      </div>

      ${(reportType === 'individual' || reportType === 'worker_timesheet' || reportType === 'matrix') ? `
        <div class="row gap-sm wrap mb-sm" style="padding:8px 10px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
          <span class="tiny"><strong>Mode:</strong></span>
          <label class="row gap-xs tiny"><input type="radio" name="rpGenMode" value="single" ${genMode === 'single' ? 'checked' : ''} ${reportType !== 'individual' ? 'disabled' : ''} /> Single</label>
          <label class="row gap-xs tiny"><input type="radio" name="rpGenMode" value="by_type" ${genMode === 'by_type' ? 'checked' : ''} /> By Type (Multi-select)</label>
          <label class="row gap-xs tiny"><input type="radio" name="rpGenMode" value="batch" ${genMode === 'batch' ? 'checked' : ''} /> Batch (All Matching)</label>

          ${reportType === 'individual' && genMode === 'single' ? `
            <select id="rpEmp" class="input input-sm">
              ${empsByShift.map(e => `<option value="${f.esc(e.empId)}" ${e.empId === selectedEmpId ? 'selected' : ''}>${f.esc(e.fullName)} (${f.esc(e.designation)} · ${f.esc(e.shiftType)})</option>`).join('')}
            </select>
          ` : ''}

          ${genMode === 'by_type' ? `
            <div class="row gap-xs wrap">
              <button type="button" id="rpTypeAll" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">All</button>
              <button type="button" id="rpTypeNone" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">Clear</button>
              ${availableTypes.map(t => `
                <label class="row gap-xs tiny" style="background:#fff;padding:3px 8px;border-radius:6px;border:1px solid #cbd5e1;cursor:pointer;">
                  <input type="checkbox" data-rp-type="${f.esc(t)}" ${selectedTypes.has(t) ? 'checked' : ''} /> ${f.esc(t)}
                </label>`).join('')}
            </div>
          ` : ''}

          ${reportType === 'individual' ? `
            <label class="row gap-xs tiny" style="background:var(--sky-soft);padding:4px 9px;border-radius:7px;border:1px solid var(--sky-border);cursor:pointer;">
              <input type="checkbox" id="rpShowCalc" ${showCalc ? 'checked' : ''} />
              Show Hour Calculation Summary below report
            </label>
          ` : ''}
        </div>
      ` : ''}

      ${activeColDefs.length ? `
        <div class="row gap-xs wrap" style="padding:8px 10px;background:#f0fdf4;border-radius:8px;border:1px solid #bbf7d0;">
          <span class="tiny"><strong>Columns:</strong></span>
          ${activeColDefs.map(col => `
            <label class="row gap-xs tiny" style="background:#fff;padding:2px 7px;border-radius:5px;border:1px solid #cbd5e1;cursor:pointer;">
              <input type="checkbox" data-rp-col="${col.key}" ${activeColSet.has(col.key) ? 'checked' : ''} /> ${f.esc(col.label)}
            </label>`).join('')}
          <button type="button" id="colPresetAll" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">Select All</button>
          <button type="button" id="colPresetNone" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">Clear</button>
          ${reportType === 'individual' ? `
            <button type="button" id="colPresetNoLeave" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">Hide PTO/SL/LWP</button>
            <button type="button" id="colPresetWithLeave" class="btn btn-sky btn-sm" style="padding:2px 8px;font-size:11px;">Show PTO/SL/LWP</button>
          ` : ''}
        </div>
      ` : ''}
    </div>

    <div class="card table-wrap" id="reportPreviewBox">
      ${preview.html}
    </div>
  `;

  document.getElementById('rpType').addEventListener('change', e => { window._reportType = e.target.value; window.Views.reports(container); });
  document.getElementById('rpShift').addEventListener('change', e => { window._reportShift = e.target.value; window.Views.reports(container); });
  document.getElementById('rpFrom').addEventListener('change', e => { window._reportFrom = e.target.value; window.Views.reports(container); });
  document.getElementById('rpTo').addEventListener('change', e => { window._reportTo = e.target.value; window.Views.reports(container); });
  document.getElementById('rpEmp')?.addEventListener('change', e => { window._reportEmpId = e.target.value; window.Views.reports(container); });
  document.getElementById('rpShowCalc')?.addEventListener('change', e => { st.reportShowCalc = e.target.checked; window.Views.reports(container); });

  document.querySelectorAll('input[name="rpGenMode"]').forEach(el => {
    el.addEventListener('change', () => { window._reportGenMode = el.value; window.Views.reports(container); });
  });
  document.querySelectorAll('[data-rp-type]').forEach(el => {
    el.addEventListener('change', () => {
      if (el.checked) selectedTypes.add(el.dataset.rpType);
      else selectedTypes.delete(el.dataset.rpType);
      window.Views.reports(container);
    });
  });
  document.querySelectorAll('[data-rp-col]').forEach(el => {
    el.addEventListener('change', () => {
      if (el.checked) activeColSet.add(el.dataset.rpCol);
      else activeColSet.delete(el.dataset.rpCol);
      window.Views.reports(container);
    });
  });

  document.getElementById('rpTypeAll')?.addEventListener('click', () => {
    window._reportSelectedTypes = new Set(availableTypes);
    window.Views.reports(container);
  });
  document.getElementById('rpTypeNone')?.addEventListener('click', () => {
    window._reportSelectedTypes = new Set();
    window.Views.reports(container);
  });
  document.getElementById('colPresetAll')?.addEventListener('click', () => {
    window._reportColState[reportType] = new Set(activeColDefs.map(c => c.key));
    window.Views.reports(container);
  });
  document.getElementById('colPresetNone')?.addEventListener('click', () => {
    window._reportColState[reportType] = new Set();
    window.Views.reports(container);
  });
  document.getElementById('colPresetNoLeave')?.addEventListener('click', () => {
    ['pto', 'sl', 'lwp'].forEach(k => activeColSet.delete(k));
    window.Views.reports(container);
  });
  document.getElementById('colPresetWithLeave')?.addEventListener('click', () => {
    ['pto', 'sl', 'lwp'].forEach(k => activeColSet.add(k));
    window.Views.reports(container);
  });

  document.getElementById('downloadSeparatePdfsBtn')?.addEventListener('click', () => {
    if (!targetEmps.length) return f.toast('No employees selected.', true);
    const cols = TIMECARD_COLS.filter(c => activeColSet.has(c.key));
    let count = 0;
    targetEmps.forEach((emp, i) => {
      const rows = tcsInRange.filter(t => String(t.empId) === String(emp.empId));
      const summary = window.RulesEngine.computeExecutiveSummary(rows, emp, effRules, getEmpWaivedDays(emp.empId));
      const totalPto = rows.reduce((s, r) => s + Number(r.ptoMin || 0), 0);
      const totalSl = rows.reduce((s, r) => s + Number(r.slMin || 0), 0);
      const totalLwp = rows.reduce((s, r) => s + Number(r.lwpMin || 0), 0);

      const valFor = (r, c, key) => ({
        date: f.dateWithDay(r.date), shift: r.shiftType, clockIn: r.clockIn ? f.roundTimeHHMM(r.clockIn) : '-', clockOut: r.clockOut ? f.roundTimeHHMM(r.clockOut) : '-',
        status: c.status, total: f.minToHHMM(c.totalMin), extra: c.extraMin ? f.minToHHMM(c.extraMin) : '-',
        late: c.lateMin ? f.minToHHMM(c.lateMin) : '-', early: c.earlyMin ? f.minToHHMM(c.earlyMin) : '-',
        pto: r.ptoMin ? f.minToHHMM(r.ptoMin) : '-', sl: r.slMin ? f.minToHHMM(r.slMin) : '-',
        lwp: r.lwpMin ? f.minToHHMM(r.lwpMin) : '-', remarks: r.remarks || ''
      }[key] ?? '');

      const remarksColIdx = cols.findIndex(col => col.key === 'remarks');
      const cellLinks = [];
      const body = rows.map(r => {
        const c = window.RulesEngine.computeRow(r, emp, effRules, getDayWaive(emp.empId, r.date));
        const rowLinkArr = new Array(cols.length).fill(null);
        const rowDocs = (remarksColIdx >= 0 && window.DocsHelper)
          ? window.DocsHelper.matching({ empId: emp.empId, cycleId: cyc.cycleId, date: r.date }).filter(d => d.driveUrl)
          : [];
        if (rowDocs.length) {
          rowLinkArr[remarksColIdx] = rowDocs.map(d => ({ label: d.category || d.fileName || 'Doc', url: d.driveUrl }));
        }
        cellLinks.push(rowLinkArr);
        return cols.map(col => {
          if (col.key === 'remarks' && rowDocs.length) {
            const baseText = String(r.remarks || '').trim();
            if (rowDocs.length === 1) {
              return baseText || rowDocs[0].category || rowDocs[0].fileName || 'Doc';
            }
            const labels = rowDocs.map(d => d.category || d.fileName || 'Doc').join('\n');
            return baseText ? `${baseText}\n${labels}` : labels;
          }
          return valFor(r, c, col.key);
        });
      });
      const foot = cols.map((col, idx) => {
        if (idx === 0) return `Total (${summary.workedDays}d)`;
        if (col.key === 'total') return f.minToHHMM(summary.totalWorkMin);
        if (col.key === 'extra') return f.minToHHMM(summary.totalExtraMin);
        if (col.key === 'late') return f.minToHHMM(summary.totalLateMin);
        if (col.key === 'early') return f.minToHHMM(summary.totalEarlyMin);
        if (col.key === 'pto') return totalPto ? f.minToHHMM(totalPto) : '-';
        if (col.key === 'sl') return totalSl ? f.minToHHMM(totalSl) : '-';
        if (col.key === 'lwp') return totalLwp ? f.minToHHMM(totalLwp) : '-';
        return '';
      });

      const summaryLines = (showCalc && isExecEmp(emp)) ? [
        ...(summary.totalMealDeductMin > 0 ? [
          { label: `Meal / Break Deduction (${summary.mealDeductDays}d x ${summary.mealDeductMinPerDay}m)`, value: '-' + f.minToHHMM(summary.totalMealDeductMin) },
          { label: 'Net Worked Hours (after meal ded.)', value: f.minToHHMM(summary.netWorkMin) }
        ] : []),
        { label: `Total Extra Hours (>= ${effRules.extra_work_min_minutes || 30} min/day)`, value: '+' + f.minToHHMM(summary.totalExtraMin) },
        { label: 'Total Late In', value: '-' + f.minToHHMM(summary.totalLateMin) },
        { label: 'Total Early Out', value: '-' + f.minToHHMM(summary.totalEarlyMin) },
        { label: 'Per-Cycle Exempt Waiver', value: '+' + f.minToHHMM(summary.appliedExemptMin) },
        { label: 'Adjusted Hours', value: f.minToHHMM(Number(summary.adjustedMin || 0) - Number(summary.totalMealDeductMin || 0), true) },
        { label: 'Calculated Deduction', value: (Number(summary.deductionAmount || 0) + Number(summary.mealDeductionAmount || 0)) > 0 ? f.money(-(Number(summary.deductionAmount || 0) + Number(summary.mealDeductionAmount || 0))) : '$0.00' }
      ] : null;

      setTimeout(() => {
        const ok = window.PdfExport.downloadEmployeePDF({
          filename: `${window.PdfExport.safeName(emp.fullName)}_${cyc.cycleId}_Timecard.pdf`,
          title: `${coFull} — ${emp.fullName}`,
          subtitle: `Timecard Report${shiftLabel}  |  ID: ${emp.empId} | Type: ${emp.designation} | Shift: ${emp.shiftType} | Period: ${dateTag}`,
          tables: [{ head: cols.map(col => col.label), body, foot, cellLinks }],
          summaryLines,
          landscape: cols.length > 9
        });
        if (ok) count++;
      }, i * 220);
    });
    f.toast(`Downloading ${targetEmps.length} separate PDF file${targetEmps.length > 1 ? 's' : ''}...`);
  });

  if (window.AutoTableSort) window.AutoTableSort.enhanceAll(container);
  if (window.TableSort && reportType === 'matrix') {
    window.TableSort.bind(container, 'matrix', () => window.Views.reports(container));
  }
  document.getElementById('printReportBtn').addEventListener('click', () => window.PdfExport.openPrintDocument(preview.title, preview.html, preview.landscape));
};
