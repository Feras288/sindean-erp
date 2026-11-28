export const PAYMENTS_SCHEMA_VERSION = "1.0.0" as const;

export type PaymentsRoleKey =
  | "finance_officer"
  | "factory_manager"
  | "coordinator"
  | "sales_rep"
  | "distributor"
  | "customer";

export type PaymentsTabKey =
  | "pending"
  | "ledger"
  | "statements"
  | "ready_unpaid";

export type BillingPartyType = "CUSTOMER" | "DISTRIBUTOR" | "OTHER";

export type ContactVerificationStatus =
  | "VERIFIED"
  | "UNVERIFIED_DEMO"
  | "MISSING";

export type PaymentMethodKey =
  | "CASH_WITH_REP"
  | "CASH_AT_FACTORY"
  | "BANK_TRANSFER"
  | "POS_MADA"
  | "CERTIFIED_CHEQUE"
  | "OTHER";

export type PaymentVerificationStatus =
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED_BEFORE_CONFIRMATION";

export type PaymentRejectionReasonCode =
  | "AMOUNT_NOT_RECEIVED"
  | "RECEIPT_MISMATCH"
  | "INVALID_TRANSFER_REF"
  | "INCOMPLETE_DATA"
  | "AMOUNT_MISMATCH"
  | "DUPLICATE_ENTRY"
  | "OTHER";

export type PaymentAdjustmentType =
  | "REVERSAL_ERRONEOUS_CONFIRMATION"
  | "REFUND_RECORDED"
  | "REALLOCATION";

export type ReminderActionStatus =
  | "DRAFT"
  | "TEXT_COPIED"
  | "WHATSAPP_OPENED"
  | "CANCELLED";

export type PaymentDueConditionType =
  | "ADVANCE_DEPOSIT"
  | "PRODUCTION_MILESTONE"
  | "ON_READY"
  | "FIXED_DATE";

export type DeliveryEligibilityStatus =
  | "ELIGIBLE"
  | "HOLD_UNPAID"
  | "NOT_READY_YET"
  | "HOLD_OPERATIONAL";

