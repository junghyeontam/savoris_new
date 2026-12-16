// Responses of the admin screens added with the role & approval model
import type { ReservationResponse, TableResponse } from './types'

/** A table with its party and the booking that holds it (computed from booking times) */
export type TableView = Omit<TableResponse, 'status'> & {
  status?: 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'AWAITING_PAYMENT' | 'CLEANING' | 'MAINTENANCE'
  activeSessionId?: number
  upcomingReservationId?: number
  upcomingReservationAt?: string
  upcomingReservationName?: string
  upcomingReservationGuests?: number
  reservedNow?: boolean
}

export type ReservationView = Omit<ReservationResponse, 'status'> & {
  status?: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'SEATED' | 'COMPLETED' | 'CANCELLED' | 'REJECTED' | 'NO_SHOW' | 'EXPIRED'
  durationMinutes?: number
  endsAt?: string
  holdExpiresAt?: string
  source?: 'STAFF' | 'ONLINE'
  statusReason?: string
  checkedInAt?: string
  seatedAt?: string
  completedAt?: string
  diningSessionId?: number
}

export interface ReservationHistoryLine {
  fromStatus?: string
  toStatus: string
  changedBy?: number
  changedByName?: string
  reason?: string
  changedAt: string
}

export interface OpeningWindow { dayOfWeek: number; openTime: string; closeTime: string }
export interface OpeningHours { branchId: number; usingDefault: boolean; windows: OpeningWindow[] }
export interface BranchClosure { id: number; date: string; reason?: string; activeReservations: number }
export interface ReservationPolicy {
  branchId: number; slotMinutes: number; durationMinutes: number; capacity?: number | null
  effectiveCapacity: number; pendingHoldMinutes: number; noShowGraceMinutes: number
}

/** One role a staff member holds in one scope (GET/POST/DELETE /staff/{id}/assignments) */
export interface RoleAssignmentResponse {
  id: number
  staffId: number
  role: string
  roleName: string
  scopeType: 'GLOBAL' | 'BRANCH' | 'REGION' | 'DEPARTMENT' | 'ASSIGNED' | 'OWN'
  branchId?: number | null
  source: string
  status: 'ACTIVE' | 'INACTIVE' | 'REVOKED'
  /** ACTIVE and inside its validity window right now */
  effective: boolean
  /** Mirrors the role on the staff profile; changed through the edit form, not here */
  primary: boolean
  validFrom: string
  validTo?: string | null
  createdBy?: number | null
  revokedAt?: string | null
  revokedBy?: number | null
}

export interface ApprovalResponse {
  id: number
  branchId: number
  type: 'VOID_ITEM' | 'DISCOUNT' | 'REFUND'
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXECUTED' | 'FAILED'
  executedAt?: string
  executionResult?: string
  refundId?: number
  orderId?: number
  orderCode?: string
  tableName?: string
  orderItemId?: number
  itemName?: string
  quantity?: number
  paymentId?: number
  discountPercent?: number
  amount?: number
  reason: string
  requestedBy: number
  requestedByName?: string
  requestedByRole?: string
  requestedAt: string
  decidedBy?: number
  decidedByName?: string
  decidedAt?: string
  decisionNote?: string
}

export interface RefundResponse {
  id: number; paymentId: number; orderId: number; amount: number; method: string
  status: 'REQUESTED' | 'APPROVED' | 'PROCESSING' | 'REFUNDED' | 'REJECTED' | 'FAILED'
  reason: string; requestedAt: string; refundedAt?: string; externalReference?: string; failureReason?: string
}

export interface InvoiceResponse {
  paymentId: number
  orderId: number
  orderCode: string
  branchId: number
  branchCode?: string
  orderType: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'
  tableName?: string
  subtotal: number
  discount: number
  vatAmount: number
  amount: number
  method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET'
  status: 'PENDING' | 'PAID' | 'REFUNDED'
  referenceCode?: string
  cashierId?: number
  cashierName?: string
  paidAt: string
  refundedAt?: string
  refundedByName?: string
  /** Refunded so far (partial refunds included) */
  refundedAmount?: number
  /** Refunds asked, approved or being sent back */
  refundPendingAmount?: number
}

export interface CashSessionResponse {
  id: number
  branchId: number
  cashierId: number
  cashierName?: string
  openedAt: string
  openingCash: number
  closedAt?: string
  invoiceCount: number
  totalCash: number
  totalCard: number
  totalTransfer: number
  totalOther: number
  expectedCash: number
  countedCash?: number
  difference?: number
  note?: string
}

export interface OrderVietQrResponse {
  orderId: number
  orderCode: string
  orderTotal: number
  amount: number
  transferContent: string
  configured: boolean
  dynamicQr: boolean
  qrUrl?: string | null
  bank?: string | null
  accountNumber?: string | null
  accountName?: string | null
  autoConfirm: boolean
  partial: boolean
  paid: boolean
  transferClaimedAt?: string | null
}

