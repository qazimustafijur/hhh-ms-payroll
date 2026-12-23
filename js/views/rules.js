/**
 * js/views/rules.js
 * Admin Rules & Yearly Database Setup panel.
 */
window.Views = window.Views || {};
window.Views.rules = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const isAdmin = window.Auth.hasRole('ADMIN');
  const r = st.rules || {};

  container.innerHTML = `
    <div class="card mb-sm">
      <h3 class="card-title">Global Payroll &amp; Attendance Rules</h3>
      <div class="form-grid">
        <div class="field"><label>Per-Cycle Exempt Waiver (minutes)</label><input id="rlExempt" type="number" class="input" value="${r.exempt_minutes_per_cycle ?? 30}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Max Waiver Instances / Cycle</label><input id="rlInstances" type="number" class="input" value="${r.waiver_max_instances ?? 2}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Extra Work Min Threshold (minutes)</label><input id="rlExtra" type="number" class="input" value="${r.extra_work_min_minutes ?? 30}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Working Days / Biweekly Cycle</label><input id="rlDays" type="number" class="input" value="${r.working_days_per_cycle ?? 12}" ${!isAdmin ? 'disabled' : ''} /></div>
        <div class="field"><label>Payroll Max Hours / Cycle</label><input id="rlCap" type="number" class="input" value="${r.payroll_max_hours_per_cycle ?? 80}" ${!isAdmin ? 'disabled' : ''} /></div>
      </div>
      <div class="row gap-md wrap mt-sm">
        <label class="tiny"><input type="checkbox" id="rlSat" ${r.saturday_relaxed_out ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} /> Relax Saturday Out-Time (Day Shift)</label>
        <label class="tiny"><input type="checkbox" id="rlNight" ${r.night_shift_cross_midnight !== false ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} /> Cross-Midnight Night Shift Handling (+24h)</label>
      </div>
      ${isAdmin ? `<button id="saveRulesBtn" class="btn btn-primary btn-sm mt-sm">Save Rules</button>` : `<p class="tiny muted mt-sm">Admin role required to edit global rules.</p>`}
    </div>

    ${isAdmin ? `
      <div class="card">
        <h3 class="card-title">Yearly Database Management (Private Admin-Only Google Sheet)</h3>
        <div class="row gap-sm wrap">
          <input id="newYearInput" type="number" class="input input-sm" value="${Number(st.year) + 1}" style="width:110px;" />
          <button id="initYearBtn" class="btn btn-sky btn-sm">Initialize New Year Sheet</button>
        </div>
        <p class="tiny muted mt-xs">Creates a private <code>HHH_MS_Payroll_DB_YYYY</code> spreadsheet inside your Drive <code>Payroll_Archive</code> folder.</p>
      </div>
    ` : ''}
  `;

  document.getElementById('saveRulesBtn')?.addEventListener('click', async () => {
    try {
      await window.API.call('saveRules', {
        rules: {
          exempt_minutes_per_cycle: Number(document.getElementById('rlExempt').value),
          waiver_max_instances: Number(document.getElementById('rlInstances').value),
          extra_work_min_minutes: Number(document.getElementById('rlExtra').value),
          working_days_per_cycle: Number(document.getElementById('rlDays').value),
          payroll_max_hours_per_cycle: Number(document.getElementById('rlCap').value),
          saturday_relaxed_out: document.getElementById('rlSat').checked,
          night_shift_cross_midnight: document.getElementById('rlNight').checked
        }
      });
      await window.App.refreshBootstrap();
      f.toast('Global rules updated.');
    } catch (e) { f.toast(e.message, true); }
  });

  document.getElementById('initYearBtn')?.addEventListener('click', async () => {
    const yr = document.getElementById('newYearInput').value;
    try {
      if (st.isDemoMode) {
        if (!st.years.includes(String(yr))) st.years.push(String(yr));
        return f.toast(`Demo mode: Year ${yr} added.`);
      }
      await window.API.call('initYear', { year: yr });
      f.toast(`Year ${yr} database spreadsheet initialized.`);
    } catch (e) { f.toast(e.message, true); }
  });
};
