import type {
  DoorColorCode,
  DoorModelCode,
  DoorPriorityLevel,
  ProductionBoardDoorDto,
  ProductionStationCode,
} from "@/domain/production-board/types";

export const QUALITY_SCHEMA_VERSION = "1.0.0" as const;

export type QualityRoleKey =
  | "production_manager"
  | "quality_inspector"
  | "factory_manager"
  | "station_worker"
  | "distributor"
  | "customer";

export type QualityChecklistType =
  | "dimensions"
  | "color"
  | "opening_direction"
  | "finishing"
  | "lock_hinges"
  | "packaging";

export type QualityChecklistItemStatus = "UNCHECKED" | "PASS" | "FAIL";

export type QualityInspectionStatus =
  | "IN_PROGRESS"
  | "PASSED"
  | "FAILED"
  | "CANCELLED";

export type QualityInspectionType = "INITIAL" | "REINSPECTION";

export type QualityReworkPlanStatus =
  | "PROPOSED"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type QualityAuditEventType =
  | "INSPECTION_STARTED"
  | "CHECKLIST_ITEM_RECORDED"
  | "CHECKLIST_ITEM_UPDATED"
  | "INSPECTION_PASSED"
  | "INSPECTION_FAILED"
  | "DEFECT_RECORDED"
  | "STATION_ATTRIBUTION_OVERRIDDEN"
  | "REWORK_PLAN_PROPOSED"
  | "REWORK_PLAN_APPROVED"
  | "DOOR_ROUTED_TO_REWORK"
  | "DOOR_PLACED_ON_QUALITY_HOLD"
  | "REWORK_COMPLETED_SIMULATED"
  | "REINSPECTION_QUEUED"
  | "REINSPECTION_PASSED"
  | "REINSPECTION_FAILED"
  | "INSPECTION_CANCELLED"
  | "JSON_IMPORTED";

export interface QualityChecklistItem {
  checkId: string;
  checkType: QualityChecklistType;
  labelAr: string;
  status: QualityChecklistItemStatus;
  referenceValueAr: string;
  measuredWidthMm?: number | null;
  measuredHeightMm?: number | null;
  measuredSummaryAr?: string | null;
  notesAr?: string | null;
  updatedAt?: string | null;
}

export interface DefectPhotoMetadata {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  capturedAt: string;
  storageScope: "LOCAL_SESSION_PREVIEW_ONLY";
  noteAr: string;
}

export interface QualityDefectDto {
  id: string;
  defectCode: string;
  inspectionCode: string;
  doorCode: string;
  orderCode: string;
  modelCode: DoorModelCode;
  colorCode: DoorColorCode;
  checkType: QualityChecklistType;
  reasonCode: string;
  reasonDescriptionAr: string;
  suggestedResponsibleStation: ProductionStationCode;
  responsibleStation: ProductionStationCode;
  attributionOverrideReason: string | null;
  suggestedReturnStation: ProductionStationCode;
  returnStation: ProductionStationCode;
  requiresEngineeringRevision: boolean;
  photoMetadata: DefectPhotoMetadata | null;
  notesAr: string | null;
  source: "SEEDED" | "LIVE_QUALITY" | "IMPORTED_JSON";
  createdAt: string;
}

export interface QualityDefectDraftInput {
  checkType: QualityChecklistType;
  reasonCode: string;
  responsibleStation: ProductionStationCode;
  attributionOverrideReason?: string | null;
  returnStation: ProductionStationCode;
  requiresEngineeringRevision?: boolean;
  photoMetadata?: DefectPhotoMetadata | null;
  notesAr?: string | null;
}

export type ReworkRouteStepCode = ProductionStationCode | "QUALITY_CHECK";

export interface QualityReworkPlanDto {
  id: string;
  reworkPlanCode: string;
  doorCode: string;
  orderCode: string;
  sourceInspectionCode: string;
  status: QualityReworkPlanStatus;
  targetStation: ProductionStationCode;
  requiredOperations: ReworkRouteStepCode[];
  completedOperations: ProductionStationCode[];
  affectedDefectCodes: string[];
  responsibleStations: ProductionStationCode[];
  reasonAr: string;
  overrideWarningAccepted: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  source: "SEEDED" | "LIVE_QUALITY" | "IMPORTED_JSON";
  createdAt: string;
}

export interface QualityInspectionDto {
  id: string;
  inspectionCode: string;
  doorCode: string;
  orderCode: string;
  customerName: string;
  modelCode: DoorModelCode;
  colorCode: DoorColorCode;
  colorNameAr: string;
  attemptNumber: number;
  inspectionType: QualityInspectionType;
  status: QualityInspectionStatus;
  inspectorId: string;
  inspectorName: string;
  specVersion: string;
  queueEnteredAt: string;
  startedAt: string;
  completedAt: string | null;
  result: "PASSED" | "FAILED" | null;
  checklist: QualityChecklistItem[];
  defects: QualityDefectDto[];
  summaryNoteAr: string | null;
  linkedReworkPlanCode: string | null;
  source: "SEEDED" | "LIVE_QUALITY" | "IMPORTED_JSON";
}

export interface QualityAuditEventDto {
  id: string;
  eventCode: string;
  doorCode: string;
  orderCode: string | null;
  inspectionCode: string | null;
  reworkPlanCode: string | null;
  eventType: QualityAuditEventType;
  eventLabelAr: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  beforeState: string | null;
  afterState: string | null;
  details: Record<string, unknown> | null;
  occurredAt: string;
}

