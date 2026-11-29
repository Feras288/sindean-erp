export const WORKFLOW_SCHEMA_VERSION = "25.1.0" as const;

export type WorkflowMajorStageCode =
  | "CREATION"
  | "REVIEW"
  | "APPROVAL"
  | "PRODUCTION"
  | "QUALITY"
  | "DELIVERY";

export type WorkflowStageStatus =
  | "COMPLETED"
  | "CURRENT"
  | "AWAITING_ACTION"
  | "STOPPED"
  | "DELAYED"
  | "UPCOMING"
  | "NOT_APPLICABLE";

export type WorkflowOverallOrderStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "CORRECTION_REQUIRED"
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "IN_PRODUCTION"
  | "QUALITY_CHECK"
  | "READY_FOR_DELIVERY"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED";

export type WorkflowDepartmentCode =
  | "SALES_DISTRIBUTOR"
  | "COORDINATION_REVIEW"
  | "FACTORY_MANAGEMENT"
  | "PRODUCTION_WO"
  | "WAREHOUSE_MATERIALS"
  | "QUALITY"
  | "FINANCE_DELIVERY";

export type WorkflowRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "warehouse_officer"
  | "finance_officer"
  | "quality_inspector"
  | "sales_rep"
  | "station_worker"
  | "distributor"
  | "customer";

export type WorkflowPriority = "urgent" | "high" | "normal" | "low";

export type WorkflowTaskStatus =
  | "NEW"
  | "READY"
  | "IN_PROGRESS"
  | "WAITING_DEPENDENCY"
  | "BLOCKED"
  | "COMPLETED"
  | "CANCELLED"
  | "REASSIGNED";

export type WorkflowTaskType =
  | "ORDER_REVIEW"
  | "CORRECTION_FIX"
  | "APPROVAL_DECISION"
  | "WORK_ORDER_PLAN"
  | "WORK_ORDER_RELEASE"
  | "MATERIAL_SHORTAGE"
  | "REVISION_REVIEW"
  | "QUALITY_INSPECTION"
  | "REWORK_FOLLOWUP"
  | "PAYMENT_CONFIRMATION"
  | "DELIVERY_CLEARANCE"
  | "COORDINATION";

export type WorkflowEntityType =
  | "ORDER"
  | "WORK_ORDER"
  | "BATCH"
  | "DOOR"
  | "MATERIAL"
  | "PAYMENT"
  | "REVISION"
  | "QUALITY"
  | "DELIVERY";

export type WorkflowDependencyType =
  | "FINISH_TO_START"
  | "CONDITION_GATE"
  | "APPROVAL_GATE"
  | "QUALITY_GATE"
  | "PAYMENT_GATE";

export type WorkflowDependencyStatus = "PENDING" | "SATISFIED" | "BLOCKED";

export type WorkflowBlockerScope = "ORDER" | "BATCH" | "DOORS" | "TASK";

export type WorkflowBlockerCategory =
  | "INCOMPLETE_DATA"
  | "CORRECTION_REQUIRED"
  | "PENDING_APPROVAL"
  | "CONFIG_RULE_BLOCKER"
  | "UNRESOLVED_REVISION"
  | "WO_NOT_ELIGIBLE"
  | "MATERIAL_SHORTAGE"
  | "PRODUCTION_HOLD"
  | "QUALITY_FAILURE"
  | "OPEN_REWORK"
  | "PAYMENT_HOLD"
  | "MISSING_DOCUMENT"
  | "ADMIN_DECISION";

export type WorkflowBlockerSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type WorkflowBlockerStatus = "OPEN" | "IN_TREATMENT" | "RESOLVED";

export type WorkflowRecordSource =
  | "SEEDED"
  | "LIVE"
  | "DEMO_SIMULATION"
  | "IMPORTED_JSON";

export type WorkflowTabKey =
  | "overview"
  | "map"
  | "tasks"
  | "blockers"
  | "history";

export type WorkflowSimulationEventKind =
  | "COMPLETE_CORRECTION"
  | "RECORD_APPROVAL"
  | "CREATE_WORK_ORDER"
  | "SIMULATE_MATERIAL_SHORTAGE"
  | "SIMULATE_MATERIAL_RECEIPT_AND_RESOLVE"
  | "SIMULATE_QC_PASS"
  | "SIMULATE_QC_FAIL_REWORK"
  | "SIMULATE_PAYMENT_PENDING"
  | "SIMULATE_PAYMENT_CONFIRMED";

