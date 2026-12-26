/**
 * js/views/approvals.js
 * Approver Queue with FULL Old -> New diffs (flat fields, exceptionFlags, saved splitConfig,
 * Mon-Sun schedule, cycle edits, documents, attendance CSV preview),
 * Select All + Batch Approve/Reject, Audit Log, and clickable column sorting.
 */
window.Views = window.Views || {};
window.Views.approvals = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const isApprover = window.Auth.hasRole('APPROVER');

  window._apSelected = window._apSelected instanceof Set ? window._apSelected : new Set();
  const apSel = window._apSelected;

  const FLAG_LABELS = {
    trackLateEarly: 'Track Late/Early',
    noPunchRequired: 'No Punch Required',
    satRelaxed: 'Relaxed Saturday Out',
    salesManualOut: 'Sales Manual Out',
    hourlyMealDeduct30: '30m Meal Deduction',
    holidayEligible: 'Holiday Leave Eligible'
  };

  const FIELD_LABELS = {
    fullName: 'Full Name',
    cloudName: 'Cloud Name',
    company: 'Company',
    shiftType: 'Shift Type',
    designation: 'Designation',
    payType: 'Pay Type',
    rate: 'Rate ($)',
    payrollCap: 'Payroll Cap',
    paymentMethod: 'Payment Method',
    status: 'Status',
    joiningDate: 'Joining Date',
    remarks: 'Remarks'
  };

  const fmtFlag = (v) => (v ? 'ON' : 'OFF');
  const fmtSplit = (sp) => {
    if (!sp || (!sp.payrollEnabled && !sp.checkEnabled)) return 'None (Legacy)';
    const parts = [];
    if (sp.payrollEnabled) parts.push(`Payroll: ${Number(sp.payrollAmount) > 0 ? f.money(sp.payrollAmount) : 'Full'}`);
    if (sp.checkEnabled) parts.push(`Check: ${Number(sp.checkAmount) > 0 ? f.money(sp.checkAmount) : 'Full'}`);
    return parts.join(', ') + ' + Cash rem.';
  };
  const fmtDay = (sd) => {
    if (!sd) return '—';
    if (sd.off) return 'OFF';
    return `${f.roundTimeHHMM(sd.in || '') || '?'}–${f.roundTimeHHMM(sd.out || '') || '?'}`;
  };

  const computeEmployeeDiffs = (oldD, newD) => {
    const o = oldD || {};
    const n = newD || {};
    const diffs = [];

    Object.keys(FIELD_LABELS).forEach(k => {
      const ov = o[k] ?? '';
      const nv = n[k] ?? '';
      if (String(ov) !== String(nv)) {
        diffs.push({
          label: FIELD_LABELS[k],
          oldVal: k === 'rate' && ov !== '' ? f.money(ov) : (ov === '' ? '—' : String(ov)),
          newVal: k === 'rate' && nv !== '' ? f.money(nv) : (nv === '' ? '—' : String(nv))
        });
      }
    });

    const of = o.exceptionFlags || {};
    const nf = n.exceptionFlags || {};
    Object.keys(FLAG_LABELS).forEach(k => {
      if (k === 'hourlyMealDeduct30') return;
      if (Boolean(of[k]) !== Boolean(nf[k])) {
        diffs.push({
          label: FLAG_LABELS[k],
          oldVal: fmtFlag(of[k]),
          newVal: fmtFlag(nf[k])
        });
      }
    });
    const oMeal = of.mealDeductMinutes !== undefined ? Number(of.mealDeductMinutes || 0) : (of.hourlyMealDeduct30 ? 30 : 0);
    const nMeal = nf.mealDeductMinutes !== undefined ? Number(nf.mealDeductMinutes || 0) : (nf.hourlyMealDeduct30 ? 30 : 0);
    if (oMeal !== nMeal) {
      diffs.push({ label: 'Meal Deduction (min/day)', oldVal: oMeal + ' min', newVal: nMeal + ' min' });
    }

    const osp = fmtSplit(of.splitConfig);
    const nsp = fmtSplit(nf.splitConfig);
    if (osp !== nsp) {
      diffs.push({ label: 'Saved Split', oldVal: osp, newVal: nsp });
    }

    const os = o.schedule || {};
    const ns = n.schedule || {};
    const days = (window.APP_CONFIG && window.APP_CONFIG.DAYS) || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    days.forEach(d => {
      const od = fmtDay(os[d]);
      const nd = fmtDay(ns[d]);
      if (od !== nd) {
        diffs.push({ label: `Schedule (${d})`, oldVal: od, newVal: nd });
      }
    });

    return diffs;
  };

  const pendingList = S.apply(st.pendingChanges, 'approvals_pending', {
    requestId: p => p.requestId,
    type: p => p.entityType,
    target: p => p.entityType === 'ATTENDANCE_IMPORT' ? p.targetId : (p.newData?.fullName || p.targetId),
    submittedBy: p => p.submittedBy || '',
    status: p => p.status || ''
  });

  const actionableIds = pendingList.filter(p => p.status === 'PENDING').map(p => String(p.requestId));
  [...apSel].forEach(id => { if (!actionableIds.includes(id)) apSel.delete(id); });
  const allActionableSelected = actionableIds.length > 0 && actionableIds.every(id => apSel.has(id));

  const auditList = S.apply(st.auditLog.slice(0, 80), 'approvals_audit', {
    timestamp: a => a.Timestamp || '',
    user: a => a.UserEmail || '',
    role: a => a.Role || '',
    entity: a => `${a.EntityType} ${a.EntityID}`,
    action: a => a.Action || '',
    reason: a => a.Reason || ''
  });

  const diffHtml = (p) => {
    if (p.entityType === 'DOCUMENT') {
      const d = p.newData || {};
      const scopeTxt = d.empId === 'GLOBAL' ? `Global (${d.company || 'BOTH'})` : (d.cycleId ? `Cycle ${d.cycleId}` : d.company || '');
      return `
        <div class="tiny">
          <strong>${f.esc(d.category || 'Document')}</strong> ·
          <a href="${f.esc(d.driveUrl || '#')}" target="_blank" rel="noopener" style="color:var(--sky);font-weight:700;">View ${f.esc(d.fileName || 'File')}</a>
          ${scopeTxt ? ` · ${f.esc(scopeTxt)}` : ''}
          ${d.date ? ` · ${f.esc(f.dateWithDay(d.date))}` : ''}
        </div>`;
    }
    if (p.entityType === 'CYCLE_EDIT') {
      const sum = p.newData?.summary || {};
      const tot = sum.totals || {};
      return `
        <div class="tiny">
          <strong>Checker Post-Pass Cycle Edit</strong> · ${sum.rowCount || 0} timecard rows · Payable ${f.money(tot.payable || 0)}
          <div><button class="btn btn-soft btn-sm mt-xs" data-diff-cycle="${f.esc(p.requestId)}">View Details</button></div>
        </div>`;
    }
    if (p.entityType === 'ATTENDANCE_IMPORT') {
      const sum = p.newData?.summary || p.oldData || {};
      return `
        <div class="tiny">
          <strong>Daily Attendance Import</strong> · ${sum.rowCount || 0} rows · ${sum.employeeCount || 0} employees
          <div class="muted">${f.esc(sum.dateRange || '')} · Total ${f.minToHHMM(sum.totalMin || 0)} (Late ${f.minToHHMM(sum.lateMin || 0)}, Early ${f.minToHHMM(sum.earlyMin || 0)}, Extra ${f.minToHHMM(sum.extraMin || 0)})</div>
          <button class="btn btn-soft btn-sm mt-xs" data-preview-req="${f.esc(p.requestId)}">Preview Rows</button>
        </div>`;
    }

    const diffs = computeEmployeeDiffs(p.oldData, p.newData);
    if (!diffs.length) return '<span class="tiny muted">No field differences detected</span>';
    const previewLines = diffs.slice(0, 6).map(d =>
      `<div class="tiny" style="margin:2px 0;line-height:1.5;">
        <strong>${f.esc(d.label)}:</strong>
        <span style="background:var(--red-soft);color:var(--red);padding:1px 6px;border-radius:4px;text-decoration:line-through;font-weight:600;">${f.esc(d.oldVal)}</span>
        <span style="margin:0 3px;font-weight:700;">→</span>
        <span style="background:var(--green-soft);color:var(--green);padding:1px 6px;border-radius:4px;font-weight:700;">${f.esc(d.newVal)}</span>
      </div>`
    ).join('');
    const more = diffs.length > 6 ? `<div class="tiny muted">+${diffs.length - 6} more change(s)</div>` : '';
    return `${previewLines}${more}<button class="btn btn-soft btn-sm mt-xs" data-diff-emp="${f.esc(p.requestId)}">View Full Diff (${diffs.length})</button>`;
  };

  container.innerHTML = `
    <div class="card mb-sm">
      <div class="row between wrap gap-sm mb-sm">
        <h3 class="card-title" style="margin:0;">Pending Approvals (Employee Changes, Documents &amp; Attendance Imports)</h3>
      </div>

      ${isApprover && apSel.size > 0 ? `
        <div class="batch-bar">
          <span class="tiny"><strong>${apSel.size} pending request${apSel.size > 1 ? 's' : ''} selected</strong></span>
          <button id="apBatchApproveBtn" class="btn btn-primary btn-sm">Approve Selected (${apSel.size})</button>
          <button id="apBatchRejectBtn" class="btn btn-danger btn-sm">Reject Selected (${apSel.size})</button>
          <button id="apBatchClearBtn" class="btn btn-soft btn-sm">Clear Selection</button>
        </div>
      ` : ''}

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${isApprover ? `<th style="width:32px;"><input type="checkbox" id="apSelectAll" title="Select all pending" ${allActionableSelected ? 'checked' : ''} /></th>` : ''}
              ${S.th('Request ID', 'approvals_pending', 'requestId')}
              ${S.th('Type / Action', 'approvals_pending', 'type')}
              ${S.th('Target', 'approvals_pending', 'target')}
              <th>Details / Changes</th>
              ${S.th('Submitted By', 'approvals_pending', 'submittedBy')}
              ${S.th('Status', 'approvals_pending', 'status')}
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            ${pendingList.length === 0 ? `<tr><td colspan="${isApprover ? 8 : 7}" class="muted">No pending approval requests.</td></tr>` :
              pendingList.map(p => `
                <tr>
                  ${isApprover ? `<td>${p.status === 'PENDING' ? `<input type="checkbox" data-ap-sel="${f.esc(p.requestId)}" ${apSel.has(String(p.requestId)) ? 'checked' : ''} />` : ''}</td>` : ''}
                  <td>${f.esc(p.requestId)}</td>
                  <td><span class="pill ${p.entityType === 'ATTENDANCE_IMPORT' ? 'pill-sky' : 'pill-green'}">${f.esc(p.entityType === 'ATTENDANCE_IMPORT' ? 'ATTENDANCE' : (p.entityType === 'CYCLE_EDIT' ? 'CYCLE EDIT' : (p.entityType === 'DOCUMENT' ? 'DOCUMENT' : 'EMPLOYEE')))}</span><div class="tiny muted">${f.esc(p.action)}</div></td>
                  <td><span class="emp-name">${f.esc(p.entityType === 'ATTENDANCE_IMPORT' ? p.targetId : (p.newData?.fullName || p.targetId))}</span><div class="tiny muted">${f.esc(p.company)} · ${f.esc(p.targetId)}</div></td>
                  <td>${diffHtml(p)}${p.reason ? `<div class="tiny muted mt-xs"><em>Note: ${f.esc(p.reason)}</em></div>` : ''}</td>
                  <td>${f.esc(p.submittedBy)}</td>
                  <td>${window.Views._statusPill(p.status)}</td>
                  <td>
                    ${p.status === 'PENDING' && isApprover ? `
                      <div class="row gap-xs">
                        <button class="btn btn-sm btn-primary" data-rev="${f.esc(p.requestId)}" data-dec="APPROVE">Approve</button>
                        <button class="btn btn-sm btn-danger" data-rev="${f.esc(p.requestId)}" data-dec="REJECT">Reject</button>
                      </div>` : `<span class="tiny muted">${f.esc(p.reviewedBy || '—')}</span>`}
                  </td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title">Audit Log</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${S.th('Timestamp', 'approvals_audit', 'timestamp')}
              ${S.th('User', 'approvals_audit', 'user')}
              ${S.th('Role', 'approvals_audit', 'role')}
              ${S.th('Entity', 'approvals_audit', 'entity')}
              ${S.th('Action', 'approvals_audit', 'action')}
              ${S.th('Reason', 'approvals_audit', 'reason')}
            </tr>
          </thead>
          <tbody>
            ${auditList.map(a => `
              <tr>
                <td class="tiny">${f.esc(String(a.Timestamp || '').slice(0, 19).replace('T', ' '))}</td>
                <td>${f.esc(a.UserEmail)}</td>
                <td><span class="pill pill-sky">${f.esc(a.Role)}</span></td>
                <td>${f.esc(a.EntityType)} · ${f.esc(a.EntityID)}</td>
                <td><strong>${f.esc(a.Action)}</strong></td>
                <td class="tiny">${f.esc(a.Reason)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  S.bind(container, 'approvals_pending', () => window.Views.approvals(container));
  S.bind(container, 'approvals_audit', () => window.Views.approvals(container));

  document.getElementById('apSelectAll')?.addEventListener('change', (ev) => {
    if (ev.target.checked) actionableIds.forEach(id => apSel.add(id));
    else apSel.clear();
    window.Views.approvals(container);
  });
  document.querySelectorAll('[data-ap-sel]').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.checked) apSel.add(cb.dataset.apSel); else apSel.delete(cb.dataset.apSel);
      window.Views.approvals(container);
    });
  });
  document.getElementById('apBatchClearBtn')?.addEventListener('click', () => {
    apSel.clear();
    window.Views.approvals(container);
  });

  const runBatchReview = async (decision) => {
    const ids = [...apSel];
    if (!ids.length) return;
    const note = prompt(`Optional note for batch ${decision} (${ids.length} requests):`) || '';
    try {
      for (const reqId of ids) {
        await window.API.call('reviewPendingChange', { requestId: reqId, decision, note });
      }
      apSel.clear();
      await window.App.refreshBootstrap();
      f.toast(`${ids.length} request(s) ${decision.toLowerCase()}d.`);
    } catch (e) { f.toast(e.message, true); }
  };
  document.getElementById('apBatchApproveBtn')?.addEventListener('click', () => runBatchReview('APPROVE'));
  document.getElementById('apBatchRejectBtn')?.addEventListener('click', () => runBatchReview('REJECT'));

  // Full Side-by-Side Diff Modal for EMPLOYEE changes
  document.querySelectorAll('[data-diff-emp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const req = st.pendingChanges.find(x => x.requestId === btn.dataset.diffEmp);
      if (!req) return;
      const diffs = computeEmployeeDiffs(req.oldData, req.newData);
      const body = `
        <div class="tiny muted mb-sm">
          <strong>Target:</strong> ${f.esc(req.newData?.fullName || req.targetId)} (${f.esc(req.targetId)}) ·
          <strong>Submitted by:</strong> ${f.esc(req.submittedBy)} ·
          <strong>Action:</strong> ${f.esc(req.action)}
          ${req.reason ? `<br/><strong>Note:</strong> ${f.esc(req.reason)}` : ''}
        </div>
        <div class="table-wrap" style="max-height:380px;overflow:auto;">
          <table>
            <thead><tr><th>Field</th><th>Previous Value</th><th>New Value</th></tr></thead>
            <tbody>
              ${diffs.map(d => `
                <tr>
                  <td><strong>${f.esc(d.label)}</strong></td>
                  <td style="background:var(--red-soft);color:var(--red);text-decoration:line-through;font-weight:600;">${f.esc(d.oldVal)}</td>
                  <td style="background:var(--green-soft);color:var(--green);font-weight:700;">${f.esc(d.newVal)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
      window.App.openModal(`Full Change Details — ${req.requestId}`, body, [
        { label: 'Close', cls: 'btn-soft', onClick: () => window.App.closeModal() }
      ]);
    });
  });

  // Details Modal for CYCLE_EDIT (Checker post-pass edits — highlighted Old -> New diff)
  document.querySelectorAll('[data-diff-cycle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const req = st.pendingChanges.find(x => x.requestId === btn.dataset.diffCycle);
      if (!req) return;
      const diff = req.newData?.diff || null;
      const tcs = req.newData?.timecards || [];
      const rowCountNew = req.newData?.rowCount ?? req.newData?.summary?.rowCount ?? tcs.length;
      const tot = req.newData?.totals || req.newData?.summary?.totals || null;
      const oldTot = req.oldData?.totals || null;
      const metrics = [
        ['Timecard Rows', req.oldData?.rowCount ?? '—', rowCountNew],
        ['Gross Salary', oldTot ? f.money(oldTot.gross) : '—', tot ? f.money(tot.gross) : '—'],
        ['Net Payable', oldTot ? f.money(oldTot.payable) : '—', tot ? f.money(tot.payable) : '—'],
        ['Payroll Split', oldTot ? f.money(oldTot.payroll) : '—', tot ? f.money(tot.payroll) : '—'],
        ['Check Split', oldTot ? f.money(oldTot.check) : '—', tot ? f.money(tot.check) : '—'],
        ['Cash Split', oldTot ? f.money(oldTot.cash) : '—', tot ? f.money(tot.cash) : '—']
      ];
      const fieldLbl = (k) => ({ shiftType: 'Shift', clockIn: 'Clock In', clockOut: 'Clock Out', status: 'Status', ptoMin: 'PTO', slMin: 'SL', lwpMin: 'LWP', remarks: 'Remarks', adjustment: 'Adj.', loanDeduct: 'Loan Ded.', payroll: 'Payroll', check: 'Check' }[k] || k);
      const fmtVal = (k, v) => {
        if (v === '' || v === null || v === undefined) return '—';
        if (k === 'ptoMin' || k === 'slMin' || k === 'lwpMin') return f.minToHHMM(Number(v || 0));
        if (k === 'clockIn' || k === 'clockOut') return f.roundTimeHHMM(v);
        return String(v);
      };

      const changedRowsHtml = diff && diff.changedRows?.length ? `
        <h4 style="margin:10px 0 4px;">Changed Timecard Rows (${diff.changedRows.length})</h4>
        <div class="table-wrap mb-sm" style="max-height:220px;overflow:auto;">
          <table>
            <thead><tr><th>Employee</th><th>Date</th><th>Field Changes (Previous &rarr; New)</th></tr></thead>
            <tbody>
              ${diff.changedRows.map(r => `<tr>
                <td><strong>${f.esc(r.fullName || r.empId)}</strong><div class="tiny muted">${f.esc(r.empId)}</div></td>
                <td>${f.esc(f.dateWithDay(r.date))}</td>
                <td>${r.changes.map(c => `<div class="tiny" style="margin:2px 0;"><strong>${f.esc(fieldLbl(c.field))}:</strong> <span style="background:var(--red-soft);color:var(--red);padding:1px 5px;border-radius:4px;text-decoration:line-through;font-weight:600;">${f.esc(fmtVal(c.field, c.oldVal))}</span> &rarr; <span style="background:var(--green-soft);color:var(--green);padding:1px 5px;border-radius:4px;font-weight:700;">${f.esc(fmtVal(c.field, c.newVal))}</span></div>`).join('')}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : '';

      const addedHtml = diff && diff.addedRows?.length ? `
        <h4 style="margin:10px 0 4px;color:var(--green);">Added Rows (${diff.addedRows.length})</h4>
        <div class="table-wrap mb-sm" style="max-height:160px;overflow:auto;">
          <table>
            <thead><tr><th>Emp</th><th>Date</th><th>Shift</th><th>In</th><th>Out</th><th>Status</th></tr></thead>
            <tbody>${diff.addedRows.map(r => `<tr style="background:var(--green-soft);"><td>${f.esc(r.fullName || r.empId)}</td><td>${f.esc(f.dateWithDay(r.date))}</td><td>${f.esc(r.shiftType)}</td><td>${f.esc(f.roundTimeHHMM(r.clockIn || ''))}</td><td>${f.esc(f.roundTimeHHMM(r.clockOut || ''))}</td><td>${f.esc(r.status)}</td></tr>`).join('')}</tbody>
          </table>
        </div>` : '';

      const removedHtml = diff && diff.removedRows?.length ? `
        <h4 style="margin:10px 0 4px;color:var(--red);">Removed Rows (${diff.removedRows.length})</h4>
        <div class="table-wrap mb-sm" style="max-height:160px;overflow:auto;">
          <table>
            <thead><tr><th>Emp</th><th>Date</th><th>Shift</th><th>In</th><th>Out</th><th>Status</th></tr></thead>
            <tbody>${diff.removedRows.map(r => `<tr style="background:var(--red-soft);text-decoration:line-through;"><td>${f.esc(r.fullName || r.empId)}</td><td>${f.esc(f.dateWithDay(r.date))}</td><td>${f.esc(r.shiftType)}</td><td>${f.esc(f.roundTimeHHMM(r.clockIn || ''))}</td><td>${f.esc(f.roundTimeHHMM(r.clockOut || ''))}</td><td>${f.esc(r.status)}</td></tr>`).join('')}</tbody>
          </table>
        </div>` : '';

      const ovHtml = diff && diff.changedOverrides?.length ? `
        <h4 style="margin:10px 0 4px;">Changed Payroll Splits / Overrides (${diff.changedOverrides.length})</h4>
        <div class="table-wrap mb-sm" style="max-height:160px;overflow:auto;">
          <table>
            <thead><tr><th>Emp ID</th><th>Changes (Previous &rarr; New)</th></tr></thead>
            <tbody>${diff.changedOverrides.map(o => `<tr><td><strong>${f.esc(o.empId)}</strong></td><td>${o.changes.map(c => `<div class="tiny"><strong>${f.esc(fieldLbl(c.field))}:</strong> <span style="background:var(--red-soft);color:var(--red);padding:1px 5px;border-radius:4px;text-decoration:line-through;">${f.esc(c.oldVal || '—')}</span> &rarr; <span style="background:var(--green-soft);color:var(--green);padding:1px 5px;border-radius:4px;font-weight:700;">${f.esc(c.newVal || '—')}</span></div>`).join('')}</td></tr>`).join('')}</tbody>
          </table>
        </div>` : '';

      const body = `
        <div class="tiny mb-sm"><strong>Cycle:</strong> ${f.esc(req.newData?.cycleId || req.targetId)}</div>
        <div class="table-wrap mb-sm">
          <table>
            <thead><tr><th>Metric</th><th>Previous Value</th><th>New Value</th></tr></thead>
            <tbody>
              ${metrics.map(([lbl, ov, nv]) => {
                const chg = String(ov) !== String(nv);
                return `<tr>
                  <td><strong>${f.esc(lbl)}</strong></td>
                  <td style="${chg ? 'background:var(--red-soft);color:var(--red);text-decoration:line-through;font-weight:600;' : 'color:var(--muted);'}">${f.esc(String(ov))}</td>
                  <td style="${chg ? 'background:var(--green-soft);color:var(--green);font-weight:700;' : ''}">${f.esc(String(nv))}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        ${changedRowsHtml}${addedHtml}${removedHtml}${ovHtml}
        ${(!diff && tcs.length === 0) ? `<div class="warn-banner">This older request exceeded Google Sheets' 50,000-character cell limit before compact diffing was added. <strong>Reject</strong> it and re-save after deploying the updated backend.</div>` : ''}
        ${(!changedRowsHtml && !addedHtml && !removedHtml && !ovHtml && diff) ? `<div class="tiny muted">No row-level or payroll-split differences detected.</div>` : ''}`;
      window.App.openModal(`Cycle Edit Details — ${req.requestId}`, body, [
        { label: 'Close', cls: 'btn-soft', onClick: () => window.App.closeModal() }
      ]);
    });
  });

  document.querySelectorAll('[data-preview-req]').forEach(btn => {
    btn.addEventListener('click', () => {
      const req = st.pendingChanges.find(x => x.requestId === btn.dataset.previewReq);
      if (!req) return;
      const rows = req.newData?.rows || [];
      const body = `
        <div class="table-wrap" style="max-height:360px;overflow:auto;">
          <table>
            <thead><tr><th>EmpID</th><th>Name</th><th>Date</th><th>Shift</th><th>In</th><th>Out</th><th>Remarks</th></tr></thead>
            <tbody>
              ${rows.map(r => `<tr><td>${f.esc(r.empId)}</td><td><span class="emp-name">${f.esc(r.fullName)}</span></td><td>${f.esc(f.dateWithDay(r.date))}</td><td>${f.esc(r.shiftType)}</td><td>${f.esc(f.roundTimeHHMM(r.clockIn || ''))}</td><td>${f.esc(f.roundTimeHHMM(r.clockOut || ''))}</td><td class="tiny">${f.esc(r.remarks || '')}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>`;
      window.App.openModal(`Preview Import — ${req.requestId} (${rows.length} rows)`, body, [
        { label: 'Close', cls: 'btn-soft', onClick: () => window.App.closeModal() }
      ]);
    });
  });

  document.querySelectorAll('[data-rev]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const note = prompt('Review note (optional):') || '';
      try {
        await window.API.call('reviewPendingChange', {
          requestId: btn.dataset.rev,
          decision: btn.dataset.dec,
          note
        });
        await window.App.refreshBootstrap();
        f.toast(`Request ${btn.dataset.dec.toLowerCase()}d.`);
      } catch (e) { f.toast(e.message, true); }
    });
  });
};
