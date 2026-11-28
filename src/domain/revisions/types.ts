import type { DoorConfiguration } from "@/domain/cpq/types";
import type { Door5StationCode } from "@/domain/order-detail/types";

export const REVISION_SCHEMA_VERSION = "1.0.0" as const;

export type RevisionRoleKey =
  | "coordinator"
  | "production_manager"
  | "factory_manager";

export type EngineeringRevisionStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "TECH_EVALUATION"
  | "AWAITING_CUSTOMER"
  | "AWAITING_MANAGER"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED";

export type RevisionDoorStatus =
  | "WAITING_PRODUCTION"
  | "IN_STATION"
  | "ON_HOLD"
  | "REVISION_HOLD"
  | "REWORK"
  | "READY";

export type DoorTreatmentDecision =
  | "APPLY_BEFORE_START"
  | "CONTINUE_CURRENT"
  | "REWORK_FROM_STATION"
  | "SPECIAL_TECHNICAL";

export interface RevisionCustomer {
  name: string;
  mobile: string;
  city: string;
  projectName: string | null;
}

export interface RevisionMaterialStock {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  isPieceUnit: boolean;
  wasteRate: number;
  availableStock: number;
}

export interface RevisionDoorUnit {
  doorId: string;
  lineId: string;
  currentSpecVersion: string;
  configuration: DoorConfiguration;
  unitPriceHalala: number;
  status: RevisionDoorStatus;
  originalStatusBeforeRevisionHold: RevisionDoorStatus | null;
  currentStation: Door5StationCode | "QUALITY_CHECK" | "FINISHED";
  completedStations: Door5StationCode[];
  lastActivityAt: string;
  lastActivityAr: string;
  qualityState: "PENDING" | "PASSED" | "REWORK";
  preExistingHoldReasonAr: string | null;
  revisionHoldId: string | null;
  revisionHoldReasonAr: string | null;
  revisionHoldStartedAt: string | null;
  /** Materials already physically consumed by completed stations (NEVER auto-returned!) */
  consumedMaterials: Record<string, number>;
  historyEvents: Array<{
    at: string;
    titleAr: string;
    actorAr: string;
    noteAr: string | null;
  }>;
}

export interface RevisionSpecSnapshot {
  versionId: string;
  orderCode: string;
  sourceRevisionCode: string;
  approvedAt: string;
  approvedBy: string;
  effectiveDoorIds: string[];
  configurationsByDoor: Record<string, DoorConfiguration>;
  totalHalala: number;
  noteAr: string;
}

export interface RevisionOrderContextDto {
  orderCode: string;
  orderStatus: "APPROVED" | "IN_PRODUCTION";
  customer: RevisionCustomer;
  distributorName: string | null;
  salesRepName: string | null;
  plannedDeliveryAt: string | null;
  approvedTotalHalala: number;
  activeSpecVersion: string;
  snapshots: RevisionSpecSnapshot[];
  doors: RevisionDoorUnit[];
  materialStocks: RevisionMaterialStock[];
}

export interface DoorProcessingPlan {
  doorId: string;
  decision: DoorTreatmentDecision | "";
  restartStation: Door5StationCode | null;
  decisionReasonAr: string;
  specialActionAr: string | null;
}

export interface RevisionCustomerAck {
  required: boolean;
  confirmed: boolean;
  confirmedBy: string | null;
  confirmedAt: string | null;
  noteAr: string | null;
}

export interface RevisionAuditEvent {
  eventId: string;
  occurredAt: string;
  actorName: string;
  actorRoleAr: string;
  actionAr: string;
  detailsAr: string;
  beforeStatus: string | null;
  afterStatus: string | null;
}

export interface RevisionHistoricalSummary {
  priceDeltaInclVatHalala: number;
  orderTotalBeforeHalala: number;
  orderTotalAfterHalala: number;
  materialSummaryAr: string;
  productionSummaryAr: string;
  recordedDiffs: Array<{
    fieldKey: string;
    fieldLabelAr: string;
    beforeAr: string;
    afterAr: string;
    impactAr: string;
  }>;
  decisionNoteAr: string | null;
}

