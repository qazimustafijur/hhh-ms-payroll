/**
 * js/state.js
 * Shared reactive state container, formatting helpers (incl. rounded HH:MM time),
 * and reusable clickable column-sorting utility.
 */
window.AppState = {
  user: null,
  idToken: null,
  year: window.APP_CONFIG.DEFAULT_YEAR,
  years: [window.APP_CONFIG.DEFAULT_YEAR],
  companyFilter: 'ALL',
  activeView: 'dashboard',
  rules: {},
  employees: [],
  cycles: [],
  activeCycle: null,
  pendingImportPreview: null,
  pendingChanges: [],
  loans: [],
  leaveLedger: [],
  documents: [],
  users: [],
  auditLog: [],
  reportShowCalc: true,
  isDemoMode: !window.APP_CONFIG.API_URL
};

window.Fmt = {
  money(val) {
    const n = Number(val || 0);
    return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },
  minToHHMM(min, signed = false) {
    const m = Math.round(Number(min || 0));
    const sign = signed ? (m < 0 ? '-' : (m > 0 ? '+' : '')) : (m < 0 ? '-' : '');
    const abs = Math.abs(m);
    const h = Math.floor(abs / 60);
    const r = abs % 60;
    return `${sign}${String(h).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  },
  roundTimeHHMM(str) {
    if (!str) return '';
    const s = String(str).trim().toUpperCase();
    const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/);
    let h, m, sec = 0;
    if (ampm) {
      h = parseInt(ampm[1], 10);
      m = parseInt(ampm[2], 10);
      sec = ampm[3] ? parseInt(ampm[3], 10) : 0;
      if (ampm[4] === 'PM' && h < 12) h += 12;
      if (ampm[4] === 'AM' && h === 12) h = 0;
    } else {
      const hm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
      if (!hm) return String(str).trim();
      h = parseInt(hm[1], 10);
      m = parseInt(hm[2], 10);
      sec = hm[3] ? parseInt(hm[3], 10) : 0;
    }
    let total = h * 60 + m + (sec >= 30 ? 1 : 0);
    total = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  },
  dateWithDay(iso) {
    if (!iso) return '';
    const m = String(iso).match(/(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(iso);
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
    return `${m[2]}-${m[3]}-${m[1]} (${day})`;
  },
  esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  },
  toast(msg, isError = false) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast' + (isError ? ' error' : '');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }
};

window.TableSort = {
  state: {},
  toggle(tableKey, colKey) {
    const cur = this.state[tableKey];
    if (cur && cur.col === colKey) {
      this.state[tableKey] = { col: colKey, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
    } else {
      this.state[tableKey] = { col: colKey, dir: 'asc' };
    }
  },
  apply(rows, tableKey, getters) {
    const cur = this.state[tableKey];
    if (!cur || !getters || !getters[cur.col]) return rows;
    const get = getters[cur.col];
    const dir = cur.dir === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  },
  th(label, tableKey, colKey, cls = '') {
    const cur = this.state[tableKey];
    const active = cur && cur.col === colKey;
    const ind = active ? (cur.dir === 'asc' ? '&#9650;' : '&#9660;') : '&#8645;';
    return `<th class="sortable ${active ? 'sort-active' : ''} ${cls}" data-sort-tbl="${tableKey}" data-sort-col="${colKey}">${label}<span class="sort-ind">${ind}</span></th>`;
  },
  bind(container, tableKey, rerender) {
    container.querySelectorAll(`th[data-sort-tbl="${tableKey}"]`).forEach(th => {
      th.addEventListener('click', () => {
        this.toggle(tableKey, th.dataset.sortCol);
        rerender();
      });
    });
  }
};

window.CycleUndo = {
  stacks: {},
  max: 25,
  push(cyc) {
    if (!cyc || !cyc.cycleId) return;
    const k = cyc.cycleId;
    this.stacks[k] = this.stacks[k] || [];
    const snap = {
      timecards: JSON.parse(JSON.stringify(cyc.timecards || [])),
      payrollOverrides: JSON.parse(JSON.stringify(cyc.payrollOverrides || {}))
    };
    this.stacks[k].push(snap);
    if (this.stacks[k].length > this.max) this.stacks[k].shift();
  },
  pop(cyc) {
    if (!cyc || !cyc.cycleId) return false;
    const stack = this.stacks[cyc.cycleId];
    if (!stack || !stack.length) return false;
    const snap = stack.pop();
    cyc.timecards = snap.timecards;
    cyc.payrollOverrides = snap.payrollOverrides;
    return true;
  },
  count(cyc) {
    if (!cyc || !cyc.cycleId) return 0;
    return (this.stacks[cyc.cycleId] || []).length;
  }
};

window.DocsHelper = {
  normDate(v) {
    if (!v) return '';
    if (v instanceof Date && !isNaN(v.getTime())) {
      return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
    }
    const s = String(v).trim();
    if (!s) return '';
    const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    // Timezone-safe parse for JS Date.toString() like "Wed Dec 23 2026 00:00:00 GMT+0600 (...)"
    const jsStr = s.match(/^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})/);
    if (jsStr) {
      const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
      const mm = months[jsStr[1].toLowerCase()];
      if (mm) return `${jsStr[3]}-${mm}-${String(parseInt(jsStr[2], 10)).padStart(2, '0')}`;
    }
    const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (us) return `${us[3]}-${String(us[1]).padStart(2, '0')}-${String(us[2]).padStart(2, '0')}`;
    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
    }
    return s;
  },
  matching({ empId, cycleId, date } = {}) {
    const docs = (window.AppState.documents || []).filter(d => d.status !== 'DELETED');
    const targetDate = date ? this.normDate(date) : '';
    return docs.filter(d => {
      if (empId && String(d.empId).trim() !== String(empId).trim()) return false;
      if (targetDate) {
        const docDate = this.normDate(d.date);
        if (!docDate || docDate !== targetDate) return false;
        // If cycleId is provided, accept matching cycleId OR docs uploaded with blank cycleId for that same empId+date
        if (cycleId && d.cycleId && String(d.cycleId).trim() !== String(cycleId).trim()) return false;
        return true;
      }
      if (cycleId && String(d.cycleId).trim() !== String(cycleId).trim()) return false;
      return true;
    });
  },
  pendingDocs() {
    return (window.AppState.documents || []).filter(d =>
      d.status !== 'DELETED' && (String(d.empId) === 'PENDING' || String(d.cycleId) === 'PENDING')
    );
  },
  openPendingModal(defaultCompany = '') {
    const st = window.AppState;
    const f = window.Fmt;
    const isAdmin = window.Auth.hasRole('ADMIN');
    const canUpload = window.Auth.hasRole('MAKER');
    const list = this.pendingDocs();
    const emps = (st.employees || []).filter(e => e.status !== 'Left').sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')));
    const cycles = [...(st.cycles || [])].sort((a, b) => String(b.StartDate || b.CycleID || '').localeCompare(String(a.StartDate || a.CycleID || '')));
    const coDefault = defaultCompany || (st.activeCycle && st.activeCycle.company) || 'HHH';

    const rowsHtml = list.length ? list.map(d => `
      <tr>
        <td>
          <a href="${f.esc(d.driveUrl)}" target="_blank" rel="noopener" style="color:var(--sky);font-weight:700;">${f.esc(d.fileName)}</a>
          ${d.remarks ? `<div class="tiny muted">${f.esc(d.remarks)}</div>` : ''}
        </td>
        <td><span class="pill pill-sky">${f.esc(d.company || 'BOTH')}</span></td>
        <td>${f.esc(d.category || 'Other')}</td>
        <td class="tiny">${f.esc(d.date ? f.dateWithDay(this.normDate(d.date)) : '—')}</td>
        <td class="row gap-xs">
          ${canUpload ? `<button class="btn btn-primary btn-sm" data-pd-assign="${f.esc(d.docId)}">Assign</button>` : ''}
          ${isAdmin ? `<button class="btn btn-danger btn-sm" data-pd-del="${f.esc(d.docId)}">Delete</button>` : ''}
        </td>
      </tr>
    `).join('') : `<tr><td colspan="5" class="muted">No pending documents waiting to be assigned.</td></tr>`;

    const body = `
      <div class="tiny muted mb-sm">Hold next week's applications, previous-week arrears, or unassigned documents here. Click <strong>Assign</strong> anytime to attach a file to a specific Employee, Cycle, and Date.</div>
      <div class="table-wrap mb-sm">
        <table>
          <thead><tr><th>File / Note</th><th>Company</th><th>Category</th><th>Target Date</th><th>Action</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div id="pdAssignBox" style="display:none;margin-bottom:12px;padding:12px;background:var(--sky-soft);border:1px solid var(--sky-border);border-radius:8px;">
        <div class="tiny" style="font-weight:700;color:var(--sky);margin-bottom:8px;">Assign Pending Document</div>
        <input type="hidden" id="pdAssignDocId" />
        <div class="form-grid">
          <div class="field"><label>Employee</label>
            <select id="pdAssignEmp" class="input input-sm">
              <option value="">— Select Employee —</option>
              ${emps.map(e => `<option value="${f.esc(e.empId)}">${f.esc(e.fullName)} (${f.esc(e.company)})</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Payroll Cycle</label>
            <select id="pdAssignCycle" class="input input-sm">
              <option value="">— Select Cycle (optional) —</option>
              ${cycles.map(c => `<option value="${f.esc(c.CycleID)}">${f.esc(c.CycleID)} (${f.esc(c.Company)})</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Date (for Timesheet link)</label>
            <input type="date" id="pdAssignDate" class="input input-sm" />
          </div>
          <div class="field"><label>Note / Remarks</label>
            <input type="text" id="pdAssignRemarks" class="input input-sm" placeholder="Optional note" />
          </div>
        </div>
        <div class="row gap-xs mt-sm">
          <button id="pdConfirmAssignBtn" class="btn btn-primary btn-sm">Confirm Assign</button>
          <button id="pdCancelAssignBtn" class="btn btn-soft btn-sm">Cancel</button>
        </div>
      </div>
      ${canUpload ? `
        <div style="padding:12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;">
          <div class="tiny" style="font-weight:700;color:var(--green);margin-bottom:6px;">Upload New Pending Document</div>
          <div class="form-grid">
            <div class="field"><label>File (PDF, Image, Excel, max 10 MB)</label><input type="file" id="pdFileInput" class="input input-sm" /></div>
            <div class="field"><label>Company</label>
              <select id="pdCompany" class="input input-sm">
                <option value="HHH" ${coDefault === 'HHH' ? 'selected' : ''}>HHH Distribution LLC</option>
                <option value="MS" ${coDefault === 'MS' ? 'selected' : ''}>MS Produce Corp</option>
                <option value="BOTH" ${coDefault === 'BOTH' ? 'selected' : ''}>Both Companies</option>
              </select>
            </div>
            <div class="field"><label>Category</label>
              <select id="pdCat" class="input input-sm">
                ${['Leave App', 'Next Week App', 'Prior Week Arrear', 'Medical Note', 'Loan Agreement', 'Other'].map(c => `<option value="${c}">${c}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Expected Date (optional)</label><input type="date" id="pdDate" class="input input-sm" /></div>
            <div class="field"><label>Remarks / Note</label><input type="text" id="pdRemarks" class="input input-sm" placeholder="e.g. For next week's sick leave" /></div>
          </div>
          <button id="pdUploadBtn" class="btn btn-primary btn-sm mt-sm">Upload to Pending Tray</button>
        </div>
      ` : ''}
    `;

    window.App.openModal(`Pending Documents Tray (${list.length})`, body, [
      { label: 'Close', cls: 'btn-soft', onClick: () => window.App.closeModal() }
    ]);

    document.querySelectorAll('[data-pd-assign]').forEach(btn => {
      btn.addEventListener('click', () => {
        const doc = list.find(x => x.docId === btn.dataset.pdAssign);
        if (!doc) return;
        document.getElementById('pdAssignDocId').value = doc.docId;
        document.getElementById('pdAssignDate').value = doc.date ? this.normDate(doc.date) : '';
        document.getElementById('pdAssignRemarks').value = doc.remarks || '';
        if (st.activeCycle?.cycleId) document.getElementById('pdAssignCycle').value = st.activeCycle.cycleId;
        document.getElementById('pdAssignBox').style.display = 'block';
      });
    });

    document.getElementById('pdCancelAssignBtn')?.addEventListener('click', () => {
      document.getElementById('pdAssignBox').style.display = 'none';
    });

    document.getElementById('pdConfirmAssignBtn')?.addEventListener('click', async () => {
      const docId = document.getElementById('pdAssignDocId').value;
      const empId = document.getElementById('pdAssignEmp').value;
      const cycleId = document.getElementById('pdAssignCycle').value;
      const date = document.getElementById('pdAssignDate').value;
      const remarks = document.getElementById('pdAssignRemarks').value.trim();
      if (!empId && !cycleId) return f.toast('Select an Employee or Cycle first.', true);
      try {
        await window.API.call('assignPendingDocument', { docId, empId, cycleId, date, remarks });
        await window.App.refreshBootstrap();
        window.DocsHelper.openPendingModal(defaultCompany);
        f.toast('Pending document assigned!');
      } catch (e) { f.toast(e.message, true); }
    });

    document.querySelectorAll('[data-pd-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this pending document?')) return;
        try {
          await window.API.call('deleteDocument', { docId: btn.dataset.pdDel });
          await window.App.refreshBootstrap();
          window.DocsHelper.openPendingModal(defaultCompany);
          f.toast('Pending document deleted.');
        } catch (e) { f.toast(e.message, true); }
      });
    });

    document.getElementById('pdUploadBtn')?.addEventListener('click', async () => {
      const file = document.getElementById('pdFileInput')?.files?.[0];
      if (!file) return f.toast('Select a file first.', true);
      if (file.size > 10 * 1024 * 1024) return f.toast('File too large (max 10 MB).', true);
      try {
        const base64Data = await window.DocsHelper.readFileBase64(file);
        await window.API.call('uploadDocument', {
          isGlobal: false,
          company: document.getElementById('pdCompany').value,
          empId: 'PENDING',
          empName: 'Pending Assignment',
          cycleId: 'PENDING',
          date: document.getElementById('pdDate').value || '',
          category: document.getElementById('pdCat').value,
          remarks: document.getElementById('pdRemarks').value.trim(),
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data
        });
        await window.App.refreshBootstrap();
        window.DocsHelper.openPendingModal(defaultCompany);
        f.toast('Uploaded to Pending Documents tray.');
      } catch (e) { f.toast(e.message, true); }
    });
  },
  linksHtml({ empId, cycleId, date } = {}) {
    const list = this.matching({ empId, cycleId, date });
    if (!list.length) return '<span class="muted tiny">—</span>';
    return list.map(d =>
      `<a href="${window.Fmt.esc(d.driveUrl)}" target="_blank" rel="noopener" title="${window.Fmt.esc(d.fileName + ' (' + d.status + ')')}" style="color:var(--sky);font-weight:600;text-decoration:underline;margin-right:4px;">${window.Fmt.esc(d.category || 'Doc')}</a>`
    ).join('');
  },
  readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });
  },
  openModal({ emp = null, cycleId = '', company = '', date = '', isGlobal = false } = {}) {
    const st = window.AppState;
    const f = window.Fmt;
    const isAdmin = window.Auth.hasRole('ADMIN');
    const canUpload = window.Auth.hasRole('MAKER');
    const co = isGlobal ? (company || 'BOTH') : ((emp && emp.company) || company || (st.activeCycle && st.activeCycle.company) || 'HHH');
    const empId = isGlobal ? 'GLOBAL' : (emp ? String(emp.empId) : '');
    const empName = isGlobal ? 'Global Documents' : (emp ? emp.fullName : '');
    const list = isGlobal
      ? this.matching({ empId: 'GLOBAL' })
      : this.matching({ empId: empId || undefined, cycleId: cycleId || undefined, date: date || undefined });
    const folderUrl = list.find(d => d.folderUrl)?.folderUrl || '';

    const title = isGlobal
      ? 'Global Documents — HR Policy, Leave Policy & Handbooks'
      : emp
        ? `Documents — ${emp.fullName}${cycleId ? ' (' + cycleId + ')' : ''}${date ? ' · ' + f.dateWithDay(date) : ''}`
        : `Cycle Documents — ${cycleId}`;

    const rowsHtml = list.length ? list.map(d => `
      <tr>
        <td><a href="${f.esc(d.driveUrl)}" target="_blank" rel="noopener" style="color:var(--sky);font-weight:700;">${f.esc(d.fileName)}</a>
          ${d.remarks ? `<div class="tiny muted">${f.esc(d.remarks)}</div>` : ''}
        </td>
        <td>${f.esc(d.category)}</td>
        <td class="tiny">${f.esc(d.date ? f.dateWithDay(this.normDate(d.date)) : (d.cycleId || '—'))}</td>
        <td><span class="pill ${d.status === 'APPROVED' ? 'pill-green' : (d.status === 'REJECTED' ? 'pill-red' : 'pill-amber')}">${f.esc(d.status)}</span></td>
        <td>
          ${isAdmin ? `<button class="btn btn-danger btn-sm" data-doc-del="${f.esc(d.docId)}">Delete</button>` : ''}
        </td>
      </tr>
    `).join('') : `<tr><td colspan="5" class="muted">No documents uploaded yet.</td></tr>`;

    const uploadHtml = canUpload ? `
      <div style="margin-top:12px;padding:12px;background:var(--green-soft);border:1px solid var(--green-border);border-radius:8px;">
        <div class="tiny" style="font-weight:700;color:var(--green);margin-bottom:6px;">Upload New Document ${emp && cycleId ? '(Saved in Employee folder + Shortcut in Cycle folder)' : ''}</div>
        <div class="form-grid">
          ${isGlobal ? `
          <div class="field"><label>Company Scope</label>
            <select id="docScopeCo" class="input input-sm">
              <option value="BOTH">Shared (Both HHH &amp; MS)</option>
              <option value="HHH">HHH Distribution LLC Only</option>
              <option value="MS">MS Produce Corp Only</option>
            </select>
          </div>` : ''}
          <div class="field"><label>Category</label>
            <select id="docCat" class="input input-sm">
              ${isGlobal ? `
                <option value="HR Policy">HR Policy</option>
                <option value="Leave Policy">Leave Policy</option>
                <option value="Employee Handbook">Employee Handbook</option>
                <option value="SOP / Rules">SOP / Rules</option>
                <option value="Payroll Calendar">Payroll Calendar</option>
                <option value="Other">Other</option>
              ` : `
                <option value="Leave App">Leave Application</option>
                <option value="Missed Punch">Missed Punch Form</option>
                <option value="Personal Doc">Personal Doc (ID / W-4 / Offer)</option>
                <option value="Loan">Loan / Advance Slip</option>
                <option value="Other">Other</option>
              `}
            </select>
          </div>
          <div class="field"><label>Document Date</label><input type="date" id="docDate" class="input input-sm" value="${f.esc(date || '')}" /></div>
          <div class="field"><label>Remarks</label><input type="text" id="docRemarks" class="input input-sm" placeholder="Optional note" /></div>
          <div class="field"><label>File (PDF / Image / Doc)</label><input type="file" id="docFileInput" class="input input-sm" /></div>
        </div>
        <div class="row between wrap gap-sm mt-xs">
          <span class="tiny muted">${window.Auth.hasRole('APPROVER') ? 'Will be approved immediately.' : 'Will be sent to Approver queue for approval.'}</span>
          <button id="docUploadBtn" class="btn btn-primary btn-sm">Upload Document</button>
        </div>
      </div>
    ` : '';

    const body = `
      ${folderUrl ? `<div class="mb-sm"><a href="${f.esc(folderUrl)}" target="_blank" rel="noopener" class="btn btn-sky btn-sm">Open Google Drive Folder</a></div>` : ''}
      <div class="table-wrap">
        <table>
          <thead><tr><th>File</th><th>Category</th><th>Date / Cycle</th><th>Status</th><th></th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${uploadHtml}
    `;

    window.App.openModal(title, body, [
      { label: 'Close', cls: 'btn-soft', onClick: () => window.App.closeModal() }
    ]);

    document.querySelectorAll('[data-doc-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this document from Google Drive? (Admin only)')) return;
        try {
          await window.API.call('deleteDocument', { docId: btn.dataset.docDel });
          await window.App.refreshBootstrap();
          window.DocsHelper.openModal({ emp, cycleId, company: co, date, isGlobal });
          f.toast('Document deleted.');
        } catch (e) { f.toast(e.message, true); }
      });
    });

    document.getElementById('docUploadBtn')?.addEventListener('click', async () => {
      const input = document.getElementById('docFileInput');
      const file = input?.files?.[0];
      if (!file) return f.toast('Select a file first.', true);
      if (file.size > 10 * 1024 * 1024) return f.toast('File too large (max 10 MB).', true);
      try {
        const base64Data = await window.DocsHelper.readFileBase64(file);
        const finalCo = isGlobal ? (document.getElementById('docScopeCo')?.value || 'BOTH') : co;
        const res = await window.API.call('uploadDocument', {
          isGlobal, company: finalCo, empId, empName, cycleId,
          date: document.getElementById('docDate').value || date,
          category: document.getElementById('docCat').value,
          remarks: document.getElementById('docRemarks').value.trim(),
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data
        });
        await window.App.refreshBootstrap();
        window.DocsHelper.openModal({ emp, cycleId, company: co, date, isGlobal });
        f.toast(res.status === 'APPROVED' ? 'Document uploaded & approved.' : 'Document uploaded (pending Approver approval).');
      } catch (e) { f.toast(e.message, true); }
    });
  }
};