export interface WorkflowDefinitionStageNode {
  stageCode: WorkflowMajorStageCode;
  order: number;
  titleAr: string;
  shortTitleAr: string;
  descriptionAr: string;
  responsibleDepartment: WorkflowDepartmentCode;
  responsibleRole: WorkflowRoleKey;
  primaryScreenCode: string;
  primaryHref: string;
  entryPrerequisitesAr: string[];
  exitConditionsAr: string[];
  subNodesAr: string[];
  parallelNoteAr?: string;
}

export interface WorkflowTransitionRuleDef {
  ruleId: string;
  fromState: WorkflowOverallOrderStatus | string;
  toState: WorkflowOverallOrderStatus | string;
  allowed: boolean;
  conditionAr: string;
  enforcingScreenCode: string;
  enforcingHref: string;
}

export interface WorkflowExceptionPathDef {
  pathId: string;
  code:
    | "CORRECTION_LOOP"
    | "MATERIAL_SHORTAGE"
    | "POST_APPROVAL_REVISION"
    | "QUALITY_REWORK"
    | "PAYMENT_DELIVERY_HOLD";
  titleAr: string;
  fromStage: WorkflowMajorStageCode;
  toStage: WorkflowMajorStageCode;
  triggerAr: string;
  ruleGuaranteeAr: string;
  targetScreenCode: string;
  targetHref: string;
  exampleOrderCode: string;
}

export interface WorkflowDefinitionDto {
  workflowDefinitionId: string;
  name: string;
  version: string;
  status: "PUBLISHED" | "DEPRECATED";
  effectiveAt: string;
  stages: WorkflowDefinitionStageNode[];
  transitionRules: WorkflowTransitionRuleDef[];
  exceptionPaths: WorkflowExceptionPathDef[];
  notesAr: string | null;
}

export interface WorkflowDoorSnapshot {
  doorCode: string;
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
  colorNameAr: string;
  currentStation:
    | "NOT_RELEASED"
    | "CLADDING"
    | "CUTTING"
    | "AUTO_LINE"
    | "FRAMES"
    | "PACKAGING"
    | "QUALITY_CHECK"
    | "READY"
    | "DELIVERED";
  operationalState:
    | "NOT_RELEASED"
    | "QUEUED"
    | "IN_PROGRESS"
    | "OVERRUN"
    | "WARNING"
    | "STOPPED"
    | "REWORK"
    | "IN_QC"
    | "READY"
    | "DELIVERED";
  isReady: boolean;
  isRework: boolean;
  noteAr?: string;
}

export interface WorkflowFinancialSnapshot {
  grandTotalHalala: number;
  confirmedPaidHalala: number;
  pendingPaidHalala: number;
  unpaidBalanceHalala: number;
  deliveryPaymentSatisfied: boolean;
  policyNoteAr: string;
}

export interface WorkflowRevisionSnapshot {
  revisionCode: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  summaryAr: string;
  approvedSpecVersion: string;
  affectedDoorCodes: string[];
  appliedToProduction: boolean;
}

export interface WorkflowMaterialSnapshot {
  materialCode: string;
  materialNameAr: string;
  unitAr: string;
  requiredQty: number;
  availableQty: number;
  shortageQty: number;
  incomingQty: number;
  incomingEtaAr: string | null;
  incomingReceived: boolean;
  partialEligibleDoorsCount: number;
}

export interface WorkflowCoordinationNote {
  noteId: string;
  authorId: string;
  authorName: string;
  authorRoleAr: string;
  text: string;
  createdAt: string;
}

