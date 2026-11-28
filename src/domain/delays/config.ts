import { DEFAULT_STATION_CONFIGS } from "@/domain/production-board/config";
import type { ProductionStationCode } from "@/domain/production-board/types";
import type {
  DelayCenterConfigDto,
  DelaySeverityLevel,
  DelaysFilterState,
  DelaysRoleKey,
  FollowUpStatusKey,
  NoteCategoryCode,
  OverrunSeverityRules,
  ScanTypeCode,
  StaleSeverityRules,
} from "./types";

export const DEFAULT_STALE_THRESHOLD_HOURS = 4 as const;
export const MIN_STALE_THRESHOLD_HOURS = 1 as const;
export const MAX_STALE_THRESHOLD_HOURS = 72 as const;
export const DEFAULT_ALERT_COOLDOWN_MINUTES = 30 as const;

export const DEFAULT_OVERRUN_SEVERITY_RULES: OverrunSeverityRules = {
  criticalPct: 100,
  criticalMinutes: 15,
  highPct: 50,
  highMinutes: 8,
  stoppedEscalationBoost: true,
};

export const DEFAULT_STALE_SEVERITY_RULES: StaleSeverityRules = {
  criticalOverThresholdHours: 8,
  highOverThresholdHours: 2,
  stoppedEscalationBoost: true,
};

export const DEFAULT_DELAY_STATION_DURATIONS: Record<ProductionStationCode, number> = {
  CLADDING: DEFAULT_STATION_CONFIGS.CLADDING.referenceMinutes, // 14 min
  CUTTING: DEFAULT_STATION_CONFIGS.CUTTING.referenceMinutes, // 12 min
  AUTO_LINE: DEFAULT_STATION_CONFIGS.AUTO_LINE.referenceMinutes, // 18 min
  FRAMES: DEFAULT_STATION_CONFIGS.FRAMES.referenceMinutes, // 15 min
  PACKAGING: DEFAULT_STATION_CONFIGS.PACKAGING.referenceMinutes, // 10 min
};

export const SHIFT_POLICY_NOTE_AR =
  "تُطبق العتبة كساعات زمنية متصلة (24/7) في هذا النموذج؛ وقد تتطلب بيئة التشغيل الفعلية احتساب ساعات الوردية أو استثناء الإجازات والتوقفات المجدولة." as const;

export const NO_SCAN_FALLBACK_NOTICE_AR =
  "لم يُسجل مسح — الوقت محسوب منذ دخول الموقع." as const;

export const SCREEN_17_UNAVAILABLE_NOTICE_AR =
  "سيُتاح فتح إعدادات المحطات من الشاشة 17 عند تفعيلها." as const;

export const DEFAULT_DELAY_CENTER_CONFIG: DelayCenterConfigDto = {
  staleThresholdHours: DEFAULT_STALE_THRESHOLD_HOURS,
  alertCooldownMinutes: DEFAULT_ALERT_COOLDOWN_MINUTES,
  shiftPolicyMode: "CONTINUOUS_24H",
  shiftPolicyNoteAr: SHIFT_POLICY_NOTE_AR,
  overrunSeverityRules: DEFAULT_OVERRUN_SEVERITY_RULES,
  staleSeverityRules: DEFAULT_STALE_SEVERITY_RULES,
  stationExpectedDurations: DEFAULT_DELAY_STATION_DURATIONS,
  productionBoardStaleThresholdHours: 48,
  updatedAt: "2026-11-24T00:00:00.000Z",
};

export const DEFAULT_DELAYS_FILTERS: DelaysFilterState = {
  searchQuery: "",
  stationFilter: "ALL",
  locationKindFilter: "ALL",
  modelFilter: "ALL",
  doorStateFilter: "ALL",
  severityFilter: "ALL",
  operatorFilter: "ALL",
  orderFilter: "ALL",
  problemTypeFilter: "ALL",
  unalertedOnly: false,
  sortBy: "severity",
};

