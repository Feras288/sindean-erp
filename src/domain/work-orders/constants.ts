import type {
  ProductionStation5,
  WorkOrderHoldStatusType,
  WorkOrderPriority,
  WorkOrderRoleKey,
  WorkOrderStationCode,
  WorkOrderStatusType,
} from "./types";

export const WO_STATUS_META: Record<
  WorkOrderStatusType,
  { labelAr: string; badgeClass: string; group: "planning" | "active" | "done" | "closed" }
> = {
  DRAFT: {
    labelAr: "مسودة",
    badgeClass: "bg-slate-100 text-slate-800 border-slate-300",
    group: "planning",
  },
  PLANNED: {
    labelAr: "مخطط",
    badgeClass: "bg-sky-50 text-sky-900 border-sky-300",
    group: "planning",
  },
  READY_TO_RELEASE: {
    labelAr: "جاهز للإطلاق",
    badgeClass: "bg-emerald-50 text-emerald-900 border-emerald-300",
    group: "planning",
  },
  RELEASED: {
    labelAr: "مُطلق",
    badgeClass: "bg-indigo-50 text-indigo-900 border-indigo-300",
    group: "active",
  },
  IN_PROGRESS: {
    labelAr: "قيد التنفيذ",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-300",
    group: "active",
  },
  PRODUCTION_COMPLETE: {
    labelAr: "مكتمل إنتاجياً",
    badgeClass: "bg-teal-50 text-teal-900 border-teal-300",
    group: "done",
  },
  CLOSED: {
    labelAr: "مغلق",
    badgeClass: "bg-stone-200 text-stone-800 border-stone-400",
    group: "closed",
  },
  CANCELLED: {
    labelAr: "ملغى",
    badgeClass: "bg-rose-50 text-rose-900 border-rose-300",
    group: "closed",
  },
};

export const WO_HOLD_META: Record<
  WorkOrderHoldStatusType,
  { labelAr: string; badgeClass: string }
