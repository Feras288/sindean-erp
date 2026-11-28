import type { DoorConfiguration } from "@/domain/cpq/types";
import type { DoorUnitState, ManagedOrderStatus } from "@/domain/orders/types";

export const ORDER_DETAIL_SCHEMA_VERSION = "1.0.0" as const;

export type OrderDetailRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "sales_rep"
  | "distributor"
  | "customer";

export type OrderDetailTabKey =
  | "doors"
  | "specs"
  | "revisions"
  | "payments"
  | "attachments"
  | "documents"
  | "notifications"
  | "audit";

export type Door5StationCode =
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING";

export type StationStepState =
  | "NOT_STARTED"
  | "WAITING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "ON_HOLD"
  | "REWORK";

export type DoorQualityState = "PENDING" | "PASSED" | "FAILED" | "REWORK";

export interface Order360Customer {
  name: string;
  mobile: string;
  city: string;
  address: string;
  projectName: string | null;
}

export interface Order360LifecycleStage {
  stageCode: ManagedOrderStatus;
  labelAr: string;
  state: "completed" | "current" | "upcoming";
  occurredAt: string | null;
  plannedAt?: string | null;
  actorName: string | null;
  actorRole: string | null;
  notesAr: string | null;
}

export interface Order360LineItem {
  lineId: string;
  quantity: number;
  locationNote: string;
  notes: string;
  unitTotalHalala: number;
  lineTotalHalala: number;
  configuration: DoorConfiguration;
}

export interface DoorJourneyOperation {
  opId: string;
  stationCode: Door5StationCode | "QUALITY_CHECK";
  stationLabelAr: string;
  eventKind:
    | "OPERATION"
    | "HOLD"
    | "RESUME"
    | "DEFECT"
    | "REWORK"
    | "QUALITY_CHECK";
  operatorName: string;
  startedAt: string;
  /** Strictly null while operation is still ongoing! */
  completedAt: string | null;
  referenceMinutes: number;
  resultAr: string;
  notesAr: string | null;
  isRework?: boolean;
}

export interface Order360DoorUnit {
  doorCode: string;
  lineId: string;
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
  colorCode: DoorConfiguration["color"];
  colorNameAr: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  status: DoorUnitState;
  currentStation: Door5StationCode | "QUALITY_CHECK" | "FINISHED";
  stationStates: Record<Door5StationCode, StationStepState>;
  qualityState: DoorQualityState;
  holdReasonAr: string | null;
  holdSinceAt: string | null;
  reworkReasonAr: string | null;
  lastActivityAt: string;
  operations: DoorJourneyOperation[];
  /** Optional real scannable SVG generated server-side via qrcode library */
  qrSvg?: string;
}

export interface ApprovedSpecVersion {
  versionId: string;
  revisionCode: string;
  status: "ACTIVE" | "SUPERSEDED";
  approvedAt: string;
  approvedBy: string;
  effectiveNoteAr: string;
  lines: Order360LineItem[];
}

export interface RevisionDiffItem {
  lineId: string;
  fieldAr: string;
  beforeValueAr: string;
  afterValueAr: string;
  impactNoteAr: string;
}

export interface Order360Revision {
  revisionCode: string;
  createdAt: string;
  createdBy: string;
  reasonAr: string;
  descriptionAr: string;
  affectedLineIds: string[];
  status:
    | "DRAFT"
    | "SUBMITTED"
    | "UNDER_REVIEW"
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED"
    | "PROCESSED";
  decisionBy: string | null;
  decisionAt: string | null;
  productionImpactAr: string;
  diffs: RevisionDiffItem[];
}

export type Order360PaymentStatus =
  | "RECORDED"
  | "PENDING_VERIFICATION"
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED";

export interface Order360Payment {
  paymentRef: string;
  amountHalala: number;
  method: "bank_transfer" | "cash_with_rep" | "pos_mada";
  methodLabelAr: string;
  recordedAt: string;
  recordedBy: string;
  repName: string | null;
  status: Order360PaymentStatus;
  confirmedAt: string | null;
  confirmedBy: string | null;
  receiptFileName: string | null;
  notesAr: string | null;
}

