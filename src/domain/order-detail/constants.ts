import type {
  Door5StationCode,
  DoorQualityState,
  Order360Notification,
  Order360PaymentStatus,
  Order360Revision,
  OrderDetailRoleKey,
  StationStepState,
} from "./types";

export const DOOR_5_STATIONS: Array<{
  code: Door5StationCode;
  step: number;
  labelAr: string;
  refMinutes: number;
}> = [
  { code: "CLADDING", step: 1, labelAr: "التلبيس", refMinutes: 14 },
  { code: "CUTTING", step: 2, labelAr: "القص", refMinutes: 12 },
  { code: "AUTO_LINE", step: 3, labelAr: "الخط الآلي", refMinutes: 18 },
  { code: "FRAMES", step: 4, labelAr: "الحلوق والبراويز", refMinutes: 15 },
  { code: "PACKAGING", step: 5, labelAr: "التغليف", refMinutes: 10 },
];

export const STATION_STATE_META: Record<
  StationStepState,
  { labelAr: string; dotClass: string; textClass: string }
> = {
  NOT_STARTED: {
    labelAr: "لم تبدأ",
    dotClass: "bg-stone-200 border-stone-300",
    textClass: "text-stone-400",
  },
  WAITING: {
    labelAr: "بانتظار البدء",
    dotClass: "bg-slate-300 border-slate-400",
    textClass: "text-slate-600",
  },
  IN_PROGRESS: {
    labelAr: "قيد التنفيذ",
    dotClass: "bg-sky-500 border-sky-600",
    textClass: "text-sky-700",
  },
  COMPLETED: {
    labelAr: "مكتملة",
    dotClass: "bg-[#0E6B4E] border-emerald-700",
    textClass: "text-[#0E6B4E]",
  },
  ON_HOLD: {
    labelAr: "متوقفة",
    dotClass: "bg-amber-500 border-amber-600",
    textClass: "text-amber-700",
  },
  REWORK: {
    labelAr: "إعادة عمل",
    dotClass: "bg-rose-600 border-rose-700",
    textClass: "text-rose-700",
  },
};

export const DOOR_QUALITY_META: Record<
  DoorQualityState,
  { labelAr: string; badgeClass: string }
