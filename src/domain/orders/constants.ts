import type {
  DoorUnitState,
  ManagedOrderStatus,
  OrdersFilterState,
  OrdersRoleKey,
  SavedOrderViewDto,
} from "./types";

/** Configurable demo stagnation threshold in hours (clearly labeled as illustrative!) */
export const STAGNATION_THRESHOLD_HOURS = 48;

export interface OrderStatusMeta {
  code: ManagedOrderStatus;
  labelAr: string;
  group: "pre_approval" | "execution" | "terminal";
  groupLabelAr: string;
  rank: number;
  badgeClass: string;
  dotClass: string;
  /** Formal workflow transitions allowed via authorized actions (NOT Kanban drag!) */
  workflowNext: ManagedOrderStatus[];
}

export const ORDER_STATUS_LIST: OrderStatusMeta[] = [
  {
    code: "DRAFT",
    labelAr: "مسودة",
    group: "pre_approval",
    groupLabelAr: "ما قبل الاعتماد",
    rank: 1,
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
    dotClass: "bg-slate-400",
    workflowNext: ["SUBMITTED", "CANCELLED"],
  },
  {
    code: "SUBMITTED",
    labelAr: "مرسل",
    group: "pre_approval",
    groupLabelAr: "ما قبل الاعتماد",
    rank: 2,
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    dotClass: "bg-sky-500",
    workflowNext: ["IN_REVIEW", "CANCELLED"],
  },
  {
    code: "IN_REVIEW",
    labelAr: "قيد المراجعة",
    group: "pre_approval",
    groupLabelAr: "ما قبل الاعتماد",
    rank: 3,
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900",
    dotClass: "bg-indigo-500",
    workflowNext: ["CORRECTION_REQUIRED", "AWAITING_APPROVAL", "REJECTED"],
  },
  {
    code: "CORRECTION_REQUIRED",
    labelAr: "مطلوب تصحيح",
    group: "pre_approval",
    groupLabelAr: "ما قبل الاعتماد",
    rank: 4,
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950",
    dotClass: "bg-orange-500",
    workflowNext: ["SUBMITTED", "IN_REVIEW", "CANCELLED"],
  },
  {
    code: "AWAITING_APPROVAL",
    labelAr: "بانتظار الاعتماد",
    group: "pre_approval",
    groupLabelAr: "ما قبل الاعتماد",
    rank: 5,
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    dotClass: "bg-amber-500",
    workflowNext: ["APPROVED", "CORRECTION_REQUIRED", "REJECTED"],
  },
  {
    code: "APPROVED",
    labelAr: "معتمد",
    group: "execution",
    groupLabelAr: "التنفيذ والجاهزية",
    rank: 6,
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    dotClass: "bg-emerald-500",
    workflowNext: ["IN_PRODUCTION", "CANCELLED"],
  },
  {
    code: "IN_PRODUCTION",
    labelAr: "قيد الإنتاج",
    group: "execution",
    groupLabelAr: "التنفيذ والجاهزية",
    rank: 7,
    badgeClass: "border-amber-500 bg-amber-100/80 text-amber-950",
    dotClass: "bg-amber-600",
    workflowNext: ["READY"],
  },
  {
    code: "READY",
    labelAr: "جاهز",
    group: "execution",
    groupLabelAr: "التنفيذ والجاهزية",
    rank: 8,
    badgeClass: "border-teal-400 bg-teal-50 text-teal-950",
    dotClass: "bg-teal-600",
    workflowNext: ["DELIVERED"],
  },
  {
    code: "DELIVERED",
    labelAr: "تم التسليم",
    group: "terminal",
    groupLabelAr: "الحالات الختامية",
    rank: 9,
    badgeClass: "border-emerald-500 bg-emerald-100 text-emerald-950",
    dotClass: "bg-emerald-700",
    workflowNext: [],
  },
  {
    code: "REJECTED",
    labelAr: "مرفوض",
    group: "terminal",
    groupLabelAr: "الحالات الختامية",
    rank: 10,
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
    dotClass: "bg-rose-500",
    workflowNext: [],
  },
  {
    code: "CANCELLED",
    labelAr: "ملغى",
    group: "terminal",
    groupLabelAr: "الحالات الختامية",
    rank: 11,
    badgeClass: "border-stone-400 bg-stone-200 text-stone-800",
    dotClass: "bg-stone-500",
    workflowNext: [],
  },
];

