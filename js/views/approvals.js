/**
 * js/views/approvals.js
 * Approver Queue showing Old -> New diffs for Employee changes
 * AND Preview modal for Daily Attendance CSV imports + Audit Log.
 * Includes clickable column sorting on both tables.
 */
window.Views = window.Views || {};
window.Views.approvals = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  const isApprover = window.Auth.hasRole('APPROVER');

  const pendingList = S.apply(st.pendingChanges, 'approvals_pending', {
    requestId: p => p.requestId,
    type: p => p.entityType,
    target: p => p.entityType === 'ATTENDANCE_IMPORT' ? p.targetId : (p.newData?.fullName || p.targetId),
    submittedBy: p => p.submittedBy || '',
    status: p => p.status || ''
  });

  const auditList = S.apply(st.auditLog.slice(0, 80), 'approvals_audit', {
    timestamp: a => a.Timestamp || '',
    user: a => a.UserEmail || '',
    role: a => a.Role || '',
    entity: a => `${a.EntityType} ${a.EntityID}`,
    action: a => a.Action || '',
    reason: a => a.Reason || ''
  });

  const diffHtml = (p) => {
    if (p.entityType === 'CYCLE_EDIT') {
      const sum = p.newData?.summary || {};
      const tot = sum.totals || {};
      return `<div class="tiny"><strong>Checker Post-Pass Cycle Edit</strong> · ${sum.rowCount || 0} timecard rows · Payable ${f.money(tot.payable || 0)}</div>`;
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
    const oldD = p.oldData, newD = p.newData;
    const keys = ['fullName', 'company', 'shiftType', 'designation', 'payType', 'rate', 'payrollCap', 'paymentMethod', 'status'];
    const changed = keys.filter(k => String(oldD?.[k] ?? '') !== String(newD?.[k] ?? ''));
    if (!changed.length) return '<span class="tiny muted">Schedule / flags / split updated</span>';
    return changed.map(k => `<div class="tiny"><strong>${k}:</strong> ${f.esc(oldD?.[k] ?? '—')} → <span style="color:var(--green);font-weight:700;">${f.esc(newD?.[k] ?? '—')}</span></div>`).join('');
  };

  container.innerHTML = `
    <div class="card mb-sm">
      <h3 class="card-title">Pending Approvals (Employee Changes &amp; Daily Attendance Imports)</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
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
            ${pendingList.length === 0 ? `<tr><td colspan="7" class="muted">No pending approval requests.</td></tr>` :
              pendingList.map(p => `
                <tr>
                  <td>${f.esc(p.requestId)}</td>
                  <td><span class="pill ${p.entityType === 'ATTENDANCE_IMPORT' ? 'pill-sky' : 'pill-green'}">${f.esc(p.entityType === 'ATTENDANCE_IMPORT' ? 'ATTENDANCE' : (p.entityType === 'CYCLE_EDIT' ? 'CYCLE EDIT' : 'EMPLOYEE'))}</span><div class="tiny muted">${f.esc(p.action)}</div></td>
                  <td><span class="emp-name">${f.esc(p.entityType === 'ATTENDANCE_IMPORT' ? p.targetId : (p.newData?.fullName || p.targetId))}</span><div class="tiny muted">${f.esc(p.company)} · ${f.esc(p.targetId)}</div></td>
                  <td>${diffHtml(p)}<div class="tiny muted">${f.esc(p.reason)}</div></td>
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