export const DELAYS_ROLES: Record<
  DelaysRoleKey,
  {
    key: DelaysRoleKey;
    titleAr: string;
    actorName: string;
    canViewCenter: boolean;
    canSendAlert: boolean;
    canAddNote: boolean;
    canEditSettings: boolean;
    canRunSimTools: boolean;
    canImportJson: boolean;
    scopeNoticeAr: string;
  }
> = {
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    canViewCenter: true,
    canSendAlert: true,
    canAddNote: true,
    canEditSettings: true,
    canRunSimTools: true,
    canImportJson: true,
    scopeNoticeAr:
      "المستخدم الأساسي لمركز المتأخرات والركود — صلاحية كاملة للمتابعة والتنبيهات التجريبية وتعديل قاعدة الركود.",
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    canViewCenter: true,
    canSendAlert: true,
    canAddNote: true,
    canEditSettings: true,
    canRunSimTools: true,
    canImportJson: true,
    scopeNoticeAr:
      "إشراف تنفيذي على استثناءات التصنيع والخريطة الحرارية وسياسات الركود والتصعيد الإداري.",
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل المحطة",
    actorName: "أحمد الحربي",
    canViewCenter: true,
    canSendAlert: false,
    canAddNote: false,
    canEditSettings: false,
    canRunSimTools: false,
    canImportJson: false,
    scopeNoticeAr:
      "وضع اطلاع تشغيلي محدود — تسجيل المسح والبدء والإكمال يتم عبر شاشة المحطة (11-station)، ولا يملك تعديل السياسات.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorName: "معرض الأبواب الحديثة — جدة",
    canViewCenter: false,
    canSendAlert: false,
    canAddNote: false,
    canEditSettings: false,
    canRunSimTools: false,
    canImportJson: false,
    scopeNoticeAr:
      "مركز الاستثناءات التشغيلية داخلي لفريق إدارة المصنع فقط — البيانات الداخلية للمحطات والعاملين محجوبة عن الموزع.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorName: "مؤسسة الريان للمقاولات",
    canViewCenter: false,
    canSendAlert: false,
    canAddNote: false,
    canEditSettings: false,
    canRunSimTools: false,
    canImportJson: false,
    scopeNoticeAr:
      "هذه الشاشة داخلية لمراقبة عمليات المصنع فقط؛ يمكن للعميل متابعة حالة طلبه عبر صفحة التتبع العامة (/track).",
  },
};

export const SEVERITY_META: Record<
  DelaySeverityLevel,
  {
    level: DelaySeverityLevel;
    labelAr: string;
    shortLabelAr: string;
    descriptionAr: string;
    badgeClass: string;
    darkBadgeClass: string;
    dotClass: string;
    rank: number;
  }
> = {
  critical: {
    level: "critical",
    labelAr: "حرج — أولوية تدخل فوري",
    shortLabelAr: "حرج",
    descriptionAr: "تجاوز مرتفع جداً عن المدة المرجعية أو ركود مطول يتطلب تدخلاً إشرافياً عاجلاً (تصنيف محاكاة تشغيلي).",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
    darkBadgeClass: "border-rose-500/40 bg-rose-950/60 text-rose-200",
    dotClass: "bg-rose-600",
    rank: 3,
  },
  high: {
    level: "high",
    labelAr: "مرتفع — يحتاج تصعيداً قريباً",
    shortLabelAr: "مرتفع",
    descriptionAr: "تجاوز واضح للزمن المرجعي أو عتبة الركود ويستوجب التواصل مع المحطة المعنية.",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    darkBadgeClass: "border-amber-500/40 bg-amber-950/60 text-amber-200",
    dotClass: "bg-amber-600",
    rank: 2,
  },
  watch: {
    level: "watch",
    labelAr: "يحتاج متابعة",
    shortLabelAr: "يحتاج متابعة",
    descriptionAr: "تجاوز أولي للعتبة المحددة — يُنصح بالتحقق من الحالة دون استنتاج توقف العامل.",
    badgeClass: "border-[#D19A5E] bg-[#FAF3E8] text-[#7B4C1F]",
    darkBadgeClass: "border-[#B87A3D]/50 bg-[#2C2117] text-[#E6C093]",
    dotClass: "bg-[#B87A3D]",
    rank: 1,
  },
};

