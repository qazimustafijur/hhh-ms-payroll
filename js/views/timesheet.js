/**
 * js/views/timesheet.js
 * Interactive Timesheet Editor:
 * - Rounded HH:MM times (no seconds)
 * - Bigger bold employee names (.emp-name)
 * - Clickable sorting on every column
 * - Multi-select employee filter dropdown (click text = solo filter; tick = multi-select; sticky All/Clear/Apply)
 * - Daily attendance CSV import previews first, then submits for Approver approval.
 */
window.Views = window.Views || {};
window.Views.timesheet = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const cyc = st.activeCycle;
  if (!cyc) {
    container.innerHTML = `<div class="card"><p class="muted">Select or create a pay cycle from <strong>Dashboard &amp; Cycles</strong> first.</p></div>`;
    return;
  }

  const locked = !window.Auth.canEditCycle(cyc);
  const canSubmitToChecker = window.Auth.hasRole('MAKER') && cyc.status === 'DRAFT';
  const lockMsg = cyc.status === 'APPROVED_LOCKED'
    ? 'Approved & Locked (Approver/Admin only)'
    : 'Submitted to Checker (Maker is view-only)';
  const rows = cyc.timecards || [];
  window._tsFilter = window._tsFilter || { q: '', empIds: new Set(), shift: 'ALL', status: 'ALL', date: '', issuesOnly: false };
  const tf = window._tsFilter;
  if (!(tf.empIds instanceof Set)) tf.empIds = new Set();
  const cycleEmpOptions = (() => {
    const map = new Map();
    rows.forEach(t => { if (t.empId) map.set(String(t.empId), String(t.fullName || t.empId)); });
    st.employees.filter(e => e.company === cyc.company).forEach(e => { if (!map.has(String(e.empId))) map.set(String(e.empId), e.fullName); });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  })();
  const empFilterLabel = tf.empIds.size === 0 ? 'All Employees' : `${tf.empIds.size} Selected`;

  const rawEntries = rows.map((t, i) => {
    const emp = st.employees.find(e => e.empId === String(t.empId));
    const c = window.RulesEngine.computeRow(t, emp, st.rules);
    return { t, i, emp, c };
  }).filter(({ t, c }) => {
    if (tf.q) {
      const q = tf.q.toLowerCase();
      if (!String(t.fullName || '').toLowerCase().includes(q) && !String(t.empId || '').toLowerCase().includes(q)) return false;
    }
    if (tf.empIds.size > 0 && !tf.empIds.has(String(t.empId))) return false;
    if (tf.shift !== 'ALL' && String(t.shiftType || 'Day') !== tf.shift) return false;
    if (tf.status !== 'ALL' && c.status !== tf.status) return false;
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

  const preview = st.pendingImportPreview && st.pendingImportPreview.cycleId === cyc.cycleId ? st.pendingImportPreview : null;

  const computeImportSummary = (list) => {
    const dates = list.map(r => r.date).filter(Boolean).sort();
    const emps = new Set(list.map(r => String(r.empId || '')));
    let totalMin = 0, lateMin = 0, earlyMin = 0, extraMin = 0;
    list.forEach(t => {
      const emp = st.employees.find(e => e.empId === String(t.empId));
      const c = window.RulesEngine.computeRow(t, emp, st.rules);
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
            <input id="importReasonInput" class="input input-sm" style="width:200px;" placeholder="Import note / date batch" value="${f.esc(preview.reason || '')}" />
            <button id="submitImportBtn" class="btn btn-primary btn-sm">Submit for Approval</button>
            <button id="discardImportBtn" class="btn btn-danger btn-sm">Discard Preview</button>
          </div>
        </div>
        <div class="table-wrap" style="max-height:280px;overflow:auto;">
          <table>
            <thead>
              <tr>
                <th>Emp</th><th>Date</th><th>Shift</th><th>Clock In</th><th>Clock Out</th>
                <th>Status</th><th class="num">Total</th><th class="num">Late</th><th class="num">Early</th><th class="num">Extra</th><th></th>
              </tr>
            </thead>
            <tbody>
              ${preview.rows.map((t, i) => {
                const emp = st.employees.find(e => e.empId === String(t.empId));
                const c = window.RulesEngine.computeRow(t, emp, st.rules);
                return `
                  <tr>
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

  container.innerHTML = `
    <div class="card mb-sm">
      <div class="row between wrap gap-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Timesheet Editor — ${f.esc(cyc.cycleId)}</h3>
          <div class="tiny muted">${f.esc(f.dateWithDay(cyc.startDate))} to ${f.esc(f.dateWithDay(cyc.endDate))} · ${window.Views._statusPill(cyc.status)}</div>
        </div>
        <div class="row gap-xs wrap">
          ${!locked ? `
            <label class="btn btn-sky btn-sm" style="cursor:pointer;">
              Import Daily CSV (Preview)
              <input id="csvInput" type="file" accept=".csv" class="hidden" />
            </label>
            <button id="addPunchBtn" class="btn btn-primary btn-sm">+ Add Row</button>
            <button id="saveTimesheetBtn" class="btn btn-soft btn-sm">Save Changes</button>
            ${canSubmitToChecker ? `<button id="submitToCheckerBtn" class="btn btn-primary btn-sm">Submit to Checker</button>` : ''}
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
          <select id="tsFilterStatus" class="input input-sm">
            <option value="ALL" ${tf.status === 'ALL' ? 'selected' : ''}>All Status</option>
            ${['Present', 'Absent', 'In Punch Miss', 'Out Punch Miss', 'Missed Punch', 'PTO', 'SL', 'LWP', 'OFF'].map(s => `<option value="${s}" ${tf.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <input id="tsFilterDate" type="date" class="input input-sm" value="${f.esc(tf.date)}" />
          <label class="row gap-xs tiny" style="background:var(--sky-soft);padding:4px 8px;border-radius:6px;border:1px solid var(--sky-border);cursor:pointer;">
            <input type="checkbox" id="tsFilterIssues" ${tf.issuesOnly ? 'checked' : ''} /> Issues Only
          </label>
          <button id="tsFilterClear" class="btn btn-soft btn-sm">Clear</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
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
              ${S.th('Remarks', 'timesheet', 'remarks')}
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${filteredEntries.length === 0 ? `<tr><td colspan="12" class="muted">${rows.length ? 'No rows match the current filter.' : 'No approved timecard rows yet. Import a daily CSV to preview and submit for approval, or add rows manually.'}</td></tr>` :
              filteredEntries.map(({ t, i, c }) => {
                return `
                  <tr>
                    <td><span class="emp-name">${f.esc(t.fullName)}</span><div class="tiny muted">${f.esc(t.empId)}</div></td>
                    <td><input type="date" class="input input-sm" data-tc="${i}" data-f="date" value="${f.esc(t.date)}" ${locked ? 'disabled' : ''} /><div class="tiny muted">${f.esc(f.dateWithDay(t.date))}</div></td>
                    <td>
                      <select class="input input-sm" data-tc="${i}" data-f="shiftType" ${locked ? 'disabled' : ''}>
                        <option value="Day" ${t.shiftType === 'Day' ? 'selected' : ''}>Day</option>
                        <option value="Night" ${t.shiftType === 'Night' ? 'selected' : ''}>Night</option>
                      </select>
                    </td>
                    <td><input type="time" class="input input-sm" data-tc="${i}" data-f="clockIn" value="${f.esc(f.roundTimeHHMM(t.clockIn || ''))}" ${locked ? 'disabled' : ''} /></td>
                    <td><input type="time" class="input input-sm" data-tc="${i}" data-f="clockOut" value="${f.esc(f.roundTimeHHMM(t.clockOut || ''))}" ${locked ? 'disabled' : ''} /></td>
                    <td>
                      <select class="input input-sm" data-tc="${i}" data-f="status" ${locked ? 'disabled' : ''}>
                        ${['Present', 'Absent', 'OFF', 'In Punch Miss', 'Out Punch Miss', 'Missed Punch', 'PTO', 'SL', 'LWP'].map(s => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                      </select>
                    </td>
                    <td class="num"><strong>${f.minToHHMM(c.totalMin)}</strong></td>
                    <td class="num">${c.lateMin ? `<span class="pill pill-red">${f.minToHHMM(c.lateMin)}</span>` : '-'}</td>
                    <td class="num">${c.earlyMin ? `<span class="pill pill-amber">${f.minToHHMM(c.earlyMin)}</span>` : '-'}</td>
                    <td class="num">${c.extraMin ? `<span class="pill pill-green">${f.minToHHMM(c.extraMin)}</span>` : '-'}</td>
                    <td><input type="text" class="input input-sm" style="width:150px;" data-tc="${i}" data-f="remarks" value="${f.esc(t.remarks || '')}" ${locked ? 'disabled' : ''} /></td>
                    <td>${!locked ? `<button class="btn btn-sm btn-danger" data-del-tc="${i}">&times;</button>` : ''}</td>
                  </tr>`;
              }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  S.bind(container, 'timesheet', () => window.Views.timesheet(container));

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
      await window.App.refreshBootstrap();
      f.toast(`Submitted ${res.rowCount} rows for Approver review (${res.requestId}). Not counted in actuals until approved.`);
    } catch (e) { f.toast(e.message, true); }
  });

  document.querySelectorAll('[data-tc]').forEach(el => {
    el.addEventListener('change', () => {
      const i = Number(el.dataset.tc);
      const val = (el.dataset.f === 'clockIn' || el.dataset.f === 'clockOut') ? f.roundTimeHHMM(el.value) : el.value;
      cyc.timecards[i][el.dataset.f] = val;
      window.Views.timesheet(container);
    });
  });
  document.querySelectorAll('[data-del-tc]').forEach(btn => {
    btn.addEventListener('click', () => {
      cyc.timecards.splice(Number(btn.dataset.delTc), 1);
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
      window.Views.timesheet(container);
      f.toast(`Preview ready (${imported.length} rows). Review and click "Submit for Approval".`);
    } catch (e) { f.toast(e.message, true); }
    ev.target.value = '';
  });

  document.getElementById('addPunchBtn')?.addEventListener('click', () => {
    const emp = st.employees.find(e => e.company === cyc.company) || st.employees[0];
    if (!emp) return f.toast('Add an employee first.', true);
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
  document.getElementById('tsFilterShift')?.addEventListener('change', e => { tf.shift = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterStatus')?.addEventListener('change', e => { tf.status = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterDate')?.addEventListener('change', e => { tf.date = e.target.value; window.Views.timesheet(container); });
  document.getElementById('tsFilterIssues')?.addEventListener('change', e => { tf.issuesOnly = e.target.checked; window.Views.timesheet(container); });
  document.getElementById('tsFilterClear')?.addEventListener('click', () => {
    window._tsFilter = { q: '', empIds: new Set(), shift: 'ALL', status: 'ALL', date: '', issuesOnly: false };
    window.Views.timesheet(container);
  });

  document.getElementById('saveTimesheetBtn')?.addEventListener('click', () => window.App.saveActiveCycle());
  document.getElementById('submitToCheckerBtn')?.addEventListener('click', async () => {
    if (!confirm('Submit this cycle to Checker? Once submitted, Maker becomes view-only.')) return;
    try {
      await window.App.saveActiveCycle(true);
      await window.API.call('transitionCycleStatus', { cycleId: cyc.cycleId, status: 'SUBMITTED', note: 'Submitted by Maker to Checker' });
      await window.App.refreshBootstrap();
      await window.App.openCycle(cyc.cycleId, 'timesheet');
      f.toast('Submitted to Checker. Maker is now view-only.');
    } catch (e) { f.toast(e.message, true); }
  });
};
