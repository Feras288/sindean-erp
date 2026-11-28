export const ORDERS_SCHEMA_VERSION = "1.0.0" as const;

export type ManagedOrderStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "CORRECTION_REQUIRED"
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "IN_PRODUCTION"
  | "READY"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED";

export type DoorUnitState =
  | "WAITING_PRODUCTION"
  | "IN_STATION"
  | "ON_HOLD"
  | "REWORK"
  | "READY";

export type OrdersRoleKey = "factory_manager" | "coordinator" | "sales_rep";
export type OrdersViewMode = "table" | "kanban" | "calendar";
export type OrdersDatePreset = "all" | "today" | "last_7d" | "last_30d" | "custom";
export type OrdersSortField =
  | "orderCreatedAt"
  | "deliveryDate"
  | "totalHalala"
  | "totalDoors"
  | "readinessPct"
  | "statusRank";

export interface ManagedOrderDoorUnit {
  doorCode: string;
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
  colorNameAr: string;
  widthMm: number;
  heightMm: number;
  status: DoorUnitState;
  stationAr?: string;
  delivered?: boolean;
}

export interface ManagedOrderDto {
  id: string;
  orderCode: string;
  status: ManagedOrderStatus;
  priority: "urgent" | "high" | "normal" | "low";
  customerName: string;
  customerMobile: string;
  customerCity: string;
  projectName: string | null;
  distributorName: string | null;
  salesRepId: string | null;
  salesRepName: string | null;
  totalLines: number;
  totalDoors: number;
  doors: ManagedOrderDoorUnit[];
  subtotalHalala: number;
  vatHalala: number;
  totalHalala: number;
  confirmedPaymentsHalala: number;
  pendingPaymentsHalala: number;
  paymentDueDate: string | null;
  paymentNoteAr: string | null;
  orderCreatedAt: string;
  deliveryDate: string | null;
  deliveredAt: string | null;
  lastActivityAt: string;
  lastActivityTitleAr: string;
  lastActivityActor: string;
  hasQualityIssue: boolean;
  hasRevisionPending: boolean;
  issueSummaryAr: string | null;
  source: "SEEDED" | "IMPORTED_JSON" | "SCREEN_04";
}

export interface ManagedOrderDerivedMetrics {
  readyDoors: number;
  inStationDoors: number;
  waitingDoors: number;
  heldDoors: number;
  reworkDoors: number;
  readinessPct: number;
  /** Strictly totalHalala - confirmedPaymentsHalala (NEVER deducts unconfirmed pending cash!) */
  outstandingBalanceHalala: number;
  isOverdue: boolean;
  isDeliveredLate: boolean;
  isStagnant: boolean;
  hoursSinceLastActivity: number;
  isPaymentDue: boolean;
  hasProblem: boolean;
  problemReasonsAr: string[];
}

export interface EnrichedManagedOrder extends ManagedOrderDto {
  metrics: ManagedOrderDerivedMetrics;
}

export interface OrdersFilterState {
  search: string;
  statuses: ManagedOrderStatus[];
  distributor: string;
  salesRepId: string;
  datePreset: OrdersDatePreset;
  customDateFrom: string;
  customDateTo: string;
  onlyWithProblem: boolean;
  onlyOverdue: boolean;
  onlyPaymentDue: boolean;
  onlyMyOrders: boolean;
}

export interface SavedOrderViewDto {
  id: string;
  viewCode: string;
  nameAr: string;
  ownerRole: string;
  isDefault: boolean;
  viewMode: OrdersViewMode;
  filters: Partial<OrdersFilterState>;
  sortBy: OrdersSortField;
  sortDir: "asc" | "desc";
}

export interface KanbanDropResult {
  allowed: false;
  titleAr: string;
  messageAr: string;
  isWorkflowViolation: boolean;
}

export interface OrdersSummaryCounters {
  totalInScope: number;
  awaitingApproval: number;
  inProduction: number;
  overdue: number;
  withProblem: number;
}

export interface OrdersWorkspaceSnapshot {
  generatedAt: string;
  role: OrdersRoleKey;
  activeRepId: string | null;
  activeRepName: string | null;
  orders: ManagedOrderDto[];
  savedViews: SavedOrderViewDto[];
  distributors: string[];
  salesReps: Array<{ id: string; nameAr: string }>;
  outOfScopeRequestedOrder: string | null;
}
