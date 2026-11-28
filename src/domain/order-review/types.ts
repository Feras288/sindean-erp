import type {
  AttachmentMeta,
  CpqCustomer,
  CpqOrderLine,
  CpqRoleContext,
  DraftEvaluation,
  LineEvaluation,
  ValidationMessage,
} from "@/domain/cpq/types";

export const ORDER_REVIEW_SCHEMA_VERSION = "1.0.0" as const;

export type ReviewPaymentMethod = "bank_transfer" | "cash_with_rep" | "pos_mada";

export type ReviewPaymentStatus =
  | "NO_DEPOSIT"
  | "PENDING_VERIFICATION"
  | "AWAITING_RECEIPT_CONFIRMATION"
  | "PENDING_SETTLEMENT";

export interface ReviewReceiptMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  /** Always true until uploaded to central storage; displays honest status badge */
  persistedLocallyOnly: boolean;
  /** True when binary/ObjectURL is live in current page memory */
  hasLiveFile: boolean;
}

export interface ReviewPaymentState {
  amountSar: number;
  method: ReviewPaymentMethod | null;
  referenceCode: string;
  repName: string;
  handoverDate: string;
  notes: string;
  receipt: ReviewReceiptMeta | null;
  /** Only confirmed payments verified by factory finance ever reduce confirmed unpaid balance */
  confirmedPaidHalala: number;
}

export interface ReviewLinePricingSnapshot {
  unitTotalHalala: number;
  lineTotalHalala: number;
}

export interface ReviewAttachmentItem extends AttachmentMeta {
  kind: "field_photo" | "blueprint" | "pdf" | "receipt";
  hasLivePreview: boolean;
  reattachRequired: boolean;
}

export interface OrderReviewDraft {
  schemaVersion: string;
  catalogVersion?: string | null;
  draftId: string;
  roleContext: CpqRoleContext;
  /** True only for the built-in ORD-2026-0042 reference demo scenario */
  isReferenceScenario: boolean;
  referenceOrderCode?: string;
  /** True when backed by a real PostgreSQL ConfiguratorDraft */
  isDatabaseDraft?: boolean;
  customer: CpqCustomer | null;
  distributorName: string | null;
  salesRepName: string | null;
  lines: CpqOrderLine[];
  /** Optional imported pricing snapshots to verify consistency against CPQ rules */
  linePricingSnapshots?: Record<string, ReviewLinePricingSnapshot>;
  attachments: ReviewAttachmentItem[];
  payment: ReviewPaymentState;
  notes: string;
  updatedAt: string;
}

export interface ReviewDeclarations {
  reviewedDimensionsWithCustomer: boolean;
  reviewedColorsAndModels: boolean;
  acknowledgedActiveWarnings: boolean;
  /** Hash of draft specs/lines when declarations were checked; auto-invalidates on change! */
  specsFingerprint: string;
}

export interface ReviewFinancialSummary {
  subtotalHalala: number;
  vatHalala: number;
  grandTotalHalala: number;
  recordedDepositHalala: number;
  /** Grand total minus recorded deposit (never negative!) */
  arithmeticRemainingHalala: number;
  /** Strictly confirmed received payments only (0 for unverified bank/cash/POS) */
  confirmedPaidHalala: number;
  /** Grand total minus confirmedPaidHalala — never deducts unconfirmed cash/bank/POS! */
  confirmedUnpaidBalanceHalala: number;
  paymentStatus: ReviewPaymentStatus;
  paymentStatusLabelAr: string;
  depositErrorAr: string | null;
  depositWarningAr: string | null;
  isEstimated: true;
}

export interface ReviewIssueItem {
  id: string;
  severity: "blocking" | "warning" | "info";
  code: string;
  lineId?: string;
  sectionAnchor: "customer" | "lines" | "warnings" | "payment" | "attachments" | "declarations";
  titleAr: string;
  detailAr: string;
  suggestionAr: string;
}

