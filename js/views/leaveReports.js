/**
 * js/views/leaveReports.js
 * Leave Reports matching Leave Record 2026 (HHH & MS):
 * - First Page: Summary table (SL, Employee, Company, Category, PTO Ent/Cons/Bal, SL Ent/Cons/Bal, LWP Cons, Remarks)
 * - Individual Leave Reports: separate PDF per employee with PTO/SL/LWP balance matrix + transaction history
 * - Dynamic Add/Subtract Filters: employees, categories, leave types (PTO/SL/LWP), approval status, date range
 */
window.Views = window.Views || {};
window.Views.leaveReports = function (container) {
  const st = window.AppState;
  const f = window.Fmt;
  const scope = st.companyFilter;

  const emps = st.employees.filter(e => scope === 'ALL' || e.company === scope);
  const rawLedger = (st.leaveLedger || []).filter(r => scope === 'ALL' || r.Company === scope).map(r => {
    const hasDoc = window.DocsHelper
      ? window.DocsHelper.matching({ empId: r.EmpID, cycleId: r.CycleID, date: r.Date }).length > 0
      : false;
    const hasRemark = String(r.Remarks || '').trim().length > 0;
    const stVal = hasDoc ? 'Application' : (hasRemark ? 'Verbal' : (r.ApprovalStatus || 'No Application'));
    return Object.assign({}, r, { ApprovalStatus: hasDoc ? 'Application' : (hasRemark ? 'Verbal' : (stVal === 'Application' ? 'No Application' : stVal)) });
  });
  const tcLeaveRows = [];
  if (st.activeCycle && Array.isArray(st.activeCycle.timecards)) {
    const cyc = st.activeCycle;
    const seen = new Set(rawLedger.map(r => `${r.EmpID}|${r.Date}|${String(r.LeaveType || '').toUpperCase()}`));
    cyc.timecards.forEach(t => {
      if (scope !== 'ALL' && String(t.company || cyc.company) !== scope) return;
      const emp = st.employees.find(e => String(e.empId) === String(t.empId));
      const cat = emp && /executive|management/i.test(String(emp.designation || '')) ? 'Exempt' : 'Non-exempt';
      const addEntry = (type, hrs, note) => {
        if (hrs <= 0) return;
        const key = `${t.empId}|${t.date}|${type}`;
        if (seen.has(key)) return;
        seen.add(key);
        const hasDoc = window.DocsHelper
          ? window.DocsHelper.matching({ empId: t.empId, cycleId: cyc.cycleId, date: t.date }).length > 0
          : false;
        const cleanRemarks = String(note || t.remarks || '').trim();
        const derivedStatus = hasDoc ? 'Application' : (cleanRemarks ? 'Verbal' : 'No Application');
        tcLeaveRows.push({
          LeaveID: `TC-${t.empId}-${t.date}-${type}`,
          CycleID: cyc.cycleId,
          PayPeriod: cyc.cycleId,
          Date: t.date,
          EmpID: String(t.empId),
          EmployeeName: t.fullName || (emp ? emp.fullName : ''),
          Company: t.company || cyc.company,
          Category: cat,
          LeaveType: type,
          Hours: Math.round(hrs * 100) / 100,
          ApprovalStatus: derivedStatus,
          Remarks: cleanRemarks
        });
      };
      const ptoH = Number(t.ptoMin || 0) / 60;
      const slH = Number(t.slMin || 0) / 60;
      const lwpH = Number(t.lwpMin || 0) / 60;
      addEntry('PTO', ptoH > 0 ? ptoH : (t.status === 'PTO' ? 8 : 0), t.remarks);
      addEntry('SL', slH > 0 ? slH : (t.status === 'SL' ? 8 : 0), t.remarks);
      addEntry('LWP', lwpH > 0 ? lwpH : (t.status === 'LWP' ? 8 : 0), t.remarks);
    });
  }
  const allLedger = rawLedger.concat(tcLeaveRows);

  const fmtHrs = (h) => `${Number(h || 0).toFixed(2)}h`;
  const getCategory = (e) => {
    const rec = allLedger.find(r => String(r.EmpID) === String(e.empId));
    if (rec?.Category) return String(rec.Category);
    return /executive|management/i.test(String(e.designation || '')) ? 'Exempt' : 'Non-exempt';
  };
  const defaultEntitlement = (cat) => {
    if (cat === 'Exempt') return { pto: 48, sl: 40 };          // 6 days PTO / 5 days SL (8h/day default)
    if (cat === 'Exempt - Probation') return { pto: 24, sl: 40 };
    return { pto: 0, sl: 0 };
  };

  const categories = [...new Set(['Exempt', 'Exempt - Probation', 'Non-exempt', ...emps.map(getCategory)])];
  const leaveTypes = ['PTO', 'SL', 'LWP'];
  const statuses = [...new Set(['Application', 'Verbal', 'No Application', ...allLedger.map(r => String(r.ApprovalStatus || 'No Application'))])];

  if (!window._lvFilter || window._lvFilterYear !== String(st.year)) {
    window._lvFilter = {
      empIds: new Set(emps.map(e => String(e.empId))),
      categories: new Set(categories),
      types: new Set(leaveTypes),
      statuses: new Set(statuses),
      from: `${st.year}-01-01`,
      to: `${st.year}-12-31`,
      viewMode: (window._lvFilter && window._lvFilter.viewMode) || 'both' // summary | individual | both
    };
    window._lvFilterYear = String(st.year);
  }
  const flt = window._lvFilter;

  // Include new employees automatically if filter hasn't been touched
  const selectedEmps = emps.filter(e => flt.empIds.has(String(e.empId)) && flt.categories.has(getCategory(e)));

  const filteredLedger = (empId = null) => allLedger.filter(r => {
    if (empId && String(r.EmpID) !== String(empId)) return false;
    if (!empId && !flt.empIds.has(String(r.EmpID))) return false;
    if (r.Category && !flt.categories.has(String(r.Category))) return false;
    if (!flt.types.has(String(r.LeaveType || '').toUpperCase())) return false;
    if (!flt.statuses.has(String(r.ApprovalStatus || 'Application'))) return false;
    const normD = window.DocsHelper ? window.DocsHelper.normDate(r.Date) : String(r.Date || '').slice(0, 10);
    if (flt.from && normD && normD < flt.from) return false;
    if (flt.to && normD && normD > flt.to) return false;
    return true;
  });

  const buildSummaryRows = () => selectedEmps.map((e, i) => {
    const cat = getCategory(e);
    const ent = defaultEntitlement(cat);
    const rows = filteredLedger(e.empId);
    const ptoCons = rows.filter(r => r.LeaveType === 'PTO').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const slCons = rows.filter(r => r.LeaveType === 'SL').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const lwpCons = rows.filter(r => r.LeaveType === 'LWP').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const remarks = rows.map(r => r.Remarks).filter(Boolean).slice(-2).join('; ');
    return {
      sl: `${e.company === 'MS' ? 'M' : 'H'}.${i + 1}`,
      emp: e,
      cat,
      ptoEnt: ent.pto, ptoCons, ptoBal: Math.max(0, ent.pto - ptoCons),
      slEnt: ent.sl, slCons, slBal: Math.max(0, ent.sl - slCons),
      lwpCons,
      remarks,
      rows
    };
  });

  const S = window.TableSort;
  const rawSummaryRows = buildSummaryRows();
  const summaryRows = S ? S.apply(rawSummaryRows, 'leaveSummary', {
    sl: r => r.sl || '',
    emp: r => r.emp.fullName || '',
    company: r => r.emp.company || '',
    cat: r => r.cat || '',
    ptoEnt: r => r.ptoEnt,
    ptoCons: r => r.ptoCons,
    ptoBal: r => r.ptoBal,
    slEnt: r => r.slEnt,
    slCons: r => r.slCons,
    slBal: r => r.slBal,
    lwpCons: r => r.lwpCons,
    remarks: r => r.remarks || ''
  }) : rawSummaryRows;
  const thR2 = (label, key, cls = '') => S ? S.th(label, 'leaveSummary', key, cls).replace('<th ', '<th rowspan="2" ') : `<th rowspan="2" class="${cls}">${label}</th>`;

  const summaryHtml = `
    <h1>Leave Record Summary (${f.esc(st.year)}) — ${scope === 'ALL' ? 'HHH & MS' : f.esc(scope)}</h1>
    <div class="meta">Period: ${f.esc(f.dateWithDay(flt.from))} to ${f.esc(f.dateWithDay(flt.to))} · Types: ${[...flt.types].join(', ') || 'None'} · Status: ${[...flt.statuses].join(', ') || 'None'}</div>
    <table>
      <thead>
        <tr>
          ${thR2('SL', 'sl')}${thR2('Employee Name', 'emp')}${thR2('Company', 'company')}${thR2('Category', 'cat')}
          ${flt.types.has('PTO') ? '<th colspan="3" style="text-align:center;">Paid Time Off (PTO)/hr</th>' : ''}
          ${flt.types.has('SL') ? '<th colspan="3" style="text-align:center;">Sick Leave (SL)/hr</th>' : ''}
          ${flt.types.has('LWP') ? thR2('LWP Consumed/hr', 'lwpCons', 'num') : ''}
          ${thR2('Remarks', 'remarks')}
        </tr>
        <tr>
          ${flt.types.has('PTO') ? `${S ? S.th('Ent.', 'leaveSummary', 'ptoEnt', 'num') : '<th class="num">Ent.</th>'}${S ? S.th('Cons.', 'leaveSummary', 'ptoCons', 'num') : '<th class="num">Cons.</th>'}${S ? S.th('Bal.', 'leaveSummary', 'ptoBal', 'num') : '<th class="num">Bal.</th>'}` : ''}
          ${flt.types.has('SL') ? `${S ? S.th('Ent.', 'leaveSummary', 'slEnt', 'num') : '<th class="num">Ent.</th>'}${S ? S.th('Cons.', 'leaveSummary', 'slCons', 'num') : '<th class="num">Cons.</th>'}${S ? S.th('Bal.', 'leaveSummary', 'slBal', 'num') : '<th class="num">Bal.</th>'}` : ''}
        </tr>
      </thead>
      <tbody>
        ${summaryRows.length ? summaryRows.map(s => `
          <tr>
            <td>${f.esc(s.sl)}</td>
            <td><span class="emp-name">${f.esc(s.emp.fullName)}</span></td>
            <td>${f.esc(s.emp.company)}</td>
            <td>${f.esc(s.cat)}</td>
            ${flt.types.has('PTO') ? `<td class="num">${fmtHrs(s.ptoEnt)}</td><td class="num">${fmtHrs(s.ptoCons)}</td><td class="num"><strong>${fmtHrs(s.ptoBal)}</strong></td>` : ''}
            ${flt.types.has('SL') ? `<td class="num">${fmtHrs(s.slEnt)}</td><td class="num">${fmtHrs(s.slCons)}</td><td class="num"><strong>${fmtHrs(s.slBal)}</strong></td>` : ''}
            ${flt.types.has('LWP') ? `<td class="num">${fmtHrs(s.lwpCons)}</td>` : ''}
            <td class="tiny">${f.esc(s.remarks)}</td>
          </tr>`).join('') : `<tr><td colspan="12" class="muted">No employees match the selected filters.</td></tr>`}
      </tbody>
    </table>
  `;

  const individualHtml = summaryRows.map(s => `
    <div style="page-break-before:always;margin-top:24px;padding-top:14px;border-top:2px dashed #cbd5e1;">
      <h1>Individual Leave Record (${f.esc(st.year)}) — ${f.esc(s.emp.fullName)}</h1>
      <div class="meta"><strong>Company:</strong> ${f.esc(s.emp.company)} · <strong>Category:</strong> ${f.esc(s.cat)} · <strong>Period:</strong> ${f.esc(flt.from)} to ${f.esc(flt.to)}</div>
      <table style="max-width:460px;margin-bottom:10px;">
        <thead><tr><th>Leave Category</th>${flt.types.has('PTO') ? '<th class="num">PTO</th>' : ''}${flt.types.has('SL') ? '<th class="num">SL</th>' : ''}${flt.types.has('LWP') ? '<th class="num">LWP</th>' : ''}</tr></thead>
        <tbody>
          <tr><td>Total Time off (Exempted)/hr</td>${flt.types.has('PTO') ? `<td class="num">${fmtHrs(s.ptoEnt)}</td>` : ''}${flt.types.has('SL') ? `<td class="num">${fmtHrs(s.slEnt)}</td>` : ''}${flt.types.has('LWP') ? `<td class="num">0.00h</td>` : ''}</tr>
          <tr><td>Total Consumed/hr</td>${flt.types.has('PTO') ? `<td class="num">${fmtHrs(s.ptoCons)}</td>` : ''}${flt.types.has('SL') ? `<td class="num">${fmtHrs(s.slCons)}</td>` : ''}${flt.types.has('LWP') ? `<td class="num">${fmtHrs(s.lwpCons)}</td>` : ''}</tr>
          <tr><td><strong>Total Balance/hr</strong></td>${flt.types.has('PTO') ? `<td class="num"><strong>${fmtHrs(s.ptoBal)}</strong></td>` : ''}${flt.types.has('SL') ? `<td class="num"><strong>${fmtHrs(s.slBal)}</strong></td>` : ''}${flt.types.has('LWP') ? `<td class="num"><strong>No Limit</strong></td>` : ''}</tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Pay Period</th><th>Date</th><th>Type</th><th class="num">Hours</th><th>Approval Status</th><th>Remarks</th><th>Doc</th></tr></thead>
        <tbody>
          ${s.rows.length ? s.rows.map(r => `<tr><td>${f.esc(r.PayPeriod || r.CycleID || '')}</td><td>${f.esc(f.dateWithDay(r.Date))}</td><td>${f.esc(r.LeaveType)}</td><td class="num">${fmtHrs(r.Hours)}</td><td>${f.esc(r.ApprovalStatus || '')}</td><td>${f.esc(r.Remarks || '')}</td><td class="tiny">${window.DocsHelper.linksHtml({ empId: s.emp.empId, date: r.Date })}</td></tr>`).join('') : `<tr><td colspan="6" class="muted">No leave transactions match the current filter.</td></tr>`}
        </tbody>
      </table>
    </div>
  `).join('');

  const previewHtml = (flt.viewMode === 'summary' ? summaryHtml : flt.viewMode === 'individual' ? individualHtml : summaryHtml + individualHtml);

  container.innerHTML = `
    <div class="card mb-sm">
      <div class="row between wrap gap-sm mb-sm">
        <div class="row gap-sm wrap">
          <select id="lvViewMode" class="input input-sm">
            <option value="both" ${flt.viewMode === 'both' ? 'selected' : ''}>Page 1 Summary + Individual Reports</option>
            <option value="summary" ${flt.viewMode === 'summary' ? 'selected' : ''}>Summary Only</option>
            <option value="individual" ${flt.viewMode === 'individual' ? 'selected' : ''}>Individual Reports Only</option>
          </select>
          <label class="row gap-xs tiny muted">From <input type="date" id="lvFrom" class="input input-sm" value="${f.esc(flt.from)}" /></label>
          <label class="row gap-xs tiny muted">To <input type="date" id="lvTo" class="input input-sm" value="${f.esc(flt.to)}" /></label>
        </div>
        <div class="row gap-xs wrap">
          <button id="lvDlSummaryPdf" class="btn btn-soft btn-sm">Download Summary PDF</button>
          <button id="lvDlIndPdfs" class="btn btn-sky btn-sm">Download Individual PDFs (${summaryRows.length})</button>
          <button id="lvPrintBtn" class="btn btn-primary btn-sm">Print Preview</button>
        </div>
      </div>

      <div class="row gap-sm wrap mb-sm" style="padding:8px 10px;background:#f0fdf4;border-radius:8px;border:1px solid #bbf7d0;">
        <span class="tiny"><strong>Leave Types:</strong></span>
        <button type="button" id="lvTypeAll" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10px;">All</button>
        ${leaveTypes.map(t => `<label class="row gap-xs tiny"><input type="checkbox" data-lv-type="${t}" ${flt.types.has(t) ? 'checked' : ''} /> ${t}</label>`).join('')}
        <span class="tiny" style="margin-left:10px;"><strong>Categories:</strong></span>
        <button type="button" id="lvCatAll" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10px;">All</button>
        ${categories.map(c => `<label class="row gap-xs tiny"><input type="checkbox" data-lv-cat="${f.esc(c)}" ${flt.categories.has(c) ? 'checked' : ''} /> ${f.esc(c)}</label>`).join('')}
        <span class="tiny" style="margin-left:10px;"><strong>Status:</strong></span>
        <button type="button" id="lvStAll" class="btn btn-soft btn-sm" style="padding:1px 6px;font-size:10px;">All</button>
        ${statuses.map(s => `<label class="row gap-xs tiny"><input type="checkbox" data-lv-st="${f.esc(s)}" ${flt.statuses.has(s) ? 'checked' : ''} /> ${f.esc(s)}</label>`).join('')}
      </div>

      <div class="row gap-xs wrap" style="padding:8px 10px;background:#f8fafc;border-radius:8px;border:1px solid #e2e8f0;">
        <span class="tiny"><strong>Add / Subtract Employees:</strong></span>
        <button id="lvEmpAll" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">All</button>
        <button id="lvEmpNone" class="btn btn-soft btn-sm" style="padding:2px 8px;font-size:11px;">None</button>
        ${emps.map(e => `
          <label class="row gap-xs tiny" style="background:#fff;padding:2px 7px;border-radius:5px;border:1px solid #cbd5e1;cursor:pointer;">
            <input type="checkbox" data-lv-emp="${f.esc(e.empId)}" ${flt.empIds.has(String(e.empId)) ? 'checked' : ''} /> ${f.esc(e.fullName)} (${f.esc(e.company)})
          </label>`).join('')}
      </div>
    </div>

    <div class="card table-wrap">${previewHtml}</div>
  `;

  document.getElementById('lvViewMode').addEventListener('change', e => { flt.viewMode = e.target.value; window.Views.leaveReports(container); });
  document.getElementById('lvFrom').addEventListener('change', e => { flt.from = e.target.value; window.Views.leaveReports(container); });
  document.getElementById('lvTo').addEventListener('change', e => { flt.to = e.target.value; window.Views.leaveReports(container); });

  document.querySelectorAll('[data-lv-type]').forEach(el => el.addEventListener('change', () => {
    el.checked ? flt.types.add(el.dataset.lvType) : flt.types.delete(el.dataset.lvType);
    window.Views.leaveReports(container);
  }));
  document.querySelectorAll('[data-lv-cat]').forEach(el => el.addEventListener('change', () => {
    el.checked ? flt.categories.add(el.dataset.lvCat) : flt.categories.delete(el.dataset.lvCat);
    window.Views.leaveReports(container);
  }));
  document.querySelectorAll('[data-lv-st]').forEach(el => el.addEventListener('change', () => {
    el.checked ? flt.statuses.add(el.dataset.lvSt) : flt.statuses.delete(el.dataset.lvSt);
    window.Views.leaveReports(container);
  }));
  document.querySelectorAll('[data-lv-emp]').forEach(el => el.addEventListener('change', () => {
    el.checked ? flt.empIds.add(el.dataset.lvEmp) : flt.empIds.delete(el.dataset.lvEmp);
    window.Views.leaveReports(container);
  }));
  document.getElementById('lvTypeAll')?.addEventListener('click', () => { flt.types = new Set(leaveTypes); window.Views.leaveReports(container); });
  document.getElementById('lvCatAll')?.addEventListener('click', () => { flt.categories = new Set(categories); window.Views.leaveReports(container); });
  document.getElementById('lvStAll')?.addEventListener('click', () => { flt.statuses = new Set(statuses); window.Views.leaveReports(container); });
  document.getElementById('lvEmpAll').addEventListener('click', () => {
    flt.empIds = new Set(emps.map(e => String(e.empId)));
    window.Views.leaveReports(container);
  });
  document.getElementById('lvEmpNone').addEventListener('click', () => {
    flt.empIds = new Set();
    window.Views.leaveReports(container);
  });

  document.getElementById('lvDlSummaryPdf').addEventListener('click', () => {
    const head = ['SL', 'Employee Name', 'Company', 'Category'];
    if (flt.types.has('PTO')) head.push('PTO Ent.', 'PTO Cons.', 'PTO Bal.');
    if (flt.types.has('SL')) head.push('SL Ent.', 'SL Cons.', 'SL Bal.');
    if (flt.types.has('LWP')) head.push('LWP Cons.');
    head.push('Remarks');
    const body = summaryRows.map(s => {
      const r = [s.sl, s.emp.fullName, s.emp.company, s.cat];
      if (flt.types.has('PTO')) r.push(fmtHrs(s.ptoEnt), fmtHrs(s.ptoCons), fmtHrs(s.ptoBal));
      if (flt.types.has('SL')) r.push(fmtHrs(s.slEnt), fmtHrs(s.slCons), fmtHrs(s.slBal));
      if (flt.types.has('LWP')) r.push(fmtHrs(s.lwpCons));
      r.push(s.remarks);
      return r;
    });
    window.PdfExport.downloadEmployeePDF({
      filename: `Leave_Summary_${st.year}_${scope}.pdf`,
      title: `Leave Record Summary (${st.year})`,
      subtitle: `Period: ${f.dateWithDay(flt.from)} to ${f.dateWithDay(flt.to)} | Types: ${[...flt.types].join(', ')} | Status: ${[...flt.statuses].join(', ')}`,
      tables: [{ head, body }],
      landscape: true
    });
  });

  document.getElementById('lvDlIndPdfs').addEventListener('click', () => {
    if (!summaryRows.length) return f.toast('No employees selected.', true);
    summaryRows.forEach((s, i) => {
      const balHead = ['Leave Category'];
      const rowEnt = ['Total Time off (Exempted)/hr'];
      const rowCons = ['Total Consumed/hr'];
      const rowBal = ['Total Balance/hr'];
      if (flt.types.has('PTO')) { balHead.push('PTO'); rowEnt.push(fmtHrs(s.ptoEnt)); rowCons.push(fmtHrs(s.ptoCons)); rowBal.push(fmtHrs(s.ptoBal)); }
      if (flt.types.has('SL')) { balHead.push('SL'); rowEnt.push(fmtHrs(s.slEnt)); rowCons.push(fmtHrs(s.slCons)); rowBal.push(fmtHrs(s.slBal)); }
      if (flt.types.has('LWP')) { balHead.push('LWP'); rowEnt.push('0.00h'); rowCons.push(fmtHrs(s.lwpCons)); rowBal.push('No Limit'); }

      const txBody = s.rows.map(r => [r.PayPeriod || r.CycleID || '', f.dateWithDay(r.Date), r.LeaveType, fmtHrs(r.Hours), r.ApprovalStatus || '', r.Remarks || '']);
      setTimeout(() => {
        window.PdfExport.downloadEmployeePDF({
          filename: `${window.PdfExport.safeName(s.emp.fullName)}_Leave_Report_${st.year}.pdf`,
          title: `Individual Leave Record (${st.year}) — ${s.emp.fullName}`,
          subtitle: `Company: ${s.emp.company} | Category: ${s.cat} | Period: ${f.dateWithDay(flt.from)} to ${f.dateWithDay(flt.to)}`,
          tables: [
            { heading: 'Leave Balance Summary', head: balHead, body: [rowEnt, rowCons, rowBal] },
            { heading: 'Leave Transactions', head: ['Pay Period', 'Date', 'Type', 'Hours', 'Approval Status', 'Remarks'], body: txBody.length ? txBody : [['-', '-', '-', '-', '-', 'No matching leave records']] }
          ],
          landscape: false
        });
      }, i * 240);
    });
    f.toast(`Downloading ${summaryRows.length} separate leave PDF${summaryRows.length > 1 ? 's' : ''}...`);
  });

  document.getElementById('lvPrintBtn').addEventListener('click', () => {
    window.PdfExport.openPrintDocument(`Leave Record ${st.year}`, previewHtml, true);
  });

  if (window.TableSort) window.TableSort.bind(container, 'leaveSummary', () => window.Views.leaveReports(container));
  if (window.AutoTableSort) window.AutoTableSort.enhanceAll(container);
};
