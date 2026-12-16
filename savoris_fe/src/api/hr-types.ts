export type EmployeePayType = 'PER_SHIFT' | 'HOURLY'
export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED'
export type AttendanceStatus = 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT_EXCUSED' | 'ABSENT_UNEXCUSED'
export type AttendancePeriodStatus = 'OPEN' | 'LOCKED'

export interface HrEmployeeView {
  id: number
  branchId: number
  branchCode?: string
  branchName?: string
  code: string
  fullName: string
  phone?: string | null
  position: string
  payType: EmployeePayType
  baseRate: number
  overtimeMultiplier: number
  hireDate: string
  terminatedAt?: string | null
  status: EmployeeStatus
  portalEnabled: boolean
  hasPassword: boolean
  mustChangePassword: boolean
  lastLoginAt?: string | null
  notes?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface HrWorkShiftView {
  id: number
  branchId: number
  branchCode?: string
  branchName?: string
  name: string
  startTime: string
  endTime: string
  standardHours: number
  workUnits: number
  active: boolean
  createdAt?: string
  updatedAt?: string
}

export interface HrAttendanceRecordView {
  id: number
  branchId: number
  employeeId: number
  employeeCode?: string
  employeeName?: string
  position?: string
  shiftId: number
  shiftName: string
  shiftStandardHours: number
  shiftWorkUnits?: number
  workDate: string
  status: AttendanceStatus
  workUnits: number
  workedHours: number
  overtimeHours: number
  lateMinutes: number
  payTypeSnapshot: EmployeePayType
  rateSnapshot: number
  overtimeMultiplierSnapshot: number
  regularPayAmount: number
  overtimePayAmount: number
  totalPayAmount: number
  note?: string | null
  markedByStaffId?: number | null
  markedByName?: string | null
  updatedAt?: string
}

export interface HrPeriodView {
  id?: number | null
  branchId: number
  branchCode?: string
  branchName?: string
  yearMonth: string
  status: AttendancePeriodStatus
  lockedByStaffId?: number | null
  lockedByName?: string | null
  lockedAt?: string | null
  reopenedByStaffId?: number | null
  reopenedByName?: string | null
  reopenedAt?: string | null
  reopenReason?: string | null
}

export interface HrDailyAttendanceBoard {
  date: string
  yearMonth: string
  branchId: number
  branchCode?: string
  branchName?: string
  period: HrPeriodView
  shifts: HrWorkShiftView[]
  employees: HrEmployeeView[]
  records: HrAttendanceRecordView[]
}

export interface HrBulkAttendanceResult {
  createdCount: number
  skippedCount: number
  records: HrAttendanceRecordView[]
}

export interface HrTimesheetEmployeeRow {
  employeeId: number
  branchId: number
  branchCode?: string
  branchName?: string
  code: string
  fullName: string
  position: string
  status: EmployeeStatus
  payType: EmployeePayType
  baseRate: number
  overtimeMultiplier: number
  hireDate: string
  terminatedAt?: string | null
  presentCount: number
  lateCount: number
  halfDayCount: number
  absentExcusedCount: number
  absentUnexcusedCount: number
  totalLateMinutes: number
  totalWorkUnits: number
  totalWorkedHours: number
  totalOvertimeHours: number
  regularPayAmount: number
  overtimePayAmount: number
  totalPayAmount: number
}

export interface HrTimesheetSummary {
  employeeCount: number
  totalMarks: number
  totalLateCount: number
  totalLateMinutes: number
  totalAbsenceCount: number
  totalWorkUnits: number
  totalWorkedHours: number
  totalOvertimeHours: number
  totalRegularPay: number
  totalOvertimePay: number
  totalEstimatedPay: number
}

export interface HrMonthlyTimesheetReport {
  yearMonth: string
  branchId?: number | null
  periods: HrPeriodView[]
  summary: HrTimesheetSummary
  rows: HrTimesheetEmployeeRow[]
}

export interface HrEmployeeMonthlyDetail {
  yearMonth: string
  employee: HrEmployeeView
  period: HrPeriodView
  summary: HrTimesheetEmployeeRow
  records: HrAttendanceRecordView[]
}

export const EMPLOYEE_PAY_TYPE_LABEL: Record<EmployeePayType, string> = {
  PER_SHIFT: 'Theo ca',
  HOURLY: 'Theo giờ',
}

export const EMPLOYEE_STATUS_LABEL: Record<EmployeeStatus, string> = {
  ACTIVE: 'Đang làm',
  ON_LEAVE: 'Tạm nghỉ',
  TERMINATED: 'Đã nghỉ việc',
}

export const ATTENDANCE_STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: 'Có mặt (đủ ca)',
  LATE: 'Đi muộn',
  HALF_DAY: 'Làm nửa ca',
  ABSENT_EXCUSED: 'Nghỉ có phép',
  ABSENT_UNEXCUSED: 'Nghỉ không phép',
}