export interface EngineeringRevisionDto {
  revisionKey: string;
  orderCode: string;
  revisionCode: string;
  status: EngineeringRevisionStatus;
  changeCategoryAr: string;
  reasonAr: string;
  createdBy: string;
  createdByRole: string;
  createdAt: string;
  submittedAt: string | null;
  evaluatedBy: string | null;
  evaluatedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  baseSpecVersion: string;
  resultingSpecVersion: string | null;
  affectedDoorIds: string[];
  beforeConfigs: Record<string, DoorConfiguration>;
  proposedConfigs: Record<string, DoorConfiguration>;
  doorTreatments: Record<string, DoorProcessingPlan>;
  customerAck: RevisionCustomerAck;
  historicalSummary: RevisionHistoricalSummary | null;
  returnOrRejectReasonAr: string | null;
  auditEvents: RevisionAuditEvent[];
}

export interface SpecFieldDiff {
  fieldKey: keyof DoorConfiguration;
  fieldLabelAr: string;
  category: "dimensions" | "model" | "finish" | "swing" | "hardware";
  beforeAr: string;
  afterAr: string;
  impactNoteAr: string;
  svgZone: "width" | "height" | "wall" | "leaf" | "finish" | "frame" | "lock" | "swing";
}

export interface RevisionPriceImpactSummary {
  perDoor: Array<{
    doorId: string;
    oldUnitHalala: number;
    newUnitHalala: number;
    deltaUnitHalala: number;
  }>;
  affectedDoorsCount: number;
  subtotalDeltaHalala: number;
  vatDeltaHalala: number;
  totalDeltaInclVatHalala: number;
  orderTotalBeforeHalala: number;
  orderTotalAfterHalala: number;
  requiresCustomerConfirmation: boolean;
}

export interface RevisionMaterialImpactRow {
  materialCode: string;
  nameAr: string;
  unitAr: string;
  oldRequirement: number;
  newRequirement: number;
  theoreticalDiff: number;
  consumedQuantity: number;
  reservedQuantity: number;
  additionalRequired: number;
  releasableReserveQty: number;
  availableStock: number;
  shortageQuantity: number;
  status: "OK" | "ADDITIONAL_AVAILABLE" | "SHORTAGE" | "CONSUMED_REVIEW";
  statusLabelAr: string;
}

export interface RevisionMaterialImpactSummary {
  rows: RevisionMaterialImpactRow[];
  hasShortage: boolean;
  hasConsumedMaterialWarning: boolean;
  overallStatusAr: string;
}

export interface DoorProductionImpactEval {
  doorId: string;
  lineId: string;
  originalStatus: RevisionDoorStatus;
  currentStation: RevisionDoorUnit["currentStation"];
  completedStations: Door5StationCode[];
  impactedStations: Door5StationCode[];
  requiresTreatmentDecision: boolean;
  isReadyDoorException: boolean;
  isPreExistingHold: boolean;
  severity: "LOW" | "MEDIUM" | "HIGH";
  severityLabelAr: string;
  repeatedStations: Door5StationCode[];
  estimatedAdditionalMinutes: number;
  blockedByMaterialShortage: boolean;
  recommendationAr: string;
}

export interface RevisionProductionImpactSummary {
  perDoor: DoorProductionImpactEval[];
  reworkDoorsCount: number;
  specialDecisionDoorsCount: number;
  totalAdditionalMinutes: number;
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  overallRiskLabelAr: string;
  deliveryImpactAr: string;
}

export interface RevisionValidationItem {
  id: string;
  severity: "blocking" | "warning" | "info";
  titleAr: string;
  reasonAr: string;
  entityRef: string;
  suggestionAr: string;
  targetSection: "doors" | "editor" | "production" | "inventory" | "decision";
}

export interface RevisionsWorkspaceResponse {
  generatedAt: string;
  role: RevisionRoleKey;
  availableOrders: Array<{
    orderCode: string;
    customerName: string;
    orderStatus: string;
    activeSpecVersion: string;
    doorsCount: number;
    revisionsCount: number;
  }>;
  order: RevisionOrderContextDto;
  revisions: EngineeringRevisionDto[];
}