> = {
  PENDING: {
    labelAr: "بانتظار فحص الجودة",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-300",
  },
  PASSED: {
    labelAr: "اجتاز الجودة",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  FAILED: {
    labelAr: "رفض جودة",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
  },
  REWORK: {
    labelAr: "إعادة عمل (جودة)",
    badgeClass: "bg-rose-600 text-white border-rose-700",
  },
};

export const REVISION_STATUS_META: Record<
  Order360Revision["status"],
  { labelAr: string; badgeClass: string }
> = {
  DRAFT: { labelAr: "مسودة", badgeClass: "bg-slate-100 text-slate-800 border-slate-300" },
  SUBMITTED: { labelAr: "مقدمة للمراجعة", badgeClass: "bg-sky-50 text-sky-900 border-sky-300" },
  UNDER_REVIEW: { labelAr: "قيد التقييم", badgeClass: "bg-amber-50 text-amber-950 border-amber-300" },
  APPROVED: { labelAr: "معتمدة", badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300" },
  REJECTED: { labelAr: "مرفوضة", badgeClass: "bg-rose-100 text-rose-900 border-rose-300" },
  CANCELLED: { labelAr: "ملغاة", badgeClass: "bg-stone-200 text-stone-700 border-stone-300" },
  PROCESSED: { labelAr: "تمت معالجتها", badgeClass: "bg-teal-50 text-teal-900 border-teal-300" },
};

export const PAYMENT_STATUS_META: Record<
  Order360PaymentStatus,
  { labelAr: string; badgeClass: string }
> = {
  RECORDED: { labelAr: "مسجلة", badgeClass: "bg-slate-100 text-slate-800 border-slate-300" },
  PENDING_VERIFICATION: {
    labelAr: "بانتظار التحقق",
    badgeClass: "bg-amber-100 text-amber-950 border-amber-400",
  },
  CONFIRMED: {
    labelAr: "مؤكدة الاستلام",
    badgeClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
  },
  REJECTED: {
    labelAr: "مرفوضة",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
  },
  CANCELLED: {
    labelAr: "ملغاة",
    badgeClass: "bg-stone-200 text-stone-700 border-stone-300",
  },
};

export const NOTIFICATION_STATUS_META: Record<
  Order360Notification["status"],
  { labelAr: string; badgeClass: string }
> = {
  DRAFT: { labelAr: "مسودة", badgeClass: "bg-slate-100 text-slate-800" },
  SCHEDULED_DEMO: { labelAr: "مجدول تجريبياً", badgeClass: "bg-sky-100 text-sky-900" },
  SIMULATED_SENT: { labelAr: "تمت محاكاة إرساله", badgeClass: "bg-emerald-100 text-emerald-900" },
  SIMULATED_FAILED: { labelAr: "فشلت المحاكاة", badgeClass: "bg-rose-100 text-rose-900" },
  CANCELLED: { labelAr: "ملغى", badgeClass: "bg-stone-200 text-stone-700" },
};

export interface OrderDetailRolePermission {
  key: OrderDetailRoleKey;
  titleAr: string;
  actorName: string;
  isExternal: boolean;
  canApproveOrder: boolean;
  canRequestCorrection: boolean;
  canCreateRevision: boolean;
  canRecordPayment: boolean;
  canConfirmPayment: boolean;
  canViewInternalComments: boolean;
  canPostInternalComment: boolean;
  canManageStockAlerts: boolean;
  canSimulateNotification: boolean;
  canManageAttachments: boolean;
  canViewOperatorInternals: boolean;
}

export const ORDER_DETAIL_ROLE_PERMISSIONS: Record<
  OrderDetailRoleKey,
  OrderDetailRolePermission
> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    isExternal: false,
    canApproveOrder: true,
    canRequestCorrection: true,
    canCreateRevision: true,
    canRecordPayment: true,
    canConfirmPayment: true,
    canViewInternalComments: true,
    canPostInternalComment: true,
    canManageStockAlerts: true,
    canSimulateNotification: true,
    canManageAttachments: true,
    canViewOperatorInternals: true,
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    isExternal: false,
    canApproveOrder: false,
    canRequestCorrection: false,
    canCreateRevision: true,
    canRecordPayment: false,
    canConfirmPayment: false,
    canViewInternalComments: true,
    canPostInternalComment: true,
    canManageStockAlerts: true,
    canSimulateNotification: false,
    canManageAttachments: true,
    canViewOperatorInternals: true,
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorName: "أ. ريم الشهري",
    isExternal: false,
    canApproveOrder: false,
    canRequestCorrection: true,
    canCreateRevision: true,
    canRecordPayment: true,
    canConfirmPayment: false,
    canViewInternalComments: true,
    canPostInternalComment: true,
    canManageStockAlerts: false,
    canSimulateNotification: true,
    canManageAttachments: true,
    canViewOperatorInternals: true,
  },
  sales_rep: {
    key: "sales_rep",
    titleAr: "مندوب المبيعات",
    actorName: "خالد العتيبي",
    isExternal: false,
    canApproveOrder: false,
    canRequestCorrection: false,
    canCreateRevision: true,
    canRecordPayment: true,
    canConfirmPayment: false, // Rep CANNOT confirm cash receipt!
    canViewInternalComments: true,
    canPostInternalComment: true,
    canManageStockAlerts: false,
    canSimulateNotification: false,
    canManageAttachments: true,
    canViewOperatorInternals: false,
  },
  distributor: {
    key: "distributor",
    titleAr: "الموزع المعتمد",
    actorName: "معرض الأبواب الحديثة — جدة",
    isExternal: true,
    canApproveOrder: false,
    canRequestCorrection: false,
    canCreateRevision: false,
    canRecordPayment: false,
    canConfirmPayment: false,
    canViewInternalComments: false, // Strictly stripped!
    canPostInternalComment: false,
    canManageStockAlerts: false,
    canSimulateNotification: false,
    canManageAttachments: false,
    canViewOperatorInternals: false,
  },
  customer: {
    key: "customer",
    titleAr: "العميل (معاينة محدودة)",
    actorName: "مؤسسة الريان للمقاولات",
    isExternal: true,
    canApproveOrder: false,
    canRequestCorrection: false,
    canCreateRevision: false,
    canRecordPayment: false,
    canConfirmPayment: false,
    canViewInternalComments: false, // Strictly stripped!
    canPostInternalComment: false,
    canManageStockAlerts: false,
    canSimulateNotification: false,
    canManageAttachments: false,
    canViewOperatorInternals: false,
  },
};