> = {
  NONE: { labelAr: "غير موقوف", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  PARTIAL: { labelAr: "موقوف جزئياً", badgeClass: "bg-amber-100 text-amber-950 border-amber-400" },
  FULL: { labelAr: "موقوف كلياً", badgeClass: "bg-red-100 text-red-900 border-red-400" },
};

export const WO_PRIORITY_META: Record<
  WorkOrderPriority,
  { labelAr: string; weight: number; badgeClass: string }
> = {
  urgent: { labelAr: "عاجل", weight: 4, badgeClass: "bg-red-100 text-red-800 border-red-300" },
  high: { labelAr: "مرتفع", weight: 3, badgeClass: "bg-amber-100 text-amber-900 border-amber-300" },
  normal: { labelAr: "عادي", weight: 2, badgeClass: "bg-stone-100 text-stone-800 border-stone-300" },
  low: { labelAr: "منخفض", weight: 1, badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
};

export const PRODUCTION_STATIONS_5: Array<{
  code: ProductionStation5;
  stepNumber: number;
  titleAr: string;
  minutesPerDoorRef: number;
  dailyShiftCapacityMinutes: number;
}> = [
  {
    code: "CLADDING",
    stepNumber: 1,
    titleAr: "التلبيس",
    minutesPerDoorRef: 14,
    dailyShiftCapacityMinutes: 420,
  },
  {
    code: "CUTTING",
    stepNumber: 2,
    titleAr: "القص",
    minutesPerDoorRef: 12, // 12 doors * 12 min = 144 min canonical reference
    dailyShiftCapacityMinutes: 360,
  },
  {
    code: "AUTO_LINE",
    stepNumber: 3,
    titleAr: "الخط الآلي",
    minutesPerDoorRef: 18,
    dailyShiftCapacityMinutes: 480,
  },
  {
    code: "FRAMES",
    stepNumber: 4,
    titleAr: "الحلوق والبراويز",
    minutesPerDoorRef: 15,
    dailyShiftCapacityMinutes: 420,
  },
  {
    code: "PACKAGING",
    stepNumber: 5,
    titleAr: "التغليف",
    minutesPerDoorRef: 10,
    dailyShiftCapacityMinutes: 480,
  },
];

export const STATION_LABEL_MAP: Record<WorkOrderStationCode, string> = {
  QUEUE: "في طابور التجهيز",
  CLADDING: "التلبيس",
  CUTTING: "القص",
  AUTO_LINE: "الخط الآلي",
  FRAMES: "الحلوق والبراويز",
  PACKAGING: "التغليف",
  QUALITY_CHECK: "فحص الجودة النهائي",
  FINISHED: "مكتمل وجاهز بعد الجودة",
};

export const HOLD_REASON_OPTIONS = [
  { code: "MATERIAL_SHORTAGE", labelAr: "نقص مواد في المستودع" },
  { code: "SPEC_REVISION", labelAr: "مراجعة مواصفات معتمدة أو معلقة" },
  { code: "QUALITY_ISSUE", labelAr: "مشكلة جودة أو إعادة عمل" },
  { code: "TECHNICAL_BLOCKER", labelAr: "مانع فني أو مطابقة CNC" },
  { code: "ADMIN_DIRECTIVE", labelAr: "تعليمات إدارية من إدارة المصنع" },
  { code: "OPERATIONAL_ISSUE", labelAr: "مشكلة تشغيلية في إحدى المحطات" },
  { code: "OTHER", labelAr: "سبب آخر موثق" },
] as const;

export interface RolePermissions {
  key: WorkOrderRoleKey;
  titleAr: string;
  actorName: string;
  scopeNoteAr: string;
  canCreate: boolean;
  canPlan: boolean;
  canRelease: boolean;
  canHoldResume: boolean;
  canRequestIssue: boolean;
  canExecuteIssue: boolean;
  canSimulateShopFloor: boolean;
  canRecordQuality: boolean;
  canCompleteAndClose: boolean;
  canCancel: boolean;
}

export const WO_ROLE_PERMISSIONS: Record<WorkOrderRoleKey, RolePermissions> = {
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    scopeNoteAr: "صلاحية كاملة للتخطيط، إنشاء الأوامر، تقسيم الدفعات، الإطلاق، الإيقاف، الاستئناف، والإغلاق التشغيلي (دون تجاوز صرف المستودع).",
    canCreate: true,
    canPlan: true,
    canRelease: true,
    canHoldResume: true,
    canRequestIssue: true,
    canExecuteIssue: false, // Warehouse executes physical stock issue!
    canSimulateShopFloor: true,
    canRecordQuality: false,
    canCompleteAndClose: true,
    canCancel: true,
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    scopeNoteAr: "إشراف تنفيذي كامل على أوامر التشغيل، الإطلاق، الإيقاف، الإغلاق، واستعراض سجلات التدقيق.",
    canCreate: true,
    canPlan: true,
    canRelease: true,
    canHoldResume: true,
    canRequestIssue: true,
    canExecuteIssue: false,
    canSimulateShopFloor: true,
    canRecordQuality: true,
    canCompleteAndClose: true,
    canCancel: true,
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorName: "أ. ريم الشهري",
    scopeNoteAr: "متابعة تحويل الطلبات المعتمدة، تجهيز بيانات التخطيط ومراجعة أثر المراجعات — دون صلاحية إطلاق الإنتاج.",
    canCreate: false,
    canPlan: true,
    canRelease: false,
    canHoldResume: false,
    canRequestIssue: false,
    canExecuteIssue: false,
    canSimulateShopFloor: false,
    canRecordQuality: false,
    canCompleteAndClose: false,
    canCancel: false,
  },
  warehouse_officer: {
    key: "warehouse_officer",
    titleAr: "مسؤول المستودع",
    actorName: "أ. فهد المطيري",
    scopeNoteAr: "مراجعة جاهزية المواد، تأكيد الحجوزات المخزنية، وتنفيذ أوامر صرف المواد الموثقة للإنتاج.",
    canCreate: false,
    canPlan: false,
    canRelease: false,
    canHoldResume: false,
    canRequestIssue: true,
    canExecuteIssue: true,
    canSimulateShopFloor: false,
    canRecordQuality: false,
    canCompleteAndClose: false,
    canCancel: false,
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل المحطة",
    actorName: "ف. سلمان العتيبي",
    scopeNoteAr: "تنفيذ عمليات المحطة الموثقة (بدء/إكمال) للأبواب المؤهلة فقط — دون تحرير أمر التشغيل أو تغيير أولويته.",
    canCreate: false,
    canPlan: false,
    canRelease: false,
    canHoldResume: false,
    canRequestIssue: false,
    canExecuteIssue: false,
    canSimulateShopFloor: true,
    canRecordQuality: false,
    canCompleteAndClose: false,
    canCancel: false,
  },
  quality_inspector: {
    key: "quality_inspector",
    titleAr: "مسؤول الجودة",
    actorName: "م. نورة الدوسري",
    scopeNoteAr: "توثيق نتائج فحص الجودة النهائي (اجتياز / فتح إعادة عمل) دون تعديل خطة الإنتاج أو أوامر الصرف.",
    canCreate: false,
    canPlan: false,
    canRelease: false,
    canHoldResume: false,
    canRequestIssue: false,
    canExecuteIssue: false,
    canSimulateShopFloor: false,
    canRecordQuality: true,
    canCompleteAndClose: false,
    canCancel: false,
  },
};

export const WO_CROSS_SCREEN_LINKS = [
  { screenCode: "01-login", labelAr: "تسجيل الدخول", href: "/login", live: true },
  { screenCode: "02-dashboard", labelAr: "لوحة مدير المصنع", href: "/dashboard", live: true },
  { screenCode: "03-configurator", labelAr: "معالج التصميم CPQ", href: "/configurator", live: true },
  { screenCode: "04-order-review", labelAr: "مراجعة الطلب وإرساله", href: "/order-review", live: true },
  { screenCode: "05-orders", labelAr: "قائمة الطلبات", href: "/orders", live: true },
  { screenCode: "06-order-detail", labelAr: "تفاصيل الطلب التجاري", href: "/orders/ORD-2026-0042", live: true },
  { screenCode: "07-approval", labelAr: "شاشة الاعتماد", href: "/approval", live: true },
  { screenCode: "08-revision", labelAr: "مراجعات المواصفات", href: "/revisions", live: true },
  { screenCode: "09-documents", labelAr: "المستندات والطباعة (QR)", href: "/documents", live: true },
  { screenCode: "10-production-board", labelAr: "لوحة الإنتاج والمحطات MES", href: "/production-board", live: true },
  { screenCode: "11-station", labelAr: "شاشة المحطة ومسح QR", href: "/station", live: true },
  { screenCode: "12-quality", labelAr: "إدارة الجودة وإعادة العمل", href: "/quality", live: true },
  { screenCode: "13-delays", labelAr: "المتأخرات والراكد التشغيلي", href: "/delays", live: true },
  { screenCode: "14-inventory", labelAr: "المستودع والمخزون", href: "/inventory", live: true },
  { screenCode: "15-payments", labelAr: "المدفوعات والتحصيلات", href: "/payments", live: true },
  { screenCode: "16-delivery", labelAr: "إذن التسليم والشحن", href: "/delivery", live: true },
  { screenCode: "16-catalog", labelAr: "الكتالوج والمنتجات وقواعد التصنيع", href: "/catalog-studio", live: true },
  { screenCode: "17-rules", labelAr: "محرر القواعد والمحطات", href: "/rules", live: true },
  { screenCode: "18-users", labelAr: "المستخدمون والأدوار والصلاحيات", href: "/users", live: true },
  { screenCode: "19-notifications", labelAr: "الإشعارات وقوالب واتساب", href: "/notifications", live: true },
  { screenCode: "20-portal", labelAr: "بوابة الموزع والعميل", href: "/portal", live: true },
  { screenCode: "21-tracking", labelAr: "تتبع الطلب العام (روابط آمنة)", href: "/track?t=DEMO-VALID-0042&demo=1", live: true },
  { screenCode: "22-reports", labelAr: "التقارير والتحليلات (BI)", href: "/reports", live: true },
  { screenCode: "23-audit", labelAr: "سجل التدقيق المركزي", href: "/audit", live: true },
  { screenCode: "24-settings", labelAr: "إعدادات المصنع العامة والنظام", href: "/settings", live: true },
  { screenCode: "25-workflow", labelAr: "مركز إدارة ومراقبة سير العمل", href: "/workflow", live: true },
] as const;

export function formatRiyadhDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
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
