/**
 * js/views/timesheet.js
 * Interactive Timesheet Editor:
 * - Select All + row checkboxes on BOTH Actual Timesheet & Import Preview tables
 * - Batch Delete Selected, Batch Set Status, Batch Set Shift (filtered rows only)
 * - Automatic 1-click Undo button (CycleUndo stack)
 * - Rounded HH:MM times (no seconds), bold .emp-name, clickable column sorting
 * - Multi-select employee filter dropdown (click text = solo; tick = multi; sticky All/Clear/Apply)
 */
window.Views = window.Views || {};
window.Views.timesheet = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const U = window.CycleUndo;
  // Preserve page + inner table scroll position across re-renders (e.g. checkboxes, dropdowns, edits)
  const _prevTsWrap = container.querySelector('.ts-sticky-wrap');
  const _savedTsScroll = _prevTsWrap ? { top: _prevTsWrap.scrollTop, left: _prevTsWrap.scrollLeft } : null;
  const _savedWinScroll = { x: window.scrollX || 0, y: window.scrollY || 0 };

  const cyc = st.activeCycle;
  if (!cyc) {
    container.innerHTML = `<div class="card"><p class="muted">Select or create a pay cycle from <strong>Dashboard &amp; Cycles</strong> first.</p></div>`;
    return;
  }

  const locked = !window.Auth.canEditCycle(cyc);
  const canLockDay = !locked && window.Auth.hasRole('CHECKER');
  const canUnlockDay = !locked && window.Auth.hasRole('APPROVER');
  const canSubmitToChecker = window.Auth.hasRole('MAKER') && cyc.status === 'DRAFT';
  const effRules = window.RulesEngine.getCycleRules(cyc, st.rules);
  const waiverReasons = window.RulesEngine.getWaiverReasons(effRules);
  cyc.payrollOverrides = cyc.payrollOverrides || {};
  const getDayWaive = (empId, date) => (cyc.payrollOverrides[empId]?.waivedDays?.[date]) || '';
  const lockMsg = cyc.status === 'APPROVED_LOCKED'
    ? 'Approved & Locked (Approver/Admin only)'
    : 'Submitted to Checker (Maker is view-only)';
  const rows = cyc.timecards || [];

  window._tsFilter = window._tsFilter || { q: '', empIds: new Set(), shift: 'ALL', status: 'ALL', designation: 'ALL', groupBy: 'NONE', date: '', issuesOnly: false };
  if (!window._tsFilter.designation) window._tsFilter.designation = 'ALL';
  if (!window._tsFilter.groupBy) window._tsFilter.groupBy = 'NONE';
  if (!window._tsFilter.lockStatus) window._tsFilter.lockStatus = 'ALL';
  window._tsCollapsedGroups = window._tsCollapsedGroups instanceof Set ? window._tsCollapsedGroups : new Set();
  const tf = window._tsFilter;
  if (!(tf.empIds instanceof Set)) tf.empIds = new Set();

  window._tsSelected = window._tsSelected instanceof Set ? window._tsSelected : new Set();
  const tsSel = window._tsSelected;
  // Prune stale indices
  [...tsSel].forEach(idx => { if (idx < 0 || idx >= rows.length) tsSel.delete(idx); });

  window._pvSelected = window._pvSelected instanceof Set ? window._pvSelected : new Set();
  const pvSel = window._pvSelected;

  const cycleEmpOptions = (() => {
    const map = new Map();
    rows.forEach(t => { if (t.empId) map.set(String(t.empId), String(t.fullName || t.empId)); });
    st.employees.filter(e => e.company === cyc.company).forEach(e => { if (!map.has(String(e.empId))) map.set(String(e.empId), e.fullName); });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  })();
  const empFilterLabel = tf.empIds.size === 0 ? 'All Employees' : `${tf.empIds.size} Selected`;
  const getDesig = (emp) => String(emp?.designation || emp?.payType || 'Unassigned').trim() || 'Unassigned';
  const desigOptions = [...new Set(
    st.employees.filter(e => e.company === cyc.company).map(getDesig)
      .concat(rows.map(t => getDesig(st.employees.find(e => e.empId === String(t.empId)))))
  )].sort((a, b) => a.localeCompare(b));

  const rawEntries = rows.map((t, i) => {
    const emp = st.employees.find(e => e.empId === String(t.empId));
    const c = window.RulesEngine.computeRow(t, emp, effRules, getDayWaive(t.empId, t.date));
    return { t, i, emp, c };
  }).filter(({ t, emp, c }) => {
    if (tf.q) {
      const q = tf.q.toLowerCase();
      if (!String(t.fullName || '').toLowerCase().includes(q) && !String(t.empId || '').toLowerCase().includes(q)) return false;
    }
    if (tf.empIds.size > 0 && !tf.empIds.has(String(t.empId))) return false;
    if (tf.designation !== 'ALL' && getDesig(emp) !== tf.designation) return false;
    if (tf.shift !== 'ALL' && String(t.shiftType || 'Day') !== tf.shift) return false;
    if (tf.status !== 'ALL' && c.status !== tf.status) return false;
    if (tf.lockStatus === 'LOCKED' && t.dayStatus !== 'CHECKED_LOCKED') return false;
    if (tf.lockStatus === 'OPEN' && t.dayStatus === 'CHECKED_LOCKED') return false;
    if (tf.date && t.date !== tf.date) return false;
    if (tf.issuesOnly && !(c.lateMin > 0 || c.earlyMin > 0 || ['Absent', 'In Punch Miss', 'Out Punch Miss', 'Missed Punch'].includes(c.status))) return false;
    return true;
  });

  const filteredEntries = S.apply(rawEntries, 'timesheet', {
    emp: x => x.t.fullName || '',
    date: x => x.t.date || '',
    shift: x => x.t.shiftType || 'Day',
    clockIn: x => f.roundTimeHHMM(x.t.clockIn || ''),
    clockOut: x => f.roundTimeHHMM(x.t.clockOut || ''),
    status: x => x.c.status || '',
    total: x => Number(x.c.totalMin || 0),
    late: x => Number(x.c.lateMin || 0),
    early: x => Number(x.c.earlyMin || 0),
    extra: x => Number(x.c.extraMin || 0),
    remarks: x => x.t.remarks || ''
  });

  const visibleIndices = filteredEntries.map(x => x.i);
  const selectedVisible = visibleIndices.filter(i => tsSel.has(i));
  const allVisibleSelected = visibleIndices.length > 0 && selectedVisible.length === visibleIndices.length;

  const undoCount = U.count(cyc);
  const preview = st.pendingImportPreview && st.pendingImportPreview.cycleId === cyc.cycleId ? st.pendingImportPreview : null;
  if (preview) {
    [...pvSel].forEach(idx => { if (idx < 0 || idx >= preview.rows.length) pvSel.delete(idx); });
  } else {
    pvSel.clear();
  }

  const computeImportSummary = (list) => {
    const dates = list.map(r => r.date).filter(Boolean).sort();
    const emps = new Set(list.map(r => String(r.empId || '')));
    let totalMin = 0, lateMin = 0, earlyMin = 0, extraMin = 0;
    list.forEach(t => {
      const emp = st.employees.find(e => e.empId === String(t.empId));
      const c = window.RulesEngine.computeRow(t, emp, effRules, getDayWaive(t.empId, t.date));
      totalMin += c.totalMin || 0;
      lateMin += c.lateMin || 0;
      earlyMin += c.earlyMin || 0;
      extraMin += c.extraMin || 0;
    });
    return {
      rowCount: list.length,
      employeeCount: emps.size,
      dateRange: dates.length ? `${dates[0]} to ${dates[dates.length - 1]}` : '—',
      totalMin, lateMin, earlyMin, extraMin
    };
  };

  const previewHtml = preview ? (() => {
    const sum = computeImportSummary(preview.rows);
    const pvAllSel = preview.rows.length > 0 && pvSel.size === preview.rows.length;
    return `
      <div class="card mb-sm" style="border-left:4px solid #38bdf8;background:#f0f9ff;">
        <div class="row between wrap gap-sm mb-sm">
          <div>
            <h3 class="card-title" style="margin:0;">Import Preview — Not Yet Counted in Actuals</h3>
            <div class="tiny muted">
              File: <strong>${f.esc(preview.fileName || 'CSV')}</strong> ·
              ${sum.rowCount} rows · ${sum.employeeCount} employees · ${f.esc(sum.dateRange)} ·
              Total ${f.minToHHMM(sum.totalMin)} (Late ${f.minToHHMM(sum.lateMin)}, Early ${f.minToHHMM(sum.earlyMin)}, Extra ${f.minToHHMM(sum.extraMin)})
            </div>
          </div>
          <div class="row gap-xs wrap">
            ${pvSel.size > 0 ? `<button id="pvBatchDeleteBtn" class="btn btn-danger btn-sm">Delete Selected (${pvSel.size})</button>` : ''}
            <input id="importReasonInput" class="input input-sm" style="width:200px;" placeholder="Import note / date batch" value="${f.esc(preview.reason || '')}" />
            <button id="submitImportBtn" class="btn btn-primary btn-sm">Submit for Approval</button>
            <button id="discardImportBtn" class="btn btn-danger btn-sm">Discard Preview</button>
          </div>
        </div>
        <div class="table-wrap" style="max-height:280px;overflow:auto;">
          <table>
            <thead>
              <tr>
                <th style="width:32px;"><input type="checkbox" id="pvSelectAll" title="Select All Preview Rows" ${pvAllSel ? 'checked' : ''} /></th>
                <th>Emp</th><th>Date</th><th>Shift</th><th>Clock In</th><th>Clock Out</th>
                <th>Status</th><th class="num">Total</th><th class="num">Late</th><th class="num">Early</th><th class="num">Extra</th><th></th>
              </tr>
            </thead>
            <tbody>
              ${preview.rows.map((t, i) => {
                const emp = st.employees.find(e => e.empId === String(t.empId));
                const c = window.RulesEngine.computeRow(t, emp, effRules, getDayWaive(t.empId, t.date));
                return `
                  <tr>
                    <td><input type="checkbox" data-pv-sel="${i}" ${pvSel.has(i) ? 'checked' : ''} /></td>
                    <td><span class="emp-name">${f.esc(t.fullName)}</span><div class="tiny muted">${f.esc(t.empId)}</div></td>
                    <td><input type="date" class="input input-sm" data-pv="${i}" data-f="date" value="${f.esc(t.date)}" /><div class="tiny muted">${f.esc(f.dateWithDay(t.date))}</div></td>
                    <td>
                      <select class="input input-sm" data-pv="${i}" data-f="shiftType">
                        <option value="Day" ${t.shiftType === 'Day' ? 'selected' : ''}>Day</option>
                        <option value="Night" ${t.shiftType === 'Night' ? 'selected' : ''}>Night</option>
                      </select>
                    </td>
                    <td><input type="time" class="input input-sm" data-pv="${i}" data-f="clockIn" value="${f.esc(f.roundTimeHHMM(t.clockIn || ''))}" /></td>
                    <td><input type="time" class="input input-sm" data-pv="${i}" data-f="clockOut" value="${f.esc(f.roundTimeHHMM(t.clockOut || ''))}" /></td>
                    <td>${f.esc(c.status)}</td>
                    <td class="num"><strong>${f.minToHHMM(c.totalMin)}</strong></td>
                    <td class="num">${c.lateMin ? f.minToHHMM(c.lateMin) : '-'}</td>
                    <td class="num">${c.earlyMin ? f.minToHHMM(c.earlyMin) : '-'}</td>
                    <td class="num">${c.extraMin ? f.minToHHMM(c.extraMin) : '-'}</td>
                    <td><button class="btn btn-sm btn-danger" data-del-pv="${i}">&times;</button></td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  })() : '';

  const tsPendingCount = window.DocsHelper ? window.DocsHelper.pendingDocs().length : 0;
  const tsCycles = [...(st.cycles || [])].sort((a, b) => String(b.StartDate || b.CycleID || '').localeCompare(String(a.StartDate || a.CycleID || '')));

  container.innerHTML = `
    <div class="card mb-sm" style="position:sticky;top:60px;z-index:25;box-shadow:0 2px 10px rgba(15,23,42,.08);">
      <div class="row between wrap gap-sm">
        <div>
          <div class="row gap-xs wrap" style="align-items:center;">
            <h3 class="card-title" style="margin:0;">Timesheet Editor</h3>
            <select id="tsCycleSwitch" class="input input-sm" style="width:auto;min-width:190px;font-weight:600;" title="Switch Company / Cycle">
              ${tsCycles.map(c => `<option value="${f.esc(c.CycleID)}" ${c.CycleID === cyc.cycleId ? 'selected' : ''}>${f.esc(c.Company)} · ${f.esc(c.CycleID)}</option>`).join('')}
            </select>
          </div>
          <div class="tiny muted">${f.esc(f.dateWithDay(cyc.startDate))} to ${f.esc(f.dateWithDay(cyc.endDate))} · ${window.Views._statusPill(cyc.status)}</div>
        </div>
        <div class="row gap-xs wrap">
          <button id="tsExportExcelBtn" class="btn btn-soft btn-sm" title="Export currently filtered rows to Excel (.xlsx / CSV)">Export Excel</button>
          <button id="tsExportPdfBtn" class="btn btn-soft btn-sm" title="Export currently filtered rows to PDF">Export PDF</button>
          <button id="tsPendingDocsBtn" class="btn btn-sky btn-sm" title="Holding tray for next week's apps or prior-week arrears">Pending Docs${tsPendingCount ? ' (' + tsPendingCount + ')' : ''}</button>
          ${!locked ? `
            <label class="btn btn-sky btn-sm" style="cursor:pointer;">
              Import Daily CSV (Preview)
              <input id="csvInput" type="file" accept=".csv" class="hidden" />
            </label>
            <button id="addPunchBtn" class="btn btn-primary btn-sm">+ Add Row</button>
            ${undoCount > 0 ? `<button id="tsUndoBtn" class="btn btn-soft btn-sm" title="Revert last change">Undo (${undoCount})</button>` : ''}
            <button id="saveTimesheetBtn" class="btn btn-primary btn-sm">Save Changes</button>
            ${canSubmitToChecker ? `<button id="submitToCheckerBtn" class="btn btn-soft btn-sm">Submit to Checker</button>` : ''}
          ` : `<span class="pill pill-amber">${f.esc(lockMsg)}</span>`}
        </div>
      </div>
    </div>

    ${previewHtml}

    <div class="card">
      <div class="row between wrap gap-sm mb-sm">
        <h4 class="card-title" style="margin:0;">Approved / Actual Cycle Timesheet (${filteredEntries.length} of ${rows.length} rows)</h4>
        <div class="row gap-xs wrap">
          <details id="tsEmpDropdown" style="position:relative;">
            <summary class="input input-sm" style="cursor:pointer;list-style:none;user-select:none;min-width:140px;display:inline-flex;align-items:center;justify-content:space-between;gap:6px;">
              <span>${f.esc(empFilterLabel)}</span><span>&#9662;</span>
            </summary>
            <div style="position:absolute;top:100%;left:0;z-index:50;background:#fff;border:1px solid #cbd5e1;border-radius:8px;box-shadow:0 8px 20px rgba(0,0,0,0.12);min-width:260px;display:flex;flex-direction:column;max-height:280px;">
              <div class="row between gap-xs" style="position:sticky;top:0;background:#fff;border-bottom:1px solid #e2e8f0;padding:8px;border-radius:8px 8px 0 0;flex-shrink:0;">
                <button type="button" id="tsEmpAll" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">Select All</button>
                <button type="button" id="tsEmpNone" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">Clear</button>
                <button type="button" id="tsEmpApply" class="btn btn-primary btn-sm" style="padding:2px 10px;font-size:11px;">Apply</button>
              </div>
              <div style="padding:6px 8px;overflow-y:auto;flex:1;">
                ${cycleEmpOptions.map(([id, name]) => `
                  <div class="row gap-xs tiny" style="padding:4px 2px;display:flex;align-items:center;">
                    <input type="checkbox" data-ts-emp="${f.esc(id)}" ${tf.empIds.has(id) ? 'checked' : ''} style="cursor:pointer;flex-shrink:0;" />
                    <span data-ts-emp-only="${f.esc(id)}" title="Click name to show only this employee" style="cursor:pointer;flex:1;padding:1px 3px;border-radius:4px;"><strong>${f.esc(name)}</strong> <span class="muted">(${f.esc(id)})</span></span>
                  </div>`).join('')}
              </div>
            </div>
          </details>
          <input id="tsFilterQ" type="text" class="input input-sm" style="width:140px;" placeholder="Search name / ID" value="${f.esc(tf.q)}" />
          <select id="tsFilterShift" class="input input-sm">
            <option value="ALL" ${tf.shift === 'ALL' ? 'selected' : ''}>All Shifts</option>
            <option value="Day" ${tf.shift === 'Day' ? 'selected' : ''}>Day</option>
            <option value="Night" ${tf.shift === 'Night' ? 'selected' : ''}>Night</option>
          </select>
          <select id="tsFilterDesig" class="input input-sm" title="Filter by Designation / Type">
            <option value="ALL" ${tf.designation === 'ALL' ? 'selected' : ''}>All Types</option>
            ${desigOptions.map(d => `<option value="${f.esc(d)}" ${tf.designation === d ? 'selected' : ''}>${f.esc(d)}</option>`).join('')}
          </select>
          <select id="tsFilterStatus" class="input input-sm">
            <option value="ALL" ${tf.status === 'ALL' ? 'selected' : ''}>All Status</option>
            ${['Present', 'Absent', 'In Punch Miss', 'Out Punch Miss', 'PTO', 'SL', 'LWP', 'OFF'].map(s => `<option value="${s}" ${tf.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <select id="tsGroupBy" class="input input-sm" title="Group rows (like Google Sheets)">
            <option value="NONE" ${tf.groupBy === 'NONE' ? 'selected' : ''}>Group: None</option>
            <option value="emp" ${tf.groupBy === 'emp' ? 'selected' : ''}>Group: Employee</option>
            <option value="desig" ${tf.groupBy === 'desig' ? 'selected' : ''}>Group: Designation / Type</option>
            <option value="date" ${tf.groupBy === 'date' ? 'selected' : ''}>Group: Date</option>
            <option value="shift" ${tf.groupBy === 'shift' ? 'selected' : ''}>Group: Shift</option>
            <option value="status" ${tf.groupBy === 'status' ? 'selected' : ''}>Group: Status</option>
          </select>
          <select id="tsFilterLock" class="input input-sm" title="Filter by daily lock status">
            <option value="ALL" ${tf.lockStatus === 'ALL' ? 'selected' : ''}>All Lock Status</option>
            <option value="LOCKED" ${tf.lockStatus === 'LOCKED' ? 'selected' : ''}>Locked Only</option>
            <option value="OPEN" ${tf.lockStatus === 'OPEN' ? 'selected' : ''}>Unlocked Only</option>
          </select>
          <input id="tsFilterDate" type="date" class="input input-sm" value="${f.esc(tf.date)}" />
          <label class="row gap-xs tiny" style="background:var(--sky-soft);padding:4px 8px;border-radius:6px;border:1px solid var(--sky-border);cursor:pointer;">
            <input type="checkbox" id="tsFilterIssues" ${tf.issuesOnly ? 'checked' : ''} /> Issues Only
          </label>
          <button id="tsFilterClear" class="btn btn-soft btn-sm">Clear Filters</button>
        </div>
      </div>

      ${!locked && selectedVisible.length > 0 ? `
        <div class="batch-bar">
          <span class="tiny"><strong>${selectedVisible.length} row${selectedVisible.length > 1 ? 's' : ''} selected</strong></span>
          <select id="tsBatchStatus" class="input input-sm">
            <option value="">Set Status...</option>
            ${['Present', 'Absent', 'OFF', 'In Punch Miss', 'Out Punch Miss', 'PTO', 'SL', 'LWP'].map(s => `<option value="${s}">${s}</option>`).join('')}
          </select>
          <button id="tsBatchStatusBtn" class="btn btn-sky btn-sm">Apply Status</button>
          <select id="tsBatchShift" class="input input-sm">
            <option value="">Set Shift...</option>
            <option value="Day">Day</option>
            <option value="Night">Night</option>
          </select>
          <button id="tsBatchShiftBtn" class="btn btn-sky btn-sm">Apply Shift</button>
          ${canLockDay ? `<button id="tsBatchLockDayBtn" class="btn btn-primary btn-sm">Check &amp; Lock Day (${selectedVisible.length})</button>` : ''}
          ${canUnlockDay ? `<button id="tsBatchUnlockDayBtn" class="btn btn-soft btn-sm">Unlock Day (${selectedVisible.length})</button>` : ''}
          <button id="tsBatchDeleteBtn" class="btn btn-danger btn-sm">Delete Selected (${selectedVisible.length})</button>
          <button id="tsBatchClearBtn" class="btn btn-soft btn-sm">Clear Selection</button>
        </div>
      ` : ''}

      <div class="table-wrap ts-sticky-wrap" style="max-height:68vh;overflow:auto;">
        <table>
          <thead>
            <tr>
              ${!locked ? `<th style="width:32px;"><input type="checkbox" id="tsSelectAll" title="Select all filtered rows" ${allVisibleSelected ? 'checked' : ''} /></th>` : ''}
              ${S.th('Emp', 'timesheet', 'emp')}
              ${S.th('Date', 'timesheet', 'date')}
              ${S.th('Shift', 'timesheet', 'shift')}
              ${S.th('Clock In', 'timesheet', 'clockIn')}
              ${S.th('Clock Out', 'timesheet', 'clockOut')}
              ${S.th('Status', 'timesheet', 'status')}
              ${S.th('Total', 'timesheet', 'total', 'num')}
              ${S.th('Late', 'timesheet', 'late', 'num')}
              ${S.th('Early', 'timesheet', 'early', 'num')}
              ${S.th('Extra', 'timesheet', 'extra', 'num')}
              <th class="num" title="Partial PTO (HH:MM)">PTO</th>
              <th class="num" title="Partial Sick Leave (HH:MM)">SL</th>
              <th class="num" title="Partial LWP (HH:MM)">LWP</th>
              ${S.th('Remarks', 'timesheet', 'remarks')}
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${filteredEntries.length === 0 ? `<tr><td colspan="${locked ? 15 : 16}" class="muted">${rows.length ? 'No rows match the current filter.' : 'No approved timecard rows yet. Import a daily CSV to preview and submit for approval, or add rows manually.'}</td></tr>` :
              (() => {
                const renderRow = ({ t, i, c }) => {
                const rowEmp = st.employees.find(e => String(e.empId) === String(t.empId));
                const maxLeaveStr = f.minToHHMM(window.RulesEngine.getMaxDailyLeaveMin(t.date, rowEmp, effRules));
                const isRowLocked = t.dayStatus === 'CHECKED_LOCKED';
                const rowDis = locked || (isRowLocked && !canUnlockDay);
                return `
                  <tr ${isRowLocked ? 'style="background:#f8fafc;"' : ''}>
                    ${!locked ? `<td><input type="checkbox" data-ts-sel="${i}" ${tsSel.has(i) ? 'checked' : ''} ${(isRowLocked && !canUnlockDay) ? 'disabled title="Checked & locked — Approver/Admin only"' : ''} /></td>` : ''}
                    <td><span class="emp-name">${f.esc(t.fullName)}</span><div class="tiny muted">${f.esc(t.empId)}${isRowLocked ? ` · <span class="pill pill-green" title="Checked by ${f.esc(t.checkedBy || 'Checker')}">Locked</span>` : ''}</div></td>
                    <td><input type="date" class="input input-sm" data-tc="${i}" data-f="date" value="${f.esc(t.date)}" ${rowDis ? 'disabled' : ''} /><div class="tiny muted">${f.esc(f.dateWithDay(t.date))}</div></td>
                    <td>
                      <select class="hover-select" data-tc="${i}" data-f="shiftType" ${rowDis ? 'disabled' : ''}>
                        <option value="Day" ${t.shiftType === 'Day' ? 'selected' : ''}>Day</option>
                        <option value="Night" ${t.shiftType === 'Night' ? 'selected' : ''}>Night</option>
                      </select>
                    </td>
                    <td><input type="time" class="input input-sm" data-tc="${i}" data-f="clockIn" value="${f.esc(f.roundTimeHHMM(t.clockIn || ''))}" ${rowDis ? 'disabled' : ''} /></td>
                    <td><input type="time" class="input input-sm" data-tc="${i}" data-f="clockOut" value="${f.esc(f.roundTimeHHMM(t.clockOut || ''))}" ${rowDis ? 'disabled' : ''} /></td>
                    <td>
                      <select class="hover-select" data-tc="${i}" data-f="status" ${rowDis ? 'disabled' : ''}>
                        ${['Present', 'Absent', 'OFF', 'In Punch Miss', 'Out Punch Miss', 'PTO', 'SL', 'LWP'].map(s => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                      </select>
                    </td>
                    <td class="num">${canUnlockDay ? `<input type="text" inputmode="numeric" class="input input-sm" style="width:56px;text-align:center;font-weight:700;${c.isTotalOverride ? 'border-color:var(--sky);background:var(--sky-soft);color:var(--sky);' : ''}" title="${c.isTotalOverride ? 'Manual Total override (clear to reset to auto)' : 'Approver/Admin: enter HH:MM to override total'}" data-tc-total="${i}" value="${f.minToHHMM(c.totalMin)}" placeholder="00:00" />` : `<strong>${f.minToHHMM(c.totalMin)}</strong>${c.isTotalOverride ? `<span class="tiny" style="color:var(--sky);" title="Manual override by Approver/Admin">*</span>` : ''}`}</td>
                    <td class="num" style="min-width:96px;">
                      ${c.lateWaived ? `<span class="pill pill-green" title="Waived: ${f.esc(c.lateWaiveReason)} (${f.minToHHMM(c.rawLateMin)})">Waived</span>` : (c.lateMin ? `<span class="pill pill-red">${f.minToHHMM(c.lateMin)}</span>` : '-')}
                      ${(c.rawLateMin > 0 || c.lateWaived) ? (() => {
                        const opts = [...waiverReasons];
                        if (c.lateWaiveReason && !opts.includes(c.lateWaiveReason)) opts.unshift(c.lateWaiveReason);
                        return `<select class="input input-sm" style="width:100%;margin-top:2px;font-size:10px;padding:1px 2px;${c.lateWaived ? 'border-color:var(--green);background:#f0fdf4;color:#15803d;' : ''}" data-tc-waive-kind="${i}" data-wk="late" title="Waive Late In" ${rowDis ? 'disabled' : ''}>
                          <option value="">Waive...</option>
                          ${opts.map(wr => `<option value="${f.esc(wr)}" ${c.lateWaived && c.lateWaiveReason === wr ? 'selected' : ''}>${f.esc(wr)}</option>`).join('')}
                        </select>`;
                      })() : ''}
                    </td>
                    <td class="num" style="min-width:96px;">
                      ${c.earlyWaived ? `<span class="pill pill-green" title="Waived: ${f.esc(c.earlyWaiveReason)} (${f.minToHHMM(c.rawEarlyMin)})">Waived</span>` : (c.earlyMin ? `<span class="pill pill-amber">${f.minToHHMM(c.earlyMin)}</span>` : '-')}
                      ${(c.rawEarlyMin > 0 || c.earlyWaived) ? (() => {
                        const opts = [...waiverReasons];
                        if (c.earlyWaiveReason && !opts.includes(c.earlyWaiveReason)) opts.unshift(c.earlyWaiveReason);
                        return `<select class="input input-sm" style="width:100%;margin-top:2px;font-size:10px;padding:1px 2px;${c.earlyWaived ? 'border-color:var(--green);background:#f0fdf4;color:#15803d;' : ''}" data-tc-waive-kind="${i}" data-wk="early" title="Waive Early Out" ${rowDis ? 'disabled' : ''}>
                          <option value="">Waive...</option>
                          ${opts.map(wr => `<option value="${f.esc(wr)}" ${c.earlyWaived && c.earlyWaiveReason === wr ? 'selected' : ''}>${f.esc(wr)}</option>`).join('')}
                        </select>`;
                      })() : ''}
                    </td>
                    <td class="num">${c.extraMin ? `<span class="pill pill-green">${f.minToHHMM(c.extraMin)}</span>` : '-'}</td>
                    <td class="num"><input type="text" inputmode="numeric" class="input input-sm" style="width:52px;text-align:center;" title="Max SL+PTO: ${maxLeaveStr}" data-tc-hhmm="${i}" data-f="ptoMin" value="${t.ptoMin ? f.minToHHMM(t.ptoMin) : ''}" placeholder="00:00" ${rowDis ? 'disabled' : ''} /></td>
                    <td class="num"><input type="text" inputmode="numeric" class="input input-sm" style="width:52px;text-align:center;" title="Max SL+PTO: ${maxLeaveStr}" data-tc-hhmm="${i}" data-f="slMin" value="${t.slMin ? f.minToHHMM(t.slMin) : ''}" placeholder="00:00" ${rowDis ? 'disabled' : ''} /></td>
                    <td class="num"><input type="text" inputmode="numeric" class="input input-sm" style="width:52px;text-align:center;" title="LWP (HH:MM)" data-tc-hhmm="${i}" data-f="lwpMin" value="${t.lwpMin ? f.minToHHMM(t.lwpMin) : ''}" placeholder="00:00" ${rowDis ? 'disabled' : ''} /></td>
                    <td><input type="text" class="input input-sm" style="width:120px;" data-tc="${i}" data-f="remarks" value="${f.esc(t.remarks || '')}" ${rowDis ? 'disabled' : ''} /></td>
                    <td style="vertical-align:middle;">
                      <div class="row gap-xs" style="align-items:center;flex-wrap:nowrap;">
                        <button class="btn btn-sm btn-sky" data-ts-doc="${i}" title="Attach / view doc for this day">Doc${(() => { const n = window.DocsHelper.matching({ empId: t.empId, cycleId: cyc.cycleId, date: t.date }).length; return n ? ' (' + n + ')' : ''; })()}</button>
                        ${(!isRowLocked && canLockDay) ? `<button class="btn btn-sm btn-primary" data-ts-lock="${i}" title="Check & Lock this day for Maker and Checker">Lock</button>` : ''}
                        ${(isRowLocked && canUnlockDay) ? `<button class="btn btn-sm btn-soft" data-ts-unlock="${i}" title="Unlock this day for editing">Unlock</button>` : ''}
                        ${(!rowDis && !locked) ? `<button class="btn btn-sm btn-danger" data-del-tc="${i}">&times;</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
                };
                if (tf.groupBy === 'NONE') return filteredEntries.map(renderRow).join('');
                const keyFn = ({ t, emp, c }) => {
                  if (tf.groupBy === 'emp') return `${t.fullName || t.empId} (${t.empId})`;
                  if (tf.groupBy === 'desig') return getDesig(emp);
                  if (tf.groupBy === 'date') return t.date ? f.dateWithDay(t.date) : 'No Date';
                  if (tf.groupBy === 'shift') return `${t.shiftType || 'Day'} Shift`;
                  if (tf.groupBy === 'status') return c.status || 'Present';
                  return 'All';
                };
                const groups = new Map();
                filteredEntries.forEach(item => {
                  const k = keyFn(item);
                  if (!groups.has(k)) groups.set(k, []);
                  groups.get(k).push(item);
                });
                const collapsed = window._tsCollapsedGroups;
                const leadSpan = locked ? 6 : 7;
                return [...groups.entries()].map(([gKey, items]) => {
                  const isCol = collapsed.has(gKey);
                  const sumTot = items.reduce((s, x) => s + Number(x.c.totalMin || 0), 0);
                  const sumLate = items.reduce((s, x) => s + Number(x.c.lateMin || 0), 0);
                  const sumEarly = items.reduce((s, x) => s + Number(x.c.earlyMin || 0), 0);
                  const sumExtra = items.reduce((s, x) => s + Number(x.c.extraMin || 0), 0);
                  const sumPto = items.reduce((s, x) => s + Number(x.t.ptoMin || 0), 0);
                  const sumSl = items.reduce((s, x) => s + Number(x.t.slMin || 0), 0);
                  const sumLwp = items.reduce((s, x) => s + Number(x.t.lwpMin || 0), 0);
                  const header = `<tr data-ts-grp="${f.esc(gKey)}" style="background:#e6f3fb;cursor:pointer;font-weight:700;">
                    <td colspan="${leadSpan}" style="padding:6px 8px;border-top:2px solid #b4d8ef;color:#1e7bb8;">
                      <span style="display:inline-block;width:14px;">${isCol ? '▸' : '▾'}</span>
                      ${f.esc(gKey)} <span class="tiny muted" style="font-weight:500;">(${items.length} row${items.length === 1 ? '' : 's'})</span>
                    </td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${f.minToHHMM(sumTot)}</td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${sumLate ? f.minToHHMM(sumLate) : '-'}</td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${sumEarly ? f.minToHHMM(sumEarly) : '-'}</td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${sumExtra ? f.minToHHMM(sumExtra) : '-'}</td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${sumPto ? f.minToHHMM(sumPto) : '-'}</td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${sumSl ? f.minToHHMM(sumSl) : '-'}</td>
                    <td class="num" style="border-top:2px solid #b4d8ef;">${sumLwp ? f.minToHHMM(sumLwp) : '-'}</td>
                    <td colspan="2" style="border-top:2px solid #b4d8ef;"></td>
                  </tr>`;
                  return header + (isCol ? '' : items.map(renderRow).join(''));
                }).join('');
              })()}
          </tbody>
        </table>
      </div>
    </div>
  `;

  S.bind(container, 'timesheet', () => window.Views.timesheet(container));

  // One-click Undo
  document.getElementById('tsUndoBtn')?.addEventListener('click', () => {
    if (U.pop(cyc)) {
      tsSel.clear();
      window.Views.timesheet(container);
      f.toast('Undid last change.');
    }
  });

  // Preview table Select All & batch delete
  document.getElementById('pvSelectAll')?.addEventListener('change', (ev) => {
    if (!preview) return;
    if (ev.target.checked) preview.rows.forEach((_, idx) => pvSel.add(idx));
    else pvSel.clear();
    window.Views.timesheet(container);
  });
  document.querySelectorAll('[data-pv-sel]').forEach(cb => {
    cb.addEventListener('change', () => {
      const idx = Number(cb.dataset.pvSel);
      if (cb.checked) pvSel.add(idx); else pvSel.delete(idx);
      window.Views.timesheet(container);
    });
  });
  document.getElementById('pvBatchDeleteBtn')?.addEventListener('click', () => {
    if (!preview || !pvSel.size) return;
    const keep = preview.rows.filter((_, idx) => !pvSel.has(idx));
    const removed = preview.rows.length - keep.length;
    pvSel.clear();
    if (!keep.length) st.pendingImportPreview = null;
    else st.pendingImportPreview.rows = keep;
    window.Views.timesheet(container);
    f.toast(`Removed ${removed} row(s) from import preview.`);
  });

  // Actual table Select All & batch actions
  document.getElementById('tsSelectAll')?.addEventListener('change', (ev) => {
    if (ev.target.checked) visibleIndices.forEach(i => { if (cyc.timecards[i]?.dayStatus !== 'CHECKED_LOCKED' || canUnlockDay) tsSel.add(i); });
    else visibleIndices.forEach(i => tsSel.delete(i));
    window.Views.timesheet(container);
  });
  document.querySelectorAll('[data-ts-sel]').forEach(cb => {
    cb.addEventListener('change', () => {
      const idx = Number(cb.dataset.tsSel);
      if (cb.checked) tsSel.add(idx); else tsSel.delete(idx);
      window.Views.timesheet(container);
    });
  });
  document.getElementById('tsBatchClearBtn')?.addEventListener('click', () => {
    tsSel.clear();
    window.Views.timesheet(container);
  });
  const actorEmail = (st.user && st.user.email) || 'Checker';
  document.getElementById('tsBatchLockDayBtn')?.addEventListener('click', () => {
    if (!selectedVisible.length) return;
    U.push(cyc);
    const now = new Date().toISOString();
    let count = 0;
    selectedVisible.forEach(i => {
      if (cyc.timecards[i] && cyc.timecards[i].dayStatus !== 'CHECKED_LOCKED') {
        cyc.timecards[i].dayStatus = 'CHECKED_LOCKED';
        cyc.timecards[i].checkedBy = actorEmail;
        cyc.timecards[i].checkedAt = now;
        count++;
      }
    });
    tsSel.clear();
    window.Views.timesheet(container);
    f.toast(`Checked & locked ${count} row(s). Click Save Changes to persist.`);
  });
  document.getElementById('tsBatchUnlockDayBtn')?.addEventListener('click', () => {
    if (!selectedVisible.length) return;
    U.push(cyc);
    selectedVisible.forEach(i => {
      if (cyc.timecards[i]) {
        cyc.timecards[i].dayStatus = 'OPEN';
      }
    });
    tsSel.clear();
    window.Views.timesheet(container);
    f.toast(`Unlocked ${selectedVisible.length} row(s). Click Save Changes to persist.`);
  });
  document.querySelectorAll('[data-ts-lock]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.tsLock);
      U.push(cyc);
      cyc.timecards[i].dayStatus = 'CHECKED_LOCKED';
      cyc.timecards[i].checkedBy = actorEmail;
      cyc.timecards[i].checkedAt = new Date().toISOString();
      tsSel.delete(i);
      window.Views.timesheet(container);
      f.toast('Day checked & locked for Maker and Checker. Click Save Changes to persist.');
    });
  });
  document.querySelectorAll('[data-ts-unlock]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.tsUnlock);
      U.push(cyc);
      cyc.timecards[i].dayStatus = 'OPEN';
      window.Views.timesheet(container);
      f.toast('Day unlocked. Click Save Changes to persist.');
    });
  });
  document.getElementById('tsBatchStatusBtn')?.addEventListener('click', () => {
    const val = document.getElementById('tsBatchStatus').value;
    if (!val || !selectedVisible.length) return f.toast('Choose a status first.', true);
    U.push(cyc);
    selectedVisible.forEach(i => { cyc.timecards[i].status = val; });
    window.Views.timesheet(container);
    f.toast(`Updated status to ${val} on ${selectedVisible.length} row(s).`);
  });
  document.getElementById('tsBatchShiftBtn')?.addEventListener('click', () => {
    const val = document.getElementById('tsBatchShift').value;
    if (!val || !selectedVisible.length) return f.toast('Choose a shift first.', true);
    U.push(cyc);
    selectedVisible.forEach(i => { cyc.timecards[i].shiftType = val; });
    window.Views.timesheet(container);
    f.toast(`Updated shift to ${val} on ${selectedVisible.length} row(s).`);
  });
  document.getElementById('tsBatchDeleteBtn')?.addEventListener('click', () => {
    if (!selectedVisible.length) return;
    if (!confirm(`Delete ${selectedVisible.length} selected timecard row(s)? You can Undo with one click.`)) return;
    U.push(cyc);
    const delSet = new Set(selectedVisible);
    cyc.timecards = cyc.timecards.filter((_, idx) => !delSet.has(idx));
    tsSel.clear();
    window.Views.timesheet(container);
    f.toast(`Deleted ${delSet.size} row(s). Click "Undo" to restore.`);
  });

  // Preview inline edits
  document.querySelectorAll('[data-pv]').forEach(el => {
    el.addEventListener('change', () => {
      const i = Number(el.dataset.pv);
      const val = (el.dataset.f === 'clockIn' || el.dataset.f === 'clockOut') ? f.roundTimeHHMM(el.value) : el.value;
      st.pendingImportPreview.rows[i][el.dataset.f] = val;
      window.Views.timesheet(container);
    });
  });
  document.querySelectorAll('[data-del-pv]').forEach(btn => {
    btn.addEventListener('click', () => {
      st.pendingImportPreview.rows.splice(Number(btn.dataset.delPv), 1);
      if (!st.pendingImportPreview.rows.length) st.pendingImportPreview = null;
      window.Views.timesheet(container);
    });
  });
  document.getElementById('importReasonInput')?.addEventListener('input', (e) => {
    if (st.pendingImportPreview) st.pendingImportPreview.reason = e.target.value;
  });
  document.getElementById('discardImportBtn')?.addEventListener('click', () => {
    st.pendingImportPreview = null;
    pvSel.clear();
    window.Views.timesheet(container);
    f.toast('Import preview discarded.');
  });
  document.getElementById('submitImportBtn')?.addEventListener('click', async () => {
    if (!st.pendingImportPreview?.rows?.length) return;
    try {
      const sum = computeImportSummary(st.pendingImportPreview.rows);
      const res = await window.API.call('submitAttendanceImport', {
        cycleId: cyc.cycleId,
        rows: st.pendingImportPreview.rows,
        summary: sum,
        dateRange: sum.dateRange,
        reason: st.pendingImportPreview.reason || `Imported ${st.pendingImportPreview.fileName || 'CSV'}`
      });
      st.pendingImportPreview = null;
      pvSel.clear();
      await window.App.refreshBootstrap();
      f.toast(`Submitted ${res.rowCount} rows for Approver review (${res.requestId}). Not counted in actuals until approved.`);
    } catch (e) { f.toast(e.message, true); }
  });

  // Approver/Admin manual Total (HH:MM) override
  document.querySelectorAll('[data-tc-total]').forEach(el => {
    el.addEventListener('change', () => {
      const i = Number(el.dataset.tcTotal);
      const raw = String(el.value || '').trim();
      if (!raw) {
        U.push(cyc);
        delete cyc.timecards[i].manualTotalMin;
        f.toast('Total reset to automatic calculation.');
        window.Views.timesheet(container);
        return;
      }
      let mins = -1;
      const m = raw.match(/^(\d{1,2}):(\d{1,2})$/);
      if (m) {
        const h = parseInt(m[1], 10);
        const mm = parseInt(m[2], 10);
        if (mm < 60 && h <= 24 && !(h === 24 && mm > 0)) mins = h * 60 + mm;
      } else if (/^\d{1,2}$/.test(raw)) {
        const h = parseInt(raw, 10);
        if (h <= 24) mins = h * 60;
      }
      if (mins < 0) {
        f.toast('Enter valid HH:MM duration (00:00 to 24:00, e.g. 08:30).', true);
        window.Views.timesheet(container);
        return;
      }
      U.push(cyc);
      cyc.timecards[i].manualTotalMin = mins;
      window.Views.timesheet(container);
      f.toast(`Total overridden to ${f.minToHHMM(mins)}. Click Save Changes to persist.`);
    });
  });

  // Actual inline edits (auto-pushed to Undo stack)
  document.querySelectorAll('[data-tc-waive-kind]').forEach(el => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.tcWaiveKind);
      const kind = el.dataset.wk; // 'late' or 'early'
      const row = cyc.timecards[idx];
      if (!row || (kind !== 'late' && kind !== 'early')) return;
      U.push(cyc);
      const val = String(el.value || '').trim();
      cyc.payrollOverrides = cyc.payrollOverrides || {};
      cyc.payrollOverrides[row.empId] = cyc.payrollOverrides[row.empId] || {};
      cyc.payrollOverrides[row.empId].waivedDays = cyc.payrollOverrides[row.empId].waivedDays || {};
      const prev = cyc.payrollOverrides[row.empId].waivedDays[row.date];
      const obj = (prev && typeof prev === 'object') ? { late: prev.late || '', early: prev.early || '' } : (prev ? { late: String(prev), early: String(prev) } : { late: '', early: '' });
      obj[kind] = val;
      if (obj.late || obj.early) {
        cyc.payrollOverrides[row.empId].waivedDays[row.date] = obj;
      } else {
        delete cyc.payrollOverrides[row.empId].waivedDays[row.date];
      }
      // Auto-sync waiver reason into this Timesheet row's Remarks (preserving any manual note)
      const manualParts = String(row.remarks || '')
        .split(/\s*·\s*/)
        .map(s => s.trim())
        .filter(s => s && !/^Late waived:/i.test(s) && !/^Early waived:/i.test(s));
      if (obj.late) manualParts.push(`Late waived: ${obj.late}`);
      if (obj.early) manualParts.push(`Early waived: ${obj.early}`);
      row.remarks = manualParts.join(' · ');

      window.Views.timesheet(container);
      const lbl = kind === 'late' ? 'Late In' : 'Early Out';
      f.toast(val ? `Waived ${lbl} (${row.date}): ${val}` : `Removed ${lbl} waiver (${row.date}).`);
    });
  });

  document.querySelectorAll('[data-tc-hhmm]').forEach(el => {
    el.addEventListener('change', () => {
      const i = Number(el.dataset.tcHhmm);
      const raw = String(el.value || '').trim();
      let mins = 0;
      if (raw) {
        const m = raw.match(/^(\d{1,2}):(\d{1,2})$/);
        if (m) {
          const h = parseInt(m[1], 10);
          const mm = parseInt(m[2], 10);
          if (mm >= 60 || h > 24 || (h === 24 && mm > 0)) {
            f.toast('Enter valid HH:MM duration (00:00 to 24:00, e.g. 02:30).', true);
            window.Views.timesheet(container);
            return;
          }
          mins = h * 60 + mm;
        } else if (/^\d{1,2}$/.test(raw)) {
          const h = parseInt(raw, 10);
          if (h > 24) {
            f.toast('Enter valid HH:MM duration (00:00 to 24:00, e.g. 02:30).', true);
            window.Views.timesheet(container);
            return;
          }
          mins = h * 60;
        } else {
          f.toast('Use HH:MM format (e.g. 02:30 or 08:00).', true);
          window.Views.timesheet(container);
          return;
        }
      }
      const field = el.dataset.f;
      const row = cyc.timecards[i];
      if ((field === 'ptoMin' || field === 'slMin') && mins > 0) {
        const emp = st.employees.find(e => String(e.empId) === String(row.empId));
        const maxMin = window.RulesEngine.getMaxDailyLeaveMin(row.date, emp, effRules);
        const otherMin = Number(field === 'ptoMin' ? row.slMin : row.ptoMin) || 0;
        if (mins > maxMin) {
          f.toast(`Max daily SL/PTO for this day is ${f.minToHHMM(maxMin)}. Adjust limit in Rules & Setup.`, true);
          window.Views.timesheet(container);
          return;
        }
        if (mins + otherMin > maxMin) {
          f.toast(`Combined SL + PTO cannot exceed ${f.minToHHMM(maxMin)} for this day (other field: ${f.minToHHMM(otherMin)}).`, true);
          window.Views.timesheet(container);
          return;
        }
        const primaryType = field === 'slMin' ? 'SL' : 'PTO';
        const res = window.RulesEngine.allocateLeaveCascade(row, primaryType, mins, maxMin, emp, st.leaveLedger, cyc, i);
        U.push(cyc);
        row.slMin = res.slMin;
        row.ptoMin = res.ptoMin;
        row.lwpMin = res.lwpMin;
        if (res.cascaded) {
          const parts = [];
          if (res.addPri > 0) parts.push(`${f.minToHHMM(res.addPri)} ${res.priLabel}`);
          if (res.addSec > 0) parts.push(`${f.minToHHMM(res.addSec)} ${res.secLabel}`);
          if (res.addLwp > 0) parts.push(`${f.minToHHMM(res.addLwp)} LWP`);
          f.toast(`${res.priLabel} balance exhausted — auto-allocated: ${parts.join(' + ')}.`);
        }
        window.Views.timesheet(container);
        return;
      }
      U.push(cyc);
      row[field] = mins > 0 ? mins : 0;
      window.Views.timesheet(container);
    });
  });
  document.querySelectorAll('[data-tc]').forEach(el => {
    el.addEventListener('change', () => {
      U.push(cyc);
      const i = Number(el.dataset.tc);
      const val = (el.dataset.f === 'clockIn' || el.dataset.f === 'clockOut') ? f.roundTimeHHMM(el.value) : el.value;
      cyc.timecards[i][el.dataset.f] = val;
      if (el.dataset.f === 'status') {
        const row = cyc.timecards[i];
        const emp = st.employees.find(e => String(e.empId) === String(row.empId));
        const maxMin = window.RulesEngine.getMaxDailyLeaveMin(row.date, emp, effRules);
        if ((val === 'PTO' && !Number(row.ptoMin)) || (val === 'SL' && !Number(row.slMin))) {
          const res = window.RulesEngine.allocateLeaveCascade(row, val, maxMin, maxMin, emp, st.leaveLedger, cyc, i);
          row.slMin = res.slMin;
          row.ptoMin = res.ptoMin;
          row.lwpMin = res.lwpMin;
          if (res.addPri === 0 && res.addSec === 0 && res.addLwp > 0) row.status = 'LWP';
          else if (res.addPri === 0 && res.addSec > 0) row.status = res.secLabel;
          if (res.cascaded) {
            const parts = [];
            if (res.addPri > 0) parts.push(`${f.minToHHMM(res.addPri)} ${res.priLabel}`);
            if (res.addSec > 0) parts.push(`${f.minToHHMM(res.addSec)} ${res.secLabel}`);
            if (res.addLwp > 0) parts.push(`${f.minToHHMM(res.addLwp)} LWP`);
            f.toast(`${res.priLabel} balance exhausted — auto-allocated: ${parts.join(' + ')}.`);
          }
        } else if (val === 'LWP' && !Number(row.lwpMin)) {
          row.lwpMin = maxMin;
        }
      }
      window.Views.timesheet(container);
    });
  });
  document.querySelectorAll('[data-ts-doc]').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = cyc.timecards[Number(btn.dataset.tsDoc)];
      const emp = st.employees.find(e => String(e.empId) === String(t.empId)) || { empId: t.empId, fullName: t.fullName, company: t.company || cyc.company };
      window.DocsHelper.openModal({ emp, cycleId: cyc.cycleId, company: cyc.company, date: t.date });
    });
  });
  document.querySelectorAll('[data-del-tc]').forEach(btn => {
    btn.addEventListener('click', () => {
      U.push(cyc);
      const idx = Number(btn.dataset.delTc);
      cyc.timecards.splice(idx, 1);
      tsSel.delete(idx);
      window.Views.timesheet(container);
    });
  });

  document.getElementById('csvInput')?.addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = window.CsvParser.importCloudCSV(text, st.employees, cyc.company);
      if (!imported.length) return f.toast(`No matching ${cyc.company} rows found in ${file.name}.`, true);
      st.pendingImportPreview = {
        cycleId: cyc.cycleId,
        fileName: file.name,
        reason: `Daily CSV: ${file.name}`,
        rows: imported
      };
      pvSel.clear();
      window.Views.timesheet(container);
      f.toast(`Preview ready (${imported.length} rows). Review and click "Submit for Approval".`);
    } catch (e) { f.toast(e.message, true); }
    ev.target.value = '';
  });

  document.getElementById('addPunchBtn')?.addEventListener('click', () => {
    const emp = st.employees.find(e => e.company === cyc.company) || st.employees[0];
    if (!emp) return f.toast('Add an employee first.', true);
    U.push(cyc);
    cyc.timecards.push({
      empId: emp.empId, fullName: emp.fullName, company: emp.company,
      date: cyc.startDate, shiftType: emp.shiftType || 'Day',
      clockIn: emp.shiftType === 'Night' ? '23:00' : '09:00',
      clockOut: emp.shiftType === 'Night' ? '07:00' : '18:00',
      status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: 'Manual entry'
    });
    window.Views.timesheet(container);
  });

  document.querySelectorAll('[data-ts-emp]').forEach(el => {
    el.addEventListener('change', () => {
      if (el.checked) tf.empIds.add(el.dataset.tsEmp);
      else tf.empIds.delete(el.dataset.tsEmp);
    });
  });
  document.querySelectorAll('[data-ts-emp-only]').forEach(span => {
    span.addEventListener('click', () => {
      tf.empIds = new Set([span.dataset.tsEmpOnly]);
      document.getElementById('tsEmpDropdown')?.removeAttribute('open');
      window.Views.timesheet(container);
    });
  });
  document.getElementById('tsEmpAll')?.addEventListener('click', () => {
    tf.empIds = new Set(cycleEmpOptions.map(([id]) => id));
    window.Views.timesheet(container);
  });
  document.getElementById('tsEmpNone')?.addEventListener('click', () => {
    tf.empIds = new Set();
    window.Views.timesheet(container);
  });
  document.getElementById('tsEmpApply')?.addEventListener('click', () => {
    document.getElementById('tsEmpDropdown')?.removeAttribute('open');
    window.Views.timesheet(container);
  });
  document.getElementById('tsFilterQ')?.addEventListener('change', e => { tf.q = e.target.value.trim(); window.Views.timesheet(container); });
  document.getElementById('tsFilterDesig')?.addEventListener('change', e => { tf.designation = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsGroupBy')?.addEventListener('change', e => { tf.groupBy = e.target.value; window._tsCollapsedGroups.clear(); window.Views.timesheet(container); });
  document.querySelectorAll('[data-ts-grp]').forEach(tr => {
    tr.addEventListener('click', () => {
      const k = tr.dataset.tsGrp;
      if (window._tsCollapsedGroups.has(k)) window._tsCollapsedGroups.delete(k);
      else window._tsCollapsedGroups.add(k);
      window.Views.timesheet(container);
    });
  });
  document.getElementById('tsFilterShift')?.addEventListener('change', e => { tf.shift = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterStatus')?.addEventListener('change', e => { tf.status = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterLock')?.addEventListener('change', e => { tf.lockStatus = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterDate')?.addEventListener('change', e => { tf.date = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterIssues')?.addEventListener('change', e => { tf.issuesOnly = e.target.checked; window.Views.timesheet(container); });
  document.getElementById('tsFilterClear')?.addEventListener('click', () => {
    window._tsFilter = { q: '', empIds: new Set(), shift: 'ALL', status: 'ALL', designation: 'ALL', groupBy: 'NONE', lockStatus: 'ALL', date: '', issuesOnly: false };
    window._tsCollapsedGroups?.clear();
    window.Views.timesheet(container);
  });

  document.getElementById('tsPendingDocsBtn')?.addEventListener('click', () => window.DocsHelper.openPendingModal(cyc.company));
  document.getElementById('tsCycleSwitch')?.addEventListener('change', async (ev) => {
    const cid = ev.target.value;
    if (!cid || cid === cyc.cycleId) return;
    try {
      await window.App.openCycle(cid);
    } catch (e) { f.toast(e.message, true); }
  });
  document.getElementById('saveTimesheetBtn')?.addEventListener('click', () => window.App.saveActiveCycle());
  document.getElementById('submitToCheckerBtn')?.addEventListener('click', async () => {
    if (!confirm('Submit this cycle to Checker? Once submitted, Maker becomes view-only.')) return;
    try {
      await window.App.saveActiveCycle(true);
      await window.API.call('transitionCycleStatus', { cycleId: cyc.cycleId, status: 'SUBMITTED', note: 'Submitted by Maker to Checker' });
      // Fast in-memory state update (skips redundant full refreshBootstrap + openCycle round-trips)
      cyc.status = 'SUBMITTED';
      const idxRow = (st.cycles || []).find(c => c.CycleID === cyc.cycleId);
      if (idxRow) idxRow.Status = 'SUBMITTED';
      window.App.render();
      f.toast('Submitted to Checker. Maker is now view-only.');
    } catch (e) { f.toast(e.message, true); }
  });


  // Export currently filtered, sorted & grouped timesheet rows to Excel or PDF
  const buildFilteredExport = () => {
    const head = ['EmpID', 'Employee', 'Date', 'Shift', 'Clock In', 'Clock Out', 'Status', 'Total', 'Late', 'Early', 'Extra', 'PTO', 'SL', 'LWP', 'Remarks'];
    const rowToArr = ({ t, c }) => [
      String(t.empId || ''),
      String(t.fullName || ''),
      f.dateWithDay(t.date),
      String(t.shiftType || 'Day'),
      t.clockIn ? f.roundTimeHHMM(t.clockIn) : '-',
      t.clockOut ? f.roundTimeHHMM(t.clockOut) : '-',
      String(c.status || ''),
      f.minToHHMM(c.totalMin),
      c.lateMin ? f.minToHHMM(c.lateMin) : '-',
      c.earlyMin ? f.minToHHMM(c.earlyMin) : '-',
      c.extraMin ? f.minToHHMM(c.extraMin) : '-',
      t.ptoMin ? f.minToHHMM(t.ptoMin) : '-',
      t.slMin ? f.minToHHMM(t.slMin) : '-',
      t.lwpMin ? f.minToHHMM(t.lwpMin) : '-',
      String(t.remarks || '')
    ];

    let sTot = 0, sLate = 0, sEarly = 0, sExtra = 0, sPto = 0, sSl = 0, sLwp = 0;
    filteredEntries.forEach(({ t, c }) => {
      sTot += Number(c.totalMin || 0);
      sLate += Number(c.lateMin || 0);
      sEarly += Number(c.earlyMin || 0);
      sExtra += Number(c.extraMin || 0);
      sPto += Number(t.ptoMin || 0);
      sSl += Number(t.slMin || 0);
      sLwp += Number(t.lwpMin || 0);
    });

    let body = [];
    if (tf.groupBy && tf.groupBy !== 'NONE') {
      const keyFn = ({ t, emp, c }) => {
        if (tf.groupBy === 'emp') return `${t.fullName || t.empId} (${t.empId})`;
        if (tf.groupBy === 'desig') return getDesig(emp);
        if (tf.groupBy === 'date') return t.date ? f.dateWithDay(t.date) : 'No Date';
        if (tf.groupBy === 'shift') return `${t.shiftType || 'Day'} Shift`;
        if (tf.groupBy === 'status') return c.status || 'Present';
        return 'All';
      };
      const groups = new Map();
      filteredEntries.forEach(item => {
        const k = keyFn(item);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(item);
      });
      const collapsed = window._tsCollapsedGroups instanceof Set ? window._tsCollapsedGroups : new Set();
      [...groups.entries()].forEach(([gKey, items]) => {
        const gTot = items.reduce((s, x) => s + Number(x.c.totalMin || 0), 0);
        const gLate = items.reduce((s, x) => s + Number(x.c.lateMin || 0), 0);
        const gEarly = items.reduce((s, x) => s + Number(x.c.earlyMin || 0), 0);
        const gExtra = items.reduce((s, x) => s + Number(x.c.extraMin || 0), 0);
        const gPto = items.reduce((s, x) => s + Number(x.t.ptoMin || 0), 0);
        const gSl = items.reduce((s, x) => s + Number(x.t.slMin || 0), 0);
        const gLwp = items.reduce((s, x) => s + Number(x.t.lwpMin || 0), 0);
        body.push([
          `[GROUP] ${gKey} (${items.length} row${items.length === 1 ? '' : 's'})`, '', '', '', '', '', '',
          f.minToHHMM(gTot),
          gLate ? f.minToHHMM(gLate) : '-',
          gEarly ? f.minToHHMM(gEarly) : '-',
          gExtra ? f.minToHHMM(gExtra) : '-',
          gPto ? f.minToHHMM(gPto) : '-',
          gSl ? f.minToHHMM(gSl) : '-',
          gLwp ? f.minToHHMM(gLwp) : '-',
          ''
        ]);
        if (!collapsed.has(gKey)) {
          items.forEach(it => body.push(rowToArr(it)));
        }
      });
    } else {
      body = filteredEntries.map(rowToArr);
    }

    const isGrouped = Boolean(tf.groupBy && tf.groupBy !== 'NONE');
    const foot = isGrouped ? null : [
      `Total (${filteredEntries.length} rows)`, '', '', '', '', '', '',
      f.minToHHMM(sTot),
      sLate ? f.minToHHMM(sLate) : '-',
      sEarly ? f.minToHHMM(sEarly) : '-',
      sExtra ? f.minToHHMM(sExtra) : '-',
      sPto ? f.minToHHMM(sPto) : '-',
      sSl ? f.minToHHMM(sSl) : '-',
      sLwp ? f.minToHHMM(sLwp) : '-',
      ''
    ];
    return { head, body, foot };
  };

  document.getElementById('tsExportExcelBtn')?.addEventListener('click', () => {
    if (!filteredEntries.length) return f.toast('No filtered rows to export.', true);
    const { head, body, foot } = buildFilteredExport();
    const allRows = foot ? [...body, foot] : body;
    const baseName = `${window.PdfExport.safeName(cyc.cycleId)}_Filtered_Timesheet`;
    if (window.XLSX) {
      const ws = window.XLSX.utils.aoa_to_sheet([head, ...allRows]);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'Timesheet');
      window.XLSX.writeFile(wb, `${baseName}.xlsx`);
      f.toast(`Exported ${filteredEntries.length} rows to Excel.`);
    } else {
      window.PdfExport.downloadCSV(`${baseName}.csv`, head, allRows);
      f.toast(`Exported ${filteredEntries.length} rows to CSV.`);
    }
  });

  document.getElementById('tsExportPdfBtn')?.addEventListener('click', () => {
    if (!filteredEntries.length) return f.toast('No filtered rows to export.', true);
    const { head, body, foot } = buildFilteredExport();
    const coFull = cyc.company === 'MS' ? 'MS Produce Corp' : 'HHH Distribution LLC';
    const filterParts = [];
    if (tf.empIds.size > 0) filterParts.push(`${tf.empIds.size} emp(s)`);
    if (tf.designation !== 'ALL') filterParts.push(tf.designation);
    if (tf.shift !== 'ALL') filterParts.push(`${tf.shift} shift`);
    if (tf.status !== 'ALL') filterParts.push(tf.status);
    if (tf.date) filterParts.push(tf.date);
    if (tf.issuesOnly) filterParts.push('Issues only');
    if (tf.groupBy && tf.groupBy !== 'NONE') filterParts.push(`Grouped by ${tf.groupBy}`);
    const fltNote = filterParts.length ? ` | Filter: ${filterParts.join(', ')}` : '';
    window.PdfExport.downloadEmployeePDF({
      filename: `${window.PdfExport.safeName(cyc.cycleId)}_Filtered_Timesheet.pdf`,
      title: `${coFull} — Filtered Timesheet (${cyc.cycleId})`,
      subtitle: `Period: ${f.dateWithDay(cyc.startDate)} to ${f.dateWithDay(cyc.endDate)} | ${filteredEntries.length} of ${rows.length} rows${fltNote}`,
      tables: [foot ? { head, body, foot } : { head, body }],
      landscape: true
    });
  });

  // Restore scroll positions after DOM rebuild
  const _newTsWrap = container.querySelector('.ts-sticky-wrap');
  if (_newTsWrap && _savedTsScroll) {
    _newTsWrap.scrollTop = _savedTsScroll.top;
    _newTsWrap.scrollLeft = _savedTsScroll.left;
  }
  if (_savedWinScroll.x || _savedWinScroll.y) {
    window.scrollTo(_savedWinScroll.x, _savedWinScroll.y);
  }
};
