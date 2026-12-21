// Generated from the backend OpenAPI spec (/v3/api-docs) by scripts/gen-api-types.mjs. Do not edit by hand.

export interface AuditLogResponse {
  id?: number;
  staffId?: number;
  branchId?: number;
  action?: string;
  entityType?: string;
  entityId?: number;
  oldValue?: string;
  newValue?: string;
  createdAt?: string;
}

export interface AddOrderItemsRequest {
  items: OrderItemRequest[];
}

export interface AreaRequest {
  name: string;
  floorName?: string;
  floorSortOrder?: number;
}

export interface AreaResponse {
  id?: number;
  branchId?: number;
  name?: string;
  floorName?: string;
  floorSortOrder?: number;
}

export interface AuthResponse {
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  staff?: StaffResponse;
}

export interface AvailabilityRequest {
  available: boolean;
}

export interface BankAccount {
  bank?: string;
  accountNumber?: string;
  accountName?: string;
}

export interface BankAccountRequest {
  bank?: string;
  accountNumber?: string;
  accountName?: string;
}

export interface BankAccountSetting {
  bank?: string;
  accountNumber?: string;
  accountName?: string;
  autoConfirm?: boolean;
  webhookPath?: string;
}

export interface BranchIdsRequest {
  branchIds: number[];
}

export interface BranchLoadResponse {
  branchId?: number;
  pendingPortions?: number;
  cookingPortions?: number;
  kitchenCapacity?: number;
  loadPercent?: number;
  portionsReadyLast30Min?: number;
  estimatedWaitMinutes?: number;
  status?: 'NORMAL' | 'BUSY' | 'OVERLOADED';
  acceptingTakeaway?: boolean;
}

export interface BranchMenuItemResponse {
  menuItemId?: number;
  categoryId?: number;
  code?: string;
  name?: string;
  unit?: string;
  basePrice?: number;
  branchPrice?: number;
  price?: number;
  available?: boolean;
  imageUrl?: string;
  needsKitchen?: boolean;
  outOfStock?: boolean;
  takeawayAvailable?: boolean;
  station?: 'KITCHEN' | 'BAR';
}

export interface BranchResponse {
  id?: number;
  code?: string;
  name?: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  latitude?: number;
  longitude?: number;
  managerId?: number;
  kitchenCapacity?: number;
  status?: 'ACTIVE' | 'INACTIVE' | 'CLOSED';
  createdAt?: string;
  updatedAt?: string;
  dayCutoff?: string;
  takeawayEnabled?: boolean;
  onlineBookingEnabled?: boolean;
  discountApprovalPercent?: number | null;
  tableCount?: number;
  managerName?: string;
}

export interface BranchSummary {
  branchId?: number;
  code?: string;
  name?: string;
  openOrders?: number;
  completedOrdersToday?: number;
  revenueToday?: number;
  kitchen?: BranchLoadResponse;
}

export interface CancelOrderItemRequest {
  reason?: string;
}

export interface ChainDashboardResponse {
  generatedAt?: string;
  openOrders?: number;
  completedOrdersToday?: number;
  revenueToday?: number;
  overloadedBranches?: number;
  branches?: BranchSummary[];
}

