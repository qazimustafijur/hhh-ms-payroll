/**
 * js/rulesEngine.js
 * Pure calculation module for Day & MS Night shifts, waivers, Extra Work offset,
 * Executive total calculation summary, and Payroll/Check/Cash splits.
 */
window.RulesEngine = {
  parseTimeToMin(str) {
    if (!str) return null;
    const s = String(str).trim().toUpperCase();
    const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/);
    if (ampm) {
      let h = parseInt(ampm[1], 10);
      const m = parseInt(ampm[2], 10);
      if (ampm[4] === 'PM' && h < 12) h += 12;
      if (ampm[4] === 'AM' && h === 12) h = 0;
      return h * 60 + m;
    }
    const hm = s.match(/^(\d{1,2}):(\d{2})/);
    if (!hm) return null;
    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10);
  },

  dayName(dateStr) {
    const d = new Date(dateStr + 'T12:00:00');
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] || 'Mon';
  },

  /**
   * Compute metrics for a single daily timecard row.
   * Handles MS Night Shift cross-midnight (+1440 min when out < in).
   */
  computeRow(row, emp, rules) {
    const r = Object.assign({}, window.DEMO_DATA.rules, rules || {});
    const status = String(row.status || 'Present');
    const isNight = String(row.shiftType || emp?.shiftType || 'Day').toLowerCase() === 'night';
    const inMin = this.parseTimeToMin(row.clockIn);
    let outMin = this.parseTimeToMin(row.clockOut);

    // Management & Home Office staff may not have biometric punches
    const noPunchRequired = emp && (
      /management|home\s*office/i.test(String(emp.designation || '')) ||
      /home\s*office/i.test(String(emp.remarks || '')) ||
      Boolean(emp.exceptionFlags && emp.exceptionFlags.noPunchRequired)
    );

    // Infer status if blank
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
      // Cross-midnight handling for MS Night Shift
      if ((isNight || r.night_shift_cross_midnight) && outMin < inMin) {
        outMin += 1440;
      }
      totalMin = Math.max(0, outMin - inMin);

      // Hourly 30-min meal deduction flag (e.g. Benedict-type rule)
      if (emp?.exceptionFlags?.hourlyMealDeduct30 && totalMin >= 300) {
        totalMin = Math.max(0, totalMin - 30);
      }

      // Schedule-based Late In / Early Out / Extra Work (for Executives; Management/Home Office exempt)
      const isExec = emp && /executive/i.test(String(emp.designation || '')) && !noPunchRequired;
      const lateGrace = Number(r.exec_late_grace_minutes !== undefined ? r.exec_late_grace_minutes : 15);
      const earlyGrace = Number(r.exec_early_grace_minutes !== undefined ? r.exec_early_grace_minutes : 15);
      if (isExec && emp.schedule) {
        const dn = this.dayName(row.date);
        const sched = emp.schedule[dn];
        if (sched && !sched.off) {
          const schedIn = this.parseTimeToMin(sched.in);
          let schedOut = this.parseTimeToMin(sched.out);
          if (isNight && schedOut !== null && schedIn !== null && schedOut < schedIn) schedOut += 1440;

          if (schedIn !== null && (inMin - schedIn) > lateGrace) {
            lateMin = inMin - schedIn;
          }

          const skipSatEarly = dn === 'Sat' && (r.saturday_relaxed_out || emp.exceptionFlags?.satRelaxed);
          if (schedOut !== null && !skipSatEarly && (schedOut - outMin) > earlyGrace) {
            earlyMin = schedOut - outMin;
          }

          const extraThreshold = Number(r.extra_work_min_minutes || 30);
          if (schedOut !== null && !skipSatEarly && (outMin - schedOut) >= extraThreshold) {
            extraMin = outMin - schedOut;
          }
        }
      }
    }

    return {
      status: computedStatus,
      isNight,
      totalMin,
      lateMin,
      earlyMin,
      extraMin,
      noPunchRequired: Boolean(noPunchRequired)
    };
  },

  /**
   * Executive Total Calculation Summary (shown BELOW the individual report when toggled ON).
   * Exact logic:
   *   Total Extra Hours - Total Late In - Total Early Out = Gross Variance
   *   Apply Per-Cycle Exempt Waiver (positive cushion against shortfall) = Adjusted Hours
   */
  computeExecutiveSummary(rows, emp, rules) {
    const r = Object.assign({}, window.DEMO_DATA.rules, rules || {});
    let totalWorkMin = 0, totalExtraMin = 0, totalLateMin = 0, totalEarlyMin = 0;
    let workedDays = 0, ptoMin = 0, slMin = 0, lwpMin = 0;

    rows.forEach(row => {
      const c = this.computeRow(row, emp, r);
      totalWorkMin += c.totalMin;
      totalExtraMin += c.extraMin;
      totalLateMin += c.lateMin;
      totalEarlyMin += c.earlyMin;
      if (c.totalMin > 0 || row.status === 'PTO' || row.status === 'SL') workedDays++;
      ptoMin += Number(row.ptoMin || 0);
      slMin += Number(row.slMin || 0);
      lwpMin += Number(row.lwpMin || 0);
    });

    const exemptMin = Number(r.exempt_minutes_per_cycle || 30);
    const grossVarianceMin = totalExtraMin - totalLateMin - totalEarlyMin;
    // Exempt waiver cushions negative variance only (cannot turn positive into extra payout)
    const appliedExemptMin = grossVarianceMin < 0 ? Math.min(exemptMin, Math.abs(grossVarianceMin)) : 0;
    const adjustedMin = grossVarianceMin < 0 ? (grossVarianceMin + appliedExemptMin) : grossVarianceMin;

    const cycleDays = Number(r.working_days_per_cycle || 12);
    const hourlyEquiv = emp?.payType === 'Hourly'
      ? Number(emp.rate || 0)
      : (Number(emp?.rate || 0) / (cycleDays * 9));
    const deductionAmount = adjustedMin < 0 ? Math.round((Math.abs(adjustedMin) / 60) * hourlyEquiv * 100) / 100 : 0;

    return {
      workedDays,
      totalWorkMin,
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
    const summary = this.computeExecutiveSummary(empRows, emp, rules);
    const cycleDays = Number(rules.working_days_per_cycle || 12);

    let gross = 0;
    if (emp.payType === 'Hourly') {
      gross = Math.round((summary.totalWorkMin / 60) * Number(emp.rate || 0) * 100) / 100;
    } else if (emp.designation === 'Management') {
      gross = Number(emp.rate || 0);
    } else {
      const days = override.workedDays !== undefined ? Number(override.workedDays) : Math.min(cycleDays, summary.workedDays || cycleDays);
      gross = Math.round((Number(emp.rate || 0) / cycleDays) * days * 100) / 100;
    }

    const autoAdj = emp.designation === 'Executive' ? -summary.deductionAmount : 0;
    const loanInstallment = (loans || [])
      .filter(l => String(l.EmpID) === String(emp.empId) && l.Active !== false && Number(l.Balance) > 0)
      .reduce((acc, l) => acc + Math.min(Number(l.InstallmentPerCycle || 0), Number(l.Balance || 0)), 0);

    const manualAdj = override.adjustment !== undefined ? Number(override.adjustment) : autoAdj;
    const loanDeduct = override.loanDeduct !== undefined ? Number(override.loanDeduct) : loanInstallment;
    const payable = Math.round((gross + manualAdj - loanDeduct) * 100) / 100;

    // Split defaults: Payroll / Check / Cash
    let payroll = 0, check = 0, cash = 0;
    if (override.payroll !== undefined || override.check !== undefined) {
      payroll = Number(override.payroll || 0);
      check = Number(override.check || 0);
      cash = Math.round((payable - payroll - check) * 100) / 100;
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

    return { emp, summary, gross, autoAdj, manualAdj, loanDeduct, payable, payroll, check, cash, remarks: override.remarks || '' };
  }
};
