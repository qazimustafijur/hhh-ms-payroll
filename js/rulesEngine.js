/**
 * js/rulesEngine.js
 * Pure calculation module for Day & MS Night shifts, opt-in Late/Early tracking,
 * rounded HH:MM time parsing, waivers, Extra Work offset, Executive summary,
 * and saved Payroll/Check/Cash splits.
 */
window.RulesEngine = {
  parseTimeToMin(str) {
    if (!str) return null;
    const s = String(str).trim().toUpperCase();
    const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/);
    if (ampm) {
      let h = parseInt(ampm[1], 10);
      const m = parseInt(ampm[2], 10);
      const sec = ampm[3] ? parseInt(ampm[3], 10) : 0;
      if (ampm[4] === 'PM' && h < 12) h += 12;
      if (ampm[4] === 'AM' && h === 12) h = 0;
      return h * 60 + m + (sec >= 30 ? 1 : 0);
    }
    const hm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (!hm) return null;
    const sec = hm[3] ? parseInt(hm[3], 10) : 0;
    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10) + (sec >= 30 ? 1 : 0);
  },

  dayName(dateStr) {
    const d = new Date(dateStr + 'T12:00:00');
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] || 'Mon';
  },

  /**
   * Max daily SL/PTO minutes for an employee on a given date.
   * If rules.max_leave_daily_minutes > 0, uses that fixed cap.
   * Otherwise uses scheduled working hours minus rules.max_leave_offset_minutes (default 60 min = 1 hr),
   * falling back to a 9h shift (540 - 60 = 480 min / 08:00) when no shift schedule is defined.
   */
  getMaxDailyLeaveMin(dateStr, emp, rules) {
    const r = Object.assign({}, window.DEMO_DATA.rules, rules || {});
    const fixedCap = Number(r.max_leave_daily_minutes || 0);
    if (fixedCap > 0) return fixedCap;

    const offset = Math.max(0, Number(r.max_leave_offset_minutes !== undefined ? r.max_leave_offset_minutes : 60));
    let workMin = 540; // fallback standard 9h shift -> 8h max SL/PTO
    if (emp && emp.schedule && dateStr) {
      const dn = this.dayName(dateStr);
      const sched = emp.schedule[dn];
      if (sched && !sched.off) {
        const sIn = this.parseTimeToMin(sched.in);
        let sOut = this.parseTimeToMin(sched.out);
        if (sIn !== null && sOut !== null) {
          const isNight = String(emp.shiftType || 'Day').toLowerCase() === 'night';
          if ((isNight || r.night_shift_cross_midnight) && sOut < sIn) sOut += 1440;
          if (sOut > sIn) workMin = sOut - sIn;
        }
      }
    }
    return Math.max(60, workMin - offset);
  },

  getLeaveCategory(emp, leaveLedger) {
    if (!emp) return 'Non-exempt';
    const rec = (leaveLedger || []).find(r => String(r.EmpID) === String(emp.empId));
    if (rec && rec.Category) return String(rec.Category);
    return /executive|management/i.test(String(emp.designation || '')) ? 'Exempt' : 'Non-exempt';
  },

  getLeaveEntitlementMin(emp, leaveLedger) {
    const cat = this.getLeaveCategory(emp, leaveLedger);
    if (cat === 'Exempt') return { cat, ptoMin: 48 * 60, slMin: 40 * 60 };
    if (cat === 'Exempt - Probation') return { cat, ptoMin: 24 * 60, slMin: 40 * 60 };
    return { cat, ptoMin: 0, slMin: 0 };
  },

  /**
   * Computes remaining annual PTO & SL balance (in minutes) for an employee,
   * combining saved leaveLedger + activeCycle.timecards (deduped by empId|date|type).
   * Pass excludeRowIdx to ignore the row currently being edited.
   */
  getLeaveBalancesMin(emp, leaveLedger, activeCycle, excludeRowIdx = -1, targetYear = '') {
    const ent = this.getLeaveEntitlementMin(emp, leaveLedger);
    if (!emp) return { cat: 'Non-exempt', ptoEntMin: 0, slEntMin: 0, ptoRemMin: 0, slRemMin: 0 };
    const empIdStr = String(emp.empId);
    const activeYr = String(targetYear || (window.AppState && window.AppState.year) || '');
    const rowYr = (v) => {
      if (!v) return '';
      if (window.DocsHelper && window.DocsHelper.normDate) return String(window.DocsHelper.normDate(v)).slice(0, 4);
      const m = String(v).match(/\b(20\d{2})\b/);
      return m ? m[1] : '';
    };
    const seen = new Set();
    let ptoConsMin = 0;
    let slConsMin = 0;

    (leaveLedger || []).forEach(r => {
      if (String(r.EmpID) !== empIdStr) return;
      const ry = rowYr(r.Date);
      if (activeYr && ry && ry !== activeYr) return;
      const type = String(r.LeaveType || '').toUpperCase();
      const mins = Math.round(Number(r.Hours || 0) * 60);
      if (mins <= 0) return;
      const key = `${empIdStr}|${r.Date}|${type}`;
      seen.add(key);
      if (type === 'PTO') ptoConsMin += mins;
      if (type === 'SL') slConsMin += mins;
    });

    if (activeCycle && Array.isArray(activeCycle.timecards)) {
      activeCycle.timecards.forEach((t, idx) => {
        if (idx === excludeRowIdx) return;
        if (String(t.empId) !== empIdStr) return;
        const ry = rowYr(t.date);
        if (activeYr && ry && ry !== activeYr) return;
        const ptoM = Number(t.ptoMin || 0) || (t.status === 'PTO' ? 480 : 0);
        const slM = Number(t.slMin || 0) || (t.status === 'SL' ? 480 : 0);
        if (ptoM > 0) {
          const k = `${empIdStr}|${t.date}|PTO`;
          if (!seen.has(k)) { seen.add(k); ptoConsMin += ptoM; }
        }
        if (slM > 0) {
          const k = `${empIdStr}|${t.date}|SL`;
          if (!seen.has(k)) { seen.add(k); slConsMin += slM; }
        }
      });
    }

    return {
      cat: ent.cat,
      ptoEntMin: ent.ptoMin,
      slEntMin: ent.slMin,
      ptoRemMin: Math.max(0, ent.ptoMin - ptoConsMin),
      slRemMin: Math.max(0, ent.slMin - slConsMin)
    };
  },

  /**
   * Auto-cascade leave allocation:
   * - primaryType='SL':  SL -> PTO -> LWP
   * - primaryType='PTO': PTO -> SL -> LWP
   */
  allocateLeaveCascade(row, primaryType, reqMin, maxDailyMin, emp, leaveLedger, activeCycle, excludeRowIdx = -1) {
    const bal = this.getLeaveBalancesMin(emp, leaveLedger, activeCycle, excludeRowIdx);
    const isSL = primaryType === 'SL';
    const priKey = isSL ? 'slMin' : 'ptoMin';
    const secKey = isSL ? 'ptoMin' : 'slMin';
    const priRem = isSL ? bal.slRemMin : bal.ptoRemMin;
    const secRem = isSL ? bal.ptoRemMin : bal.slRemMin;
    const existingSec = Number(row[secKey] || 0);
    const existingLwp = Number(row.lwpMin || 0);

    const priCap = Math.max(0, Math.min(priRem, maxDailyMin - existingSec));
    const addPri = Math.min(reqMin, priCap);
    let left = reqMin - addPri;

    const secCap = Math.max(0, Math.min(secRem, maxDailyMin - addPri - existingSec));
    const addSec = left > 0 ? Math.min(left, secCap) : 0;
    left -= addSec;

    const addLwp = left > 0 ? left : 0;
    const cascaded = addSec > 0 || addLwp > 0;

    return {
      [priKey]: addPri,
      [secKey]: existingSec + addSec,
      lwpMin: existingLwp + addLwp,
      addPri,
      addSec,
      addLwp,
      cascaded,
      priLabel: isSL ? 'SL' : 'PTO',
      secLabel: isSL ? 'PTO' : 'SL'
    };
  },

  /**
   * Computes end-of-cycle automatic leave adjustments (preview only; nothing mutated).
   * - If adjustedMin > 0 (net extra hrs) AND employee has applied leave:
   *     reduce applied leave FIRST in order LWP -> PTO -> SL.
   * - If adjustedMin < 0 (late + early > extra + exempt waiver):
   *     cover shortfall from remaining leave balance in order PTO -> SL -> LWP.
   */
  computeCycleEndLeaveAdjustments(activeCycle, employees, rules, leaveLedger) {
    if (!activeCycle) return [];
    const r = Object.assign({}, window.DEMO_DATA.rules, rules || {});
    const company = activeCycle.company;
    const tc = Array.isArray(activeCycle.timecards) ? activeCycle.timecards : [];
    const results = [];

    (employees || []).forEach(emp => {
      if (company && emp.company !== company) return;
      const empIdStr = String(emp.empId);
      const empRows = tc.filter(t => String(t.empId) === empIdStr && !String(t.remarks || '').startsWith('[AUTO-ADJ]'));
      if (!empRows.length) return;

      const waivedDays = (activeCycle.payrollOverrides && activeCycle.payrollOverrides[empIdStr] && activeCycle.payrollOverrides[empIdStr].waivedDays) || {};
      const sum = this.computeExecutiveSummary(empRows, emp, r, waivedDays);
      const rowLeaveMin = (row, type) => {
        const key = type === 'PTO' ? 'ptoMin' : (type === 'SL' ? 'slMin' : 'lwpMin');
        const explicit = Number(row[key] || 0);
        if (explicit > 0) return explicit;
        return String(row.status || '').toUpperCase() === type ? this.getMaxDailyLeaveMin(row.date, emp, r) : 0;
      };
      const beforePto = empRows.reduce((s, row) => s + rowLeaveMin(row, 'PTO'), 0);
      const beforeSl = empRows.reduce((s, row) => s + rowLeaveMin(row, 'SL'), 0);
      const beforeLwp = empRows.reduce((s, row) => s + rowLeaveMin(row, 'LWP'), 0);
      const beforeTotalLeave = beforePto + beforeSl + beforeLwp;

      const netAdjMin = sum.adjustedMin; // totalExtra - totalLate - totalEarly + appliedExempt

      let afterPto = beforePto;
      let afterSl = beforeSl;
      let afterLwp = beforeLwp;
      let actionType = '';
      let deltaDesc = '';
      let offsetMin = 0;
      let addPto = 0, addSl = 0, addLwp = 0;

      if (netAdjMin > 0 && beforeTotalLeave > 0) {
        // Extra hours offset applied leave FIRST: LWP -> PTO -> SL
        let credit = netAdjMin;
        const cutLwp = Math.min(credit, afterLwp);
        afterLwp -= cutLwp; credit -= cutLwp;
        const cutPto = Math.min(credit, afterPto);
        afterPto -= cutPto; credit -= cutPto;
        const cutSl = Math.min(credit, afterSl);
        afterSl -= cutSl; credit -= cutSl;
        offsetMin = cutLwp + cutPto + cutSl;
        if (offsetMin <= 0) return;

        actionType = 'OFFSET_LEAVE';
        const parts = [];
        if (cutLwp > 0) parts.push(`-${window.Fmt.minToHHMM(cutLwp)} LWP`);
        if (cutPto > 0) parts.push(`-${window.Fmt.minToHHMM(cutPto)} PTO`);
        if (cutSl > 0) parts.push(`-${window.Fmt.minToHHMM(cutSl)} SL`);
        deltaDesc = `Extra hrs offset: ${parts.join(', ')}`;
      } else if (netAdjMin < 0) {
        // Shortfall covered by remaining balance: PTO -> SL -> LWP
        const shortfall = Math.abs(netAdjMin);
        const bal = this.getLeaveBalancesMin(emp, leaveLedger, activeCycle, -1);
        let rem = shortfall;
        addPto = Math.min(rem, bal.ptoRemMin);
        rem -= addPto;
        addSl = Math.min(rem, bal.slRemMin);
        rem -= addSl;
        addLwp = rem > 0 ? rem : 0;

        afterPto += addPto;
        afterSl += addSl;
        afterLwp += addLwp;
        actionType = 'COVER_SHORTFALL';
        const parts = [];
        if (addPto > 0) parts.push(`+${window.Fmt.minToHHMM(addPto)} PTO`);
        if (addSl > 0) parts.push(`+${window.Fmt.minToHHMM(addSl)} SL`);
        if (addLwp > 0) parts.push(`+${window.Fmt.minToHHMM(addLwp)} LWP`);
        deltaDesc = `Shortfall covered: ${parts.join(', ')}`;
      } else {
        return;
      }

      results.push({
        empId: empIdStr,
        fullName: emp.fullName,
        company: emp.company,
        extraMin: sum.totalExtraMin,
        lateMin: sum.totalLateMin,
        earlyMin: sum.totalEarlyMin,
        exemptMin: sum.appliedExemptMin,
        netAdjMin,
        beforePto, beforeSl, beforeLwp,
        afterPto, afterSl, afterLwp,
        offsetMin,
        addPto, addSl, addLwp,
        actionType,
        deltaDesc
      });
    });

    return results;
  },

  /**
   * Compute metrics for a single daily timecard row.
   * Late In / Early Out are OFF by default for BOTH Hourly workers and Executives;
   * enable per employee via exceptionFlags.trackLateEarly in Employee Settings.
   */
  computeRow(row, emp, rules, waivedReason = '') {
    const r = Object.assign({}, window.DEMO_DATA.rules, rules || {});
    const status = String(row.status || 'Present');
    const isNight = String(row.shiftType || emp?.shiftType || 'Day').toLowerCase() === 'night';
    const inMin = this.parseTimeToMin(row.clockIn);
    let outMin = this.parseTimeToMin(row.clockOut);

    const noPunchRequired = emp && (
      /management|home\s*office/i.test(String(emp.designation || '')) ||
      /home\s*office/i.test(String(emp.remarks || '')) ||
      Boolean(emp.exceptionFlags && emp.exceptionFlags.noPunchRequired)
    );

    let computedStatus = status;
    if (noPunchRequired && inMin === null && outMin === null && status === 'Present') {
      computedStatus = 'Present';
    } else if (status === 'Present' && inMin === null && outMin === null) {
      computedStatus = 'Absent';
    } else if ((status === 'Present' || status === 'Missed Punch') && inMin === null && outMin !== null) {
      computedStatus = 'In Punch Miss';
    } else if ((status === 'Present' || status === 'Missed Punch') && inMin !== null && outMin === null) {
      computedStatus = 'Out Punch Miss';
    }

    let totalMin = 0;
    let lateMin = 0;
    let earlyMin = 0;
    let extraMin = 0;

    if (inMin !== null && outMin !== null) {
      if ((isNight || r.night_shift_cross_midnight) && outMin < inMin) {
        outMin += 1440;
      }
      totalMin = Math.max(0, outMin - inMin);
      // Meal/break deduction is NOT subtracted from the daily row;
      // it is calculated in computeExecutiveSummary() & payroll calculation.

      // Opt-in Late In / Early Out per employee (OFF by default for Hourly & Executives)
      const trackLateEarly = Boolean(emp?.exceptionFlags?.trackLateEarly) && !noPunchRequired;
      const lateGrace = Number(r.exec_late_grace_minutes !== undefined ? r.exec_late_grace_minutes : 15);
      const earlyGrace = Number(r.exec_early_grace_minutes !== undefined ? r.exec_early_grace_minutes : 15);

      if (emp && emp.schedule) {
        const dn = this.dayName(row.date);
        const sched = emp.schedule[dn];
        if (sched && !sched.off) {
          const schedIn = this.parseTimeToMin(sched.in);
          let schedOut = this.parseTimeToMin(sched.out);
          if (isNight && schedOut !== null && schedIn !== null && schedOut < schedIn) schedOut += 1440;
          const skipSatEarly = dn === 'Sat' && (r.saturday_relaxed_out || emp.exceptionFlags?.satRelaxed);

          if (trackLateEarly) {
            if (schedIn !== null && (inMin - schedIn) > lateGrace) {
              lateMin = inMin - schedIn;
            }
            if (schedOut !== null && !skipSatEarly && (schedOut - outMin) > earlyGrace) {
              earlyMin = schedOut - outMin;
            }
          }

          const extraThreshold = Number(r.extra_work_min_minutes || 30);
          if (trackLateEarly && schedOut !== null && !skipSatEarly && (outMin - schedOut) >= extraThreshold) {
            extraMin = outMin - schedOut;
          }
        }
      }
    }

    // Company Holiday Leave (user-defined in Global Rules; opt-in per employee)
    const holiday = this.getHolidayForDate(row.date, r);
    const holidayEligible = Boolean(emp?.exceptionFlags?.holidayEligible);
    let isCompanyHoliday = false;
    let holidayName = '';
    if (holiday && holidayEligible && inMin === null && outMin === null &&
        (status === 'Present' || status === 'Absent' || status === 'Holiday' || status === '')) {
      isCompanyHoliday = true;
      holidayName = holiday.name || 'Company Holiday';
      computedStatus = 'Holiday';
      lateMin = 0;
      earlyMin = 0;
      extraMin = 0;
      if (Number(holiday.paidMinutes || 0) > 0) {
        totalMin = Math.round(Number(holiday.paidMinutes));
      } else {
        let schedMin = 0;
        if (emp && emp.schedule) {
          const dn = this.dayName(row.date);
          const sched = emp.schedule[dn];
          if (sched && !sched.off) {
            const sIn = this.parseTimeToMin(sched.in);
            let sOut = this.parseTimeToMin(sched.out);
            if (sIn !== null && sOut !== null) {
              if (sOut < sIn) sOut += 1440;
              schedMin = Math.max(0, sOut - sIn);
            }
          }
        }
        totalMin = schedMin > 0 ? schedMin : 480;
      }
    }

    const hasManualTotal = row.manualTotalMin !== undefined && row.manualTotalMin !== null && row.manualTotalMin !== '' && Number(row.manualTotalMin) >= 0;
    if (hasManualTotal) {
      totalMin = Math.round(Number(row.manualTotalMin));
    }

    const rawLateMin = lateMin;
    const rawEarlyMin = earlyMin;
    let lateWaiveReason = '';
    let earlyWaiveReason = '';
    if (waivedReason && typeof waivedReason === 'object') {
      lateWaiveReason = String(waivedReason.late || '').trim();
      earlyWaiveReason = String(waivedReason.early || '').trim();
    } else if (typeof waivedReason === 'string' && waivedReason.trim()) {
      lateWaiveReason = waivedReason.trim();
      earlyWaiveReason = waivedReason.trim();
    }
    const lateWaived = Boolean(lateWaiveReason) && rawLateMin > 0;
    const earlyWaived = Boolean(earlyWaiveReason) && rawEarlyMin > 0;
    if (lateWaived) lateMin = 0;
    if (earlyWaived) earlyMin = 0;

    return {
      status: computedStatus,
      isNight,
      totalMin,
      isTotalOverride: hasManualTotal,
      isCompanyHoliday,
      holidayName,
      lateMin,
      earlyMin,
      rawLateMin,
      rawEarlyMin,
      lateWaived,
      earlyWaived,
      lateWaiveReason,
      earlyWaiveReason,
      isWaived: lateWaived || earlyWaived,
      extraMin,
      noPunchRequired: Boolean(noPunchRequired)
    };
  },

  getCycleRules(cyc, liveRules) {
    const snap = cyc && cyc.payrollOverrides && cyc.payrollOverrides.__FROZEN_RULES__;
    if (snap && snap.rules && typeof snap.rules === 'object') return snap.rules;
    return liveRules || {};
  },

  getWaiverReasons(rules) {
    const raw = rules?.waiver_reasons_json;
    if (!raw) return [];
    try {
      const arr = Array.isArray(raw) ? raw : JSON.parse(String(raw));
      if (!Array.isArray(arr)) return [];
      return arr.map(x => String(x || '').trim()).filter(Boolean);
    } catch (_) {
      return [];
    }
  },

  isCycleFrozen(cyc) {
    return Boolean(cyc && cyc.payrollOverrides && cyc.payrollOverrides.__FROZEN_RULES__);
  },

  getCompanyHolidays(rules) {
    const raw = rules?.company_holidays_json;
    if (!raw) return [];
    let arr = raw;
    if (typeof raw === 'string') {
      try { arr = JSON.parse(raw); } catch (e) { return []; }
    }
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(h => h && /^\d{4}-\d{2}-\d{2}$/.test(String(h.date || '').trim()))
      .map(h => ({
        date: String(h.date).trim(),
        name: String(h.name || 'Company Holiday').trim(),
        paidMinutes: Math.max(0, Math.round(Number(h.paidMinutes || 0)))
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  },

  getHolidayForDate(dateStr, rules) {
    const d = String(dateStr || '').trim().slice(0, 10);
    if (!d) return null;
    const list = this.getCompanyHolidays(rules);
    return list.find(h => h.date === d) || null;
  },

  getMealDeductMinPerDay(emp) {
    const flags = emp?.exceptionFlags || {};
    if (flags.mealDeductMinutes !== undefined && flags.mealDeductMinutes !== '' && flags.mealDeductMinutes !== null) {
      return Math.max(0, Math.round(Number(flags.mealDeductMinutes) || 0));
    }
    return flags.hourlyMealDeduct30 ? 30 : 0;
  },

  computeExecutiveSummary(rows, emp, rules, waivedDaysMap = {}) {
    const r = Object.assign({}, window.DEMO_DATA.rules, rules || {});
    let totalWorkMin = 0, totalExtraMin = 0, totalLateMin = 0, totalEarlyMin = 0;
    let workedDays = 0, mealDeductDays = 0, holidayDays = 0, holidayMin = 0, ptoMin = 0, slMin = 0, lwpMin = 0;
    const holidayNames = [];
    const holidayEntries = [];
    const waivedEntries = [];

    rows.forEach(row => {
      const wr = (waivedDaysMap && row.date) ? (waivedDaysMap[row.date] || '') : '';
      const c = this.computeRow(row, emp, r, wr);
      if (c.isWaived) {
        waivedEntries.push({ date: String(row.date || ''), lateReason: c.lateWaiveReason, earlyReason: c.earlyWaiveReason, rawLateMin: c.rawLateMin, rawEarlyMin: c.rawEarlyMin });
      }
      totalWorkMin += c.totalMin;
      totalExtraMin += c.extraMin;
      totalLateMin += c.lateMin;
      totalEarlyMin += c.earlyMin;
      if (c.isCompanyHoliday) {
        holidayDays++;
        holidayMin += c.totalMin;
        const hn = String(c.holidayName || 'Company Holiday').trim();
        if (hn && !holidayNames.includes(hn)) holidayNames.push(hn);
        const hDate = String(row.date || '').trim();
        if (!holidayEntries.some(x => x.name === hn && x.date === hDate)) {
          holidayEntries.push({ name: hn, date: hDate, min: c.totalMin });
        }
      }
      if (c.totalMin > 0 || row.status === 'PTO' || row.status === 'SL' || c.isCompanyHoliday) workedDays++;
      if (c.totalMin >= 300 && !c.isCompanyHoliday) mealDeductDays++;
      ptoMin += Number(row.ptoMin || 0);
      slMin += Number(row.slMin || 0);
      lwpMin += Number(row.lwpMin || 0);
    });

    const mealDeductMinPerDay = this.getMealDeductMinPerDay(emp);
    const totalMealDeductMin = mealDeductMinPerDay > 0 ? (mealDeductDays * mealDeductMinPerDay) : 0;
    const netWorkMin = Math.max(0, totalWorkMin - totalMealDeductMin);

    const exemptMin = Number(r.exempt_minutes_per_cycle || 30);
    const grossVarianceMin = totalExtraMin - totalLateMin - totalEarlyMin;
    const appliedExemptMin = grossVarianceMin < 0 ? Math.min(exemptMin, Math.abs(grossVarianceMin)) : 0;
    const adjustedMin = grossVarianceMin < 0 ? (grossVarianceMin + appliedExemptMin) : grossVarianceMin;

    const cycleDays = Number(r.working_days_per_cycle || 12);
    const hourlyEquiv = emp?.payType === 'Hourly'
      ? Number(emp.rate || 0)
      : (Number(emp?.rate || 0) / (cycleDays * 9));
    const deductionAmount = adjustedMin < 0 ? Math.round((Math.abs(adjustedMin) / 60) * hourlyEquiv * 100) / 100 : 0;
    const mealDeductionAmount = totalMealDeductMin > 0 ? Math.round((totalMealDeductMin / 60) * hourlyEquiv * 100) / 100 : 0;

    return {
      workedDays,
      holidayDays,
      holidayMin,
      holidayNames,
      holidayEntries,
      waivedEntries,
      totalWorkMin,
      mealDeductMinPerDay,
      mealDeductDays,
      totalMealDeductMin,
      mealDeductionAmount,
      netWorkMin,
      totalExtraMin,
      totalLateMin,
      totalEarlyMin,
      exemptMin,
      appliedExemptMin,
      grossVarianceMin,
      adjustedMin,
      ptoMin,
      slMin,
      lwpMin,
      deductionAmount
    };
  },

  computePayrollLine(emp, timecards, rules, loans, override = {}) {
    const empRows = timecards.filter(t => String(t.empId) === String(emp.empId));
    const waivedDays = (override && override.waivedDays && typeof override.waivedDays === 'object') ? override.waivedDays : {};
    const summary = this.computeExecutiveSummary(empRows, emp, rules, waivedDays);
    const cycleDays = Number(rules.working_days_per_cycle || 12);

    let gross = 0;
    const isNoPunch = Boolean(
      emp.designation === 'Management' ||
      /management|home\s*office/i.test(String(emp.designation || '')) ||
      /home\s*office/i.test(String(emp.remarks || '')) ||
      (emp.exceptionFlags && emp.exceptionFlags.noPunchRequired)
    );
    if (emp.payType === 'Hourly') {
      // Show full raw totalWorkMin in Hours & Gross; meal deduction goes as negative Adjustment
      gross = Math.round((summary.totalWorkMin / 60) * Number(emp.rate || 0) * 100) / 100;
    } else if (isNoPunch) {
      gross = override.workedDays !== undefined
        ? Math.round((Number(emp.rate || 0) / cycleDays) * Number(override.workedDays) * 100) / 100
        : Number(emp.rate || 0);
    } else {
      const days = override.workedDays !== undefined ? Number(override.workedDays) : Math.min(cycleDays, Number(summary.workedDays || 0));
      gross = Math.round((Number(emp.rate || 0) / cycleDays) * days * 100) / 100;
    }

    const rawLateEarlyDed = emp?.exceptionFlags?.trackLateEarly ? Number(summary.deductionAmount || 0) : 0;
    const waiveReason = String(override.waiveReason || '').trim();
    const waiveLateEarly = Boolean(override.waiveLateEarly || waiveReason);
    const lateEarlyDed = waiveLateEarly ? 0 : rawLateEarlyDed;
    const mealDed = Number(summary.mealDeductionAmount || 0);
    const autoAdj = Math.round(-(lateEarlyDed + mealDed) * 100) / 100;

    // Short calculation summary for Payroll & Final Salary Sheet Remarks column
    const remarkParts = [];
    const hhmm = (m) => window.Fmt ? window.Fmt.minToHHMM(m) : `${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(m) % 60).padStart(2, '0')}`;
    const usd = (v) => '$' + Math.abs(Number(v || 0)).toFixed(2);
    if (summary.totalMealDeductMin > 0) {
      remarkParts.push(`Meal ded -${hhmm(summary.totalMealDeductMin)} (${summary.mealDeductDays}d×${summary.mealDeductMinPerDay}m = -${usd(mealDed)})`);
    }
    if (!waiveLateEarly && (summary.totalLateMin > 0 || summary.totalEarlyMin > 0 || summary.totalExtraMin > 0)) {
      const leBits = [];
      if (summary.totalLateMin > 0) leBits.push(`Late ${hhmm(summary.totalLateMin)}`);
      if (summary.totalEarlyMin > 0) leBits.push(`Early ${hhmm(summary.totalEarlyMin)}`);
      if (summary.totalExtraMin > 0) leBits.push(`Extra +${hhmm(summary.totalExtraMin)}`);
      if (summary.appliedExemptMin > 0) leBits.push(`Exempt +${hhmm(summary.appliedExemptMin)}`);
      const netStr = (summary.adjustedMin < 0 ? '-' : (summary.adjustedMin > 0 ? '+' : '')) + hhmm(Math.abs(summary.adjustedMin));
      const dedStr = lateEarlyDed > 0 ? ` (-${usd(lateEarlyDed)})` : '';
      remarkParts.push(`${leBits.join(', ')} → Net ${netStr}${dedStr}`);
    }
    const lvBits = [];
    if (summary.holidayDays > 0) {
      const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const fmtHolDate = (iso) => {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return String(iso || '');
        const d = parseInt(m[3], 10);
        const mon = _months[parseInt(m[2], 10) - 1] || m[2];
        return `${String(d).padStart(2, '0')} ${mon}, ${m[1]}`;
      };
      if (summary.holidayEntries && summary.holidayEntries.length) {
        lvBits.push(summary.holidayEntries.map(h => h.date ? `${h.name} Leave on ${fmtHolDate(h.date)}` : `${h.name} Leave`).join(', '));
      } else {
        const hLabel = (summary.holidayNames && summary.holidayNames.length) ? summary.holidayNames.join(', ') : `Holiday ${summary.holidayDays}d`;
        lvBits.push(`${hLabel} Leave`);
      }
    }
    if (summary.ptoMin > 0) lvBits.push(`PTO ${hhmm(summary.ptoMin)}`);
    if (summary.slMin > 0) lvBits.push(`SL ${hhmm(summary.slMin)}`);
    if (summary.lwpMin > 0) lvBits.push(`LWP ${hhmm(summary.lwpMin)}`);
    if (lvBits.length) remarkParts.push(lvBits.join(', '));

    const calcRemarks = remarkParts.join(' · ');
    const loanInstallment = (loans || [])
      .filter(l => String(l.EmpID) === String(emp.empId) && l.Active !== false && Number(l.Balance) > 0)
      .reduce((acc, l) => acc + Math.min(Number(l.InstallmentPerCycle || 0), Number(l.Balance || 0)), 0);

    const manualAdj = override.adjustment !== undefined ? Number(override.adjustment) : autoAdj;
    const loanDeduct = override.loanDeduct !== undefined ? Number(override.loanDeduct) : loanInstallment;
    const payable = Math.round((gross + manualAdj - loanDeduct) * 100) / 100;

    // Split logic: override > saved splitConfig in employee settings > legacy paymentMethod
    let payroll = 0, check = 0, cash = 0;
    const split = emp?.exceptionFlags?.splitConfig;
    const hasUnifiedSplit = split && split.method && ['Payroll', 'DD', 'Check', 'Cash'].includes(String(split.method));
    const hasSavedSplit = split && (split.payrollEnabled || split.checkEnabled);

    if (override.payroll !== undefined || override.check !== undefined) {
      payroll = Number(override.payroll || 0);
      check = Number(override.check || 0);
      cash = Math.round((payable - payroll - check) * 100) / 100;
    } else if (hasUnifiedSplit) {
      const m = String(split.method);
      const tType = String(split.thresholdType || 'amount');
      const tVal = Number(split.thresholdValue || 0);
      const cap = tVal > 0
        ? (tType === 'hours' ? Math.round(tVal * Number(emp.rate || 0) * 100) / 100 : tVal)
        : payable;
      if (m === 'Payroll' || m === 'DD') {
        payroll = Math.min(payable, cap);
        cash = Math.round((payable - payroll) * 100) / 100;
      } else if (m === 'Check') {
        check = Math.min(payable, cap);
        cash = Math.round((payable - check) * 100) / 100;
      } else {
        cash = payable;
      }
    } else if (hasSavedSplit) {
      const pOn = Boolean(split.payrollEnabled);
      const cOn = Boolean(split.checkEnabled);
      const pAmt = Number(split.payrollAmount || 0);
      const cAmt = Number(split.checkAmount || 0);

      if (pOn && !cOn) {
        // Fixed Payroll; if blank/0 and ticked -> FULL payable on Payroll
        payroll = pAmt > 0 ? Math.min(payable, pAmt) : payable;
        cash = Math.round((payable - payroll) * 100) / 100;
      } else if (cOn && !pOn) {
        // Fixed Check; if blank/0 and ticked -> FULL payable on Check
        check = cAmt > 0 ? Math.min(payable, cAmt) : payable;
        cash = Math.round((payable - check) * 100) / 100;
      } else {
        // Both Payroll and Check ticked
        if (pAmt > 0 && cAmt > 0) {
          payroll = pAmt;
          check = cAmt;
          cash = Math.round((payable - payroll - check) * 100) / 100;
        } else if (pAmt > 0 && cAmt === 0) {
          payroll = Math.min(payable, pAmt);
          check = Math.round((payable - payroll) * 100) / 100;
          cash = 0;
        } else if (cAmt > 0 && pAmt === 0) {
          check = Math.min(payable, cAmt);
          payroll = Math.round((payable - check) * 100) / 100;
          cash = 0;
        } else {
          payroll = payable;
          check = 0;
          cash = 0;
        }
      }
    } else if (emp.paymentMethod === 'Payroll' || emp.paymentMethod === 'DD') {
      payroll = Math.min(payable, Number(emp.payrollCap || payable));
      cash = Math.round((payable - payroll) * 100) / 100;
    } else if (emp.paymentMethod === 'Check') {
      check = payable;
    } else if (emp.paymentMethod === 'Split') {
      if (emp.payType === 'Hourly' && Number(emp.payrollCap) > 0) {
        const capPay = Number(emp.payrollCap) * Number(emp.rate || 0);
        check = Math.min(payable, Math.round(capPay * 100) / 100);
        cash = Math.round((payable - check) * 100) / 100;
      } else {
        payroll = Math.min(payable, Number(emp.payrollCap || 0));
        cash = Math.round((payable - payroll) * 100) / 100;
      }
    } else {
      cash = payable;
    }

    const payTag = payroll > 0
      ? ((split?.method === 'DD' || (!split?.method && emp.paymentMethod === 'DD')) ? 'DD' : 'Paycheck')
      : '';
    const finalCalcRemarks = [payTag, calcRemarks].filter(Boolean).join(' · ');

    return { emp, summary, gross,
      rawLateEarlyDed,
      waiveLateEarly,
      waiveReason,
      lateEarlyDeductionAmount: lateEarlyDed,
      mealDeductionAmount: mealDed,
      calcRemarks: finalCalcRemarks,
      fullRemarks: [finalCalcRemarks, String(override.remarks || '').trim()].filter(Boolean).join(' · '),
      autoAdj, manualAdj, loanDeduct, payable, payroll, check, cash,
      remarks: String(override.remarks || '') };
  }
};