export const ORDER_STATUS_META: Record<ManagedOrderStatus, OrderStatusMeta> =
  Object.fromEntries(ORDER_STATUS_LIST.map((s) => [s.code, s])) as Record<
    ManagedOrderStatus,
    OrderStatusMeta
  >;

export const DOOR_UNIT_STATUS_META: Record<
  DoorUnitState,
  { labelAr: string; badgeClass: string }
> = {
  WAITING_PRODUCTION: {
    labelAr: "بانتظار الإنتاج",
    badgeClass: "bg-slate-100 text-slate-700",
  },
  IN_STATION: {
    labelAr: "في محطة",
    badgeClass: "bg-sky-100 text-sky-900",
  },
  ON_HOLD: {
    labelAr: "متوقف",
    badgeClass: "bg-amber-200 text-amber-950",
  },
  REWORK: {
    labelAr: "إعادة عمل",
    badgeClass: "bg-rose-100 text-rose-900",
  },
  READY: {
    labelAr: "جاهز",
    badgeClass: "bg-emerald-100 text-emerald-900",
  },
};

export const ORDERS_ROLE_CONFIG: Record<
  OrdersRoleKey,
  {
    key: OrdersRoleKey;
    titleAr: string;
    actorName: string;
    repId: string | null;
    scopeSummaryAr: string;
  }
> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    repId: null,
    scopeSummaryAr: "عرض شامل لجميع طلبات مصنع سنديان والمؤشرات المالية والتشغيلية.",
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorName: "أ. ريم الشهري",
    repId: null,
    scopeSummaryAr: "متابعة مراجعة الطلبات والاعتماد والتنسيق بين المبيعات والإنتاج.",
  },
  sales_rep: {
    key: "sales_rep",
    titleAr: "مندوب المبيعات",
    actorName: "خالد العتيبي",
    repId: "rep-khaled",
    scopeSummaryAr: "تعرض طلباتك فقط — الطلبات المرتبطة بالمندوب خالد العتيبي.",
  },
};

export const BLANK_ORDERS_FILTER: OrdersFilterState = {
  search: "",
  statuses: [],
  distributor: "ALL",
  salesRepId: "ALL",
  datePreset: "all",
  customDateFrom: "",
  customDateTo: "",
  onlyWithProblem: false,
  onlyOverdue: false,
  onlyPaymentDue: false,
  onlyMyOrders: false,
};

export const DEFAULT_SAVED_VIEWS: SavedOrderViewDto[] = [
  {
    id: "default-my-orders",
    viewCode: "VIEW_MY_ORDERS",
    nameAr: "طلباتي",
    ownerRole: "all",
    isDefault: true,
    viewMode: "table",
    filters: { onlyMyOrders: true },
    sortBy: "orderCreatedAt",
    sortDir: "desc",
  },
  {
    id: "default-awaiting-approval",
    viewCode: "VIEW_AWAITING_APPROVAL",
    nameAr: "بانتظار الاعتماد",
    ownerRole: "all",
    isDefault: true,
    viewMode: "table",
    filters: { statuses: ["AWAITING_APPROVAL"] },
    sortBy: "deliveryDate",
    sortDir: "asc",
  },
  {
    id: "default-overdue",
    viewCode: "VIEW_OVERDUE",
    nameAr: "المتأخرة",
    ownerRole: "all",
    isDefault: true,
    viewMode: "table",
    filters: { onlyOverdue: true },
    sortBy: "deliveryDate",
    sortDir: "asc",
  },
  {
    id: "default-payment-due",
    viewCode: "VIEW_PAYMENT_DUE",
    nameAr: "المستحقة الدفع",
    ownerRole: "all",
    isDefault: true,
    viewMode: "table",
    filters: { onlyPaymentDue: true },
    sortBy: "totalHalala",
    sortDir: "desc",
  },
];