export interface DefectReasonDefinition {
  reasonCode: string;
  checkType: QualityChecklistType;
  labelAr: string;
  suggestedResponsibleStation: ProductionStationCode;
  suggestedReturnStation: ProductionStationCode;
  requiresNote?: boolean;
  mayIndicateSpecIssue?: boolean;
}

export interface QualityChecklistDefinition {
  checkType: QualityChecklistType;
  stepNumber: number;
  labelAr: string;
  descriptionAr: string;
  manualVerificationHintAr: string;
}

export type DoorQualityEligibilityResult =
  | {
      eligible: true;
      mode: "INITIAL" | "REINSPECTION" | "RESUME_IN_PROGRESS";
      attemptNumber: number;
      activeInspectionCode: string | null;
      previousFailedInspectionCode: string | null;
      headlineAr: string;
      detailAr: string;
    }
  | {
      eligible: false;
      reasonCode:
        | "UNKNOWN_DOOR"
        | "MISSING_SPEC"
        | "IN_PRODUCTION"
        | "IN_REWORK"
        | "QUALITY_HOLD"
        | "ALREADY_READY"
        | "DELIVERED";
      headlineAr: string;
      detailAr: string;
    };

export interface QualityQueueEntry {
  door: ProductionBoardDoorDto;
  enteredQueueAt: string;
  waitMs: number;
  waitLabelAr: string;
  inspectionType: QualityInspectionType;
  attemptNumber: number;
  activeInspectionCode: string | null;
  previousFailedInspectionCode: string | null;
  priority: DoorPriorityLevel;
}

export interface QualityOperationalSummary {
  waitingInspectionCount: number;
  inProgressCount: number;
  passedTodayCount: number;
  failedReportsTodayCount: number;
  defectsRecordedTodayCount: number;
  activeReworkDoorsCount: number;
  qualityHoldDoorsCount: number;
  avgWaitMinutes: number | null;
  periodLabelAr: string;
}

export type AnalyticsPeriodKey =
  | "this_week"
  | "last_4_weeks"
  | "last_8_weeks"
  | "all"
  | "custom";

export interface QualityAnalyticsFilters {
  period: AnalyticsPeriodKey;
  customFrom: string; // YYYY-MM-DD
  customTo: string; // YYYY-MM-DD
  orderCode: string; // "ALL" or code
  modelCode: DoorModelCode | "ALL";
  colorCode: DoorColorCode | "ALL";
  reasonCode: string; // "ALL" or reasonCode
  responsibleStation: ProductionStationCode | "ALL";
  inspectionType: QualityInspectionType | "ALL";
}

export interface ParetoBarItem {
  reasonCode: string;
  labelAr: string;
  checkType: QualityChecklistType;
  count: number;
  sharePct: number;
  cumulativePct: number;
  linkedStations: ProductionStationCode[];
  defectCodes: string[];
  doorCodes: string[];
}

export interface StationQualityStat {
  stationCode: ProductionStationCode;
  stationNameAr: string;
  attributedDefectsCount: number;
  reworkStartsCount: number;
  topReasons: Array<{ reasonCode: string; labelAr: string; count: number }>;
  affectedDoorCodes: string[];
  reworkPlanCodes: string[];
}

export interface WeeklyQualityPoint {
  weekKey: string; // YYYY-MM-DD of Sunday start (Asia/Riyadh)
  weekLabelAr: string;
  startDateIso: string;
  endDateIso: string;
  totalCompleted: number;
  passedCount: number;
  failedCount: number;
  nonConformanceRatePct: number | null; // null when totalCompleted === 0 ("لا توجد بيانات كافية")
}

export interface QualityAnalyticsSummary {
  totalFilteredInspections: number;
  totalCompletedInspections: number;
  totalPassedInspections: number;
  totalFailedInspections: number;
  totalFilteredDefects: number;
  firstPassYieldPct: number | null;
  firstPassNumerator: number;
  firstPassDenominator: number;
  nonConformanceRatePct: number | null;
  reworkCyclesCount: number;
  avgInspectionWaitMinutes: number | null;
  topDefectReason: ParetoBarItem | null;
  pareto: ParetoBarItem[];
  stationStats: StationQualityStat[];
  weeklyTrend: WeeklyQualityPoint[];
  filteredInspections: QualityInspectionDto[];
  filteredDefects: QualityDefectDto[];
  filteredReworkPlans: QualityReworkPlanDto[];
}

export interface QualityWorkspaceResponse {
  schemaVersion: typeof QUALITY_SCHEMA_VERSION;
  generatedAt: string;
  role: QualityRoleKey;
  restrictedExternalRole: boolean;
  /** Live published rules version from Screen 17 governing defect reason suggestions (e.g. RULES-V2) */
  publishedRulesVersion?: string | null;
  /** Merged live published defect reason catalog from Screen 17 + Screen 12 canonical defaults */
  defectReasonCatalog?: DefectReasonDefinition[];
  doors: ProductionBoardDoorDto[];
  inspections: QualityInspectionDto[];
  defects: QualityDefectDto[];
  reworkPlans: QualityReworkPlanDto[];
  events: QualityAuditEventDto[];
}
