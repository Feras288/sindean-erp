import type { DoorConfiguration } from "@/domain/cpq/types";
import type { DoorQualityState } from "@/domain/order-detail/types";

export const DOCUMENTS_SCHEMA_VERSION = "1.0.0" as const;

export type DocumentRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "warehouse_manager"
  | "finance_officer";

export type DocumentTabKey =
  | "work_order"
  | "qr_labels"
  | "material_issue"
  | "account_statement";

export type LabelSizeKey = "50x30" | "70x40" | "100x50";

export type LabelPrintMode = "a4_sheet" | "thermal_roll";

export type DocumentStatusKey =
  | "READY_TO_PRINT"
  | "HISTORICAL_SNAPSHOT"
  | "INCOMPLETE_DATA"
  | "PREVIEW_DRAFT"
  | "SUPERSEDED";

export type MaterialIssueStatusKey =
  | "CREATED"
  | "AWAITING_EXECUTION"
  | "NEEDS_MATERIALS"
  | "PARTIALLY_ISSUED"
  | "FULLY_ISSUED";

export type DocumentDoorStatus =
  | "WAITING_PRODUCTION"
  | "IN_STATION"
  | "ON_HOLD"
  | "REWORK"
  | "READY";

export interface DocumentLineItem {
  lineId: string;
  quantity: number;
  locationNote: string;
  notes: string;
  unitTotalHalala: number;
  lineTotalHalala: number;
  doorIds: string[];
  configuration: DoorConfiguration;
}

export interface DocumentDoorUnit {
  doorId: string;
  lineId: string;
  modelCode: DoorConfiguration["model"];
  colorCode: DoorConfiguration["color"];
  colorNameAr: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  hingeSide: DoorConfiguration["hingeSide"];
  swingDirection: DoorConfiguration["swingDirection"];
  frameOption: DoorConfiguration["frameOption"];
  architraveOption: DoorConfiguration["architraveOption"];
  lockType: DoorConfiguration["lockType"];
  locationNote: string;
  specVersion: string;
  status: DocumentDoorStatus;
  qualityState: DoorQualityState;
  holdReasonAr: string | null;
  qrPayload: string;
  qrSvg: string | null;
}

export interface DocumentMaterialRow {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  isPieceUnit: boolean;
  baseQty: number;
  wasteRate: number;
  wasteQty: number;
  totalRequired: number;
  allocatedQty: number;
  issuedQty: number;
  shortageQty: number;
  resolutionNoteAr: string;
}

export interface DocumentMaterialIssue {
  issueCode: string;
  issuedAt: string;
  specVersion: string;
  sourceRevisionCode: string;
  requesterAr: string;
  warehouseAr: string;
  statusKey: MaterialIssueStatusKey;
  statusLabelAr: string;
  hasShortage: boolean;
  items: DocumentMaterialRow[];
  disclaimerAr: string;
  isHistoricalPreserved: boolean;
}

export interface DocumentPaymentEntry {
  paymentRef: string;
  amountHalala: number;
  methodLabelAr: string;
  recordedAt: string;
  status: "CONFIRMED" | "PENDING_VERIFICATION" | "RECORDED" | "REJECTED" | "CANCELLED";
  confirmedAt: string | null;
  confirmedBy: string | null;
  notesAr: string;
}

export interface DocumentAccountStatement {
  statementCode: string;
  issuedAt: string;
  specVersion: string;
  lines: DocumentLineItem[];
  subtotalHalala: number;
  vatRate: number;
  vatHalala: number;
  grandTotalHalala: number;
  confirmedPaidHalala: number;
  pendingPaidHalala: number;
  unpaidBalanceHalala: number;
  confirmedPayments: DocumentPaymentEntry[];
  pendingPayments: DocumentPaymentEntry[];
  isComplete: boolean;
  missingWarningAr: string | null;
  redactedForRole: boolean;
}

