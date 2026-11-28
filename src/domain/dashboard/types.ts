export type DashboardWidgetId =
  | "decisions"
  | "production_flow"
  | "delayed_doors"
  | "inventory_alerts"
  | "activity_timeline";

export const DEFAULT_WIDGET_ORDER: DashboardWidgetId[] = [
  "decisions",
  "production_flow",
  "delayed_doors",
  "inventory_alerts",
  "activity_timeline",
];

export interface KpiCardDto {
  id:
    | "orders_today"
    | "doors_in_production"
    | "doors_ready"
    | "rework_this_week"
    | "pending_collections";
  titleAr: string;
  valueDisplay: string;
  numericValue: number;
  subDetailAr: string;
  comparisonPeriodAr: string;
  changeLabelAr: string;
  /** Semantic performance polarity: good = emerald, warn = amber, bad = rose, neutral = muted */
  sentiment: "good" | "warn" | "bad" | "neutral";
  /** Optional live operational source attribution shown subtly on the KPI card */
  liveSourceAr?: string;
  sparkline: Array<{ label: string; value: number }>;
}

export interface ApprovalOrderItem {
  id: string;
  orderCode: string;
  customerName: string;
  distributorName: string | null;
  salesRepName: string;
  city: string;
  status: string;
  priority: string;
  totalDoors: number;
  subtotalSar: number;
  vatSar: number;
  grandTotalSar: number;
  specsComplete: boolean;
  missingRequirements: string | null;
  reviewNotes: string | null;
  waitingHours: number;
  submittedAt: string;
  plannedDeliveryDate: string;
  lines: Array<{
    id: string;
    modelCode: string;
    modelNameAr: string;
    colorNameAr: string;
    widthMm: number;
    heightMm: number;
    accessoriesAr: string;
    quantity: number;
    unitPriceSar: number;
  }>;
}

export interface DoorUnitSummaryItem {
  id: string;
  doorCode: string;
  orderCode: string;
  customerName: string;
  distributorName: string | null;
  modelNameAr: string;
  colorNameAr: string;
  dimensionsMm: string;
  currentStation: string;
  stationTitleAr: string;
  status: string;
  statusTitleAr: string;
  holdReason: string | null;
  holdHours: number | null;
  holdResolutionNote: string | null;
  reworkCount: number;
  isDelayed: boolean;
  isStagnant: boolean;
  overdueHours: number;
  stagnantHours: number;
  priority: string;
  lastActivityAt: string;
  plannedDueAt: string;
}

export interface PendingPaymentItem {
  id: string;
  collectionRef: string;
  orderCode: string;
  salesRepName: string;
  customerName: string;
  amountSar: number;
  vatIncludedSar: number;
  paymentMethod: string;
  status: string;
  recordedAt: string;
}

export interface ProductionStationFlowItem {
  stationId: "CLADDING" | "CUTTING" | "AUTO_LINE" | "FRAMES" | "PACKAGING";
  stepNumber: number;
  titleAr: string;
  inProgressCount: number;
  queuedCount: number;
  onHoldCount: number;
  reworkCount: number;
  totalLoad: number;
  referenceCapacity: number;
  pressurePct: number;
  isBottleneck: boolean;
  bottleneckReasonAr: string | null;
  doors: DoorUnitSummaryItem[];
}

export interface InventoryAlertItem {
  id: string;
  materialCode: string;
  nameAr: string;
  category: string;
  currentStock: number;
  reorderPoint: number;
  unitAr: string;
  stockRatioPct: number;
  severity: "critical" | "low" | "healthy";
  reorderRequested: boolean;
  reorderRequestedAt: string | null;
  reorderQtyRequested: number | null;
}

export interface ActivityTimelineItem {
  id: string;
  eventType: string;
  titleAr: string;
  descriptionAr: string;
  actorName: string;
  actorRole: string;
  orderCode: string | null;
  doorCode: string | null;
  createdAt: string;
}

export interface ExecutiveSearchEntry {
  kind: "order" | "door" | "customer" | "distributor";
  id: string;
  code: string;
  titleAr: string;
  subtitleAr: string;
  statusAr: string;
}

export interface ExecutiveNotificationItem {
  id: string;
  severity: "urgent" | "warning" | "info";
  titleAr: string;
  bodyAr: string;
  targetType: "approval" | "hold" | "inventory" | "payment";
  targetId: string;
  createdAt: string;
}