export interface AlertResponse {
  type: string
  severity: 'warning' | 'critical'
  branchId?: number
  branchName?: string
  staffId?: number
  message: string
}

export interface OverviewBranchRow {
  branchId: number
  code: string
  name: string
  status: string
  revenueToday: number
  openOrders: number
  completedToday: number
  tablesInUse: number
  tablesTotal: number
  reservationsToday: number
  kitchenLoadPercent: number
  kitchenStatus: 'NORMAL' | 'BUSY' | 'OVERLOADED'
  voidRequests: number
  discountRequests: number
  takeawayEnabled: boolean
  acceptingTakeaway: boolean
}

export interface OverviewResponse {
  generatedAt: string
  branchId?: number
  revenueToday: number
  revenueYesterday: number
  openOrders: number
  reservationsToday: number
  attentionCount: number
  branches: OverviewBranchRow[]
  alerts: AlertResponse[]
}

export interface ReportTotals { gross: number; discount: number; refunds: number; net: number; invoices: number; averageBill: number }

export interface ReportResponse {
  from: string
  to: string
  group: 'DAY' | 'WEEK' | 'MONTH'
  branchId?: number
  totals: ReportTotals
  previous?: ReportTotals | null
  series: { start: string; label: string; gross: number; discount: number; refunds: number; net: number; invoices: number }[]
  byBranch: { branchId: number; code: string; name: string; gross: number; discount: number; refunds: number; net: number; invoices: number }[]
  byPaymentMethod: { method: string; amount: number; invoices: number }[]
  byDish: { menuItemId: number; name: string; category: string; quantity: number; amount: number }[]
  byCategory: { category: string; quantity: number; amount: number }[]
  byHour: { hour: number; net: number; invoices: number }[]
  byOrderType: { orderType: string; net: number; invoices: number }[]
}

export interface AuditLogResponse {
  id: number
  staffId?: number
  staffName?: string
  actorRole?: string
  branchId?: number
  action: string
  entityType: string
  entityId: number
  oldValue?: string
  newValue?: string
  note?: string
  byOwner: boolean
  createdAt: string
}

export interface ProfitReportResponse {
  from: string
  to: string
  branchId?: number
  summary: {
    netRevenue: number
    dishCogs: number
    wasteCost: number
    totalCost: number
    grossProfit: number
    grossMarginPercent: number
    itemsWithCost: number
    totalItems: number
    costCoveragePercent: number
  }
  byBranch: {
    branchId: number
    code: string
    name: string
    netRevenue: number
    dishCogs: number
    wasteCost: number
    grossProfit: number
    grossMarginPercent: number
  }[]
  byDish: {
    menuItemId: number
    name: string
    category: string
    quantity: number
    revenue: number
    cogs: number
    grossProfit: number
    grossMarginPercent: number
    costKnown: boolean
  }[]
}

export interface InventoryBatchResponse {
  id: number
  branchId: number
  ingredientId: number
  ingredientName?: string
  unit?: string
  purchaseOrderId?: number
  stockTransferId?: number
  batchCode: string
  receivedQuantity: number
  remainingQuantity: number
  unitCost: number
  expiryDate?: string
  expired: boolean
  receivedAt: string
}

export interface StockTransferResponse {
  id: number
  code: string
  fromBranchId: number
  fromBranchName?: string
  toBranchId: number
  toBranchName?: string
  status: 'REQUESTED' | 'APPROVED' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED'
  note?: string
  requestedAt: string
  dispatchedAt?: string
  receivedAt?: string
  items: {
    id: number
    ingredientId: number
    ingredientName?: string
    unit?: string
    requestedQuantity: number
    dispatchedQuantity?: number
    receivedQuantity?: number
    unitCostSnapshot?: number
    expiryDate?: string
  }[]
}

export interface StockMovementResponse {
  id: number
  branchId: number
  branchName?: string | null
  ingredientId: number
  ingredientName?: string | null
  unit?: string | null
  type: 'IMPORT' | 'EXPORT_USAGE' | 'EXPORT_KITCHEN' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'WASTE' | 'ADJUSTMENT'
  quantity: number
  unitCost?: number | null
  purchaseOrderId?: number | null
  orderId?: number | null
  relatedBranchId?: number | null
  note?: string | null
  createdBy?: number | null
  createdByName?: string | null
  createdAt: string
}

export interface WaitlistEntryResponse {
  id: number
  branchId: number
  guestName: string
  guestPhone: string
  guestCount: number
  note?: string
  status: 'WAITING' | 'NOTIFIED' | 'SEATED' | 'CANCELLED' | 'EXPIRED'
  queuePosition: number
  createdAt: string
  notifiedAt?: string
  seatedAt?: string
}
