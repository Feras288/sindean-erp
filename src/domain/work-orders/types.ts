export const WO_SCHEMA_VERSION = "1.0.0" as const;

export type WorkOrderStatusType =
  | "DRAFT"
  | "PLANNED"
  | "READY_TO_RELEASE"
  | "RELEASED"
  | "IN_PROGRESS"
  | "PRODUCTION_COMPLETE"
  | "CLOSED"
  | "CANCELLED";

export type WorkOrderHoldStatusType = "NONE" | "PARTIAL" | "FULL";
export type WorkOrderPriority = "urgent" | "high" | "normal" | "low";

export type WorkOrderStationCode =
  | "QUEUE"
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING"
  | "QUALITY_CHECK"
  | "FINISHED";

export type ProductionStation5 =
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING";

export type WorkOrderRoleKey =
  | "production_manager"
  | "factory_manager"
  | "coordinator"
  | "warehouse_officer"
  | "station_worker"
  | "quality_inspector";

export interface CatalogOrderDoorSpec {
  doorCode: string;
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
  colorNameAr: string;
  colorCode: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  swingAr: string;
  lockAr: string;
  frameAr: string;
  approvedSpecRevision: string;
  bomSnapshotId: string;
  routingSnapshotId: string;
  pendingRevisionImpact?: string | null;
}

export interface WorkOrderCatalogOrderDto {
  id: string;
  orderCode: string;
  customerName: string;
  projectName: string;
  distributorName: string | null;
  salesRepName: string;
  city: string;
  approvalStatus: "APPROVED" | "AWAITING_APPROVAL" | "IN_REVIEW";
  approvedAt: string | null;
  approvedBy: string | null;
  unpaidBalanceHalala: number;
  deliveryHoldReason: string | null;
  pendingRevisionCode: string | null;
  revisionSummaryAr: string | null;
  doors: CatalogOrderDoorSpec[];
}

export interface WarehouseStockDto {
  id: string;
  materialCode: string;
  nameAr: string;
  category: string;
  unitAr: string;
  onHandQty: number;
  reservedQty: number;
  /** Strictly computed as max(0, onHandQty - reservedQty); NEVER includes incomingQty! */
  availableQty: number;
  incomingQty: number;
  incomingEta: string | null;
  wastePct: number;
}

export interface WorkOrderBatchDto {
  id: string;
  batchCode: string;
  workOrderId: string;
  unitCodes: string[];
  status: "PLANNED" | "RELEASED" | "IN_PROGRESS" | "COMPLETE" | "HELD";
  priority: WorkOrderPriority;
  plannedStartAt: string;
  plannedCompletionAt: string;
  releasedAt: string | null;
  releasedBy: string | null;
  holdStatus: WorkOrderHoldStatusType;
  notes: string | null;
}

export interface WorkOrderUnitDto {
  id: string;
  workOrderId: string;
  doorCode: string;
  batchCode: string | null;
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
  colorNameAr: string;
  colorCode: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  swingAr: string;
  lockAr: string;
  frameAr: string;
  approvedSpecRevision: string;
  bomSnapshotId: string;
  routingSnapshotId: string;
  releaseStatus: "NOT_RELEASED" | "RELEASED";
  currentStation: WorkOrderStationCode;
  productionState: "NOT_STARTED" | "QUEUED" | "IN_PROGRESS" | "COMPLETED";
  qualityState: "PENDING" | "PASSED" | "REWORK_REQUIRED";
  isHeld: boolean;
  holdReason: string | null;
  isRework: boolean;
  reworkReason: string | null;
  pendingRevisionImpact: string | null;
  readyAt: string | null;
  lastEventAt: string;
}

export interface WorkOrderMaterialReqDto {
  id: string;
  workOrderId: string;
  batchCode: string | null;
  materialCode: string;
  materialNameAr: string;
  unitAr: string;
  requiredQty: number;
  wastePolicyAr: string;
  reservedQty: number;
  issuedQty: number;
  returnedQty: number;
}

export interface MaterialIssueLine {
  materialCode: string;
  materialNameAr: string;
  unitAr: string;
  requestedQty: number;
  issuedQty: number;
}

export interface WorkOrderMaterialIssueDto {
  id: string;
  issueNumber: string;
  workOrderId: string;
  batchCode: string | null;
  status: "DRAFT" | "APPROVED_FOR_ISSUE" | "PARTIAL" | "EXECUTED" | "CANCELLED";
  lines: MaterialIssueLine[];
  createdBy: string;
  executedBy: string | null;
  executedAt: string | null;
  createdAt: string;
}

