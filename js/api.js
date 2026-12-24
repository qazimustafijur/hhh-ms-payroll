/**
 * js/api.js
 * Unified API wrapper: calls Apps Script Web App in production,
 * or operates seamlessly on in-memory DEMO_DATA when API_URL is empty.
 */
window.API = {
  async call(action, payload = {}) {
    if (window.AppState.isDemoMode) {
      return this.mock(action, payload);
    }

    const res = await fetch(window.APP_CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight on Apps Script
      body: JSON.stringify({
        action,
        year: window.AppState.year,
        idToken: window.AppState.idToken,
        payload
      })
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Server error');
    return json.data;
  },

  mock(action, p) {
    const db = window.DEMO_DATA;
    const u = window.AppState.user || { email: 'demo@example.com', name: 'Demo', role: 'ADMIN', companyScope: 'BOTH' };
    const inScope = (co) => u.role === 'ADMIN' || u.companyScope === 'BOTH' || String(co || '').toUpperCase() === u.companyScope;

    switch (action) {
      case 'getBootstrap':
        return {
          user: u,
          years: ['2026', '2027'],
          rules: Object.assign({}, db.rules),
          cycles: db.cycles.filter(c => inScope(c.Company)),
          employees: db.employees.filter(e => inScope(e.company)),
          pendingChanges: db.pendingChanges.filter(r => inScope(r.company)),
          loans: db.loans.filter(l => inScope(l.Company)),
          leaveLedger: (db.leaveLedger || []).filter(l => inScope(l.Company)),
          users: u.role === 'ADMIN' ? (db.users || []).slice() : [],
          auditLog: db.auditLog.slice()
        };
      case 'submitEmployeeChange': {
        if (!inScope(p.company)) throw new Error('You do not have access to company: ' + p.company);
        const existing = db.employees.find(e => e.empId === String(p.empId));
        if (u.role === 'ADMIN' && p.applyImmediately) {
          const i = db.employees.findIndex(e => e.empId === String(p.empId));
          if (i >= 0) db.employees[i] = Object.assign({}, p);
          else db.employees.push(Object.assign({}, p));
          db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'EMPLOYEE', EntityID: p.empId, Action: 'DIRECT_SAVE', OldValue: existing?.rate || '', NewValue: p.rate, Reason: p.reason || '' });
          return { status: 'COMMITTED', empId: p.empId };
        }
        const reqId = 'EMP-' + Date.now().toString().slice(-6);
        db.pendingChanges.unshift({
          requestId: reqId, entityType: 'EMPLOYEE', targetId: p.empId,
          action: existing ? 'UPDATE' : 'CREATE', company: p.company,
          oldData: existing || {}, newData: Object.assign({}, p),
          reason: p.reason || '', status: 'PENDING', submittedBy: u.email, submittedAt: new Date().toISOString()
        });
        db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'PENDING_CHANGE', EntityID: reqId, Action: 'SUBMIT', OldValue: existing?.rate || '', NewValue: p.rate, Reason: p.reason || '' });
        return { status: 'PENDING', requestId: reqId };
      }
      case 'submitAttendanceImport': {
        const cyc = db.cycles.find(x => x.CycleID === p.cycleId);
        if (!cyc) throw new Error('Cycle not found: ' + p.cycleId);
        if (!inScope(cyc.Company)) throw new Error('You do not have access to company: ' + cyc.Company);
        if (!Array.isArray(p.rows) || !p.rows.length) throw new Error('No attendance rows to submit.');
        const reqId = 'ATT-' + Date.now().toString().slice(-6);
        const summary = p.summary || { rowCount: p.rows.length, employeeCount: new Set(p.rows.map(r => r.empId)).size, dateRange: p.dateRange || '' };
        db.pendingChanges.unshift({
          requestId: reqId,
          entityType: 'ATTENDANCE_IMPORT',
          targetId: p.cycleId,
          action: 'IMPORT',
          company: cyc.Company,
          oldData: summary,
          newData: { cycleId: p.cycleId, rows: JSON.parse(JSON.stringify(p.rows)), summary },
          reason: p.reason || 'Daily attendance CSV import',
          status: 'PENDING',
          submittedBy: u.email,
          submittedAt: new Date().toISOString()
        });
        db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'ATTENDANCE_IMPORT', EntityID: reqId, Action: 'SUBMIT', OldValue: '', NewValue: `${summary.rowCount} rows`, Reason: p.reason || '' });
        return { status: 'PENDING', requestId: reqId, rowCount: p.rows.length };
      }
      case 'reviewPendingChange': {
        const req = db.pendingChanges.find(x => x.requestId === p.requestId);
        if (!req) throw new Error('Request not found');
        if (!inScope(req.company)) throw new Error('You do not have access to company: ' + req.company);
        if (u.role !== 'ADMIN' && req.submittedBy === u.email) throw new Error('Maker cannot approve own submission.');
        req.status = p.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
        req.reviewedBy = u.email;
        req.reviewedAt = new Date().toISOString();
        req.reviewNote = p.note || '';
        if (req.status === 'APPROVED') {
          if (req.entityType === 'EMPLOYEE') {
            const i = db.employees.findIndex(e => e.empId === String(req.newData.empId));
            if (i >= 0) db.employees[i] = Object.assign({}, req.newData);
            else db.employees.push(Object.assign({}, req.newData));
          } else if (req.entityType === 'CYCLE_EDIT') {
            const detail = db.cycleDetails[req.newData.cycleId];
            if (detail) {
              detail.timecards = JSON.parse(JSON.stringify(req.newData.timecards || detail.timecards || []));
              detail.payrollOverrides = JSON.parse(JSON.stringify(req.newData.payrollOverrides || detail.payrollOverrides || {}));
              if (window.AppState.activeCycle && window.AppState.activeCycle.cycleId === req.newData.cycleId) {
                window.AppState.activeCycle.timecards = JSON.parse(JSON.stringify(detail.timecards));
                window.AppState.activeCycle.payrollOverrides = JSON.parse(JSON.stringify(detail.payrollOverrides));
              }
            }
          } else if (req.entityType === 'ATTENDANCE_IMPORT') {
            const detail = db.cycleDetails[req.newData.cycleId];
            if (detail) {
              const stamped = (req.newData.rows || []).map(r => Object.assign({}, r, { approvedBy: u.email, approvedAt: req.reviewedAt }));
              const merged = (detail.timecards || []).slice();
              const byKey = {};
              merged.forEach((x, idx) => { byKey[String(x.empId) + '|' + String(x.date)] = idx; });
              stamped.forEach(r => {
                const k = String(r.empId) + '|' + String(r.date);
                if (byKey[k] !== undefined) merged[byKey[k]] = r;
                else { byKey[k] = merged.length; merged.push(r); }
              });
              detail.timecards = merged;
              if (window.AppState.activeCycle && window.AppState.activeCycle.cycleId === req.newData.cycleId) {
                window.AppState.activeCycle.timecards = JSON.parse(JSON.stringify(detail.timecards));
              }
            }
          }
        }
        db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: req.entityType, EntityID: req.requestId, Action: req.status, OldValue: '', NewValue: req.targetId, Reason: p.note || '' });
        return req;
      }
      case 'createCycle': {
        if (!inScope(p.company)) throw new Error('You do not have access to company: ' + p.company);
        const id = `${p.company}_${p.startDate.replace(/-/g, '')}_${p.endDate.replace(/-/g, '')}`;
        db.cycles.unshift({
          CycleID: id, Company: p.company, PeriodType: p.periodType || 'biweekly',
          StartDate: p.startDate, EndDate: p.endDate, PayDate: p.payDate || '',
          Status: 'DRAFT', TabName: 'Cycle_' + id,
          TotalGross: 0, TotalAdj: 0, TotalPayable: 0, TotalPayroll: 0, TotalCheck: 0, TotalCash: 0,
          CreatedBy: u.email
        });
        db.cycleDetails[id] = {
          cycleId: id, company: p.company, periodType: p.periodType || 'biweekly',
          startDate: p.startDate, endDate: p.endDate, payDate: p.payDate || '',
          status: 'DRAFT', createdBy: u.email,
          timecards: (() => {
            const out = [];
            const s = new Date(p.startDate + 'T12:00:00');
            const e = new Date(p.endDate + 'T12:00:00');
            const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const dates = [];
            for (let cur = new Date(s); cur <= e && dates.length <= 31; cur.setDate(cur.getDate() + 1)) {
              dates.push({ iso: `${cur.getFullYear()}-${String(cur.getMonth()+1).padStart(2,'0')}-${String(cur.getDate()).padStart(2,'0')}`, day: days[cur.getDay()] });
            }
            db.employees.filter(emp => emp.company === p.company && emp.status === 'Active').forEach(emp => {
              const noPunch = /management|home\s*office/i.test(String(emp.designation || '')) || /home\s*office/i.test(String(emp.remarks || '')) || Boolean(emp.exceptionFlags && emp.exceptionFlags.noPunchRequired);
              dates.forEach(d => {
                const isOff = Boolean(emp.schedule && emp.schedule[d.day] && emp.schedule[d.day].off);
                out.push({ empId: emp.empId, fullName: emp.fullName, company: emp.company, date: d.iso, shiftType: emp.shiftType || 'Day', clockIn: '', clockOut: '', status: isOff ? 'OFF' : (noPunch ? 'Present' : 'Absent'), ptoMin: 0, slMin: 0, lwpMin: 0, remarks: isOff ? 'Scheduled OFF' : (noPunch ? 'No punch required' : 'Default Absent (awaiting CSV)') });
              });
            });
            return out;
          })(),
          payrollOverrides: {}
        };
        return { cycleId: id, status: 'DRAFT' };
      }
      case 'loadCycle': {
        const d = db.cycleDetails[p.cycleId] || null;
        if (d && !inScope(d.company)) throw new Error('You do not have access to company: ' + d.company);
        return JSON.parse(JSON.stringify(d));
      }
      case 'saveCycle': {
        if (!inScope(p.company)) throw new Error('You do not have access to company: ' + p.company);
        const curCyc = db.cycles.find(x => x.CycleID === p.cycleId);
        if (curCyc && curCyc.Status === 'CHECKED' && u.role === 'CHECKER') {
          const reqId = 'CED-' + Date.now().toString().slice(-6);
          const summary = { cycleId: p.cycleId, rowCount: (p.timecards || []).length, totals: p.totals || {} };
          db.pendingChanges.unshift({
            requestId: reqId, entityType: 'CYCLE_EDIT', targetId: p.cycleId, action: 'UPDATE',
            company: curCyc.Company, oldData: { rowCount: (db.cycleDetails[p.cycleId]?.timecards || []).length },
            newData: { cycleId: p.cycleId, timecards: JSON.parse(JSON.stringify(p.timecards || [])), payrollOverrides: JSON.parse(JSON.stringify(p.payrollOverrides || {})), totals: p.totals || {}, summary },
            reason: p.reason || 'Checker edit after passing to Approver', status: 'PENDING', submittedBy: u.email, submittedAt: new Date().toISOString()
          });
          db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'CYCLE_EDIT', EntityID: reqId, Action: 'SUBMIT', OldValue: '', NewValue: p.cycleId, Reason: 'Checker edit staged for approval' });
          return { cycleId: p.cycleId, status: 'PENDING_APPROVAL', requestId: reqId };
        }
        db.cycleDetails[p.cycleId] = JSON.parse(JSON.stringify(p));
        const c = db.cycles.find(x => x.CycleID === p.cycleId);
        if (c && p.totals) {
          c.TotalGross = p.totals.gross; c.TotalAdj = p.totals.adj;
          c.TotalPayable = p.totals.payable; c.TotalPayroll = p.totals.payroll;
          c.TotalCheck = p.totals.check; c.TotalCash = p.totals.cash;
        }
        return { cycleId: p.cycleId, status: c?.Status || 'DRAFT' };
      }
      case 'transitionCycleStatus': {
        const c = db.cycles.find(x => x.CycleID === p.cycleId);
        if (!c) throw new Error('Cycle not found');
        if (!inScope(c.Company)) throw new Error('You do not have access to company: ' + c.Company);
        if (p.status === 'APPROVED_LOCKED' && u.role !== 'ADMIN' && c.CreatedBy === u.email) {
          throw new Error('Maker cannot approve their own cycle.');
        }
        c.Status = p.status;
        if (db.cycleDetails[p.cycleId]) db.cycleDetails[p.cycleId].status = p.status;
        db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'CYCLE', EntityID: p.cycleId, Action: 'STATUS_' + p.status, OldValue: '', NewValue: p.status, Reason: p.note || '' });
        return { cycleId: p.cycleId, status: p.status };
      }
      case 'saveUser': {
        if (u.role !== 'ADMIN') throw new Error('Admin role required.');
        const email = String(p.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) throw new Error('Valid email is required.');
        db.users = db.users || [];
        const obj = { email, name: p.name || email.split('@')[0], role: p.role || 'MAKER', companyScope: p.companyScope || 'BOTH', active: p.active !== false, updatedAt: new Date().toISOString() };
        const i = db.users.findIndex(x => x.email === email);
        if (i >= 0) db.users[i] = obj;
        else db.users.push(obj);
        db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'USER_ROLE', EntityID: email, Action: i >= 0 ? 'UPDATE' : 'CREATE', OldValue: '', NewValue: `${obj.role} (${obj.companyScope})`, Reason: 'Admin UI' });
        return obj;
      }
      case 'deleteUser': {
        if (u.role !== 'ADMIN') throw new Error('Admin role required.');
        const email = String(p.email || '').trim().toLowerCase();
        db.users = (db.users || []).filter(x => x.email !== email);
        db.auditLog.unshift({ Timestamp: new Date().toISOString(), UserEmail: u.email, Role: u.role, EntityType: 'USER_ROLE', EntityID: email, Action: 'DELETE', OldValue: email, NewValue: '', Reason: 'Admin UI' });
        return { email, status: 'DELETED' };
      }
      case 'saveRules':
        db.rules = Object.assign({}, db.rules, p.rules);
        return { updated: true };
      default:
        return {};
    }
  }
};