export const MENTION_STAFF_LIST = [
  { handle: "@مدير_الإنتاج", labelAr: "مدير الإنتاج (م. راشد القحطاني)" },
  { handle: "@منسق_الطلبات", labelAr: "منسق الطلبات (أ. ريم الشهري)" },
  { handle: "@مسؤول_الجودة", labelAr: "مسؤول الجودة (م. نورة الدوسري)" },
  { handle: "@مسؤول_المخزون", labelAr: "مسؤول المخزون (أ. فهد المطيري)" },
  { handle: "@خالد_العتيبي", labelAr: "مندوب المبيعات (خالد العتيبي)" },
] as const;

export const ORDER_DETAIL_NAV_REGISTRY = [
  { id: "01-login", labelAr: "تسجيل الدخول", href: "/login", implemented: true },
  { id: "02-dashboard", labelAr: "لوحة المدير", href: "/dashboard", implemented: true },
  { id: "03-configurator", labelAr: "تكوين الأبواب", href: "/configurator", implemented: true },
  { id: "04-order-review", labelAr: "مراجعة الطلب وإرساله", href: "/order-review", implemented: true },
  { id: "05-orders", labelAr: "قائمة الطلبات", href: "/orders", implemented: true },
  { id: "06-order-detail", labelAr: "تفاصيل الطلب", href: "/orders/ORD-2026-0042", implemented: true },
  { id: "07-approval", labelAr: "المراجعة والاعتماد", href: "/approval", implemented: true },
  { id: "08-revision", labelAr: "إدارة المراجعات والتعديلات", href: "/revisions", implemented: true },
  { id: "09-documents", labelAr: "المستندات والطباعة", href: "/documents", implemented: true },
  { id: "10-production-board", labelAr: "لوحة الإنتاج والمحطات", href: "/production-board", implemented: true },
  { id: "11-station", labelAr: "شاشة المحطة", href: "/station", implemented: true },
  { id: "12-quality", labelAr: "الجودة وإعادة العمل", href: "/quality", implemented: true },
  { id: "13-delays", labelAr: "المتأخرات والراكد", href: "/delays", implemented: true },
  { id: "14-inventory", labelAr: "المخزون والمواد", href: "/inventory", implemented: true },
  { id: "15-payments", labelAr: "المدفوعات والتحصيلات", href: "/payments", implemented: true },
  { id: "16-delivery", labelAr: "إذن التسليم والشحن", href: "/delivery", implemented: true },
  { id: "16-catalog", labelAr: "الكتالوج والمنتجات", href: "/catalog-studio", implemented: true },
  { id: "17-rules", labelAr: "القواعد والمحطات", href: "/rules", implemented: true },
  { id: "18-users", labelAr: "المستخدمون والأدوار", href: "/users", implemented: true },
  { id: "19-notifications", labelAr: "الإشعارات وواتساب", href: "/notifications", implemented: true },
  { id: "20-portal", labelAr: "بوابة الموزع والعميل", href: "/portal", implemented: true },
  { id: "21-tracking", labelAr: "التتبع العام للطلبات", href: "/track?t=DEMO-VALID-0042&demo=1", implemented: true },
  { id: "22-reports", labelAr: "التقارير والتحليلات", href: "/reports", implemented: true },
  { id: "23-audit", labelAr: "سجل التدقيق المركزي", href: "/audit", implemented: true },
  { id: "24-work-orders", labelAr: "أوامر التشغيل", href: "/work-orders", implemented: true },
  { id: "24-settings", labelAr: "إعدادات المصنع", href: "/settings", implemented: true },
  { id: "25-workflow", labelAr: "إدارة ومراقبة سير العمل", href: "/workflow", implemented: true },
] as const;
