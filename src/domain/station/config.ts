import type { ProductionStationCode } from "@/domain/production-board/types";
import type {
  StationEventType,
  StationProfileConfig,
  StationStopReasonOption,
  StationTerminalRoleKey,
} from "./types";

/**
 * Centralized editable shop-floor workstation profiles (Section 39).
 * Default Screen 11 station: CUTTING ("محطة القص") with operator "أحمد الحربي".
 */
export const STATION_PROFILES: Record<ProductionStationCode, StationProfileConfig> = {
  CLADDING: {
    stationId: "ST-01-CLADDING",
    stationCode: "CLADDING",
    stationOrder: 1,
    stationNameAr: "التلبيس",
    stationFullTitleAr: "محطة التلبيس",
    operatorId: "OP-CLAD-01",
    operatorName: "فهد العنزي",
    operatorTitleAr: "عامل محطة التلبيس",
    defaultReferenceMinutes: 14,
    expectedDurationMs: 14 * 60_000,
    maxConcurrentOperations: 1,
  },
  CUTTING: {
    stationId: "ST-02-CUTTING",
    stationCode: "CUTTING",
    stationOrder: 2,
    stationNameAr: "القص",
    stationFullTitleAr: "محطة القص",
    operatorId: "OP-CUT-01",
    operatorName: "أحمد الحربي",
    operatorTitleAr: "عامل محطة القص",
    defaultReferenceMinutes: 12,
    expectedDurationMs: 12 * 60_000,
    maxConcurrentOperations: 1,
  },
  AUTO_LINE: {
    stationId: "ST-03-AUTO_LINE",
    stationCode: "AUTO_LINE",
    stationOrder: 3,
    stationNameAr: "الخط الآلي",
    stationFullTitleAr: "محطة الخط الآلي",
    operatorId: "OP-AUTO-01",
    operatorName: "ماجد القحطاني",
    operatorTitleAr: "مشغّل محطة الخط الآلي",
    defaultReferenceMinutes: 18,
    expectedDurationMs: 18 * 60_000,
    maxConcurrentOperations: 1,
  },
  FRAMES: {
    stationId: "ST-04-FRAMES",
    stationCode: "FRAMES",
    stationOrder: 4,
    stationNameAr: "الحلوق والبراويز",
    stationFullTitleAr: "محطة الحلوق والبراويز",
    operatorId: "OP-FRM-01",
    operatorName: "سلطان الحربي",
    operatorTitleAr: "فني الحلوق والبراويز",
    defaultReferenceMinutes: 15,
    expectedDurationMs: 15 * 60_000,
    maxConcurrentOperations: 1,
  },
  PACKAGING: {
    stationId: "ST-05-PACKAGING",
    stationCode: "PACKAGING",
    stationOrder: 5,
    stationNameAr: "التغليف",
    stationFullTitleAr: "محطة التغليف",
    operatorId: "OP-PKG-01",
    operatorName: "طارق الشمري",
    operatorTitleAr: "عامل محطة التغليف",
    defaultReferenceMinutes: 10,
    expectedDurationMs: 10 * 60_000,
    maxConcurrentOperations: 1,
  },
};

export const STATION_QUERY_PARAM_MAP: Record<string, ProductionStationCode> = {
  cladding: "CLADDING",
  cutting: "CUTTING",
  auto_line: "AUTO_LINE",
  "auto-line": "AUTO_LINE",
  autoline: "AUTO_LINE",
  frames: "FRAMES",
  packaging: "PACKAGING",
};

export function resolveStationCode(raw: string | null | undefined): ProductionStationCode {
  if (!raw) return "CUTTING";
  const cleaned = raw.trim().toLowerCase();
  if (cleaned in STATION_QUERY_PARAM_MAP) {
    return STATION_QUERY_PARAM_MAP[cleaned]!;
  }
  const upper = raw.trim().toUpperCase();
  if (upper in STATION_PROFILES) {
    return upper as ProductionStationCode;
  }
  return "CUTTING";
}

