/**
 * js/demoData.js
 * Synthetic placeholder records for safe GitHub Pages demo mode.
 * Real HHH & MS employee data belongs ONLY in your private Admin-only Google Sheet.
 */
window.DEMO_DATA = {
  rules: {
    exempt_minutes_per_cycle: 30,
    waiver_max_instances: 2,
    exec_late_grace_minutes: 15,
    exec_early_grace_minutes: 15,
    extra_work_min_minutes: 30,
    saturday_relaxed_out: true,
    night_shift_cross_midnight: true,
    ot_threshold_weekly_hours: 40,
    ot_multiplier: 1.5,
    payroll_max_hours_per_cycle: 80,
    working_days_per_cycle: 12,
    show_exec_calc_default: true,
    max_leave_offset_minutes: 60,
    max_leave_daily_minutes: 0,
    company_holidays_json: '[]',
    waiver_reasons_json: '[]'
  },
  employees: [
    {
      empId: '1001', fullName: 'Sample Executive A', cloudName: 'Sample Executive A',
      company: 'HHH', shiftType: 'Day', designation: 'Executive', payType: 'CycleFixed',
      rate: 2200, payrollCap: 986, paymentMethod: 'Split', status: 'Active',
      exceptionFlags: { satRelaxed: true, salesManualOut: false, hourlyMealDeduct30: false },
      schedule: {
        Mon: { in: '09:00', out: '18:00', off: false }, Tue: { in: '09:00', out: '18:00', off: false },
        Wed: { in: '09:00', out: '18:00', off: false }, Thu: { in: '09:00', out: '18:00', off: false },
        Fri: { in: '09:00', out: '18:00', off: false }, Sat: { in: '09:00', out: '17:00', off: false },
        Sun: { in: '', out: '', off: true }
      },
      remarks: 'Demo executive record'
    },
    {
      empId: '1004', fullName: 'Sample Executive B', cloudName: 'Sample Executive B',
      company: 'HHH', shiftType: 'Day', designation: 'Executive', payType: 'CycleFixed',
      rate: 1600, payrollCap: 0, paymentMethod: 'Check', status: 'Active',
      exceptionFlags: { satRelaxed: true, salesManualOut: false, hourlyMealDeduct30: false },
      schedule: {
        Mon: { in: '09:00', out: '18:00', off: false }, Tue: { in: '08:00', out: '17:00', off: false },
        Wed: { in: '08:00', out: '17:00', off: false }, Thu: { in: '09:00', out: '18:00', off: false },
        Fri: { in: '08:00', out: '17:00', off: false }, Sat: { in: '08:00', out: '16:00', off: false },
        Sun: { in: '', out: '', off: true }
      },
      remarks: 'Variable Mon/Thu 9 AM schedule example'
    },
    {
      empId: '10020', fullName: 'Sample Worker HHH', cloudName: 'Sample Worker HHH',
      company: 'HHH', shiftType: 'Day', designation: 'Hourly', payType: 'Hourly',
      rate: 19, payrollCap: 72, paymentMethod: 'Split', status: 'Active',
      exceptionFlags: { satRelaxed: false, salesManualOut: false, hourlyMealDeduct30: false },
      schedule: {
        Mon: { in: '06:00', out: '14:30', off: false }, Tue: { in: '06:00', out: '14:30', off: false },
        Wed: { in: '06:00', out: '14:30', off: false }, Thu: { in: '06:00', out: '14:30', off: false },
        Fri: { in: '06:00', out: '14:30', off: false }, Sat: { in: '06:00', out: '14:30', off: false },
        Sun: { in: '', out: '', off: true }
      },
      remarks: 'Hourly worker with check/cash split'
    },
    {
      empId: '2003', fullName: 'Sample Night Worker MS', cloudName: 'Sample Night Worker MS',
      company: 'MS', shiftType: 'Night', designation: 'Hourly', payType: 'Hourly',
      rate: 18, payrollCap: 70, paymentMethod: 'Check', status: 'Active',
      exceptionFlags: { satRelaxed: false, salesManualOut: false, hourlyMealDeduct30: false },
      schedule: {
        Mon: { in: '23:00', out: '07:00', off: false }, Tue: { in: '23:00', out: '07:00', off: false },
        Wed: { in: '23:00', out: '07:00', off: false }, Thu: { in: '23:00', out: '07:00', off: false },
        Fri: { in: '23:00', out: '07:00', off: false }, Sat: { in: '23:00', out: '07:00', off: false },
        Sun: { in: '', out: '', off: true }
      },
      remarks: 'Overnight MS Night Shift (cross-midnight)'
    }
  ],
  cycles: [
    {
      CycleID: 'HHH_20261207_20261220', Company: 'HHH', PeriodType: 'biweekly',
      StartDate: '2026-12-07', EndDate: '2026-12-20', PayDate: '2026-12-23',
      Status: 'DRAFT', TabName: 'Cycle_HHH_20261207_20261220',
      TotalGross: 0, TotalAdj: 0, TotalPayable: 0, TotalPayroll: 0, TotalCheck: 0, TotalCash: 0,
      CreatedBy: 'maker@example.com'
    }
  ],
  cycleDetails: {
    HHH_20261207_20261220: {
      cycleId: 'HHH_20261207_20261220',
      company: 'HHH',
      periodType: 'biweekly',
      startDate: '2026-12-07',
      endDate: '2026-12-20',
      payDate: '2026-12-23',
      status: 'DRAFT',
      createdBy: 'maker@example.com',
      timecards: [
        { empId: '1001', fullName: 'Sample Executive A', company: 'HHH', date: '2026-12-07', shiftType: 'Day', clockIn: '09:42', clockOut: '18:05', status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: 'Late In demo' },
        { empId: '1001', fullName: 'Sample Executive A', company: 'HHH', date: '2026-12-08', shiftType: 'Day', clockIn: '08:58', clockOut: '19:00', status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: 'Extra Work 1h' },
        { empId: '1001', fullName: 'Sample Executive A', company: 'HHH', date: '2026-12-09', shiftType: 'Day', clockIn: '09:15', clockOut: '17:40', status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: '' },
        { empId: '1004', fullName: 'Sample Executive B', company: 'HHH', date: '2026-12-07', shiftType: 'Day', clockIn: '09:05', clockOut: '18:02', status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: '' },
        { empId: '10020', fullName: 'Sample Worker HHH', company: 'HHH', date: '2026-12-07', shiftType: 'Day', clockIn: '06:00', clockOut: '16:30', status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: '' },
        { empId: '10020', fullName: 'Sample Worker HHH', company: 'HHH', date: '2026-12-08', shiftType: 'Day', clockIn: '06:05', clockOut: '', status: 'Missed Punch', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: 'Out punch missing' },
        { empId: '2003', fullName: 'Sample Night Worker MS', company: 'MS', date: '2026-12-07', shiftType: 'Night', clockIn: '23:02', clockOut: '07:10', status: 'Present', ptoMin: 0, slMin: 0, lwpMin: 0, remarks: 'Cross-midnight Night Shift' }
      ],
      payrollOverrides: {}
    }
  },
  pendingChanges: [],
  loans: [
    { LoanID: 'L-01', EmpID: '1001', EmployeeName: 'Sample Executive A', Company: 'HHH', Label: 'Equipment Deduction', TotalAmount: 500, InstallmentPerCycle: 50, TotalPaid: 100, Balance: 400, Active: true }
  ],
  leaveLedger: [
    { LeaveID: 'LV-01', CycleID: 'HHH_20261207_20261220', PayPeriod: '12-07-2026 to 12-20-2026', Date: '2026-12-09', EmpID: '1001', EmployeeName: 'Sample Executive A', Company: 'HHH', Category: 'Exempt', LeaveType: 'PTO', Hours: 8, ApprovalStatus: 'Application', Remarks: 'Planned leave' },
    { LeaveID: 'LV-02', CycleID: 'HHH_20261207_20261220', PayPeriod: '12-07-2026 to 12-20-2026', Date: '2026-12-12', EmpID: '1001', EmployeeName: 'Sample Executive A', Company: 'HHH', Category: 'Exempt', LeaveType: 'SL', Hours: 4, ApprovalStatus: 'Application', Remarks: 'Medical appointment' },
    { LeaveID: 'LV-03', CycleID: 'HHH_20261207_20261220', PayPeriod: '12-07-2026 to 12-20-2026', Date: '2026-12-14', EmpID: '1004', EmployeeName: 'Sample Executive B', Company: 'HHH', Category: 'Exempt', LeaveType: 'LWP', Hours: 8, ApprovalStatus: 'No Application', Remarks: 'Unplanned absence' },
    { LeaveID: 'LV-04', CycleID: 'MS_20261207_20261220', PayPeriod: '12-07-2026 to 12-20-2026', Date: '2026-12-10', EmpID: '2003', EmployeeName: 'Sample Night Worker MS', Company: 'MS', Category: 'Non-exempt', LeaveType: 'LWP', Hours: 8, ApprovalStatus: 'No Application', Remarks: 'Night shift absence' }
  ],
  users: [
    { email: 'admin@example.com', name: 'Demo Admin', role: 'ADMIN', companyScope: 'BOTH', active: true, updatedAt: '2026-12-22T10:00:00' },
    { email: 'approver.hhh@example.com', name: 'HHH Approver', role: 'APPROVER', companyScope: 'HHH', active: true, updatedAt: '2026-12-22T10:00:00' },
    { email: 'checker.hhh@example.com', name: 'HHH Checker', role: 'CHECKER', companyScope: 'HHH', active: true, updatedAt: '2026-12-22T10:00:00' },
    { email: 'maker.hhh@example.com', name: 'HHH Maker', role: 'MAKER', companyScope: 'HHH', active: true, updatedAt: '2026-12-22T10:00:00' },
    { email: 'maker.ms@example.com', name: 'MS Maker', role: 'MAKER', companyScope: 'MS', active: true, updatedAt: '2026-12-22T10:00:00' }
  ],
  auditLog: [
    { Timestamp: '2026-12-22T10:00:00', UserEmail: 'maker@example.com', Role: 'MAKER', EntityType: 'CYCLE', EntityID: 'HHH_20261207_20261220', Action: 'CREATE', OldValue: '', NewValue: 'DRAFT', Reason: 'Demo initialized' }
  ]
};