export interface KitchenForecastResponse {
  branchId: number;
  branchName: string;
  kitchenCapacity: number;
  activeChefAccounts: number;
  pendingPortions: number;
  cookingPortions: number;
  currentLoadPercent: number;
  history: Array<{ hour: string; averageOrders: number; averagePortions: number; averageLoadPercent: number }>;
  forecast: Array<{ hour: string; predictedLoad: number; risk: 'LOW' | 'NORMAL' | 'MEDIUM' | 'HIGH' | 'OVERLOADED' }>;
  alert: string;
  actions: string[];
  suggestedPauseAt: string | null;
  dataNote: string;
  sampleData: boolean;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface CreateBranchRequest {
  code: string;
  name: string;
  address: string;
  city: string;
  phone?: string;
  email?: string;
  latitude?: number;
  longitude?: number;
  managerId?: number;
}

export interface CreateCustomerRequest {
  fullName: string;
  phone: string;
  email?: string;
  birthDate?: string;
}

export interface CreateIngredientRequest {
  code: string;
  name: string;
  unit: string;
  minStock?: number;
}

export interface CreateMenuCategoryRequest {
  name: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface CreateMenuItemRequest {
  code: string;
  name: string;
  description?: string;
  categoryId: number;
  basePrice: number;
  imageUrl?: string;
  unit?: string;
  isActive?: boolean;
  needsKitchen?: boolean;
  takeawayAvailable?: boolean;
}

export interface CreateOrderRequest {
  branchId: number;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  tableId?: number;
  customerId?: number;
  promotionCode?: string;
  pointsToUse?: number;
  notes?: string;
  items: OrderItemRequest[];
}

export interface CreatePaymentRequest {
  orderId: number;
  paymentMethod?: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET';
  cashReceived?: number;
}

export interface CreatePromotionRequest {
  code: string;
  name: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  maxDiscount?: number;
  minOrderAmount?: number;
  startAt: string;
  endAt: string;
  usageLimit?: number;
  branchIds?: number[];
}

export interface CreatePurchaseOrderRequest {
  branchId: number;
  supplierId: number;
  note?: string;
  items: PurchaseOrderLineRequest[];
}

export interface CreateReservationRequest {
  branchId: number;
  customerId: number;
  reservationDate: string;
  numberOfGuests: number;
  notes?: string;
}

export interface CreateStaffRequest {
  code: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  password: string;
  role: 'OWNER' | 'BRANCH_MANAGER' | 'CASHIER' | 'KITCHEN';
  branchId: number | null;
}

export interface CreateSupplierRequest {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  taxCode?: string;
}

export interface CustomerResponse {
  id?: number;
  fullName?: string;
  phone?: string;
  email?: string;
  birthDate?: string;
  points?: number;
  totalSpent?: number;
  createdAt?: string;
}

export interface DishBranchResponse {
  branchId?: number;
  code?: string;
  name?: string;
  offered?: boolean;
}

export interface DishExclusionResponse {
  menuItemId?: number;
  branchId?: number;
}

export interface ErrorResponse {
  code?: string;
  message?: string;
  errors?: FieldError[];
  timestamp?: string;
}

export interface FieldError {
  field?: string;
  message?: string;
}

export interface GuestMenuCategory {
  id?: number;
  name?: string;
}

export interface GuestOrderItem {
  menuItemId?: number;
  itemName?: string;
  quantity?: number;
  amount?: number;
  status?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED' | 'CANCELLED';
  notes?: string;
  imageUrl?: string;
}

export interface GuestOrderResponse {
  code?: string;
  status?: 'AWAITING_PAYMENT' | 'OPEN' | 'COMPLETED' | 'CANCELLED';
  subtotal?: number;
  discountAmount?: number;
  vatAmount?: number;
  serviceChargePercent?: number;
  serviceChargeAmount?: number;
  totalAmount?: number;
  items?: GuestOrderItem[];
}

export interface GuestTableResponse {
  branchCode?: string;
  branchName?: string;
  branchAddress?: string;
  areaName?: string;
  tableName?: string;
  capacity?: number;
  vatPercent?: number;
  categories?: GuestMenuCategory[];
  menu?: BranchMenuItemResponse[];
}

export interface SlotAvailability {
  slotTime: string;
  bookedGuests: number;
  maxCapacity: number;
  available: boolean;
  suggestedAlternative: string | null;
}

export interface IngredientResponse {
  id?: number;
  code?: string;
  name?: string;
  unit?: string;
  minStock?: number;
}

export interface InventoryResponse {
  id?: number;
  branchId?: number;
  ingredientId?: number;
  quantity?: number;
  updatedAt?: string;
}

export interface KitchenTicketResponse {
  itemId?: number;
  orderId?: number;
  orderCode?: string;
  orderType?: 'DINE_IN' | 'TAKEAWAY';
  tableId?: number;
  menuItemId?: number;
  itemName?: string;
  quantity?: number;
  note?: string;
  status?: 'PENDING' | 'COOKING' | 'VOID_REQUESTED' | 'READY' | 'SERVED' | 'CANCELLED';
  cookedBy?: number;
  orderedAt?: string;
  waitingMinutes?: number;
  cookingStartedAt?: string;
  voidReason?: string;
  cancelReason?: string;
  updatedAt?: string;
  voidRequestedAt?: string;
  awaitingPayment?: boolean;
  pickupAt?: string;
  takeawayStage?: TakeawayStage;
}

export type TakeawayStage =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'PACKING'
  | 'READY_FOR_PICKUP'
  | 'HANDED_OVER'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';

export interface Line {
  ingredientId: number;
  quantity: number;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface MenuCategoryResponse {
  id?: number;
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface MenuItemResponse {
  id?: number;
  categoryId?: number;
  code?: string;
  name?: string;
  description?: string;
  imageUrl?: string;
  basePrice?: number;
  unit?: string;
  isActive?: boolean;
  needsKitchen?: boolean;
  takeawayAvailable?: boolean;
  createdAt?: string;
  updatedAt?: string;
  station?: 'KITCHEN' | 'BAR';
}

export interface OrderItemRequest {
  menuItemId: number;
  quantity: number;
  notes?: string;
}

export interface OrderItemResponse {
  id?: number;
  orderId?: number;
  menuItemId?: number;
  itemName?: string;
  unitPrice?: number;
  quantity?: number;
  amount?: number;
  status?: 'PENDING' | 'COOKING' | 'VOID_REQUESTED' | 'READY' | 'SERVED' | 'CANCELLED';
  notes?: string;
  cancelReason?: string;
  voidReason?: string;
  voidDecision?: 'APPROVED' | 'REJECTED' | string;
  voidRejectReason?: string;
  voidDecidedAt?: string;
  readyAt?: string;
  station?: 'KITCHEN' | 'BAR';
  needsKitchen?: boolean;
}

export interface OrderResponse {
  id?: number;
  code?: string;
  branchId?: number;
  tableId?: number;
  tableName?: string;
  customerId?: number;
  staffId?: number;
  orderType?: 'DINE_IN' | 'TAKEAWAY';
  status?: 'AWAITING_PAYMENT' | 'OPEN' | 'COMPLETED' | 'CANCELLED';
  notes?: string;
  subtotal?: number;
  promotionId?: number;
  promotionCode?: string;
  discountAmount?: number;
  pointsUsed?: number;
  pointsDiscount?: number;
  vatAmount?: number;
  serviceChargePercent?: number;
  serviceChargeAmount?: number;
  totalAmount?: number;
  createdAt?: string;
  updatedAt?: string;
  items?: OrderItemResponse[];
  guestName?: string;
  guestPhone?: string;
  payMethod?: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET';
  transferClaimedAt?: string;
  refundDueAt?: string;
  manualDiscountPercent?: number;
  manualDiscountAmount?: number;
  manualDiscountReason?: string;
  /** Requests about this bill waiting for the manager */
  pendingApprovals?: ('VOID_ITEM' | 'DISCOUNT' | 'REFUND')[];
  paid?: boolean;
  paymentStatus?: 'PAID' | 'UNPAID' | 'REFUNDED' | 'CANCELLED' | string;
  paidAmount?: number;
  remainingAmount?: number;
  refundedAmount?: number;
  pickupAt?: string;
  takeawayStage?: TakeawayStage;
  orderSource?: 'POS' | 'WEB_TAKEAWAY' | string;
  confirmedBy?: number;
  confirmedByName?: string;
  confirmedAt?: string;
  packedBy?: number;
  packedByName?: string;
  packedAt?: string;
  readyForPickupAt?: string;
  handedOverBy?: number;
  handedOverAt?: string;
  customerConfirmedAt?: string;
  handledByName?: string;
  branchCode?: string;
  branchName?: string;
  cancelReason?: string;
}

export interface OrderManagementResponse {
  summary: {
    totalOrders: number;
    takeawayTotal: number;
    takeawayPending: number;
    takeawayInProgress: number;
    takeawayReady: number;
    takeawayCompleted: number;
    takeawayCancelled: number;
    takeawayRevenue: number | null;
  };
  orders: OrderResponse[];
}

export interface PaymentTenderLine {
  method?: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET';
  amount?: number;
  cashReceived?: number;
  changeAmount?: number;
  referenceCode?: string;
}

export interface PaymentResponse {
  id?: number;
  orderId?: number;
  amount?: number;
  cashReceived?: number;
  changeAmount?: number;
  method?: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET';
  status?: 'PENDING' | 'PAID' | 'REFUNDED';
  receivedBy?: number;
  paidAt?: string;
  refundedBy?: number;
  refundedAt?: string;
  tenders?: PaymentTenderLine[];
}

export interface PointTransactionResponse {
  id?: number;
  orderId?: number;
  points?: number;
  note?: string;
  createdAt?: string;
}

export interface PriceRequest {
  price?: number;
}

export interface PromotionCheckResponse {
  code?: string;
  name?: string;
  orderAmount?: number;
  discount?: number;
}

export interface PromotionResponse {
  id?: number;
  code?: string;
  name?: string;
  discountType?: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue?: number;
  maxDiscount?: number;
  minOrderAmount?: number;
  startAt?: string;
  endAt?: string;
  usageLimit?: number;
  usedCount?: number;
  isActive?: boolean;
  branchIds?: number[];
}

export interface PublicBranchResponse {
  id?: number;
  code?: string;
  name?: string;
  slug?: string;
  address?: string;
  acceptingTakeaway?: boolean;
  openNow?: boolean;
  estimatedWaitMinutes?: number;
  transferAvailable?: boolean;
  city?: string;
  latitude?: number;
  longitude?: number;
  hours?: { days: string; time: string }[];
}

export interface PublicMenuDish {
  id?: number;
  categoryId?: number;
  name?: string;
  description?: string;
  imageUrl?: string;
  unit?: string;
  price?: number;
  takeawayAvailable?: boolean;
}

export interface PublicMenuResponse {
  categories?: GuestMenuCategory[];
  dishes?: PublicMenuDish[];
  vatPercent?: number;
}

export interface PurchaseOrderLine {
  id?: number;
  ingredientId?: number;
  ingredientName?: string;
  unit?: string;
  quantity?: number;
  receivedQuantity?: number;
  unitPrice?: number;
  amount?: number;
}

export interface PurchaseOrderLineRequest {
  ingredientId: number;
  quantity: number;
  unitPrice: number;
}

export interface PurchaseOrderResponse {
  id?: number;
  code?: string;
  branchId?: number;
  supplierId?: number;
  status?: 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'CANCELLED';
  totalAmount?: number;
  note?: string;
  createdBy?: number;
  createdAt?: string;
  orderedAt?: string;
  receivedAt?: string;
  items?: PurchaseOrderLine[];
}

export interface PushKey {
  publicKey?: string;
}

export interface PushKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionRequest {
  endpoint: string;
  keys: PushKeys;
}

export interface ReceivePurchaseOrderRequest {
  items?: ReceivedLine[];
}

export interface ReceivedLine {
  itemId: number;
  receivedQuantity: number;
}

export interface RecipeLineResponse {
  ingredientId?: number;
  ingredientName?: string;
  unit?: string;
  quantity?: number;
}

export interface RecipeRequest {
  lines: Line[];
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface ReservationResponse {
  id?: number;
  branchId?: number;
  customerId?: number;
  customerName?: string;
  customerPhone?: string;
  tableId?: number;
  reservationDate?: string;
  numberOfGuests?: number;
  status?: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'SEATED' | 'COMPLETED' | 'CANCELLED' | 'REJECTED' | 'NO_SHOW' | 'EXPIRED';
  notes?: string;
  statusReason?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ResetPasswordRequest {
  newPassword: string;
}

export interface Row {
  name: string;
  unit?: string;
  quantity: number;
  minStock?: number;
}

export interface SepayTransaction {
  id?: number;
  gateway?: string;
  accountNumber?: string;
  subAccount?: string;
  content?: string;
  transferType?: string;
  transferAmount?: number;
  referenceCode?: string;
}

export interface StaffDetailResponse {
  id?: number;
  branchId?: number;
  code?: string;
  fullName?: string;
  username?: string;
  email?: string;
  phone?: string;
  role?: 'OWNER' | 'BRANCH_MANAGER' | 'CASHIER' | 'KITCHEN';
  status?: 'ACTIVE' | 'LOCKED' | 'ON_LEAVE' | 'RESIGNED';
  createdAt?: string;
  updatedAt?: string;
  lastLoginAt?: string;
}

export interface StaffResponse {
  id?: number;
  branchId?: number;
  branchName?: string;
  code?: string;
  fullName?: string;
  phone?: string;
  email?: string;
  username?: string;
  role?: 'OWNER' | 'BRANCH_MANAGER' | 'CASHIER' | 'KITCHEN';
  status?: 'ACTIVE' | 'LOCKED' | 'ON_LEAVE' | 'RESIGNED';
  lastLoginAt?: string;
  /** What this account may do (server-side permissions) */
  permissions?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StockImportRequest {
  rows: Row[];
}

export interface StockImportResponse {
  created?: number;
  updated?: number;
}

export interface SupplierResponse {
  id?: number;
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxCode?: string;
  isActive?: boolean;
}

export interface TableRequest {
  name: string;
  capacity: number;
  positionX?: number;
  positionY?: number;
  sortOrder?: number;
}

export interface TableResponse {
  id?: number;
  areaId?: number;
  name?: string;
  capacity?: number;
  positionX?: number;
  positionY?: number;
  sortOrder?: number;
  status?: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'AWAITING_PAYMENT' | 'CLEANING' | 'MAINTENANCE';
}

export interface TransferQrSetting {
  url?: string;
}

export interface UpdateBranchRequest {
  name: string;
  address: string;
  city: string;
  phone?: string;
  email?: string;
  latitude?: number;
  longitude?: number;
  managerId?: number;
  kitchenCapacity?: number;
  dayCutoff?: string;
  takeawayEnabled?: boolean;
  onlineBookingEnabled?: boolean;
  discountApprovalPercent?: number | null;
}

export interface UpdateInventoryRequest {
  quantity: number;
  notes?: string;
}

export interface UpdateMenuCategoryRequest {
  name: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface UpdateMenuItemRequest {
  name: string;
  description?: string;
  basePrice?: number;
  imageUrl?: string;
  unit?: string;
  isActive?: boolean;
  needsKitchen?: boolean;
  takeawayAvailable?: boolean;
}

export interface UpdateStaffRequest {
  fullName: string;
  email: string;
  phone: string;
  role: 'OWNER' | 'BRANCH_MANAGER' | 'CASHIER' | 'KITCHEN';
  branchId?: number | null;
}

export interface VatSetting {
  percent: number;
}

export interface WebTakeawayRequest {
  branchId: number;
  guestName: string;
  guestPhone: string;
  payMethod: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET';
  pickupAt?: string;
  notes?: string;
  promotionCode?: string;
  pointsToUse?: number;
  idempotencyKey?: string;
  items: OrderItemRequest[];
}

export interface WebTakeawayResponse {
  orderId?: number;
  branchId?: number;
  token?: string;
  code?: string;
  branchName?: string;
  branchAddress?: string;
  guestName?: string;
  pickupAt?: string;
  status?: 'AWAITING_PAYMENT' | 'OPEN' | 'COMPLETED' | 'CANCELLED';
  takeawayStage?: TakeawayStage;
  payMethod?: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'E_WALLET';
  paid?: boolean;
  transferQrUrl?: string;
  subtotal?: number;
  discountAmount?: number;
  pointsUsed?: number;
  pointsDiscount?: number;
  vatAmount?: number;
  serviceChargePercent?: number;
  serviceChargeAmount?: number;
  totalAmount?: number;
  notes?: string;
  createdAt?: string;
  items?: GuestOrderItem[];
  transferClaimed?: boolean;
  cancelReason?: string;
  bankAccount?: BankAccount;
  autoConfirm?: boolean;
  canCancel?: boolean;
  paymentExpiresAt?: string;
  handedOverAt?: string;
  customerConfirmedAt?: string;
  autoCompleteAt?: string;
}

export interface TakeawayEstimateResponse {
  estimatedMinutes: number;
  pickupAt: string | null;
  closingTime: string | null;
  canAccept: boolean;
  message: string;
}