/**
 * Editable Problem Reporting Reasons & Stop Governance Rules (Sections 19 & 20).
 * Material shortages, dimensional mismatches, and door defects require management/warehouse/quality clearance
 * so an operator cannot bypass an unresolved operational blocker with a single tap!
 */
export const STATION_STOP_REASONS: StationStopReasonOption[] = [
  {
    code: "MACHINE_FAULT",
    labelAr: "عطل في المعدات",
    shortDescAr: "توقف المنشار أو توقف معايرة الأداة أو انحشار بالماكينة",
    requiresNote: false,
    requiresManagerApproval: false,
    approvalOwnerAr: "فريق التشغيل والصيانة",
    resolutionPresetsAr: [
      "تمت معالجة العطل وإعادة معايرة المنشار",
      "تم استبدال شفرة القص والتحقق من الأمان",
      "تم إعادة تشغيل وحدة التحكم وعادت للعمل الطبيعي",
    ],
  },
  {
    code: "MATERIAL_SHORTAGE",
    labelAr: "نقص مادة",
    shortDescAr: "عدم توفر مادة مطلوبة للتنفيذ — يتطلب تأكيد المستودع أو المشرف",
    requiresNote: false,
    requiresManagerApproval: true,
    approvalOwnerAr: "المستودع / مدير الإنتاج",
    resolutionPresetsAr: [
      "تم توريد المادة من المستودع والتحقق من الكمية",
      "اعتماد بديل مخزني مطابق من مدير الإنتاج",
    ],
  },
  {
    code: "DIMENSION_MISMATCH",
    labelAr: "مقاس غير مطابق",
    shortDescAr: "تفاوت بين المقاس الفعلي والمواصفة المعتمدة — يتطلب مراجعة فنية",
    requiresNote: false,
    requiresManagerApproval: true,
    approvalOwnerAr: "المشرف الفني / الجودة",
    resolutionPresetsAr: [
      "تمت مراجعة المقاس واعتماد استكمال القص فنياً",
      "تأكيد مطابقة اللوحة بعد إعادة القياس بالليزر",
    ],
  },
  {
    code: "DOOR_DEFECT",
    labelAr: "تلف أو عيب في الباب",
    shortDescAr: "خدش أو كسر أو عيب تصنيع ظاهر — يتطلب قرار الجودة أو المشرف",
    requiresNote: false,
    requiresManagerApproval: true,
    approvalOwnerAr: "فحص الجودة / مدير الإنتاج",
    resolutionPresetsAr: [
      "تم فحص العيب واعتماد المعالجة والاستئناف من الجودة",
      "استبدال القطعة المتضررة واستئناف التشغيل",
    ],
  },
  {
    code: "TECH_DECISION",
    labelAr: "مشكلة فنية أخرى",
    shortDescAr: "عائق فني مؤقت في التثبيت أو مسار التوجيه",
    requiresNote: false,
    requiresManagerApproval: false,
    approvalOwnerAr: "عامل المحطة / الفني",
    resolutionPresetsAr: [
      "تمت معالجة العائق الفني واستئناف العمل",
      "تم ضبط مسند التثبيت والتحقق من الاستقامة",
    ],
  },
  {
    code: "OTHER",
    labelAr: "سبب آخر",
    shortDescAr: "يتطلب كتابة ملاحظة مختصرة لتوثيق سبب التوقف",
    requiresNote: true,
    requiresManagerApproval: false,
    approvalOwnerAr: "عامل المحطة",
    resolutionPresetsAr: [
      "تمت معالجة السبب المسجل واستئناف العمل",
      "زوال العائق التشغيلي وعودة المحطة للجاهزية",
    ],
  },
];

export const STATION_STOP_REASON_MAP: Record<string, StationStopReasonOption> =
  Object.fromEntries(STATION_STOP_REASONS.map((r) => [r.code, r]));

