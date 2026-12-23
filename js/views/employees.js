/**
 * js/views/employees.js
 * Add & edit employees with full variable attributes (rate, designation, shift Day/Night,
 * payment method, payroll cap, weekly Mon-Sun schedule, exception flags).
 * Maker changes stage into Pending_Changes for Approver review.
 */
window.Views = window.Views || {};
window.Views.employees = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const list = st.employees.filter(e => st.companyFilter === 'ALL' || e.company === st.companyFilter);
  const canEdit = window.Auth.hasRole('MAKER');

  container.innerHTML = `
    <div class="card">
      <div class="row between wrap gap-sm mb-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Employees Directory</h3>
          <div class="tiny muted">Maker edits are staged for <strong>Approver</strong> sign-off before updating Master.</div>
        </div>
        ${canEdit ? `<button id="addEmpBtn" class="btn btn-primary btn-sm">+ Add Employee</button>` : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Name</th><th>Company</th><th>Shift</th><th>Designation</th>
              <th>Pay Type</th><th class="num">Rate</th><th class="num">Payroll Cap</th><th>Payment</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            ${list.map(e => `
              <tr>
                <td>${f.esc(e.empId)}</td>
                <td><strong>${f.esc(e.fullName)}</strong></td>
                <td><span class="pill ${e.company === 'MS' ? 'pill-sky' : 'pill-green'}">${f.esc(e.company)}</span></td>
                <td><span class="pill ${e.shiftType === 'Night' ? 'pill-amber' : 'pill-soft'}">${f.esc(e.shiftType)}</span></td>
                <td>${f.esc(e.designation)}</td>
                <td>${f.esc(e.payType)}</td>
                <td class="num">${f.money(e.rate)}</td>
                <td class="num">${e.payrollCap || '-'}</td>
                <td>${f.esc(e.paymentMethod)}</td>
                <td><span class="pill ${e.status === 'Active' ? 'pill-green' : 'pill-red'}">${f.esc(e.status)}</span></td>
                <td>${canEdit ? `<button class="btn btn-sm btn-soft" data-edit-emp="${f.esc(e.empId)}">Edit</button>` : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const openEditor = (emp) => {
    const isNew = !emp;
    const e = emp || {
      empId: '', fullName: '', cloudName: '', company: 'HHH', shiftType: 'Day',
      designation: 'Hourly', payType: 'Hourly', rate: 17, payrollCap: 0,
      paymentMethod: 'Check', status: 'Active', remarks: '',
      exceptionFlags: { satRelaxed: false, salesManualOut: false, hourlyMealDeduct30: false },
      schedule: {
        Mon: { in: '09:00', out: '18:00', off: false }, Tue: { in: '09:00', out: '18:00', off: false },
        Wed: { in: '09:00', out: '18:00', off: false }, Thu: { in: '09:00', out: '18:00', off: false },
        Fri: { in: '09:00', out: '18:00', off: false }, Sat: { in: '09:00', out: '17:00', off: false },
        Sun: { in: '', out: '', off: true }
      }
    };

    const schedRows = window.APP_CONFIG.DAYS.map(d => {
      const sd = (e.schedule && e.schedule[d]) || { in: '', out: '', off: false };
      return `<tr>
        <td><strong>${d}</strong></td>
        <td><input type="time" class="input input-sm" data-sd-in="${d}" value="${f.esc(sd.in || '')}" /></td>
        <td><input type="time" class="input input-sm" data-sd-out="${d}" value="${f.esc(sd.out || '')}" /></td>
        <td><label><input type="checkbox" data-sd-off="${d}" ${sd.off ? 'checked' : ''} /> OFF</label></td>
      </tr>`;
    }).join('');

    window.App.openModal(isNew ? 'Add New Employee' : `Edit Employee: ${e.fullName}`, `
      <div class="form-grid">
        <div class="field"><label>Employee ID</label><input id="emId" class="input" value="${f.esc(e.empId)}" ${isNew ? '' : 'readonly'} /></div>
        <div class="field"><label>Full Name</label><input id="emName" class="input" value="${f.esc(e.fullName)}" /></div>
        <div class="field"><label>Cloud Biometric Name</label><input id="emCloud" class="input" value="${f.esc(e.cloudName)}" /></div>
        <div class="field"><label>Company</label>
          <select id="emCo" class="input"><option value="HHH" ${e.company === 'HHH' ? 'selected' : ''}>HHH</option><option value="MS" ${e.company === 'MS' ? 'selected' : ''}>MS</option></select>
        </div>
        <div class="field"><label>Shift Type</label>
          <select id="emShift" class="input"><option value="Day" ${e.shiftType === 'Day' ? 'selected' : ''}>Day</option><option value="Night" ${e.shiftType === 'Night' ? 'selected' : ''}>Night (Cross-Midnight)</option></select>
        </div>
        <div class="field"><label>Designation</label>
          <select id="emDes" class="input">
            ${['Management', 'Executive', 'Executive (H)', 'Fixed', 'Hourly'].map(x => `<option value="${x}" ${e.designation === x ? 'selected' : ''}>${x}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Pay Type</label>
          <select id="emPayType" class="input">
            <option value="CycleFixed" ${e.payType === 'CycleFixed' ? 'selected' : ''}>Cycle Fixed</option>
            <option value="Hourly" ${e.payType === 'Hourly' ? 'selected' : ''}>Hourly</option>
          </select>
        </div>
        <div class="field"><label>Rate ($)</label><input id="emRate" type="number" step="0.01" class="input" value="${e.rate}" /></div>
        <div class="field"><label>Payroll Cap ($ or hrs)</label><input id="emCap" type="number" step="0.01" class="input" value="${e.payrollCap || 0}" /></div>
        <div class="field"><label>Payment Method</label>
          <select id="emPayMethod" class="input">
            ${['Payroll', 'DD', 'Check', 'Cash', 'Split'].map(x => `<option value="${x}" ${e.paymentMethod === x ? 'selected' : ''}>${x}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Status</label>
          <select id="emStatus" class="input"><option value="Active" ${e.status === 'Active' ? 'selected' : ''}>Active</option><option value="Left" ${e.status === 'Left' ? 'selected' : ''}>Left / Inactive</option></select>
        </div>
      </div>

      <h4 class="mt-sm mb-sm" style="margin-bottom:6px;">Weekly Shift Schedule (Variable per Employee)</h4>
      <div class="table-wrap"><table><thead><tr><th>Day</th><th>Scheduled In</th><th>Scheduled Out</th><th>Off Day</th></tr></thead><tbody>${schedRows}</tbody></table></div>

      <div class="row gap-md wrap mt-sm">
        <label class="tiny"><input type="checkbox" id="emSatRelax" ${e.exceptionFlags?.satRelaxed ? 'checked' : ''} /> Relaxed Saturday Out</label>
        <label class="tiny"><input type="checkbox" id="emSalesOut" ${e.exceptionFlags?.salesManualOut ? 'checked' : ''} /> Sales (Cloud IN / Manual OUT)</label>
        <label class="tiny"><input type="checkbox" id="emMeal30" ${e.exceptionFlags?.hourlyMealDeduct30 ? 'checked' : ''} /> Deduct 30 min/shift meal break</label>
      </div>

      <div class="field mt-sm"><label>Reason / Note for Approver</label><input id="emReason" class="input" placeholder="e.g. Rate change effective next cycle" /></div>
      ${window.Auth.hasRole('ADMIN') ? `<label class="tiny mt-xs row gap-xs"><input type="checkbox" id="emDirect" /> Admin override: Apply immediately without staging</label>` : ''}
    `, [
      { label: 'Cancel', cls: 'btn-soft', onClick: () => window.App.closeModal() },
      { label: window.Auth.hasRole('ADMIN') ? 'Save Employee' : 'Submit for Approval', cls: 'btn-primary', onClick: async () => {
        try {
          const schedule = {};
          window.APP_CONFIG.DAYS.forEach(d => {
            schedule[d] = {
              in: document.querySelector(`[data-sd-in="${d}"]`).value,
              out: document.querySelector(`[data-sd-out="${d}"]`).value,
              off: document.querySelector(`[data-sd-off="${d}"]`).checked
            };
          });
          const payload = {
            empId: document.getElementById('emId').value.trim(),
            fullName: document.getElementById('emName').value.trim(),
            cloudName: document.getElementById('emCloud').value.trim(),
            company: document.getElementById('emCo').value,
            shiftType: document.getElementById('emShift').value,
            designation: document.getElementById('emDes').value,
            payType: document.getElementById('emPayType').value,
            rate: Number(document.getElementById('emRate').value || 0),
            payrollCap: Number(document.getElementById('emCap').value || 0),
            paymentMethod: document.getElementById('emPayMethod').value,
            status: document.getElementById('emStatus').value,
            schedule,
            exceptionFlags: {
              satRelaxed: document.getElementById('emSatRelax').checked,
              salesManualOut: document.getElementById('emSalesOut').checked,
              hourlyMealDeduct30: document.getElementById('emMeal30').checked
            },
            reason: document.getElementById('emReason').value.trim(),
            applyImmediately: document.getElementById('emDirect')?.checked || false
          };
          if (!payload.empId || !payload.fullName) throw new Error('Employee ID and Name are required.');
          const res = await window.API.call('submitEmployeeChange', payload);
          window.App.closeModal();
          await window.App.refreshBootstrap();
          f.toast(res.status === 'COMMITTED' ? 'Employee saved to Master.' : 'Submitted for Approver review (' + res.requestId + ').');
        } catch (err) { f.toast(err.message, true); }
      }}
    ]);
  };

  document.getElementById('addEmpBtn')?.addEventListener('click', () => openEditor(null));
  document.querySelectorAll('[data-edit-emp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const emp = st.employees.find(x => x.empId === btn.dataset.editEmp);
      openEditor(emp);
    });
  });
};