export interface WorkOrderHoldDto {
  id: string;
  holdCode: string;
  workOrderId: string;
  scope: "FULL" | "BATCH" | "UNITS";
  affectedDoorCodes: string[];
  reasonCode: string;
  descriptionAr: string;
  startedBy: string;
  startedAt: string;
  endedBy: string | null;
  endedAt: string | null;
}

export interface WorkOrderOperationDto {
  id: string;
  operationCode: string;
  workOrderId: string;
  doorCode: string;
  stationCode: WorkOrderStationCode;
  status: "ACTIVE" | "COMPLETED" | "HELD" | "REWORK";
  operatorName: string;
  startedAt: string;
  completedAt: string | null;
  qualityRelated: boolean;
  notesAr: string | null;
}

export interface WorkOrderEventDto {
  id: string;
  eventCode: string;
  workOrderId: string;
  eventType: string;
  titleAr: string;
  actorName: string;
  actorRole: string;
  reasonAr: string | null;
  entityRef: string | null;
  beforeState: string | null;
  afterState: string | null;
  correlationId: string | null;
  occurredAt: string;
}

export interface WorkOrderDto {
  id: string;
  workOrderNumber: string;
  commercialOrderCode: string;
  customerName: string;
  projectName: string;
  status: WorkOrderStatusType;
  priority: WorkOrderPriority;
  holdStatus: WorkOrderHoldStatusType;
  holdReasonSummary: string | null;
  plannedStartAt: string;
  plannedCompletionAt: string;
  releasedAt: string | null;
  productionCompletedAt: string | null;
  closedAt: string | null;
  createdBy: string;
  productionManagerName: string;
  revisionNumber: number;
  publishedRulesVersion?: string | null;
  publishedCatalogVersion?: string | null;
  hasBomSnapshot: boolean;
  routingValid: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  batches: WorkOrderBatchDto[];
  units: WorkOrderUnitDto[];
  materialRequirements: WorkOrderMaterialReqDto[];
  issueOrders: WorkOrderMaterialIssueDto[];
  holds: WorkOrderHoldDto[];
  operations: WorkOrderOperationDto[];
  events: WorkOrderEventDto[];
}

export interface MaterialCoverageRow {
  requirement: WorkOrderMaterialReqDto;
  onHandQty: number;
  warehouseReservedQty: number;
  availableForIssueQty: number;
  incomingQty: number;
  incomingEta: string | null;
  remainingToIssueQty: number;
  shortageQty: number;
  coverageStatus: "COVERED" | "PARTIAL" | "SHORTAGE";
  impactNoteAr: string;
  suggestedActionAr: string;
}

export interface MaterialReadinessSummary {
  overallStatus: "COMPLETE" | "PARTIAL" | "SHORTAGE" | "NEEDS_REVIEW";
  totalShortageItems: number;
  maxCoverableDoors: number;
  rows: MaterialCoverageRow[];
}

export type ReleaseCheckStatus = "PASS" | "WARNING" | "BLOCKING" | "UNVERIFIED";

export interface ReleaseGateCheck {
  code: string;
  index: number;
  titleAr: string;
  status: ReleaseCheckStatus;
  explanationAr: string;
  actionTab?: "plan" | "materials" | "execution" | "schedule";
}

export interface ReleaseGateAssessment {
  workOrderNumber: string;
  targetDoorCodes: string[];
  batchCode: string | null;
  canRelease: boolean;
  blockingCount: number;
  warningCount: number;
  checks: ReleaseGateCheck[];
}

export interface WorkOrdersKpis {
  openWorkOrders: number;
  readyToRelease: number;
  inProgress: number;
  onHold: number;
  withMaterialShortage: number;
  doorsInManufacturing: number;
  doorsReadyAfterQc: number;
  productionComplete: number;
}

export interface StationCapacityMetric {
  stationCode: ProductionStation5;
  titleAr: string;
  stepNumber: number;
  minutesPerDoorRef: number;
  waitingDoors: number;
  activeDoors: number;
  completedDoors: number;
  theoreticalLoadMinutes: number;
  dailyShiftCapacityMinutes: number;
  occupancyPct: number;
  isPlanningConflict: boolean;
}

export interface WorkOrdersSnapshot {
  generatedAt: string;
  activePublishedRulesVersion?: string | null;
  activePublishedCatalogVersion?: string | null;
  workOrders: WorkOrderDto[];
  warehouseStock: WarehouseStockDto[];
  catalogOrders: WorkOrderCatalogOrderDto[];
  kpis: WorkOrdersKpis;
  stationCapacity: StationCapacityMetric[];
}