export interface Order360Attachment {
  id: string;
  fileName: string;
  mimeType: string;
  kindAr: string;
  sizeBytes: number;
  addedAt: string;
  addedBy: string;
  lineId: string | null;
  protectedApproved: boolean;
  /** Strictly false when metadata comes from seeded DB without uploaded binary */
  hasLocalFile: boolean;
  noteAr: string | null;
}

export interface Order360DocumentCard {
  id: string;
  docType: "work_order" | "material_issue" | "qr_labels" | "account_statement";
  titleAr: string;
  referenceCode: string;
  createdAt: string;
  statusAr: string;
  summaryAr: string;
  linkedRoute: string | null;
}

export interface Order360Notification {
  id: string;
  titleAr: string;
  categoryAr: string;
  channel: "WhatsApp" | "البريد الإلكتروني" | "إشعار البوابة";
  recipientAr: string;
  createdAt: string;
  simulatedSentAt: string | null;
  status: "DRAFT" | "SCHEDULED_DEMO" | "SIMULATED_SENT" | "SIMULATED_FAILED" | "CANCELLED";
  messageBodyAr: string;
}

export interface Order360InternalComment {
  id: string;
  authorName: string;
  authorRoleAr: string;
  bodyAr: string;
  mentions: string[];
  createdAt: string;
  replyToId?: string | null;
}

export type AuditCategory =
  | "status"
  | "production"
  | "payment"
  | "revision"
  | "quality"
  | "document"
  | "stock"
  | "comment";

export interface Order360AuditEvent {
  eventId: string;
  category: AuditCategory;
  titleAr: string;
  descriptionAr: string;
  actorName: string;
  actorRoleAr: string;
  occurredAt: string;
  entityRef: string | null;
  beforeValueAr: string | null;
  afterValueAr: string | null;
}

export interface Order360StockAlert {
  alertId: string;
  materialCode: string;
  materialNameAr: string;
  unitAr: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
  detectedAt: string;
  status: "OPEN_SHORTAGE" | "PO_FOLLOWUP" | "RESOLVED_RECEIVED";
  statusLabelAr: string;
  affectedDoorCodes: string[];
  impactAr: string;
  resolutionNoteAr: string | null;
}

export interface Order360Dto {
  schemaVersion: string;
  orderCode: string;
  status: ManagedOrderStatus;
  customer: Order360Customer;
  distributorName: string | null;
  salesRepId: string | null;
  salesRepName: string | null;
  orderCreatedAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  plannedDeliveryAt: string | null;
  deliveredAt: string | null;
  lifecycleStages: Order360LifecycleStage[];
  lines: Order360LineItem[];
  doorUnits: Order360DoorUnit[];
  approvedSpec: {
    activeVersion: ApprovedSpecVersion;
    previousVersions: ApprovedSpecVersion[];
  };
  revisions: Order360Revision[];
  payments: Order360Payment[];
  attachments: Order360Attachment[];
  documents: Order360DocumentCard[];
  customerNotifications: Order360Notification[];
  /** Strictly empty array when sanitized for external roles (distributor / customer)! */
  internalComments: Order360InternalComment[];
  auditEvents: Order360AuditEvent[];
  stockAlerts: Order360StockAlert[];
}

export interface Order360DerivedMetrics {
  totalLines: number;
  totalDoors: number;
  readyDoors: number;
  inStationDoors: number;
  waitingDoors: number;
  heldDoors: number;
  reworkDoors: number;
  readinessPct: number;
  subtotalHalala: number;
  vatHalala: number;
  totalHalala: number;
  confirmedPaidHalala: number;
  pendingPaymentsHalala: number;
  rejectedPaymentsHalala: number;
  /** Strictly totalHalala - confirmedPaidHalala */
  outstandingBalanceHalala: number;
  openStockShortagesCount: number;
  activeRevisionsCount: number;
}