export interface LiveOperationalBlockerItem {
  blockerId: string;
  orderCode: string;
  category: string;
  severity: string;
  titleAr: string;
  scope: string;
  targetHref: string;
}

export interface LiveOperationalLowStockItem {
  materialCode: string;
  nameAr: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderPoint: number;
  unit: string;
  isCritical: boolean;
  reasonKind: "PHYSICAL_LOW" | "AVAILABLE_AFTER_RESERVATION";
}

export interface LiveOperationalStationLoad {
  stationId: "CLADDING" | "CUTTING" | "AUTO_LINE" | "FRAMES" | "PACKAGING";
  titleAr: string;
  inStationCount: number;
  queuedCount: number;
  stoppedCount: number;
  reworkCount: number;
  totalCount: number;
}

export interface ExecutiveLiveOperationsDto {
  reconciledAt: string;
  activeModulesCount: number;
  shopFloor: {
    hasLiveData: boolean;
    totalUndeliveredDoors: number;
    inProductionDoors: number;
    qualityQueueDoors: number;
    readyNotDeliveredDoors: number;
    stoppedDoors: number;
    reworkDoors: number;
    deliveredDoors: number;
    ord42Readiness: {
      orderCode: "ORD-2026-0042";
      readyDoors: number;
      totalDoors: number;
      readinessPct: number;
    } | null;
    stationLoads: LiveOperationalStationLoad[];
  };
  workOrders: {
    hasLiveData: boolean;
    totalCount: number;
    draftOrPlannedCount: number;
    releasedOrActiveCount: number;
    heldCount: number;
    completedOrClosedCount: number;
  };
  finance: {
    hasLiveData: boolean;
    totalUnpaidReceivablesSar: number;
    currentlyDueSar: number;
    pendingConfirmationSar: number;
    pendingConfirmationCount: number;
    collectedThisMonthSar: number;
    readyUnpaidHoldOrdersCount: number;
  };
  workflow: {
    hasLiveData: boolean;
    activeInstancesCount: number;
    openBlockersCount: number;
    criticalBlockersCount: number;
    openTasksCount: number;
    topBlockers: LiveOperationalBlockerItem[];
  };
  inventory: {
    hasLiveData: boolean;
    totalActiveMaterialsCount: number;
    lowStockCount: number;
    criticalStockCount: number;
    availableBelowReorderCount: number;
    zeroAvailableCount: number;
    unavailableFinishesCount: number;
    activeReservationsCount: number;
    topLowItems: LiveOperationalLowStockItem[];
  };
  approvalsAndDelivery: {
    hasLiveApprovalData: boolean;
    awaitingApprovalCount: number;
    inReviewCount: number;
    correctionRequiredCount: number;
    hasLiveDeliveryData: boolean;
    activePermitsCount: number;
    inTransitShipmentsCount: number;
    deliveredPermitsCount: number;
  };
}

export interface ExecutiveDashboardSnapshot {
  generatedAt: string;
  riyadhGreetingAr: string;
  riyadhDateAr: string;
  executiveSummaryAr: string;
  hasCriticalAttention: boolean;
  kpis: KpiCardDto[];
  liveOperations?: ExecutiveLiveOperationsDto;
  decisions: {
    approvals: ApprovalOrderItem[];
    pendingReviews: ApprovalOrderItem[];
    onHoldDoors: DoorUnitSummaryItem[];
    pendingPayments: PendingPaymentItem[];
    totalDecisionCount: number;
  };
  productionFlow: {
    stations: ProductionStationFlowItem[];
    qualityGate: {
      readyDoorsCount: number;
      reworkIncidentsThisWeek: number;
      affectedReworkDoorsCount: number;
    };
  };
  delayedAndStagnantDoors: DoorUnitSummaryItem[];
  totalDelayedAndStagnantCount: number;
  inventoryAlerts: InventoryAlertItem[];
  allMaterialsCount: number;
  activities: ActivityTimelineItem[];
  notifications: ExecutiveNotificationItem[];
  searchIndex: ExecutiveSearchEntry[];
  preferences: {
    cardOrder: DashboardWidgetId[];
    hiddenCards: DashboardWidgetId[];
    theme: "light" | "dark";
  };
}
