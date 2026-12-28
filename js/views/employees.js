/**
 * js/views/employees.js
 * Employees Directory with:
 * - Bigger bold employee names (.emp-name)
 * - Clickable sorting on every column
 * - Select All + per-row checkboxes + Batch Edit Selected modal
 * - Opt-in Late In / Early Out toggle (OFF by default for both Hourly & Executives)
 * - Saved Payment Split config (Payroll / Check fixed $, Cash = remainder; blank/0 + ticked = full payable)
 */
window.Views = window.Views || {};
window.Views.employees = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const S = window.TableSort;
  window._empSelected = window._empSelected instanceof Set ? window._empSelected : new Set();
  const sel = window._empSelected;

  window._empFilter = window._empFilter || { q: '', status: 'ALL', shift: 'ALL', des: 'ALL' };
  const ef = window._empFilter;
  const allDesOpts = [...new Set(st.employees.map(e => String(e.designation || 'Worker')))].sort();
  const rawList = st.employees.filter(e => {
    if (st.companyFilter !== 'ALL' && e.company !== st.companyFilter) return false;
    if (ef.status !== 'ALL' && String(e.status || '') !== ef.status) return false;
    if (ef.shift !== 'ALL' && String(e.shiftType || 'Day') !== ef.shift) return false;
    if (ef.des !== 'ALL' && String(e.designation || '') !== ef.des) return false;
    if (ef.q) {
      const q = ef.q.toLowerCase();
      if (!String(e.fullName || '').toLowerCase().includes(q) && !String(e.empId || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const list = S.apply(rawList, 'employees', {
    empId: e => e.empId,
    fullName: e => e.fullName,
    company: e => e.company,
    shiftType: e => e.shiftType,
    designation: e => e.designation,
    payType: e => e.payType,
    rate: e => Number(e.rate || 0),
    payrollCap: e => Number(e.payrollCap || 0),
    paymentMethod: e => e.paymentMethod,
    trackLateEarly: e => e.exceptionFlags?.trackLateEarly ? 1 : 0,
    status: e => e.status
  });

  const canEdit = window.Auth.hasRole('MAKER');
  const visibleIds = list.map(e => String(e.empId));
  const selectedVisible = visibleIds.filter(id => sel.has(id));
  const allSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;

  const splitBadge = (e) => {
    const sp = e.exceptionFlags?.splitConfig;
    if (sp && sp.method) {
      const lbl = sp.method === 'Payroll' ? 'Paycheck' : sp.method;
      if (sp.method === 'Cash') return 'Cash';
      const tv = Number(sp.thresholdValue || 0);
      if (tv <= 0) return `${f.esc(lbl)} (Full)`;
      const capStr = sp.thresholdType === 'hours' ? `${tv}h` : f.money(tv);
      return `<span class="tiny">${f.esc(lbl)}: ${capStr} + Cash rem.</span>`;
    }
    if (!sp || (!sp.payrollEnabled && !sp.checkEnabled)) {
      return e.paymentMethod === 'Payroll' ? 'Paycheck' : f.esc(e.paymentMethod);
    }
    const parts = [];
    if (sp.payrollEnabled) {
      const pLbl = e.paymentMethod === 'DD' ? 'DD' : 'Paycheck';
      parts.push(`${pLbl}:${Number(sp.payrollAmount) > 0 ? f.money(sp.payrollAmount) : 'Full'}`);
    }
    if (sp.checkEnabled) parts.push(`CK:${Number(sp.checkAmount) > 0 ? f.money(sp.checkAmount) : 'Full'}`);
    return `<span class="tiny">${parts.join(' + ')} + Cash rem.</span>`;
  };

  container.innerHTML = `
    <div class="card">
      <div class="row between wrap gap-sm mb-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Employees Directory (${list.length})</h3>
          <div class="tiny muted">Maker edits are staged for <strong>Approver</strong> sign-off before updating Master.</div>
        </div>
        <div class="row gap-xs wrap">
          ${canEdit && selectedVisible.length > 0 ? `<button id="batchEditEmpBtn" class="btn btn-sky btn-sm">Batch Edit Selected (${selectedVisible.length})</button>` : ''}
          ${canEdit ? `<button id="addEmpBtn" class="btn btn-primary btn-sm">+ Add Employee</button>` : ''}
        </div>
      </div>
      <div class="row gap-xs wrap mb-sm">
        <input id="empFilterQ" type="text" class="input input-sm" style="width:180px;" placeholder="Search name or ID..." value="${f.esc(ef.q)}" />
        <select id="empFilterStatus" class="input input-sm">
          <option value="ALL" ${ef.status === 'ALL' ? 'selected' : ''}>All Status</option>
          <option value="Active" ${ef.status === 'Active' ? 'selected' : ''}>Active Only</option>
          <option value="Left" ${ef.status === 'Left' ? 'selected' : ''}>Left / Inactive</option>
        </select>
        <select id="empFilterShift" class="input input-sm">
          <option value="ALL" ${ef.shift === 'ALL' ? 'selected' : ''}>All Shifts</option>
          <option value="Day" ${ef.shift === 'Day' ? 'selected' : ''}>Day</option>
          <option value="Night" ${ef.shift === 'Night' ? 'selected' : ''}>Night</option>
        </select>
        <select id="empFilterDes" class="input input-sm">
          <option value="ALL" ${ef.des === 'ALL' ? 'selected' : ''}>All Designations</option>
          ${allDesOpts.map(d => `<option value="${f.esc(d)}" ${ef.des === d ? 'selected' : ''}>${f.esc(d)}</option>`).join('')}
        </select>
        <button id="empFilterClear" class="btn btn-soft btn-sm">Clear</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${canEdit ? `<th style="width:32px;"><input type="checkbox" id="empSelectAll" title="Select All" ${allSelected ? 'checked' : ''} /></th>` : ''}
              ${S.th('ID', 'employees', 'empId')}
              ${S.th('Name', 'employees', 'fullName')}
              ${S.th('Company', 'employees', 'company')}
              ${S.th('Shift', 'employees', 'shiftType')}
              ${S.th('Designation', 'employees', 'designation')}
              ${S.th('Pay Type', 'employees', 'payType')}
              ${S.th('Rate', 'employees', 'rate', 'num')}
              ${S.th('Payroll Cap', 'employees', 'payrollCap', 'num')}
              ${S.th('Payment / Split', 'employees', 'paymentMethod')}
              ${S.th('Late/Early', 'employees', 'trackLateEarly')}
              ${S.th('Status', 'employees', 'status')}
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${list.map(e => `
              <tr>
                ${canEdit ? `<td><input type="checkbox" data-emp-sel="${f.esc(e.empId)}" ${sel.has(String(e.empId)) ? 'checked' : ''} /></td>` : ''}
                <td>${f.esc(e.empId)}</td>
                <td><span class="emp-name">${f.esc(e.fullName)}</span></td>
                <td><span class="pill ${e.company === 'MS' ? 'pill-sky' : 'pill-green'}">${f.esc(e.company)}</span></td>
                <td><span class="pill ${e.shiftType === 'Night' ? 'pill-amber' : 'pill-soft'}">${f.esc(e.shiftType)}</span></td>
                <td>${f.esc(e.designation)}</td>
                <td>${f.esc(e.payType)}</td>
                <td class="num">${f.money(e.rate)}</td>
                <td class="num">${e.payrollCap || '-'}</td>
                <td>${splitBadge(e)}</td>
                <td>${e.exceptionFlags?.trackLateEarly ? '<span class="pill pill-amber">ON</span>' : '<span class="tiny muted">OFF</span>'}</td>
                <td><span class="pill ${e.status === 'Active' ? 'pill-green' : 'pill-red'}">${f.esc(e.status)}</span></td>
                <td class="row gap-xs">
                  <button class="btn btn-sm btn-sky" data-docs-emp="${f.esc(e.empId)}" title="Employee Documents & Drive Folder">Docs${(() => { const n = window.DocsHelper.matching({ empId: e.empId }).length; return n ? ' (' + n + ')' : ''; })()}</button>
                  ${canEdit ? `<button class="btn btn-sm btn-soft" data-edit-emp="${f.esc(e.empId)}">Edit</button>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  S.bind(container, 'employees', () => window.Views.employees(container));

  document.getElementById('empFilterQ')?.addEventListener('change', e => { ef.q = e.target.value.trim(); window.Views.employees(container); });
  document.getElementById('empFilterStatus')?.addEventListener('change', e => { ef.status = e.target.value; window.Views.employees(container); });
  document.getElementById('empFilterShift')?.addEventListener('change', e => { ef.shift = e.target.value; window.Views.employees(container); });
  document.getElementById('empFilterDes')?.addEventListener('change', e => { ef.des = e.target.value; window.Views.employees(container); });
  document.getElementById('empFilterClear')?.addEventListener('click', () => {
    window._empFilter = { q: '', status: 'ALL', shift: 'ALL', des: 'ALL' };
    window.Views.employees(container);
  });
  document.getElementById('empSelectAll')?.addEventListener('change', (ev) => {
    if (ev.target.checked) visibleIds.forEach(id => sel.add(id));
    else visibleIds.forEach(id => sel.delete(id));
    window.Views.employees(container);
  });
  document.querySelectorAll('[data-emp-sel]').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.checked) sel.add(cb.dataset.empSel);
      else sel.delete(cb.dataset.empSel);
      window.Views.employees(container);
    });
  });

  const openEditor = (emp) => {
    const isNew = !emp;
    const e = emp || {
      empId: '', fullName: '', cloudName: '', company: 'HHH', shiftType: 'Day',
      designation: 'Hourly', payType: 'Hourly', rate: 17, payrollCap: 0,
      paymentMethod: 'Check', status: 'Active', remarks: '',
      exceptionFlags: {
        trackLateEarly: false, noPunchRequired: false, satRelaxed: false,
        salesManualOut: false, hourlyMealDeduct30: false, mealDeductMinutes: 0,
        splitConfig: { payrollEnabled: false, payrollAmount: '', checkEnabled: false, checkAmount: '' }
      },
      schedule: {
        Mon: { in: '09:00', out: '18:00', off: false }, Tue: { in: '09:00', out: '18:00', off: false },
        Wed: { in: '09:00', out: '18:00', off: false }, Thu: { in: '09:00', out: '18:00', off: false },
        Fri: { in: '09:00', out: '18:00', off: false }, Sat: { in: '09:00', out: '17:00', off: false },
        Sun: { in: '', out: '', off: true }
      }
    };
    const sp = e.exceptionFlags?.splitConfig || {};

    const schedRows = window.APP_CONFIG.DAYS.map(d => {
      const sd = (e.schedule && e.schedule[d]) || { in: '', out: '', off: false };
      return `<tr>
        <td><strong>${d}</strong></td>
        <td><input type="time" class="input input-sm" data-sd-in="${d}" value="${f.esc(f.roundTimeHHMM(sd.in || ''))}" /></td>
        <td><input type="time" class="input input-sm" data-sd-out="${d}" value="${f.esc(f.roundTimeHHMM(sd.out || ''))}" /></td>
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
            <option value="Payroll" ${(sp.method ? sp.method === 'Payroll' : (e.paymentMethod === 'Payroll' || (sp.payrollEnabled && !sp.checkEnabled && e.paymentMethod !== 'DD'))) ? 'selected' : ''}>Paycheck (Payroll)</option>
            <option value="DD" ${(sp.method ? sp.method === 'DD' : (e.paymentMethod === 'DD')) ? 'selected' : ''}>DD</option>
            <option value="Check" ${(sp.method ? sp.method === 'Check' : (e.paymentMethod === 'Check' || (sp.checkEnabled && !sp.payrollEnabled))) ? 'selected' : ''}>Check</option>
            <option value="Cash" ${(sp.method ? sp.method === 'Cash' : (e.paymentMethod === 'Cash')) ? 'selected' : ''}>Cash</option>
            <option value="Split" ${(!sp.method && e.paymentMethod === 'Split') ? 'selected' : ''}>Split (Legacy)</option>
          </select>
        </div>
        <div class="field"><label>Status</label>
          <select id="emStatus" class="input"><option value="Active" ${e.status === 'Active' ? 'selected' : ''}>Active</option><option value="Left" ${e.status === 'Left' ? 'selected' : ''}>Left / Inactive</option></select>
        </div>
      </div>

      <div style="margin-top:12px;padding:10px 12px;background:var(--sky-soft);border:1px solid var(--sky-border);border-radius:8px;">
        <div class="tiny" style="font-weight:700;color:var(--sky);margin-bottom:6px;">Part-Payment Threshold (Paycheck / DD / Check — rest goes to Cash)</div>
        <div class="row gap-md wrap">
          <label class="row gap-xs tiny">
            <strong>Threshold Type</strong>
            <select id="emSpThType" class="input input-sm" style="width:120px;">
              <option value="amount" ${((sp.thresholdType || 'amount') === 'amount') ? 'selected' : ''}>$ Amount</option>
              <option value="hours" ${(sp.thresholdType === 'hours') ? 'selected' : ''}>Hours (Hourly)</option>
            </select>
          </label>
          <label class="row gap-xs tiny">
            <strong>Threshold Value</strong>
            <input type="number" step="0.01" id="emSpThVal" class="input input-sm" style="width:120px;" placeholder="Blank = Full" value="${sp.thresholdValue !== undefined && sp.thresholdValue !== '' ? (Number(sp.thresholdValue) > 0 ? sp.thresholdValue : '') : (sp.payrollEnabled && Number(sp.payrollAmount) > 0 && !sp.checkEnabled ? sp.payrollAmount : (sp.checkEnabled && Number(sp.checkAmount) > 0 && !sp.payrollEnabled ? sp.checkAmount : ''))}" />
          </label>
        </div>
        <div class="tiny muted mt-xs">Blank or 0 pays the full payable via the selected method. Anything above the threshold goes to <strong>Cash</strong>. For <strong>DD</strong> or <strong>Paycheck</strong>, the tag is added automatically in Payroll Remarks.</div>
      </div>

      <h4 class="mt-sm mb-sm" style="margin-bottom:6px;">Weekly Shift Schedule (Variable per Employee)</h4>
      <div class="table-wrap"><table><thead><tr><th>Day</th><th>Scheduled In</th><th>Scheduled Out</th><th>Off Day</th></tr></thead><tbody>${schedRows}</tbody></table></div>

      <div class="row gap-md wrap mt-sm">
        <label class="tiny"><input type="checkbox" id="emTrackLateEarly" ${e.exceptionFlags?.trackLateEarly ? 'checked' : ''} /> <strong>Track Late In / Early Out</strong> (OFF by default)</label>
        <label class="tiny"><input type="checkbox" id="emNoPunch" ${e.exceptionFlags?.noPunchRequired ? 'checked' : ''} /> No Punch Required (Mgmt / Home Office)</label>
        <label class="tiny"><input type="checkbox" id="emSatRelax" ${e.exceptionFlags?.satRelaxed ? 'checked' : ''} /> Relaxed Saturday Out</label>
        <label class="tiny"><input type="checkbox" id="emSalesOut" ${e.exceptionFlags?.salesManualOut ? 'checked' : ''} /> Sales (Cloud IN / Manual OUT)</label>
        <label class="tiny"><input type="checkbox" id="emHolidayEligible" ${e.exceptionFlags?.holidayEligible ? 'checked' : ''} /> <strong>Eligible for Company Holiday Leave</strong></label>
        <label class="tiny row gap-xs">Meal/break deduction (min/day, calc'd in summary): <input type="number" id="emMealMin" min="0" max="240" class="input input-sm" style="width:68px;text-align:right;" value="${e.exceptionFlags?.mealDeductMinutes !== undefined ? Number(e.exceptionFlags.mealDeductMinutes || 0) : (e.exceptionFlags?.hourlyMealDeduct30 ? 30 : 0)}" /></label>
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
              in: f.roundTimeHHMM(document.querySelector(`[data-sd-in="${d}"]`).value),
              out: f.roundTimeHHMM(document.querySelector(`[data-sd-out="${d}"]`).value),
              off: document.querySelector(`[data-sd-off="${d}"]`).checked
            };
          });
          const pmSel = document.getElementById('emPayMethod').value;
          const thValRaw = document.getElementById('emSpThVal').value.trim();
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
              trackLateEarly: document.getElementById('emTrackLateEarly').checked,
              noPunchRequired: document.getElementById('emNoPunch').checked,
              satRelaxed: document.getElementById('emSatRelax').checked,
              salesManualOut: document.getElementById('emSalesOut').checked,
              holidayEligible: document.getElementById('emHolidayEligible').checked,
              mealDeductMinutes: Math.max(0, Math.round(Number(document.getElementById('emMealMin').value || 0))),
              hourlyMealDeduct30: Math.max(0, Math.round(Number(document.getElementById('emMealMin').value || 0))) > 0,
              splitConfig: pmSel === 'Split' ? (sp || {}) : {
                method: pmSel,
                thresholdType: document.getElementById('emSpThType').value,
                thresholdValue: thValRaw === '' ? 0 : Number(thValRaw)
              }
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

  const openBatchEditor = () => {
    const targets = selectedVisible.map(id => st.employees.find(e => String(e.empId) === id)).filter(Boolean);
    if (!targets.length) return;
    const triSelect = (id, label) => `
      <div class="field"><label>${label}</label>
        <select id="${id}" class="input input-sm">
          <option value="NO_CHANGE">(No Change)</option>
          <option value="ON">Turn ON</option>
          <option value="OFF">Turn OFF</option>
        </select>
      </div>`;

    window.App.openModal(`Batch Edit Selected (${targets.length} employees)`, `
      <div class="tiny muted mb-sm">Leave any field as <strong>(No Change)</strong> / blank to keep each employee's current value.</div>
      <div class="form-grid">
        <div class="field"><label>Shift Type</label>
          <select id="beShift" class="input"><option value="">(No Change)</option><option value="Day">Day</option><option value="Night">Night</option></select>
        </div>
        <div class="field"><label>Designation</label>
          <select id="beDes" class="input"><option value="">(No Change)</option>${['Management', 'Executive', 'Executive (H)', 'Fixed', 'Hourly'].map(x => `<option value="${x}">${x}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Pay Type</label>
          <select id="bePayType" class="input"><option value="">(No Change)</option><option value="CycleFixed">Cycle Fixed</option><option value="Hourly">Hourly</option></select>
        </div>
        <div class="field"><label>Rate ($)</label><input id="beRate" type="number" step="0.01" class="input" placeholder="(No Change)" /></div>
        <div class="field"><label>Payroll Cap</label><input id="beCap" type="number" step="0.01" class="input" placeholder="(No Change)" /></div>
        <div class="field"><label>Legacy Payment Method</label>
          <select id="bePayMethod" class="input"><option value="">(No Change)</option>${['Payroll', 'DD', 'Check', 'Cash', 'Split'].map(x => `<option value="${x}">${x}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Status</label>
          <select id="beStatus" class="input"><option value="">(No Change)</option><option value="Active">Active</option><option value="Left">Left / Inactive</option></select>
        </div>
      </div>

      <h4 class="mt-sm mb-sm" style="margin-bottom:6px;">Exception Flags</h4>
      <div class="form-grid">
        ${triSelect('beTrackLateEarly', 'Track Late In / Early Out')}
        ${triSelect('beNoPunch', 'No Punch Required')}
        ${triSelect('beSatRelax', 'Relaxed Saturday Out')}
        ${triSelect('beMeal30', 'Deduct 30m Meal Break')}
        ${triSelect('beHolidayEligible', 'Holiday Leave Eligible')}
      </div>

      <div style="margin-top:12px;padding:10px 12px;background:var(--sky-soft);border:1px solid var(--sky-border);border-radius:8px;">
        <label class="tiny row gap-xs"><input type="checkbox" id="beUpdateSplit" /> <strong>Update Part-Payment Threshold for all selected</strong></label>
        <div class="row gap-md wrap mt-xs">
          <label class="row gap-xs tiny">Method
            <select id="beSpMethod" class="input input-sm" style="width:130px;">
              <option value="Payroll">Paycheck (Payroll)</option>
              <option value="DD">DD</option>
              <option value="Check">Check</option>
              <option value="Cash">Cash</option>
            </select>
          </label>
          <label class="row gap-xs tiny">Type
            <select id="beSpThType" class="input input-sm" style="width:115px;">
              <option value="amount">$ Amount</option>
              <option value="hours">Hours (Hourly)</option>
            </select>
          </label>
          <label class="row gap-xs tiny">Value <input type="number" step="0.01" id="beSpThVal" class="input input-sm" style="width:110px;" placeholder="Blank = Full" /></label>
        </div>
      </div>

      <div class="field mt-sm"><label>Reason / Note for Approver</label><input id="beReason" class="input" placeholder="Batch update reason" /></div>
      ${window.Auth.hasRole('ADMIN') ? `<label class="tiny mt-xs row gap-xs"><input type="checkbox" id="beDirect" /> Admin override: Apply immediately without staging</label>` : ''}
    `, [
      { label: 'Cancel', cls: 'btn-soft', onClick: () => window.App.closeModal() },
      { label: `Apply to ${targets.length} Employees`, cls: 'btn-primary', onClick: async () => {
        const shift = document.getElementById('beShift').value;
        const des = document.getElementById('beDes').value;
        const payType = document.getElementById('bePayType').value;
        const rateRaw = document.getElementById('beRate').value.trim();
        const capRaw = document.getElementById('beCap').value.trim();
        const payMethod = document.getElementById('bePayMethod').value;
        const status = document.getElementById('beStatus').value;
        const reason = document.getElementById('beReason').value.trim() || 'Batch employee update';
        const direct = document.getElementById('beDirect')?.checked || false;
        const triApply = (cur, id) => {
          const v = document.getElementById(id).value;
          return v === 'ON' ? true : v === 'OFF' ? false : Boolean(cur);
        };
        const updSplit = document.getElementById('beUpdateSplit').checked;
        const newSplit = updSplit ? {
          method: document.getElementById('beSpMethod').value,
          thresholdType: document.getElementById('beSpThType').value,
          thresholdValue: document.getElementById('beSpThVal').value.trim() === '' ? 0 : Number(document.getElementById('beSpThVal').value)
        } : null;

        try {
          let done = 0;
          for (const emp of targets) {
            const flags = Object.assign({}, emp.exceptionFlags || {});
            flags.trackLateEarly = triApply(flags.trackLateEarly, 'beTrackLateEarly');
            flags.noPunchRequired = triApply(flags.noPunchRequired, 'beNoPunch');
            flags.satRelaxed = triApply(flags.satRelaxed, 'beSatRelax');
            flags.hourlyMealDeduct30 = triApply(flags.hourlyMealDeduct30, 'beMeal30');
            flags.holidayEligible = triApply(flags.holidayEligible, 'beHolidayEligible');
            if (newSplit) flags.splitConfig = newSplit;

            const payload = {
              empId: emp.empId,
              fullName: emp.fullName,
              cloudName: emp.cloudName,
              company: emp.company,
              shiftType: shift || emp.shiftType,
              designation: des || emp.designation,
              payType: payType || emp.payType,
              rate: rateRaw !== '' ? Number(rateRaw) : Number(emp.rate || 0),
              payrollCap: capRaw !== '' ? Number(capRaw) : Number(emp.payrollCap || 0),
              paymentMethod: (newSplit ? newSplit.method : (payMethod || emp.paymentMethod)),
              status: status || emp.status,
              schedule: emp.schedule,
              exceptionFlags: flags,
              reason,
              applyImmediately: direct
            };
            await window.API.call('submitEmployeeChange', payload);
            done++;
          }
          sel.clear();
          window.App.closeModal();
          await window.App.refreshBootstrap();
          f.toast(`Updated ${done} employees (${direct ? 'committed' : 'submitted for approval'}).`);
        } catch (err) { f.toast(err.message, true); }
      }}
    ]);
  };

  document.getElementById('addEmpBtn')?.addEventListener('click', () => openEditor(null));
  document.getElementById('batchEditEmpBtn')?.addEventListener('click', openBatchEditor);
  document.querySelectorAll('[data-docs-emp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const emp = st.employees.find(x => x.empId === btn.dataset.docsEmp);
      if (emp) window.DocsHelper.openModal({ emp });
    });
  });
  document.querySelectorAll('[data-edit-emp]').forEach(btn => {
    btn.addEventListener('click', () => {
      const emp = st.employees.find(x => x.empId === btn.dataset.editEmp);
      openEditor(emp);
    });
  });
};
