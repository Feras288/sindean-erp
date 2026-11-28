import type {
  CpqOrderLine,
  DoorConfiguration,
  ValidationMessage,
} from "@/domain/cpq/types";
import type { PublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";

export const APPROVAL_SCHEMA_VERSION = "1.0.0" as const;

export type ApprovalRoleKey = "factory_manager" | "coordinator";

export type ApprovalOrderStatus =
  | "SUBMITTED"
  | "IN_REVIEW"
  | "CORRECTION_REQUIRED"
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "REJECTED";

export interface ApprovalCustomer {
  name: string;
  mobile: string;
  city: string;
  address: string;
  projectName: string | null;
}

export interface ApprovalLineItem extends CpqOrderLine {
  unitTotalHalala: number;
  lineTotalHalala: number;
}

export interface ApprovalPaymentEntry {
  paymentRef: string;
  amountHalala: number;
  method: "bank_transfer" | "cash_with_rep" | "pos_mada";
  methodLabelAr: string;
  status: "PENDING_VERIFICATION" | "CONFIRMED" | "REJECTED";
  recordedAt: string;
  recordedBy: string;
  repName: string | null;
  receiptFileName: string | null;
  notesAr: string | null;
}

export interface ApprovalPaymentSummary {
  subtotalHalala: number;
  vatHalala: number;
  totalHalala: number;
  requiredDepositHalala: number;
  payments: ApprovalPaymentEntry[];
}

export interface ApprovalReviewRecord {
  reviewId: string;
  reviewerName: string;
  startedAt: string;
  completedAt: string | null;
  decision: "IN_PROGRESS" | "FORWARDED_TO_APPROVAL" | "CORRECTION_REQUESTED";
  notesAr: string | null;
  coordinatorNoteForManagerAr: string | null;
  correctionAffectedLines: string[];
  correctionIssueTypeAr: string | null;
  correctionReasonAr: string | null;
}

export interface ApprovalDecisionRecord {
  approvalId: string;
  approverName: string;
  decidedAt: string;
  decision: "APPROVED" | "APPROVED_WITH_SHORTAGE" | "REJECTED";
  warningsAcknowledged: boolean;
  shortageAcknowledged: boolean;
  shortageHandlingNoteAr: string | null;
  rejectionReasonAr: string | null;
  approvedSpecVersionId: string | null;
  productionReleaseHoldReasonAr: string | null;
}

export interface ApprovalSpecSnapshot {
  versionId: string;
  /** Published catalog version frozen at approval time (e.g. CAT-V2, CAT-V3) */
  catalogVersion?: string | null;
  /** Routing definition version frozen at approval time */
  routingVersion?: string | null;
  /** BOM rules catalog version frozen at approval time */
  bomCatalogVersion?: string | null;
  orderCode: string;
  approvedAt: string;
  approvedBy: string;
  customer: ApprovalCustomer;
  lines: ApprovalLineItem[];
  totalHalala: number;
  conditionsNoteAr: string;
}

export interface ApprovedDoorUnit {
  doorId: string;
  orderCode: string;
  lineId: string;
  modelCode: DoorConfiguration["model"];
  colorCode: DoorConfiguration["color"];
  colorNameAr: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  approvedConfiguration: DoorConfiguration;
  /** Real scannable QR SVG generated server-side via qrcode library */
  qrSvg?: string;
}

export interface ApprovalMaterialStockDto {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  isPieceUnit: boolean;
  wasteRate: number;
  physicalStock: number;
  reservedOtherOrders: number;
}

export interface MaterialRequirementEval {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  isPieceUnit: boolean;
  baseQuantity: number;
  wasteRate: number;
  wasteQuantity: number;
  totalRequired: number;
  physicalStock: number;
  reservedOtherOrders: number;
  availableForAllocation: number;
  shortageQuantity: number;
  status: "AVAILABLE" | "SHORTAGE";
  affectedLineIds: string[];
}

export interface MaterialAllocationRecord {
  orderCode: string;
  materialCode: string;
  nameAr: string;
  unitAr: string;
  allocatedQuantity: number;
  shortageQuantity: number;
  status: "ALLOCATED_FULL" | "ALLOCATED_PARTIAL" | "UNAVAILABLE";
  allocatedAt: string;
}

export interface MaterialIssueOrderItem {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  baseQuantity: number;
  wasteQuantity: number;
  totalRequired: number;
  allocatedQuantity: number;
  shortageQuantity: number;
}

export interface MaterialIssueOrderDto {
  issueOrderId: string;
  orderCode: string;
  createdAt: string;
  status: "AWAITING_EXECUTION" | "NEEDS_MATERIAL_COMPLETION";
  statusLabelAr: string;
  items: MaterialIssueOrderItem[];
  notesAr: string;
}

export interface ApprovalShortageRecord {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
  recordedAt: string;
  handlingNoteAr: string | null;
}

export interface ApprovalAttachmentDto {
  id: string;
  fileName: string;
  kindAr: string;
  sizeBytes: number;
  addedAt: string;
  addedBy: string;
  lineId: string | null;
}

export interface ApprovalAuditEvent {
  eventId: string;
  action:
    | "ORDER_RECEIVED"
    | "REVIEW_STARTED"
    | "TECHNICAL_CHECK"
    | "CORRECTION_REQUESTED"
    | "FORWARDED_TO_APPROVAL"
    | "ORDER_REJECTED"
    | "ORDER_APPROVED"
    | "ORDER_APPROVED_WITH_SHORTAGE"
    | "SPEC_FROZEN"
    | "DOORS_GENERATED"
    | "MATERIAL_ALLOCATED"
    | "ISSUE_ORDER_CREATED";
  orderCode: string;
  actorName: string;
  actorRoleAr: string;
  occurredAt: string;
  titleAr: string;
  descriptionAr: string;
  beforeStatus: string | null;
  afterStatus: string | null;
  reasonOrNoteAr: string | null;
}

export interface ApprovalOrderDto {
  orderCode: string;
  status: ApprovalOrderStatus;
  priority: "urgent" | "high" | "normal" | "low";
  scenarioTag: string | null;
  customer: ApprovalCustomer;
  distributorName: string | null;
  salesRepName: string | null;
  assignedCoordinatorName: string | null;
  orderCreatedAt: string;
  submittedAt: string;
  enteredQueueAt: string;
  plannedDeliveryAt: string | null;
  lines: ApprovalLineItem[];
  paymentSummary: ApprovalPaymentSummary;
  reviewRecord: ApprovalReviewRecord | null;
  approvalRecord: ApprovalDecisionRecord | null;
  approvedSnapshot: ApprovalSpecSnapshot | null;
  generatedDoors: ApprovedDoorUnit[] | null;
  materialAllocations: MaterialAllocationRecord[] | null;
  materialIssueOrder: MaterialIssueOrderDto | null;
  shortageRecords: ApprovalShortageRecord[] | null;
  attachments: ApprovalAttachmentDto[];
  auditEvents: ApprovalAuditEvent[];
}

export interface UnusualDimensionDiagnostic {
  lineId: string;
  dimensionAr: string;
  enteredValueAr: string;
  referenceRangeAr: string;
  reasonAr: string;
  recommendationAr: string;
}

export interface TechnicalEvaluationSummary {
  validLinesCount: number;
  warningLinesCount: number;
  blockingLinesCount: number;
  totalBlockingErrors: number;
  totalWarnings: number;
  messagesByLine: Record<string, ValidationMessage[]>;
  allFindings: Array<{ lineId: string; message: ValidationMessage }>;
  unusualDimensions: UnusualDimensionDiagnostic[];
}

export interface BomAvailabilitySummary {
  requirements: MaterialRequirementEval[];
  totalMaterials: number;
  fullyAvailableCount: number;
  shortageMaterialsCount: number;
  overallStatus: "AVAILABLE" | "PARTIAL_SHORTAGE" | "CRITICAL_SHORTAGE";
  overallLabelAr: string;
}

export interface PaymentEvaluationSummary {
  totalHalala: number;
  requiredDepositHalala: number;
  confirmedPaidHalala: number;
  pendingPaymentsHalala: number;
  /** Strictly totalHalala - confirmedPaidHalala — NEVER deducts pending cash! */
  unpaidBalanceHalala: number;
  hasUnconfirmedCashWithRep: boolean;
  depositSatisfiedForProduction: boolean;
  productionPaymentHoldNoteAr: string | null;
}

export interface ApprovalReadinessEvaluation {
  readinessState:
    | "BLOCKED_TECHNICAL"
    | "READY_FOR_COORDINATOR_START"
    | "READY_TO_FORWARD"
    | "READY_CLEAN_APPROVAL"
    | "READY_WITH_SHORTAGE"
    | "ALREADY_PROCESSED";
  headlineAr: string;
  summaryAr: string;
  blockingReasonsAr: string[];
  warningReasonsAr: string[];
  canCoordinatorStartReview: boolean;
  canCoordinatorForward: boolean;
  canCoordinatorRequestCorrection: boolean;
  canManagerApproveClean: boolean;
  canManagerApproveWithShortage: boolean;
  canManagerReject: boolean;
}

export interface ApprovalWorkspaceResponse {
  generatedAt: string;
  role: ApprovalRoleKey;
  requireDepositPolicy: boolean;
  lastIssuedDoorSerial: number;
  publishedCatalog?: PublishedCatalogRuntimeContext | null;
  materialStocks: ApprovalMaterialStockDto[];
  orders: ApprovalOrderDto[];
}