export interface DocumentApprovedSnapshot {
  specVersion: string; // e.g. "SPEC-V2" | "SPEC-V1" | "SPEC-V0"
  revisionCode: string; // e.g. "R02" | "R01" | "R00"
  badgeLabelAr: string; // e.g. "من اللقطة المعتمدة — SPEC-V2 / R02" or "من اللقطة المعتمدة الأساسية — R00"
  isCurrent: boolean;
  isHistorical: boolean;
  approvedAt: string;
  approvedBy: string;
  summaryAr: string;
  coveredDoorIds: string[];
  lines: DocumentLineItem[];
  doors: DocumentDoorUnit[];
  materialIssue: DocumentMaterialIssue;
}

export interface DeliveryPermitCheckItem {
  id: "all_doors_ready" | "all_qc_passed" | "full_payment_confirmed" | "no_operational_holds";
  labelAr: string;
  passed: boolean;
  detailAr: string;
}

export interface DeliveryPermitEligibility {
  eligible: boolean;
  statusLabelAr: string;
  requiredBannerAr: string;
  readyDoorCount: number;
  totalDoorCount: number;
  notReadyCount: number;
  qcPassedCount: number;
  unpaidBalanceHalala: number;
  activeHoldsCount: number;
  checks: DeliveryPermitCheckItem[];
  unmetReasonsAr: string[];
}

export interface DocumentCompleteness {
  hasApprovedSpecs: boolean;
  hasDoorIds: boolean;
  hasMaterialData: boolean;
  hasFinancialData: boolean;
  warningsAr: string[];
}

export interface DocumentOrderDto {
  schemaVersion: string;
  orderCode: string;
  workOrderCode: string;
  sourceKind: "live_db" | "scenario_seed" | "imported_json";
  sourceLabelAr: string;
  isDemoData: boolean;
  orderStatus: string;
  orderStatusLabelAr: string;
  workOrderReleased: boolean;
  workOrderStatusLabelAr: string;
  factoryNameAr: string;
  factoryCityAr: string;
  customer: {
    name: string;
    mobile: string;
    city: string;
    address: string;
  };
  distributorName: string;
  salesRepName: string;
  createdAt: string;
  plannedDeliveryAt: string | null;
  orderQrPayload: string;
  orderQrSvg: string | null;
  currentSpecVersion: string;
  snapshots: DocumentApprovedSnapshot[];
  accountStatement: DocumentAccountStatement;
  deliveryPermit: DeliveryPermitEligibility;
  completeness: DocumentCompleteness;
}

export interface DocumentOrderOption {
  orderCode: string;
  customerName: string;
  totalDoors: number;
  readyDoors: number;
  orderStatusLabelAr: string;
  currentSpecVersion: string;
  sourceKind: DocumentOrderDto["sourceKind"];
  scenarioBadgeAr: string;
  deliveryEligible: boolean;
}

export interface DocumentPrintLogDto {
  id: string;
  orderCode: string;
  documentType: DocumentTabKey;
  documentRef: string;
  specVersion: string;
  actorName: string;
  actorRole: DocumentRoleKey;
  eventKind: string;
  eventLabelAr: string;
  labelSizeMm: string | null;
  printMode: LabelPrintMode | null;
  selectedDoorCount: number | null;
  copiesPerLabel: number | null;
  notesAr: string | null;
  occurredAt: string;
}

export interface DocumentWorkspaceResponse {
  activeRole: DocumentRoleKey;
  activeOrder: DocumentOrderDto;
  availableOrders: DocumentOrderOption[];
  printLogs: DocumentPrintLogDto[];
}

export interface LabelInstance {
  instanceKey: string;
  copyIndex: number;
  copiesTotal: number;
  door: DocumentDoorUnit;
}

export interface LabelPrintPlan {
  sizeKey: LabelSizeKey;
  printMode: LabelPrintMode;
  totalSelectedDoors: number;
  copiesPerLabel: number;
  totalLabels: number;
  labelsPerPage: number;
  totalPages: number;
  pages: LabelInstance[][];
  atPageCss: string;
}