export const FOLLOW_UP_STATUS_META: Record<
  FollowUpStatusKey,
  {
    key: FollowUpStatusKey;
    labelAr: string;
    badgeClass: string;
    darkBadgeClass: string;
  }
> = {
  NEW: {
    key: "NEW",
    labelAr: "جديد",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800",
    darkBadgeClass: "border-stone-600 bg-stone-800 text-stone-200",
  },
  FOLLOWED_UP: {
    key: "FOLLOWED_UP",
    labelAr: "تمت المتابعة",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    darkBadgeClass: "border-emerald-500/40 bg-emerald-950/60 text-emerald-200",
  },
  AWAITING_STATION: {
    key: "AWAITING_STATION",
    labelAr: "بانتظار رد المحطة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    darkBadgeClass: "border-sky-500/40 bg-sky-950/60 text-sky-200",
  },
  NEEDS_ESCALATION: {
    key: "NEEDS_ESCALATION",
    labelAr: "يحتاج تصعيداً",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
    darkBadgeClass: "border-rose-500/40 bg-rose-950/60 text-rose-200",
  },
};

export const NOTE_CATEGORY_OPTIONS: Array<{
  code: NoteCategoryCode;
  labelAr: string;
  templateAr: string;
}> = [
  {
    code: "CONTACTED_OPERATOR",
    labelAr: "تم التواصل مع المحطة",
    templateAr: "تم التواصل مع عامل المحطة للتحقق من تقدم العملية وتحديث السجل.",
  },
  {
    code: "MACHINE_MAINTENANCE",
    labelAr: "صيانة ماكينة",
    templateAr: "الماكينة تحت الصيانة الوقائية أو المعايرة — متابعة زمن العودة للتشغيل.",
  },
  {
    code: "AWAITING_MANAGER",
    labelAr: "بانتظار توجيه إداري",
    templateAr: "بانتظار توجيه مدير الإنتاج أو اعتماد المراجعة الهندسية قبل الاستئناف.",
  },
  {
    code: "LOCATION_VERIFIED",
    labelAr: "تم التحقق من الموقع",
    templateAr: "تم التحقق الميداني من موقع الباب الفعلي داخل الصالة دون إجراء مسح جديد.",
  },
  {
    code: "MATERIAL_WAIT",
    labelAr: "انتظار توريد مادة",
    templateAr: "متابعة المستودع لتوفير المادة الناقصة (زجاج / حلق / قشرة) لاستئناف التشغيل.",
  },
  {
    code: "OTHER",
    labelAr: "ملاحظة متابعة عامة",
    templateAr: "",
  },
];

export const SCAN_TYPE_LABEL_AR: Record<ScanTypeCode, string> = {
  STATION_CHECKIN: "مسح استلام بالمحطة",
  OPERATION_START: "مسح بدء التشغيل",
  OPERATION_COMPLETE: "مسح إكمال العملية",
  HANDOVER_MOVE: "مسح نقل بين المحطات",
  QUALITY_SCAN: "مسح بوابة فحص الجودة",
  LOCATION_VERIFY: "مسح تحقق من الموقع",
};

export const RIYADH_WEEKDAYS_AR = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
] as const;

/**
 * Central Screen Navigation Registry for Screen 13 — intentionally keeps Screen 17
 * unmapped (`href: null`, `implemented: false`) without fabricating a route or filename!
 */
export const DELAYS_SCREEN_DESTINATIONS = {
  orderDetailBase: "/orders",
  productionBoard: "/production-board",
  stationTerminal: "/station",
  qualityControl: "/quality",
  dashboard: "/dashboard",
  stationSettingsScreen17: {
    screenNumber: 17,
    labelAr: "إعدادات المحطات (الشاشة 17)",
    href: "/rules?tab=stations",
    implemented: true,
    unavailableMessageAr: SCREEN_17_UNAVAILABLE_NOTICE_AR,
  },
} as const;