export interface BillingPartyDto {
  partyId: string;
  partyType: BillingPartyType;
  displayName: string;
  mobile: string | null;
  whatsappVerified: boolean;
  contactStatus: ContactVerificationStatus;
  city: string | null;
  email: string | null;
  paymentResponsibilityAr: string;
  notesAr: string | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface PaymentDueScheduleItem {
  dueId: string;
  titleAr: string;
  amountMinor: number;
  dueAt: string | null; // ISO date or null when purely milestone-based
  conditionType: PaymentDueConditionType;
  conditionLabelAr: string;
}

export interface OrderRevisionAdjustmentEntry {
  revisionCode: string;
  labelAr: string;
  deltaMinor: number; // positive for increase, negative for decrease
  approvedAt: string;
  approvedBy: string;
  notesAr: string | null;
}

export interface FinanceOrderAccountDto {
  orderCode: string;
  customerPartyId: string;
  customerName: string;
  distributorPartyId: string | null;
  distributorName: string | null;
  billingPartyId: string;
  billingPartyType: BillingPartyType;
  salesRepId: string | null;
  salesRepName: string | null;
  orderStatus: string;
  approvedRevisionCode: string;
  baseTotalHalala: number;
  approvedRevisionDeltaHalala: number;
  approvedTotalHalala: number;
  vatRateBps: number;
  paymentTermsAr: string;
  downPaymentRequiredHalala: number;
  requireConfirmedDownPayment: boolean;
  totalDoors: number;
  readyDoors: number;
  allDoorsReady: boolean;
  allQcPassed: boolean;
  hasOperationalHold: boolean;
  operationalHoldReasonAr: string | null;
  readyCompletedAt: string | null;
  paymentSchedule: PaymentDueScheduleItem[];
  revisionAdjustments: OrderRevisionAdjustmentEntry[];
  source: "SEEDED" | "ORDER_LIVE" | "IMPORTED_JSON";
  createdAt: string;
  updatedAt: string;
}

export interface PaymentReceiptMetadata {
  hasFile: boolean;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  dataUrl: string | null;
  receiptReference: string | null;
  uploadedAt: string | null;
  noteAr: string | null;
}

export interface FinancePaymentRecordDto {
  paymentId: string;
  orderCode: string;
  payerPartyId: string;
  payerName: string;
  recordedBy: string;
  recordedByRole: string;
  salesRepId: string | null;
  salesRepName: string | null;
  amountMinor: number;
  currency: "SAR";
  method: PaymentMethodKey;
  reference: string;
  recordedAt: string;
  paidAt: string;
  verificationStatus: PaymentVerificationStatus;
  confirmedBy: string | null;
  confirmedByRole: string | null;
  confirmedAt: string | null;
  confirmationReference: string | null;
  verificationAcknowledged: boolean;
  rejectedBy: string | null;
  rejectedByRole: string | null;
  rejectedAt: string | null;
  rejectionReasonCode: PaymentRejectionReasonCode | null;
  rejectionReasonAr: string | null;
  rejectionNotesAr: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancellationReasonAr: string | null;
  receiptMetadata: PaymentReceiptMetadata | null;
  notesAr: string | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface FinancePaymentAllocationDto {
  allocationId: string;
  paymentId: string;
  orderCode: string;
  amountMinor: number;
  createdBy: string;
  createdAt: string;
}

export interface FinancePaymentAdjustmentDto {
  adjustmentId: string;
  originalPaymentId: string;
  orderCode: string;
  adjustmentType: PaymentAdjustmentType;
  signedAmountMinor: number;
  targetOrderCode: string | null;
  reasonAr: string;
  notesAr: string | null;
  approvedBy: string;
  approvedByRole: string;
  createdAt: string;
}

export interface FinanceCollectionReminderDto {
  reminderId: string;
  orderCode: string;
  recipientPartyId: string;
  recipientName: string;
  recipientPhone: string | null;
  channel: "WHATSAPP";
  messageAr: string;
  createdBy: string;
  createdByRole: string;
  createdAt: string;
  whatsappOpenedAt: string | null;
  actionStatus: ReminderActionStatus;
  repeatConfirmed: boolean;
}

export interface FinanceAuditEventDto {
  eventId: string;
  eventType: string;
  paymentId: string | null;
  orderCode: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  previousState: string | null;
  nextState: string | null;
  reasonAr: string;
  detailsJson: Record<string, unknown> | null;
  occurredAt: string;
}

export interface FinanceSystemConfigDto {
  requireFullPaymentBeforeDelivery: boolean;
  defaultDownPaymentPct: number;
  reminderCooldownHours: number;
  autoConfirmFactoryCash: boolean;
  demoModeNoExternalSend: boolean;
}

// ============================================================================
// DERIVED / COMPUTED FINANCIAL MODELS (SINGLE SOURCE OF TRUTH)
// ============================================================================

export interface ComputedScheduleMilestone extends PaymentDueScheduleItem {
  isMatured: boolean;
  isOverdue: boolean;
  paidAllocatedMinor: number;
  remainingMinor: number;
  derivedStatus: "PAID" | "PARTIAL_DUE" | "DUE_NOW" | "OVERDUE" | "UPCOMING";
}

export interface ComputedOrderFinancials {
  order: FinanceOrderAccountDto;
  billingParty: BillingPartyDto | null;
  customerParty: BillingPartyDto | null;
  distributorParty: BillingPartyDto | null;
  approvedTotalMinor: number;
  grossConfirmedPaidMinor: number;
  adjustmentsNetMinor: number;
  netConfirmedPaidMinor: number;
  pendingPaymentsMinor: number;
  pendingPaymentsCount: number;
  rejectedPaymentsMinor: number;
  rejectedPaymentsCount: number;
  /** Non-negative unpaid receivable balance */
  unpaidBalanceMinor: number;
  /** Positive when confirmed payments exceed approved order total (e.g., after price-reduction revision) */
  creditOverpaymentMinor: number;
  /** Portion of matured schedule still unpaid */
  currentlyDueMinor: number;
  /** Portion of matured schedule past due date and still unpaid */
  overdueMinor: number;
  /** Remaining unpaid balance whose due date/milestone is in the future */
  futureNotYetDueMinor: number;
  hasDueSchedule: boolean;
  scheduleBreakdown: ComputedScheduleMilestone[];
  /** Down payment requirement diagnostics */
  downPaymentConfirmedMinor: number;
  downPaymentPendingMinor: number;
  downPaymentShortfallMinor: number;
  downPaymentSatisfied: boolean;
  /** Delivery eligibility strictly derived from doors readiness + QC + confirmed zero balance */
  deliveryEligibility: DeliveryEligibilityStatus;
  deliveryEligibilityLabelAr: string;
  deliveryBlockingReasonsAr: string[];
  /** Ready & unpaid operational metrics */
  isReadyUnpaidHold: boolean;
  waitingHoursSinceReady: number | null;
  lastReminder: FinanceCollectionReminderDto | null;
  remindersCount: number;
  payments: FinancePaymentRecordDto[];
  adjustments: FinancePaymentAdjustmentDto[];
}

export interface ComputedPaymentLedgerRow {
  payment: FinancePaymentRecordDto;
  order: FinanceOrderAccountDto | null;
  billingPartyName: string;
  billingPartyType: BillingPartyType;
  customerName: string;
  allocatedTotalMinor: number;
  unallocatedMinor: number;
  allocations: FinancePaymentAllocationDto[];
  adjustments: FinancePaymentAdjustmentDto[];
  hasAdjustments: boolean;
  netEffectiveConfirmedMinor: number;
  effectiveDisplayStatus:
    | "PENDING_CONFIRMATION"
    | "CONFIRMED"
    | "CONFIRMED_ADJUSTED"
    | "REJECTED"
    | "CANCELLED_BEFORE_CONFIRMATION";
}

export interface ComputedBillingPartyStatement {
  party: BillingPartyDto;
  /** Orders where this party IS the Billing Party (debt belongs ONLY here — zero double counting!) */
  responsibleOrders: ComputedOrderFinancials[];
  /** Commercial reference orders where this party is end-customer/distributor but NOT the billing party */
  commercialReferenceOnlyOrders: ComputedOrderFinancials[];
  responsibleOrdersCount: number;
  totalApprovedOrdersMinor: number;
  totalConfirmedPaidMinor: number;
  totalUnpaidBalanceMinor: number;
  totalCreditOverpaymentMinor: number;
  totalCurrentlyDueMinor: number;
  totalOverdueMinor: number;
  totalPendingPaymentsMinor: number;
  payments: ComputedPaymentLedgerRow[];
}

export interface ComputedPaymentsKpis {
  /** Confirmed this month based STRICTLY on confirmedAt in Asia/Riyadh (plus current-month adjustments) */
  collectedThisMonthMinor: number;
  collectedThisMonthCount: number;
  currentMonthLabelAr: string;
  currentMonthKeyRiyadh: string;
  /** Strictly currently due (matured minus confirmed), NEVER blindly equal to total unpaid! */
  currentlyDueNowMinor: number;
  currentlyDueOrdersCount: number;
  overdueNowMinor: number;
  totalUnpaidBalanceMinor: number;
  futureNotYetDueMinor: number;
  /** Strictly PENDING_CONFIRMATION only (never includes REJECTED!) */
  pendingConfirmationMinor: number;
  pendingConfirmationCount: number;
  pendingRepCashMinor: number;
  pendingRepCashCount: number;
  /** Strictly orders where ALL doors are ready + QC passed AND unpaidBalanceMinor > 0 */
  readyUnpaidOrdersCount: number;
  readyUnpaidBalanceMinor: number;
}

export interface SalesRepPendingSummary {
  salesRepId: string;
  salesRepName: string;
  pendingCount: number;
  pendingAmountMinor: number;
  cashWithRepMinor: number;
  cashWithRepCount: number;
}

export interface PaymentsFiltersState {
  search: string;
  status: string; // ALL | PENDING_CONFIRMATION | CONFIRMED | CONFIRMED_ADJUSTED | REJECTED | CANCELLED_BEFORE_CONFIRMATION
  method: string; // ALL | PaymentMethodKey
  salesRepId: string; // ALL | repId
  billingPartyId: string; // ALL | partyId
  orderCode: string; // ALL | orderCode
  confirmedBy: string; // ALL | name
  dateFrom: string; // YYYY-MM-DD or ""
  dateTo: string; // YYYY-MM-DD or ""
  minAmountSar: string;
  maxAmountSar: string;
  onlyConfirmedThisMonth: boolean;
}

export interface PaymentsWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  role: PaymentsRoleKey;
  actorName: string;
  actorTitleAr: string;
  scopedSalesRepId: string | null;
  scopedSalesRepName: string | null;
  restrictedExternalRole: boolean;
  restrictedMessageAr: string | null;
  config: FinanceSystemConfigDto;
  billingParties: BillingPartyDto[];
  orders: FinanceOrderAccountDto[];
  payments: FinancePaymentRecordDto[];
  allocations: FinancePaymentAllocationDto[];
  adjustments: FinancePaymentAdjustmentDto[];
  reminders: FinanceCollectionReminderDto[];
  auditEvents: FinanceAuditEventDto[];
}

export interface PaymentsImportValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  summary?: {
    ordersCount: number;
    billingPartiesCount: number;
    paymentsCount: number;
    pendingPaymentsCount: number;
    allocationsCount: number;
    adjustmentsCount: number;
    remindersCount: number;
  };
  parsed?: {
    schemaVersion: string;
    billingParties: BillingPartyDto[];
    orders: FinanceOrderAccountDto[];
    payments: FinancePaymentRecordDto[];
    allocations: FinancePaymentAllocationDto[];
    adjustments: FinancePaymentAdjustmentDto[];
    reminders: FinanceCollectionReminderDto[];
    auditEvents: FinanceAuditEventDto[];
  };
}
