import { ApiError, apiUrl } from './client'
import type { ErrorResponse } from './types'
import type { AttendancePeriodStatus, AttendanceStatus, EmployeePayType, EmployeeStatus } from './hr-types'

export interface EmployeeProfile {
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
  mustChangePassword: boolean
  lastLoginAt?: string | null
}

export interface EmployeeSession {
  accessToken: string
  employee: EmployeeProfile
}

export interface EmployeeMonthlyTotals {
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

export interface EmployeeDailyEntry {
  id: number
  workDate: string
  shiftName: string
  shiftStandardHours: number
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
}

export interface EmployeePortalTimesheet {
  yearMonth: string
  periodStatus: AttendancePeriodStatus
  lockedAt?: string | null
  employee: EmployeeProfile
  summary: EmployeeMonthlyTotals
  records: EmployeeDailyEntry[]
}

const STORAGE_KEY = 'savoris.employee'
const listeners = new Set<(session: EmployeeSession | null) => void>()

export function loadEmployeeSession(): EmployeeSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as EmployeeSession
    return parsed?.accessToken && parsed?.employee?.id ? parsed : null
  } catch {
    return null
  }
}

let currentSession: EmployeeSession | null = loadEmployeeSession()

export function getEmployeeSession(): EmployeeSession | null {
  return currentSession
}

export function saveEmployeeSession(next: EmployeeSession | null) {
  try {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore private storage restrictions
  }
  currentSession = next
  listeners.forEach((fn) => fn(next))
}

export function onEmployeeSessionChange(listener: (session: EmployeeSession | null) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function request<T>(method: string, path: string, body?: unknown, auth = false): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth && currentSession?.accessToken) {
    headers.Authorization = `Bearer ${currentSession.accessToken}`
  }

  const res = await fetch(apiUrl(path), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  const json = text ? (JSON.parse(text) as T & ErrorResponse) : undefined
  if (!res.ok) {
    if (
      auth
      && ((res.status === 401 && json?.code !== 'INVALID_CREDENTIALS')
        || (res.status === 403 && json?.code === 'ACCOUNT_LOCKED'))
    ) {
      saveEmployeeSession(null)
    }
    throw new ApiError(res.status, json)
  }
  return json as T
}

export async function employeeLogin(identifier: string, password: string): Promise<EmployeeSession> {
  const res = await request<EmployeeSession>('POST', '/employee/auth/login', { identifier, password })
  saveEmployeeSession(res)
  return res
}

export function employeeLogout() {
  saveEmployeeSession(null)
}

export async function fetchEmployeeMe(): Promise<EmployeeProfile> {
  const profile = await request<EmployeeProfile>('GET', '/employee/me', undefined, true)
  if (currentSession) {
    saveEmployeeSession({ ...currentSession, employee: profile })
  }
  return profile
}

export async function changeEmployeePassword(currentPassword: string, newPassword: string): Promise<void> {
  await request<void>('PUT', '/employee/me/password', { currentPassword, newPassword }, true)
  if (currentSession) {
    saveEmployeeSession({
      ...currentSession,
      employee: { ...currentSession.employee, mustChangePassword: false },
    })
  }
}

export function fetchEmployeeTimesheet(yearMonth: string): Promise<EmployeePortalTimesheet> {
  const q = new URLSearchParams({ yearMonth })
  return request<EmployeePortalTimesheet>('GET', `/employee/me/timesheet?${q}`, undefined, true)
}