export const ORDERS_NAV_REGISTRY = [
  { screenCode: "01-login", fileName: "01-login.html", labelAr: "تسجيل الدخول", href: "/login", implemented: true },
  { screenCode: "02-dashboard", fileName: "02-dashboard.html", labelAr: "لوحة مدير المصنع", href: "/dashboard", implemented: true },
  { screenCode: "03-configurator", fileName: "03-configurator.html", labelAr: "طلب جديد / معالج الأبواب", href: "/configurator", implemented: true },
  { screenCode: "04-order-review", fileName: "04-order-review.html", labelAr: "مراجعة الطلب وإرساله", href: "/order-review", implemented: true },
  { screenCode: "05-orders", fileName: "05-orders.html", labelAr: "قائمة الطلبات", href: "/orders", implemented: true },
  { screenCode: "06-order-detail", fileName: "06-order-detail.html", labelAr: "تفاصيل الطلب الكاملة", href: "/order-detail", implemented: true },
  { screenCode: "07-approval", fileName: "07-approval.html", labelAr: "المراجعة والاعتماد", href: "/approval", implemented: true },
  { screenCode: "08-revision", fileName: "08-revision.html", labelAr: "مراجعات الطلبات (ECM)", href: "/revisions", implemented: true },
  { screenCode: "09-documents", fileName: "09-documents.html", labelAr: "المستندات والطباعة", href: "/documents", implemented: true },
  { screenCode: "10-production-board", fileName: "10-production-board.html", labelAr: "لوحة الإنتاج والمحطات", href: "/production-board", implemented: true },
  { screenCode: "11-station", fileName: "11-station.html", labelAr: "شاشة المحطة", href: "/station", implemented: true },
  { screenCode: "12-quality", fileName: "12-quality.html", labelAr: "الجودة وإعادة العمل", href: "/quality", implemented: true },
  { screenCode: "13-delays", fileName: "13-delays.html", labelAr: "المتأخرات والراكد", href: "/delays", implemented: true },
  { screenCode: "14-inventory", fileName: "14-inventory.html", labelAr: "المخزون والمواد", href: "/inventory", implemented: true },
  { screenCode: "15-payments", fileName: "15-payments.html", labelAr: "المدفوعات والتحصيلات", href: "/payments", implemented: true },
  { screenCode: "16-delivery", fileName: "16-delivery.html", labelAr: "إذن التسليم والشحن", href: "/delivery", implemented: true },
  { screenCode: "16-catalog", fileName: "16-catalog.html", labelAr: "الكتالوج والمنتجات", href: "/catalog-studio", implemented: true },
  { screenCode: "17-rules", fileName: "17-rules.html", labelAr: "القواعد والمحطات", href: "/rules", implemented: true },
  { screenCode: "18-users", fileName: "18-users.html", labelAr: "المستخدمون والأدوار", href: "/users", implemented: true },
  { screenCode: "19-notifications", fileName: "19-notifications.html", labelAr: "الإشعارات وواتساب", href: "/notifications", implemented: true },
  { screenCode: "20-portal", fileName: "20-portal.html", labelAr: "بوابة الموزع والعميل", href: "/portal", implemented: true },
  { screenCode: "21-tracking", fileName: "21-tracking.html", labelAr: "التتبع العام للطلبات", href: "/track?t=DEMO-VALID-0042&demo=1", implemented: true },
  { screenCode: "22-reports", fileName: "22-reports.html", labelAr: "التقارير والتحليلات", href: "/reports", implemented: true },
  { screenCode: "23-audit", fileName: "23-audit.html", labelAr: "سجل التدقيق المركزي", href: "/audit", implemented: true },
  { screenCode: "24-work-orders", fileName: "24-work-orders.html", labelAr: "أوامر التشغيل", href: "/work-orders", implemented: true },
  { screenCode: "24-settings", fileName: "24-settings.html", labelAr: "إعدادات المصنع", href: "/settings", implemented: true },
  { screenCode: "25-workflow", fileName: "25-workflow.html", labelAr: "إدارة ومراقبة سير العمل", href: "/workflow", implemented: true },
] as const;

export function formatRiyadhShortDate(iso: string | null | undefined): string {
  if (!iso) return "غير محدد";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "غير محدد";
  return d.toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Riyadh",
  });
}

export function formatRiyadhDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
}

/** Returns YYYY-MM-DD key in Asia/Riyadh timezone so calendar days & overdue logic align strictly to Saudi time */
export function toRiyadhDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Riyadh",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${day}`;
}