export interface ReviewReadinessEvaluation {
  draftEval: DraftEvaluation;
  lineEvaluations: Record<string, LineEvaluation>;
  financials: ReviewFinancialSummary;
  needsRepricing: boolean;
  repricingReasonAr: string | null;
  blockingIssues: ReviewIssueItem[];
  activeWarnings: ReviewIssueItem[];
  missingRequirements: Array<{
    code: string;
    sectionAnchor: ReviewIssueItem["sectionAnchor"];
    labelAr: string;
    detailAr: string;
  }>;
  declarationsValid: boolean;
  canSubmit: boolean;
  specsFingerprint: string;
}

export interface SubmittedOrderActivityEntry {
  at: string;
  actor: string;
  action: string;
  titleAr: string;
  detailAr?: string;
}

/**
 * Canonical Submitted Order Contract for Screen 06 (06-order-detail) handoff & JSON export.
 */
export interface SubmittedOrderContract {
  schemaVersion: string;
  orderId: string;
  draftId: string;
  submittedAt: string;
  submittedAtRiyadhAr: string;
  /** Strictly "submitted" (مرسل) — NEVER approved or in_production! */
  status: "submitted";
  isReferenceDemo: boolean;
  customer: CpqCustomer;
  distributorName: string | null;
  salesRepName: string | null;
  lines: Array<
    CpqOrderLine & {
      pricingSnapshot: ReviewLinePricingSnapshot;
    }
  >;
  pricingSummary: {
    currency: "SAR";
    catalogVersion?: string | null;
    rulesVersion?: string | null;
    vatRate: number;
    subtotalHalala: number;
    vatHalala: number;
    grandTotalHalala: number;
    recordedDepositHalala: number;
    arithmeticRemainingHalala: number;
    confirmedPaidHalala: number;
    confirmedUnpaidBalanceHalala: number;
    isEstimated: true;
  };
  advancePayment: {
    amountHalala: number;
    method: ReviewPaymentMethod | "none";
    referenceCode: string | null;
    repName: string | null;
    handoverDate: string | null;
    notes: string | null;
    verificationStatus: ReviewPaymentStatus;
    verificationStatusLabelAr: string;
    receiptMetadata: ReviewReceiptMeta | null;
  };
  attachmentsMetadata: ReviewAttachmentItem[];
  declarations: {
    reviewedDimensionsWithCustomer: boolean;
    reviewedColorsAndModels: boolean;
    acknowledgedActiveWarnings: boolean;
    declaredAt: string;
  };
  acknowledgedWarnings: Array<{
    code: string;
    lineId?: string;
    titleAr: string;
  }>;
  notes: string;
  activityLog: SubmittedOrderActivityEntry[];
}

export type OrderReviewScenarioId =
  | "ready_reference"
  | "blocking_width_error"
  | "non_blocking_warnings"
  | "cash_with_rep"
  | "missing_attachments"
  | "successful_submit"
  | "simulated_failure"
  | "incomplete_order";

export interface OrderReviewScenarioDefinition {
  id: OrderReviewScenarioId;
  badgeAr: string;
  titleAr: string;
  descriptionAr: string;
  simulateFailureOnSubmit?: boolean;
  buildDraft: (role: CpqRoleContext) => OrderReviewDraft;
}

export interface OrderReviewBootstrapPayload {
  initialDraft: OrderReviewDraft;
  alreadySubmittedOrder: SubmittedOrderContract | null;
  recentDrafts: Array<{
    draftCode: string;
    customerName: string;
    totalDoors: number;
    status: string;
    updatedAt: string;
  }>;
  recentSubmissions: Array<{
    orderCode: string;
    draftCode: string;
    customerName: string;
    totalDoors: number;
    grandTotalHalala: number;
    submittedAt: string;
  }>;
  publicTrackingBaseUrl: string | null;
}

export type ValidationMessageRef = ValidationMessage;
