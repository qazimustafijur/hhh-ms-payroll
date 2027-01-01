/**
 * js/views/rules.js
 * Admin Rules, User & Role Management (add/edit/remove Maker, Checker, Approver, Admin),
 * and Yearly Database Setup panel.
 */
window.Views = window.Views || {};
window.Views.rules = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const isAdmin = window.Auth.hasRole('ADMIN');
  const r = st.rules || {};
  const users = st.users || [];
  const holidays = window.RulesEngine ? window.RulesEngine.getCompanyHolidays(r) : [];
  const waiverReasons = window.RulesEngine ? window.RulesEngine.getWaiverReasons(r) : [];

  container.innerHTML = `
    ${isAdmin ? `
      <div class="card mb-sm">
        <div class="row between wrap gap-sm mb-sm">
          <div>
            <h3 class="card-title" style="margin:0;">Users &amp; Role Access (Maker / Checker / Approver / Admin)</h3>
            <div class="tiny muted">Synced directly with the private <code>Users_Roles</code> tab. Set company scope to <code>HHH</code>, <code>MS</code>, or <code>BOTH</code>.</div>
          </div>
        </div>

        <div class="form-grid mb-sm" style="padding:10px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
          <div class="field"><label>Google Email</label><input id="uEmail" type="email" class="input input-sm" placeholder="person@gmail.com" /></div>
          <div class="field"><label>Full Name</label><input id="uName" type="text" class="input input-sm" placeholder="e.g. Rahim Ahmed" /></div>
          <div class="field">
            <label>Role</label>
            <select id="uRole" class="input input-sm">
              <option value="MAKER">MAKER</option>
              <option value="CHECKER">CHECKER</option>
              <option value="APPROVER">APPROVER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <div class="field">
            <label>Company Access</label>
            <select id="uScope" class="input input-sm">
              <option value="HHH">HHH Only</option>
              <option value="MS">MS Only</option>
              <option value="BOTH">BOTH (HHH &amp; MS)</option>
            </select>
          </div>
          <div class="field" style="justify-content:flex-end;">
            <button id="addUserBtn" class="btn btn-primary btn-sm">+ Add / Update User</button>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Email</th><th>Name</th><th>Role</th><th>Company Scope</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${users.length ? users.map(u => {
                const isPrimary = Boolean(u.isPrimaryAdmin) || (st.user && st.user.isPrimaryAdmin && String(u.email).toLowerCase() === String(st.user.email).toLowerCase());
                return `
                <tr>
                  <td><strong>${f.esc(u.email)}</strong>${isPrimary ? ` <span class="pill pill-green" style="font-size:10px;padding:1px 6px;">Primary Admin</span>` : ''}</td>
                  <td>${f.esc(u.name)}</td>
                  <td>
                    <select class="input input-sm" data-u-role="${f.esc(u.email)}" ${isPrimary ? 'disabled title="Primary Admin role cannot be changed"' : ''}>
                      ${['MAKER', 'CHECKER', 'APPROVER', 'ADMIN'].map(rl => `<option value="${rl}" ${u.role === rl ? 'selected' : ''}>${rl}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <select class="input input-sm" data-u-scope="${f.esc(u.email)}">
                      ${['HHH', 'MS', 'BOTH'].map(sc => `<option value="${sc}" ${u.companyScope === sc ? 'selected' : ''}>${sc}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <label class="tiny" style="cursor:${isPrimary ? 'default' : 'pointer'};">
                      <input type="checkbox" data-u-active="${f.esc(u.email)}" ${u.active ? 'checked' : ''} ${isPrimary ? 'disabled title="Primary Admin cannot be deactivated"' : ''} /> ${u.active ? 'Active' : 'Disabled'}
                    </label>
                  </td>
                  <td>
                    ${isPrimary ? `<span class="tiny muted">Protected</span>` : `<button class="btn btn-danger btn-sm" data-u-del="${f.esc(u.email)}">Remove</button>`}
                  </td>
                </tr>`;
              }).join('') : `<tr><td colspan="6" class="muted">No users loaded yet. Add a user above.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    ` : `
      <div class="card mb-sm">
        <h3 class="card-title">Users &amp; Role Access</h3>
        <p class="tiny muted">Only <strong>Admin</strong> can add, edit, or remove Maker / Checker / Approver accounts.</p>
      </div>
    `}

    <div class="card mb-sm">
      <div class="row between wrap gap-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Global Documents (HR Policy, Leave Policy, Handbooks)</h3>
          <div class="tiny muted">Stored in Google Drive <code>Payroll_Archive / Global_Documents / [Shared | HHH | MS]</code>. Viewable by anyone with the link.</div>
        </div>
        <div class="row gap-xs wrap"><button id="openGlobalDocsBtn" class="btn btn-sky btn-sm">Open Global Documents (${window.DocsHelper ? window.DocsHelper.matching({ empId: 'GLOBAL' }).length : 0})</button><button id="ruPendingDocsBtn" class="btn btn-soft btn-sm">Pending Docs (${window.DocsHelper ? window.DocsHelper.pendingDocs().length : 0})</button></div>
      </div>
    </div>

    <div class="card mb-sm">
      <h3 class="card-title">Global Payroll &amp; Attendance Rules</h3>
      <div class="form-grid">
        <div class="field"><label>Per-Cycle Exempt Waiver (minutes)</label><input id="rlExempt" type="number" class="input" value="${r.exempt_minutes_per_cycle ?? 30}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Max Waiver Instances / Cycle</label><input id="rlInstances" type="number" class="input" value="${r.waiver_max_instances ?? 2}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Exec Daily Late In Grace (minutes)</label><input id="rlLateGrace" type="number" class="input" value="${r.exec_late_grace_minutes ?? 15}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Exec Daily Early Out Grace (minutes)</label><input id="rlEarlyGrace" type="number" class="input" value="${r.exec_early_grace_minutes ?? 15}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Extra Work Min Threshold (minutes)</label><input id="rlExtra" type="number" class="input" value="${r.extra_work_min_minutes ?? 30}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Working Days / Biweekly Cycle</label><input id="rlDays" type="number" class="input" value="${r.working_days_per_cycle ?? 12}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Payroll Max Hours / Cycle</label><input id="rlCap" type="number" class="input" value="${r.payroll_max_hours_per_cycle ?? 80}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field">
          <label>Max Daily SL/PTO Offset (minutes below shift)</label>
          <input id="rlLeaveOffset" type="number" min="0" max="480" class="input" value="${r.max_leave_offset_minutes ?? 60}" ${!isAdmin ? 'disabled' : ''} />
          <div class="tiny muted">Default: 60 min (1 hr less than scheduled working hours).</div>
        </div>
        <div class="field">
          <label>Max Daily SL/PTO Fixed Cap (HH:MM, optional)</label>
          <input id="rlLeaveCap" type="text" inputmode="numeric" class="input" placeholder="00:00 (Auto)" value="${Number(r.max_leave_daily_minutes || 0) > 0 ? f.minToHHMM(r.max_leave_daily_minutes) : ''}" ${!isAdmin ? 'disabled' : ''} />
          <div class="tiny muted">Leave blank for Auto (Working Hours &minus; Offset). e.g. <code>08:00</code> to force 8h max.</div>
        </div>
      </div>
      <div class="row gap-md wrap mt-sm">
        <label class="tiny"><input type="checkbox" id="rlSat" ${r.saturday_relaxed_out ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} /> Relax Saturday Out-Time (Day Shift)</label>
        <label class="tiny"><input type="checkbox" id="rlNight" ${r.night_shift_cross_midnight !== false ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} /> Cross-Midnight Night Shift Handling (+24h)</label>
      </div>
      ${isAdmin ? `<button id="saveRulesBtn" class="btn btn-primary btn-sm mt-sm">Save Rules</button>` : `<p class="tiny muted mt-sm">Admin role required to edit global rules.</p>`}
    </div>

    <div class="card mb-sm">
      <div class="row between wrap gap-sm mb-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Company Holiday Leave Dates (Paid Leave Days)</h3>
          <div class="tiny muted">No predefined holidays. Add dates you want treated as paid holiday leave (e.g. Christmas Day). Only employees with <strong>Eligible for Company Holiday Leave</strong> checked in Employee Settings receive this automatically on unpunched days—without using SL/PTO/LWP.</div>
        </div>
      </div>

      ${isAdmin ? `
        <div class="form-grid mb-sm" style="padding:10px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
          <div class="field"><label>Holiday Date</label><input id="holDate" type="date" class="input input-sm" /></div>
          <div class="field"><label>Holiday Name</label><input id="holName" type="text" class="input input-sm" placeholder="e.g. Christmas Day" /></div>
          <div class="field">
            <label>Paid Hours (HH:MM, optional)</label>
            <input id="holHours" type="text" inputmode="numeric" class="input input-sm" placeholder="Blank = Emp Shift" />
          </div>
          <div class="field" style="justify-content:flex-end;display:flex;flex-direction:row;gap:6px;align-items:flex-end;">
            <button id="addHolidayBtn" class="btn btn-primary btn-sm">+ Add Holiday Date</button>
            <button id="cancelHolidayEditBtn" class="btn btn-soft btn-sm" style="display:none;">Cancel</button>
          </div>
        </div>
      ` : ''}

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Holiday Name</th><th>Paid Hours</th>${isAdmin ? '<th>Action</th>' : ''}</tr>
          </thead>
          <tbody>
            ${holidays.length ? holidays.map(h => `
              <tr>
                <td><strong>${f.esc(h.date)}</strong></td>
                <td>${f.esc(h.name)}</td>
                <td>${h.paidMinutes > 0 ? f.minToHHMM(h.paidMinutes) : '<span class="tiny muted">Employee shift (auto)</span>'}</td>
                ${isAdmin ? `<td class="row gap-xs"><button class="btn btn-soft btn-sm" data-hol-edit="${f.esc(h.date)}">Edit</button><button class="btn btn-danger btn-sm" data-hol-del="${f.esc(h.date)}">Remove</button></td>` : ''}
              </tr>
            `).join('') : `<tr><td colspan="${isAdmin ? 4 : 3}" class="muted">No holiday leave dates configured yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card mb-sm">
      <div class="row between wrap gap-sm mb-sm">
        <div>
          <h3 class="card-title" style="margin:0;">Late In / Early Out Waiver Reasons</h3>
          <div class="tiny muted">Options you add here appear in the <strong>Waive Late/Early</strong> dropdown on the Payroll page. Selecting a reason waives the late/early deduction and writes the reason automatically into Remarks.</div>
        </div>
      </div>

      ${isAdmin ? `
        <div class="row gap-sm wrap mb-sm" style="padding:10px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
          <input id="waiverReasonInput" type="text" class="input input-sm" style="min-width:240px;flex:1;" placeholder="e.g. Traffic Delay, Approved by Manager, Punch Error" />
          <button id="addWaiverReasonBtn" class="btn btn-primary btn-sm">+ Add Reason</button>
          <button id="cancelWaiverEditBtn" class="btn btn-soft btn-sm" style="display:none;">Cancel</button>
        </div>
      ` : ''}

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Reason Option</th>${isAdmin ? '<th style="width:140px;">Action</th>' : ''}</tr>
          </thead>
          <tbody>
            ${waiverReasons.length ? waiverReasons.map((wr, idx) => `
              <tr>
                <td><strong>${f.esc(wr)}</strong></td>
                ${isAdmin ? `<td class="row gap-xs"><button class="btn btn-soft btn-sm" data-wr-edit="${idx}">Edit</button><button class="btn btn-danger btn-sm" data-wr-del="${idx}">Remove</button></td>` : ''}
              </tr>
            `).join('') : `<tr><td colspan="${isAdmin ? 2 : 1}" class="muted">No waiver reasons configured yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    ${isAdmin ? `
      <div class="card">
        <h3 class="card-title">Yearly Database Management (Private Admin-Only Google Sheet)</h3>
        <div class="row gap-sm wrap">
          <input id="newYearInput" type="number" class="input input-sm" value="${Number(st.year) + 1}" style="width:110px;" />
          <button id="initYearBtn" class="btn btn-sky btn-sm">Initialize New Year Sheet</button>
          <button id="syncEmpFoldersBtn" class="btn btn-primary btn-sm">Sync All Employee &amp; Global Folders</button>
          ${(st.user && st.user.isPrimaryAdmin && (st.years || []).length > 1) ? `
            <span style="margin-left:8px;border-left:1px solid #cbd5e1;padding-left:10px;display:inline-flex;align-items:center;gap:6px;">
              <select id="removeYearSelect" class="input input-sm" style="width:90px;">
                ${(st.years || []).slice(1).map(y => `<option value="${f.esc(y)}" ${y === st.year ? 'selected' : ''}>${f.esc(y)}</option>`).join('')}
              </select>
              <button id="removeYearBtn" class="btn btn-danger btn-sm" title="Primary Admin only — unregisters year from app (keeps Google Sheet safe in Drive)">Remove Year</button>
            </span>
          ` : ''}
        </div>
        <p class="tiny muted mt-xs">Creates a private <code>HHH_MS_Payroll_DB_YYYY</code> spreadsheet inside your Drive <code>Payroll_Archive</code> folder.</p>
      </div>
    ` : ''}
  `;

  // Add / Update User
  document.getElementById('addUserBtn')?.addEventListener('click', async () => {
    const email = document.getElementById('uEmail').value.trim().toLowerCase();
    const name = document.getElementById('uName').value.trim();
    const role = document.getElementById('uRole').value;
    const companyScope = document.getElementById('uScope').value;
    if (!email || !email.includes('@')) return f.toast('Enter a valid Google email.', true);
    try {
      await window.API.call('saveUser', { email, name, role, companyScope, active: true });
      const ei = users.findIndex(u => u.email === email);
      const uObj = { email, name: name || email, role, companyScope, active: true };
      if (ei >= 0) users[ei] = uObj; else users.push(uObj);
      st.users = users;
      window.Views.rules(container);
      f.toast(`Saved ${email} as ${role} (${companyScope}).`);
    } catch (e) { f.toast(e.message, true); }
  });

  // Inline update Role / Company Scope / Active
  const updateUserInline = async (email) => {
    const existing = users.find(u => u.email === email);
    if (!existing) return;
    const role = document.querySelector(`[data-u-role="${CSS.escape(email)}"]`)?.value || existing.role;
    const companyScope = document.querySelector(`[data-u-scope="${CSS.escape(email)}"]`)?.value || existing.companyScope;
    const active = document.querySelector(`[data-u-active="${CSS.escape(email)}"]`)?.checked ?? existing.active;
    try {
      await window.API.call('saveUser', { email, name: existing.name, role, companyScope, active });
      existing.role = role; existing.companyScope = companyScope; existing.active = active;
      window.Views.rules(container);
      f.toast(`Updated ${email}.`);
    } catch (e) { f.toast(e.message, true); }
  };

  document.querySelectorAll('[data-u-role]').forEach(el => el.addEventListener('change', () => updateUserInline(el.dataset.uRole)));
  document.querySelectorAll('[data-u-scope]').forEach(el => el.addEventListener('change', () => updateUserInline(el.dataset.uScope)));
  document.querySelectorAll('[data-u-active]').forEach(el => el.addEventListener('change', () => updateUserInline(el.dataset.uActive)));

  document.querySelectorAll('[data-u-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const email = btn.dataset.uDel;
      if (!confirm(`Remove ${email} from Users_Roles?`)) return;
      try {
        await window.API.call('deleteUser', { email });
        st.users = users.filter(u => u.email !== email);
        window.Views.rules(container);
        f.toast(`Removed ${email}.`);
      } catch (e) { f.toast(e.message, true); }
    });
  });

  // Company Holiday Leave Add / Remove (persisted to Rules_Config.company_holidays_json)
  const saveHolidaysList = async (nextList, msg) => {
    const json = JSON.stringify(nextList);
    await window.API.call('saveRules', { rules: { company_holidays_json: json } });
    st.rules = Object.assign({}, st.rules, { company_holidays_json: json });
    window.Views.rules(container);
    f.toast(msg);
  };

  let editingHolidayDate = null;
  const resetHolidayForm = () => {
    editingHolidayDate = null;
    const dEl = document.getElementById('holDate');
    const nEl = document.getElementById('holName');
    const hEl = document.getElementById('holHours');
    const bEl = document.getElementById('addHolidayBtn');
    const cEl = document.getElementById('cancelHolidayEditBtn');
    if (dEl) dEl.value = '';
    if (nEl) nEl.value = '';
    if (hEl) hEl.value = '';
    if (bEl) bEl.textContent = '+ Add Holiday Date';
    if (cEl) cEl.style.display = 'none';
  };

  document.getElementById('cancelHolidayEditBtn')?.addEventListener('click', resetHolidayForm);

  document.querySelectorAll('[data-hol-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = holidays.find(h => h.date === btn.dataset.holEdit);
      if (!target) return;
      editingHolidayDate = target.date;
      document.getElementById('holDate').value = target.date;
      document.getElementById('holName').value = target.name || '';
      document.getElementById('holHours').value = target.paidMinutes > 0 ? f.minToHHMM(target.paidMinutes) : '';
      document.getElementById('addHolidayBtn').textContent = 'Update Holiday';
      document.getElementById('cancelHolidayEditBtn').style.display = '';
      document.getElementById('holName').focus();
    });
  });

  document.getElementById('addHolidayBtn')?.addEventListener('click', async () => {
    try {
      const date = String(document.getElementById('holDate').value || '').trim();
      const name = String(document.getElementById('holName').value || '').trim();
      const rawHrs = String(document.getElementById('holHours').value || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return f.toast('Select a valid holiday date.', true);
      if (!name) return f.toast('Enter a holiday name (e.g. Christmas Day).', true);
      let paidMinutes = 0;
      if (rawHrs) {
        const m = rawHrs.match(/^(\d{1,2}):(\d{1,2})$/);
        if (m) paidMinutes = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
        else if (/^\d{1,2}$/.test(rawHrs)) paidMinutes = parseInt(rawHrs, 10) * 60;
        else return f.toast('Use HH:MM format for Paid Hours (e.g. 08:00), or leave blank for Auto.', true);
      }
      const next = holidays.filter(h => h.date !== date && h.date !== editingHolidayDate);
      next.push({ date, name, paidMinutes });
      next.sort((a, b) => a.date.localeCompare(b.date));
      const verb = editingHolidayDate ? 'Updated' : 'Saved';
      editingHolidayDate = null;
      await saveHolidaysList(next, `${verb} holiday: ${name} (${date}).`);
    } catch (e) { f.toast(e.message, true); }
  });

  document.querySelectorAll('[data-hol-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const date = btn.dataset.holDel;
      if (!confirm(`Remove holiday date ${date}?`)) return;
      try {
        const next = holidays.filter(h => h.date !== date);
        await saveHolidaysList(next, `Removed holiday ${date}.`);
      } catch (e) { f.toast(e.message, true); }
    });
  });

  // Late/Early Waiver Reasons Add / Edit / Remove (persisted to Rules_Config.waiver_reasons_json)
  const saveWaiverList = async (nextList, msg) => {
    const json = JSON.stringify(nextList);
    await window.API.call('saveRules', { rules: { waiver_reasons_json: json } });
    st.rules = Object.assign({}, st.rules, { waiver_reasons_json: json });
    window.Views.rules(container);
    f.toast(msg);
  };

  let editingWaiverIdx = null;
  document.getElementById('cancelWaiverEditBtn')?.addEventListener('click', () => {
    editingWaiverIdx = null;
    document.getElementById('waiverReasonInput').value = '';
    document.getElementById('addWaiverReasonBtn').textContent = '+ Add Reason';
    document.getElementById('cancelWaiverEditBtn').style.display = 'none';
  });

  document.querySelectorAll('[data-wr-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.wrEdit);
      if (!waiverReasons[idx]) return;
      editingWaiverIdx = idx;
      document.getElementById('waiverReasonInput').value = waiverReasons[idx];
      document.getElementById('addWaiverReasonBtn').textContent = 'Update Reason';
      document.getElementById('cancelWaiverEditBtn').style.display = '';
      document.getElementById('waiverReasonInput').focus();
    });
  });

  document.getElementById('addWaiverReasonBtn')?.addEventListener('click', async () => {
    try {
      const val = String(document.getElementById('waiverReasonInput').value || '').trim();
      if (!val) return f.toast('Enter a waiver reason.', true);
      const next = [...waiverReasons];
      if (editingWaiverIdx !== null) {
        next[editingWaiverIdx] = val;
        const msg = `Updated waiver reason: ${val}`;
        editingWaiverIdx = null;
        await saveWaiverList(next, msg);
      } else {
        if (next.some(x => x.toLowerCase() === val.toLowerCase())) {
          return f.toast('That reason already exists.', true);
        }
        next.push(val);
        await saveWaiverList(next, `Added waiver reason: ${val}`);
      }
    } catch (e) { f.toast(e.message, true); }
  });

  document.querySelectorAll('[data-wr-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.wrDel);
      const label = waiverReasons[idx];
      if (!label || !confirm(`Remove waiver reason "${label}"?`)) return;
      try {
        const next = waiverReasons.filter((_, i) => i !== idx);
        await saveWaiverList(next, `Removed waiver reason: ${label}`);
      } catch (e) { f.toast(e.message, true); }
    });
  });

  document.getElementById('saveRulesBtn')?.addEventListener('click', async () => {
    try {
      const nextRules = {
        exempt_minutes_per_cycle: Number(document.getElementById('rlExempt').value),
        waiver_max_instances: Number(document.getElementById('rlInstances').value),
        exec_late_grace_minutes: Number(document.getElementById('rlLateGrace').value),
        exec_early_grace_minutes: Number(document.getElementById('rlEarlyGrace').value),
        extra_work_min_minutes: Number(document.getElementById('rlExtra').value),
        working_days_per_cycle: Number(document.getElementById('rlDays').value),
        payroll_max_hours_per_cycle: Number(document.getElementById('rlCap').value),
        saturday_relaxed_out: document.getElementById('rlSat').checked,
        night_shift_cross_midnight: document.getElementById('rlNight').checked,
        max_leave_offset_minutes: Math.max(0, Number(document.getElementById('rlLeaveOffset').value || 60)),
        max_leave_daily_minutes: (() => {
          const raw = String(document.getElementById('rlLeaveCap').value || '').trim();
          if (!raw || raw === '0' || raw === '0:00' || raw === '00:00') return 0;
          const m = raw.match(/^(\d{1,2}):(\d{1,2})$/);
          if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
          if (/^\d{1,2}$/.test(raw)) return parseInt(raw, 10) * 60;
          throw new Error('Use HH:MM format for Max Daily SL/PTO Fixed Cap (e.g. 08:00), or leave blank for Auto.');
        })()
      };
      await window.API.call('saveRules', { rules: nextRules });
      st.rules = Object.assign({}, st.rules, nextRules);
      window.Views.rules(container);
      f.toast('Global rules updated.');
    } catch (e) { f.toast(e.message, true); }
  });

  document.getElementById('initYearBtn')?.addEventListener('click', async () => {
    const yr = String(document.getElementById('newYearInput').value || '').trim();
    if (!/^\d{4}$/.test(yr)) return f.toast('Enter a valid 4-digit year (e.g. 2027).', true);
    try {
      if (st.isDemoMode) {
        if (!st.years.includes(yr)) st.years.push(yr);
        st.years.sort();
        const ys = document.getElementById('yearSelector');
        if (ys) ys.innerHTML = st.years.map(y => `<option value="${y}" ${y === st.year ? 'selected' : ''}>${y}</option>`).join('');
        return f.toast(`Demo mode: Year ${yr} added to dropdown.`);
      }
      const res = await window.API.call('initYear', { year: yr });
      if (!st.years.includes(yr)) st.years.push(yr);
      st.years.sort();
      const ys = document.getElementById('yearSelector');
      if (ys) ys.innerHTML = st.years.map(y => `<option value="${y}" ${y === st.year ? 'selected' : ''}>${y}</option>`).join('');
      await window.App.refreshBootstrap();
      f.toast(res && res.status === 'ALREADY_EXISTS'
        ? `Year ${yr} already exists — added to dropdown.`
        : `Year ${yr} database spreadsheet initialized and added to dropdown.`);
    } catch (e) { f.toast(e.message, true); }
  });
  document.getElementById('removeYearBtn')?.addEventListener('click', async () => {
    const sel = document.getElementById('removeYearSelect');
    const yr = String((sel && sel.value) || '').trim();
    if (!/^\d{4}$/.test(yr)) return f.toast('Select a valid year to remove.', true);
    if (!confirm(`Remove year ${yr} from the app?\n\nThe ${yr} Google Sheet stays safe in Drive (you can re-initialize ${yr} anytime).`)) return;
    try {
      const res = await window.API.call('removeYear', { year: yr, trashFile: false });
      st.years = (res && res.years) ? res.years : st.years.filter(y => y !== yr);
      if (st.year === yr) st.year = st.years[st.years.length - 1] || '2026';
      const ys = document.getElementById('yearSelector');
      if (ys) ys.innerHTML = st.years.map(y => `<option value="${y}" ${y === st.year ? 'selected' : ''}>${y}</option>`).join('');
      await window.App.refreshBootstrap();
      f.toast(`Year ${yr} removed from app registry.`);
    } catch (e) { f.toast(e.message, true); }
  });
  document.getElementById('syncEmpFoldersBtn')?.addEventListener('click', async () => {
    try {
      const res = await window.API.call('createAllEmployeeFolders', {});
      f.toast(`Synced ${res.count || 0} employee folders in Google Drive.`);
    } catch (e) { f.toast(e.message, true); }
  });
  document.getElementById('ruPendingDocsBtn')?.addEventListener('click', () => window.DocsHelper.openPendingModal('BOTH'));
  document.getElementById('openGlobalDocsBtn')?.addEventListener('click', () => {
    window.DocsHelper.openModal({ isGlobal: true, company: 'BOTH' });
  });
};