export interface WorkflowStageInstanceDto {
  stageInstanceId: string;
  workflowInstanceId: string;
  stageCode: WorkflowMajorStageCode;
  status: WorkflowStageStatus;
  responsibleRole: WorkflowRoleKey;
  substageSummaryAr: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface WorkflowTaskDto {
  taskId: string;
  workflowInstanceId: string;
  commercialOrderId: string;
  entityType: WorkflowEntityType;
  entityId: string;
  title: string;
  description: string;
  taskType: WorkflowTaskType;
  departmentCode: WorkflowDepartmentCode;
  requiredPermission: string;
  requiredStationCode: string | null;
  assignedRole: WorkflowRoleKey;
  assignedUserId: string | null;
  assignedUserName: string | null;
  priority: WorkflowPriority;
  status: WorkflowTaskStatus;
  waitingReasonAr: string | null;
  actionLabelAr: string;
  actionScreenCode: string;
  actionHref: string;
  coordinationNotes: WorkflowCoordinationNote[];
  slaTargetHours: number | null;
  createdAt: string;
  startedAt: string | null;
  dueAt: string | null;
  completedAt: string | null;
  isSimulated: boolean;
  source: WorkflowRecordSource;
  // Derived fields computed by central engine
  dependencyIds: string[];
  blockerIds: string[];
  isOverdue: boolean;
  isDueSoon: boolean;
  aging: WorkflowTaskAgingDto;
  canStartNow: boolean;
  unmetDependencyTitlesAr: string[];
}

export interface WorkflowTaskAgingDto {
  queueWaitMinutes: number;
  activeProcessingMinutes: number;
  waitingBlockedMinutes: number;
  totalElapsedMinutes: number;
  overdueMinutes: number;
  slaState: "ON_TRACK" | "DUE_SOON" | "OVERDUE" | "COMPLETED" | "NO_SLA";
  slaLabelAr: string;
}

export interface WorkflowDependencyDto {
  dependencyId: string;
  workflowInstanceId: string;
  predecessorTaskId: string;
  successorTaskId: string;
  dependencyType: WorkflowDependencyType;
  conditionAr: string;
  isBlocking: boolean;
  status: WorkflowDependencyStatus;
}

export interface WorkflowBlockerDto {
  blockerId: string;
  workflowInstanceId: string;
  commercialOrderId: string;
  scope: WorkflowBlockerScope;
  affectedEntityType: WorkflowEntityType;
  affectedEntityId: string;
  affectedUnitsSummaryAr: string;
  affectedTaskIds: string[];
  category: WorkflowBlockerCategory;
  severity: WorkflowBlockerSeverity;
  titleAr: string;
  reasonAr: string;
  detectedByRuleAr: string;
  proposedActionAr: string;
  targetScreenCode: string;
  targetHref: string;
  status: WorkflowBlockerStatus;
  resolutionNoteAr: string | null;
  sourceEventId: string | null;
  responsibleRole: WorkflowRoleKey;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  source: WorkflowRecordSource;
  ageHours: number;
}

export interface WorkflowEventDto {
  eventId: string;
  sequenceNo: number;
  workflowInstanceId: string;
  commercialOrderId: string;
  taskId: string | null;
  eventType: string;
  titleAr: string;
  actorId: string;
  actorNameSnapshot: string;
  actorRoleSnapshot: string;
  actorRoleLabelAr: string;
  occurredAt: string;
  previousState: string | null;
  nextState: string | null;
  reasonAr: string | null;
  sourceModule: string;
  sourceEventId: string;
  correlationId: string | null;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  isSimulation: boolean;
  source: WorkflowRecordSource;
}

export interface WorkflowInstanceDto {
  workflowInstanceId: string;
  workflowDefinitionId: string;
  workflowDefinitionVersion: string;
  commercialOrderId: string;
  customerName: string;
  distributorName: string | null;
  salesRepName: string;
  city: string;
  priority: WorkflowPriority;
  overallStatus: WorkflowOverallOrderStatus;
  currentMajorStage: WorkflowMajorStageCode;
  specVersion: string;
  totalDoors: number;
  readyDoors: number;
  inProductionDoors: number;
  inQualityDoors: number;
  reworkDoors: number;
  heldDoors: number;
  workOrderIds: string[];
  doorBreakdown: WorkflowDoorSnapshot[];
  financialSnapshot: WorkflowFinancialSnapshot;
  revisionSnapshot: WorkflowRevisionSnapshot | null;
  materialSnapshot: WorkflowMaterialSnapshot | null;
  startedAt: string;
  completedAt: string | null;
  latestEventAt: string;
  latestEventSummaryAr: string;
  source: WorkflowRecordSource;
  // Derived fields
  stages: WorkflowStageInstanceDto[];
  activeTaskCount: number;
  overdueTaskCount: number;
  openBlockerCount: number;
  needsIntervention: boolean;
  nextResponsibleActors: Array<{
    role: WorkflowRoleKey;
    roleLabelAr: string;
    userName: string | null;
    departmentCode: WorkflowDepartmentCode;
    nextActionAr: string;
    targetHref: string;
  }>;
  hoursSinceLastProgress: number;
  deliveryEligibility: {
    allDoorsReady: boolean;
    qualityPassed: boolean;
    paymentSatisfied: boolean;
    noOpenDeliveryBlockers: boolean;
    eligibleForDelivery: boolean;
    unmetReasonsAr: string[];
  };
}

export interface WorkflowActorDirectoryItem {
  userId: string;
  fullName: string;
  roleId: WorkflowRoleKey;
  roleNameAr: string;
  departmentCode: WorkflowDepartmentCode;
  status: "active" | "pending_activation" | "disabled";
  assignedStationCode: string | null;
  permissions: string[];
}

export interface WorkflowRolePermissions {
  key: WorkflowRoleKey;
  titleAr: string;
  defaultActorId: string;
  defaultActorName: string;
  departmentCode: WorkflowDepartmentCode | null;
  canViewControlCenter: boolean;
  canViewAllOrders: boolean;
  allowedDepartments: WorkflowDepartmentCode[];
  canReassignTasks: boolean;
  canEditSchedules: boolean;
  canEscalate: boolean;
  canAddCoordinationNote: boolean;
  canResolveBlockers: boolean;
  canImportExportJson: boolean;
  canRunDemoSimulation: boolean;
  scopeSummaryAr: string;
}

export interface WorkflowTransitionValidationResult {
  allowed: boolean;
  orderCode: string;
  currentState: string;
  requestedState: string;
  reasonAr: string;
  unmetConditionAr: string | null;
  suggestedActionAr: string;
  targetScreenCode: string;
  targetHref: string;
}

export interface WorkflowMetricsDto {
  // 10 Executive Overview KPIs (Section 7)
  activeWorkflowOrders: number;
  smoothFlowOrders: number;
  interventionNeededOrders: number;
  openTasksCount: number;
  overdueTasksCount: number;
  pendingApprovalsCount: number;
  awaitingProductionReleaseCount: number;
  materialShortageStoppedCount: number;
  qualityOrReworkPendingCount: number;
  readyAwaitingDeliveryTermsCount: number;
  // Additional SLA & Operational Performance KPIs (Section 41)
  avgApprovalWaitHours: number | null;
  avgCompletedTaskHours: number | null;
  avgStageTransitionHours: number | null;
  reassignedTasksCount: number;
  escalationsCount: number;
  topPendingDepartment: {
    departmentCode: WorkflowDepartmentCode;
    labelAr: string;
    openCount: number;
  } | null;
  // Visual Analytics Series (Section 42)
  blockersByCategory: Array<{
    category: WorkflowBlockerCategory;
    labelAr: string;
    count: number;
    accentHex: string;
  }>;
  openTasksByDepartment: Array<{
    departmentCode: WorkflowDepartmentCode;
    labelAr: string;
    openCount: number;
    overdueCount: number;
    avgAgeHours: number;
  }>;
  stageOrderCounts: Record<WorkflowMajorStageCode, number>;
}

export interface WorkflowImportValidationReport {
  valid: boolean;
  schemaVersion: string | null;
  importedInstances: number;
  importedTasks: number;
  importedDependencies: number;
  importedBlockers: number;
  importedEvents: number;
  skippedDuplicates: number;
  conflicts: string[];
  errors: string[];
  warnings: string[];
}

export interface WorkflowWorkspaceResponse {
  schemaVersion: typeof WORKFLOW_SCHEMA_VERSION;
  generatedAt: string;
  role: WorkflowRoleKey;
  actingPermissions: WorkflowRolePermissions;
  definitions: WorkflowDefinitionDto[];
  activeDefinition: WorkflowDefinitionDto;
  instances: WorkflowInstanceDto[];
  tasks: WorkflowTaskDto[];
  dependencies: WorkflowDependencyDto[];
  blockers: WorkflowBlockerDto[];
  events: WorkflowEventDto[];
  actors: WorkflowActorDirectoryItem[];
  metrics: WorkflowMetricsDto;
  internalNotifications: Array<{
    id: string;
    titleAr: string;
    messageAr: string;
    orderCode: string | null;
    createdAt: string;
    isSimulated: boolean;
  }>;
  /** P1: closed orders older than the retention window are archived out of the live tower. */
  historyWindow?: {
    terminalRetentionDays: number;
    archivedClosedInstances: number;
    focusOrderCode: string | null;
  };
}