export const STATION_EVENT_LABELS_AR: Record<StationEventType, string> = {
  OPERATION_STARTED: "بدء عملية تشغيل بالمحطة",
  OPERATION_STOPPED: "تسجيل توقف تشغيلي",
  OPERATION_RESUMED: "استئناف العمل بعد التوقف",
  OPERATION_COMPLETED: "إكمال عملية المحطة",
  REWORK_STARTED: "بدء عملية إعادة عمل",
  REWORK_COMPLETED: "إكمال عملية إعادة العمل",
  SCAN_REJECTED_WRONG_STATION: "رفض مسح — باب ليس لمحطة القص",
  SCAN_REJECTED_UNKNOWN: "رفض مسح — معرف باب غير موجود",
  SCAN_REJECTED_ORDER_QR: "رفض مسح — رمز طلب بدل ملصق باب",
  SCAN_REJECTED_NOT_ELIGIBLE: "رفض مسح — باب غير مؤهل للتشغيل",
  STOP_ESCALATED: "إحالة توقف للمشرف / المستودع",
};

export interface StationRolePermission {
  key: StationTerminalRoleKey;
  titleAr: string;
  actorName: string;
  canAccessStation: boolean;
  canOperateStation: boolean;
  canOverrideAdminStops: boolean;
  canResetOrImport: boolean;
  scopeNoticeAr: string;
}

export const STATION_TERMINAL_ROLES: Record<
  StationTerminalRoleKey,
  StationRolePermission
> = {
  station_worker: {
    key: "station_worker",
    titleAr: "عامل محطة القص",
    actorName: "أحمد الحربي",
    canAccessStation: true,
    canOperateStation: true,
    canOverrideAdminStops: false,
    canResetOrImport: true, // Allowed in demo/sandbox tools for presentation
    scopeNoticeAr:
      "صلاحية تشغيل المحطة: المسح، البدء، الإتمام، الإبلاغ عن المشكلات، واستئناف الأعطال التشغيلية المصرح بها.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    canAccessStation: true,
    canOperateStation: true,
    canOverrideAdminStops: true,
    canResetOrImport: true,
    scopeNoticeAr:
      "صلاحية إشرافية: تشغيل المحطة بالإضافة إلى اعتماد استئناف التوقفات المعلقة (نقص مواد / مطابقة مقاس / عيب).",
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    canAccessStation: true,
    canOperateStation: true,
    canOverrideAdminStops: true,
    canResetOrImport: true,
    scopeNoticeAr:
      "إشراف تنفيذي كامل مع صلاحية مراجعة واعتماد استئناف جميع التوقفات وتصدير واستيراد سجلات المحطة.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorName: "معرض الأبواب الحديثة — جدة",
    canAccessStation: false,
    canOperateStation: false,
    canOverrideAdminStops: false,
    canResetOrImport: false,
    scopeNoticeAr:
      "شاشة محطة المصنع مخصصة لعاملي وفريق الإنتاج الداخلي فقط؛ يمكن متابعة الطلبات عبر بوابة التتبع.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorName: "مؤسسة الريان للمقاولات",
    canAccessStation: false,
    canOperateStation: false,
    canOverrideAdminStops: false,
    canResetOrImport: false,
    scopeNoticeAr:
      "شاشة محطة التشغيل محجوبة عن العملاء؛ يرجى استخدام صفحة تتبع الطلبات (/track).",
  },
};

export const STATION_TIMING_CONFIG = {
  warningThresholdPct: 80,
  overrunThresholdPct: 100,
  successAutoReturnMs: 4200,
  rejectionAutoReturnMs: 6500,
  scannerDebounceMs: 450,
  defaultIncomingVisibleCount: 5,
} as const;

export const STATION_DEMO_NAV_LINKS = [
  {
    screenCode: "10-production-board",
    labelAr: "لوحة قيادة الإنتاج (10)",
    href: "/production-board",
  },
  {
    screenCode: "06-order-detail",
    labelAr: "تفاصيل الطلب المرجعي (06)",
    href: "/orders/ORD-2026-0042",
  },
  {
    screenCode: "09-documents",
    labelAr: "ملصقات QR والمستندات (09)",
    href: "/documents?orderId=ORD-2026-0042&doc=qr_labels",
  },
  {
    screenCode: "24-work-orders",
    labelAr: "أوامر التشغيل والإصدار (24)",
    href: "/work-orders",
  },
] as const;