window.AutoTableSort = {
  parseVal(text) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s || s === '-' || s === '—') return { type: 'empty', v: '' };
    // HH:MM duration (e.g. 08:30, -01:15, 85:49)
    const hm = s.match(/^([+-]?)(\d{1,3}):(\d{2})$/);
    if (hm) {
      const sign = hm[1] === '-' ? -1 : 1;
      return { type: 'num', v: sign * (parseInt(hm[2], 10) * 60 + parseInt(hm[3], 10)) };
    }
    // Currency / plain number
    const numStr = s.replace(/[$,%]/g, '').replace(/,/g, '').trim();
    if (/^[+-]?\d+(?:\.\d+)?$/.test(numStr)) {
      return { type: 'num', v: parseFloat(numStr) };
    }
    // ISO date YYYY-MM-DD (optionally followed by day text)
    const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return { type: 'str', v: iso[1] };
    // US date MM-DD-YYYY or MM/DD/YYYY
    const us = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
    if (us) return { type: 'str', v: `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` };
    return { type: 'str', v: s };
  },
  enhanceTable(tbl) {
    if (!tbl || tbl.dataset.autoSortBound === '1') return;
    if (tbl.querySelector('th[data-sort-tbl]')) return; // Already handled by TableSort
    const thead = tbl.querySelector('thead');
    const tbody = tbl.querySelector('tbody');
    if (!thead || !tbody) return;
    const rows = Array.from(tbody.rows || []);
    if (rows.length < 1) return;
    // Skip grouped/header-span rows inside tbody
    if (rows.some(r => r.querySelector('td[colspan], th[colspan]'))) return;

    const headRows = Array.from(thead.rows || []);
    const targetRow = headRows[headRows.length - 1];
    if (!targetRow) return;
    const ths = Array.from(targetRow.cells || []).filter(el => el.tagName === 'TH');
    if (!ths.length) return;

    tbl.dataset.autoSortBound = '1';
    ths.forEach((th, colIdx) => {
      if (th.colSpan > 1) return;
      if (th.querySelector('input, select, button')) return;
      const label = th.textContent.trim();
      if (!label || /^(action|actions)$/i.test(label)) return;
      th.classList.add('sortable');
      if (!th.querySelector('.sort-ind')) {
        const ind = document.createElement('span');
        ind.className = 'sort-ind';
        ind.innerHTML = '&#8645;';
        th.appendChild(ind);
      }
      th.addEventListener('click', () => {
        const prevCol = tbl.dataset.autoSortCol;
        const prevDir = tbl.dataset.autoSortDir || 'asc';
        const dir = (prevCol === String(colIdx) && prevDir === 'asc') ? 'desc' : 'asc';
        tbl.dataset.autoSortCol = String(colIdx);
        tbl.dataset.autoSortDir = dir;

        // Reset indicators on this table
        thead.querySelectorAll('th.sortable').forEach(h => {
          h.classList.remove('sort-active');
          const sp = h.querySelector('.sort-ind');
          if (sp) sp.innerHTML = '&#8645;';
        });
        th.classList.add('sort-active');
        const activeSp = th.querySelector('.sort-ind');
        if (activeSp) activeSp.innerHTML = dir === 'asc' ? '&#9650;' : '&#9660;';

        const mult = dir === 'desc' ? -1 : 1;
        const curRows = Array.from(tbody.rows || []);
        curRows.sort((a, b) => {
          const ca = a.children[colIdx];
          const cb = b.children[colIdx];
          const pa = this.parseVal(ca ? ca.textContent : '');
          const pb = this.parseVal(cb ? cb.textContent : '');
          if (pa.type === 'empty' && pb.type === 'empty') return 0;
          if (pa.type === 'empty') return 1;
          if (pb.type === 'empty') return -1;
          if (pa.type === 'num' && pb.type === 'num') return (pa.v - pb.v) * mult;
          return String(pa.v).localeCompare(String(pb.v), undefined, { numeric: true, sensitivity: 'base' }) * mult;
        });
        curRows.forEach(r => tbody.appendChild(r));
      });
    });
  },
  enhanceAll(root) {
    (root || document).querySelectorAll('table').forEach(t => this.enhanceTable(t));
  },
  init() {
    if (this._inited) return;
    this._inited = true;
    let raf = null;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        this.enhanceAll(document);
      });
    };
    const obs = new MutationObserver(schedule);
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
      this.enhanceAll(document);
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        obs.observe(document.body, { childList: true, subtree: true });
        this.enhanceAll(document);
      });
    }
  }
};
window.AutoTableSort.init();
