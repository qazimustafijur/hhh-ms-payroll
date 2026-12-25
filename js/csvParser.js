/**
 * js/csvParser.js
 * Parses exported Cloud Biometric Timecard CSV directly in the browser.
 * Rounds HH:MM:SS times to nearest minute (no seconds).
 */
window.CsvParser = {
  parseCSV(text) {
    const rows = [];
    let cur = '', row = [], inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i], next = text[i + 1];
      if (c === '"' && inQ && next === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = !inQ;
      else if (c === ',' && !inQ) { row.push(cur.trim()); cur = ''; }
      else if ((c === '\n' || c === '\r') && !inQ) {
        if (c === '\r' && next === '\n') i++;
        row.push(cur.trim());
        if (row.some(x => x !== '')) rows.push(row);
        row = []; cur = '';
      } else cur += c;
    }
    if (cur || row.length) { row.push(cur.trim()); rows.push(row); }
    return rows;
  },

  normalizeDate(raw) {
    if (!raw) return '';
    const m = String(raw).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    const iso = String(raw).match(/(\d{4})-(\d{2})-(\d{2})/);
    return iso ? iso[0] : String(raw).trim();
  },

  importCloudCSV(csvText, employees, cycleCompany) {
    const raw = this.parseCSV(csvText);
    const headerIdx = raw.findIndex(r => r.some(h => /person\s*id|full\s*name|clock\s*in/i.test(h)));
    if (headerIdx === -1) throw new Error('Could not find Timecard CSV headers (Person ID, Date, Clock In, Clock Out).');

    const headers = raw[headerIdx].map(h => h.toLowerCase());
    const idx = (re) => headers.findIndex(h => re.test(h));
    const iName = idx(/person\s*name|full\s*name/);
    const iId = idx(/person\s*id|emp\s*id/);
    const iDate = idx(/^date$/);
    const iSheet = idx(/timesheet|company/);
    const iIn = idx(/clock\s*in/);
    const iOut = idx(/clock\s*out/);
    const iAbn = idx(/abnormal/);

    const round = (val) => window.Fmt?.roundTimeHHMM ? window.Fmt.roundTimeHHMM(val) : String(val || '').trim();

    const out = [];
    for (let i = headerIdx + 1; i < raw.length; i++) {
      const r = raw[i];
      const pid = String(r[iId] || '').trim();
      const pname = String(r[iName] || '').trim();
      const timesheet = String(r[iSheet] || '').trim();
      const isMS = /\bMS\b/i.test(timesheet);
      const isNight = /night/i.test(timesheet);
      const rowCompany = isMS ? 'MS' : 'HHH';
      if (cycleCompany && cycleCompany !== 'ALL' && rowCompany !== cycleCompany) continue;

      const emp = employees.find(e =>
        (pid && String(e.empId) === pid) ||
        (pname && (e.cloudName.toLowerCase() === pname.toLowerCase() || e.fullName.toLowerCase() === pname.toLowerCase()))
      );

      const abn = String(r[iAbn] || '').trim();
      const clockIn = round(r[iIn] || '');
      const clockOut = round(r[iOut] || '');
      let status = 'Present';
      if (/absent/i.test(abn) || (!clockIn && !clockOut)) status = 'Absent';
      else if (!clockIn && clockOut) status = 'In Punch Miss';
      else if (clockIn && !clockOut) status = 'Out Punch Miss';
      else if (/miss/i.test(abn)) status = !clockIn ? 'In Punch Miss' : 'Out Punch Miss';

      out.push({
        empId: emp ? emp.empId : (pid || 'UNMAPPED'),
        fullName: emp ? emp.fullName : pname,
        company: rowCompany,
        date: this.normalizeDate(r[iDate]),
        shiftType: isNight ? 'Night' : (emp?.shiftType || 'Day'),
        clockIn,
        clockOut,
        status,
        ptoMin: 0, slMin: 0, lwpMin: 0,
        remarks: abn || (emp ? '' : 'Unmapped Cloud ID')
      });
    }
    return out;
  }
};
