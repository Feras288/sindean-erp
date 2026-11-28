import type {
  DoorColorCode,
  DoorModelCode,
  ProductionBoardConfigDto,
  ProductionBoardRoleKey,
  ProductionStationCode,
  StationConfigEntry,
} from "./types";

export const PRODUCTION_STATIONS_ORDER: ProductionStationCode[] = [
  "CLADDING",
  "CUTTING",
  "AUTO_LINE",
  "FRAMES",
  "PACKAGING",
];

export const INTERSTATION_QUEUE_TARGETS: ProductionStationCode[] = [
  "CUTTING",
  "AUTO_LINE",
  "FRAMES",
  "PACKAGING",
];

export const DEFAULT_STATION_CONFIGS: Record<
  ProductionStationCode,
  StationConfigEntry
> = {
  CLADDING: {
    stationCode: "CLADDING",
    stepOrder: 1,
    nameAr: "التلبيس",
    shortNameAr: "التلبيس",
    referenceMinutes: 14,
    referenceCapacity: 4,
    responsibleTeamAr: "فريق التلبيس (الوردية أ)",
    leadWorkerAr: "م. فهد العنزي",
    activeWorkersCount: 3,
  },
  CUTTING: {
    stationCode: "CUTTING",
    stepOrder: 2,
    nameAr: "القص",
    shortNameAr: "القص",
    referenceMinutes: 12,
    referenceCapacity: 4,
    responsibleTeamAr: "فريق القص الدقيق",
    leadWorkerAr: "أ. سالم الدوسري",
    activeWorkersCount: 3,
  },
  AUTO_LINE: {
    stationCode: "AUTO_LINE",
    stepOrder: 3,
    nameAr: "الخط الآلي",
    shortNameAr: "الخط الآلي",
    referenceMinutes: 18,
    referenceCapacity: 3,
    responsibleTeamAr: "مشغّلو خط CNC الآلي",
    leadWorkerAr: "فني ماجد القحطاني",
    activeWorkersCount: 4,
  },
  FRAMES: {
    stationCode: "FRAMES",
    stepOrder: 4,
    nameAr: "الحلوق والبراويز",
    shortNameAr: "الحلوق",
    referenceMinutes: 15,
    referenceCapacity: 4,
    responsibleTeamAr: "وحدة الحلوق والبراويز",
    leadWorkerAr: "فني سلطان الحربي",
    activeWorkersCount: 3,
  },
  PACKAGING: {
    stationCode: "PACKAGING",
    stepOrder: 5,
    nameAr: "التغليف",
    shortNameAr: "التغليف",
    referenceMinutes: 10,
    referenceCapacity: 4,
    responsibleTeamAr: "فريق التغليف والحماية",
    leadWorkerAr: "فني طارق الشمري",
    activeWorkersCount: 2,
  },
};

export const DEFAULT_PRODUCTION_BOARD_CONFIG: ProductionBoardConfigDto = {
  staleThresholdHours: 48,
  stations: DEFAULT_STATION_CONFIGS,
};

export const QUEUE_TARGET_LABEL_AR: Record<ProductionStationCode, string> = {
  CLADDING: "بانتظار التلبيس",
  CUTTING: "بانتظار القص",
  AUTO_LINE: "بانتظار الخط الآلي",
  FRAMES: "بانتظار الحلوق",
  PACKAGING: "بانتظار التغليف",
};

export const MODEL_DURATION_BONUS_MIN: Record<DoorModelCode, number> = {
  FLAT: 0,
  "LINE-H": 2,
  "GLASS-S": 4,
};

export const MODEL_LABEL_AR: Record<DoorModelCode, string> = {
  FLAT: "سادة (FLAT)",
  "LINE-H": "خطوط أفقية (LINE-H)",
  "GLASS-S": "شريحة زجاج (GLASS-S)",
};

export const COLOR_SWATCH_META: Record<
  DoorColorCode,
  { nameAr: string; baseHex: string; grainHex: string; borderHex: string }
> = {
  snow_white: {
    nameAr: "أبيض ثلجي",
    baseHex: "#F7F6F2",
    grainHex: "#E6E3DC",
    borderHex: "#D1CBC0",
  },
  light_oak: {
    nameAr: "بلوط فاتح",
    baseHex: "#D4B084",
    grainHex: "#BC9463",
    borderHex: "#A47E4F",
  },
  natural_teak: {
    nameAr: "ساج طبيعي",
    baseHex: "#9F6B3E",
    grainHex: "#825229",
    borderHex: "#6D4320",
  },
  charcoal_gray: {
    nameAr: "رمادي فحمي",
    baseHex: "#474B50",
    grainHex: "#35383D",
    borderHex: "#26292D",
  },
  dark_walnut: {
    nameAr: "جوز داكن",
    baseHex: "#4E3424",
    grainHex: "#382418",
    borderHex: "#2A1A11",
  },
};

export const STOP_REASON_META = [
  { code: "MATERIAL_SHORTAGE", labelAr: "نقص مادة (براويز / زجاج / قشرة)" },
  { code: "MACHINE_FAULT", labelAr: "عطل فني أو صيانة طارئة بالمحطة" },
  { code: "TECH_DECISION", labelAr: "بانتظار قرار هندسي / فني" },
  { code: "SPEC_REVISION", labelAr: "مراجعة مواصفات مفتوحة (ECM)" },
  { code: "QUALITY_ISSUE", labelAr: "ملاحظة جودة تحتاج تحققاً" },
] as const;

export const PRODUCTION_BOARD_ROLES: Record<
  ProductionBoardRoleKey,
  {
    key: ProductionBoardRoleKey;
    titleAr: string;
    actorName: string;
    canViewInternalBoard: boolean;
    canUseSimulationTools: boolean;
    canEditConfig: boolean;
    canImportJson: boolean;
    scopeNoticeAr: string;
  }
> = {
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    canViewInternalBoard: true,
    canUseSimulationTools: true,
    canEditConfig: true,
    canImportJson: true,
    scopeNoticeAr:
      "المستخدم الأساسي لبرج مراقبة الإنتاج — صلاحية إشرافية كاملة على المحطات والاختناقات ووضع الحائط.",
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    canViewInternalBoard: true,
    canUseSimulationTools: true,
    canEditConfig: true,
    canImportJson: true,
    scopeNoticeAr:
      "إشراف إداري عام على تدفق التصنيع ومؤشرات الأداء والاختناقات الحرجة.",
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل محطة",
    actorName: "فني ماجد القحطاني",
    canViewInternalBoard: true,
    canUseSimulationTools: false,
    canEditConfig: false,
    canImportJson: false,
    scopeNoticeAr:
      "وضع اطلاع تشغيلي للمحطات فقط — تنفيذ المسح وإنهاء العمليات يتم حصراً عبر شاشة المحطة (11-station).",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorName: "معرض الأبواب الحديثة — جدة",
    canViewInternalBoard: false,
    canUseSimulationTools: false,
    canEditConfig: false,
    canImportJson: false,
    scopeNoticeAr:
      "هذه اللوحة داخلية لفريق المصنع فقط؛ يمكن للموزع متابعة حالة طلباته عبر بوابة التتبع أو تفاصيل الطلب المصرح بها.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorName: "مؤسسة الريان للمقاولات",
    canViewInternalBoard: false,
    canUseSimulationTools: false,
    canEditConfig: false,
    canImportJson: false,
    scopeNoticeAr:
      "البيانات الداخلية للمحطات والعاملين محجوبة عن العميل؛ يرجى استخدام صفحة التتبع العامة (/track).",
  },
};

export interface ProductionBoardNavItem {
  screenCode: string;
  labelAr: string;
  href: string | null;
  implemented: boolean;
  noteAr?: string;
}

export const PRODUCTION_BOARD_NAV_REGISTRY: ProductionBoardNavItem[] = [
  { screenCode: "01-login", labelAr: "تسجيل الدخول", href: "/login", implemented: true },
  { screenCode: "02-dashboard", labelAr: "لوحة التحكم التنفيذية", href: "/dashboard", implemented: true },
  { screenCode: "03-configurator", labelAr: "معالج تكوين الأبواب", href: "/configurator", implemented: true },
  { screenCode: "04-order-review", labelAr: "مراجعة الطلب وإرساله", href: "/order-review", implemented: true },
  { screenCode: "05-orders", labelAr: "قائمة الطلبات", href: "/orders", implemented: true },
  { screenCode: "06-order-detail", labelAr: "تفاصيل الطلب 360°", href: "/order-detail", implemented: true },
  { screenCode: "07-approval", labelAr: "المراجعة والاعتماد", href: "/approval", implemented: true },
  { screenCode: "08-revision", labelAr: "مراجعات الطلبات (ECM)", href: "/revisions", implemented: true },
  { screenCode: "09-documents", labelAr: "المستندات والطباعة", href: "/documents", implemented: true },
  { screenCode: "24-work-orders", labelAr: "إدارة أوامر التشغيل", href: "/work-orders", implemented: true },
  { screenCode: "10-production-board", labelAr: "لوحة قيادة الإنتاج", href: "/production-board", implemented: true },
  {
    screenCode: "11-station",
    labelAr: "شاشة المحطة ومسح الباركود",
    href: "/station",
    implemented: true,
    noteAr:
      "شاشة العامل ومحطة التشغيل الصناعية الحية لمسح QR وتسجيل بدء وإكمال العمليات والإبلاغ عن المشكلات.",
  },
  {
    screenCode: "12-quality",
    labelAr: "فحص الجودة وإدارة إعادة العمل",
    href: "/quality",
    implemented: true,
    noteAr:
      "بوابة فحص الجودة النهائية وتوثيق العيوب ومسارات إعادة العمل وتحليلات باريتو والمحطات.",
  },
  {
    screenCode: "13-delays",
    labelAr: "المتأخرات والراكد التشغيلي",
    href: "/delays",
    implemented: true,
    noteAr:
      "مركز استثناءات تجاوز زمن التشغيل وركود عدم المسح والخريطة الحرارية والتنبيهات التجريبية.",
  },
  {
    screenCode: "14-inventory",
    labelAr: "إدارة المخزون والمواد",
    href: "/inventory",
    implemented: true,
    noteAr:
      "إدارة المواد والأرصدة والحجوزات وأفلام التشطيب وسجل الحركات الإضافي فقط وأوامر الصرف.",
  },
  {
    screenCode: "15-payments",
    labelAr: "المدفوعات والتحصيلات",
    href: "/payments",
    implemented: true,
    noteAr:
      "مركز إدارة المدفوعات والتحصيلات وتأكيد الإيصالات وكشوف الحساب وحجز التسليم وتذكيرات واتساب.",
  },
  {
    screenCode: "16-delivery",
    labelAr: "إذن التسليم والشحن",
    href: "/delivery",
    implemented: true,
    noteAr:
      "البوابة المزدوجة لإصدار أذون التسليم ومسح تحميل QR وجدولة الشحن والتسليم الميداني.",
  },
  {
    screenCode: "16-catalog",
    labelAr: "الكتالوج والمنتجات وقواعد التصنيع",
    href: "/catalog-studio",
    implemented: true,
    noteAr:
      "مركز إدارة موديلات الأبواب والألوان والأقفال والحلوق وتعريفات المواد ومعادلات BOM الآمنة ومسارات التصنيع ومصفوفة التوافق والإصدارات.",
  },
  {
    screenCode: "17-rules",
    labelAr: "محرر القواعد والمحطات",
    href: "/rules",
    implemented: true,
    noteAr:
      "محرك القواعد البصري بلا كود، منطقة التجربة وحالات الاختبار، مقارنة الإصدارات، وإعدادات المحطات الخمس والركود وأسباب رفض الجودة.",
  },
  {
    screenCode: "18-users",
    labelAr: "المستخدمون والأدوار والصلاحيات",
    href: "/users",
    implemented: true,
    noteAr:
      "مركز إدارة الهوية والحسابات الداخلية والخارجية، مصفوفة الصلاحيات للعرض فقط، ربط عمال المحطات والموزعين والعملاء، حماية آخر مدير، وإدارة الجلسات وسجل التدقيق.",
  },
  {
    screenCode: "19-notifications",
    labelAr: "الإشعارات وقوالب واتساب",
    href: "/notifications",
    implemented: true,
    noteAr:
      "مركز الإشعارات الداخلي المرتبط بالأحداث والأدوار، استوديو قوالب واتساب للأحداث السبعة مع محرك المتغيرات الآمن والمعاينة الحية داخل هاتف، وسجل محاولات الإرسال ومنع التكرار.",
  },
  {
    screenCode: "20-portal",
    labelAr: "بوابة الموزع والعميل",
    href: "/portal",
    implemented: true,
    noteAr:
      "بوابة الخدمة الذاتية الخارجية المصممة للجوال أولاً (Mobile-First) لمتابعة الطلبات وتقدم التصنيع، الاستعلام عن توفر الألوان، المسودات وقوالب الأبواب، كشف الحساب والدفعات المعلقة، والشكاوى والملاحظات.",
  },
  {
    screenCode: "21-tracking",
    labelAr: "تتبع الطلب العام (روابط آمنة)",
    href: "/track?t=DEMO-VALID-0042&demo=1",
    implemented: true,
    noteAr:
      "صفحة تتبع عامة دون تسجيل دخول للعملاء والموزعين عبر روابط رموز مشفرة غير قابلة للتخمين (192-bit CSPRNG / SHA-256)، مسار الست مراحل، تقدم الأبواب والرسومات المصغرة حسب الموديل، وخصوصية مالية وتشغيلية كاملة.",
  },
  {
    screenCode: "22-reports",
    labelAr: "التقارير والتحليلات وذكاء الأعمال",
    href: "/reports",
    implemented: true,
    noteAr:
      "مركز ذكاء الأعمال الصناعي لمصنع سنديان — نظرة عامة تنفيذية و7 تقارير تفاعلية (الطلبات والقيمة، زمن الدورة، المحطات الخمس، باريتو الجودة، الموزعون والمندوبون، المواد والهالك، الموديلات والألوان) بمخططات SVG أصلية دون مكتبات ومقارنة فترات عادلة.",
  },
  {
    screenCode: "23-audit",
    labelAr: "سجل التدقيق المركزي وتتبع التغييرات",
    href: "/audit",
    implemented: true,
    noteAr:
      "مركز التدقيق المؤسسي للإلحاق فقط (Append-Only) — تتبع تاريخ العمليات والمنفذين بأدوارهم التاريخية، مقارنة دلالية قبل/بعد للحقول البسيطة والمركبة، حجب الأسرار، تتبع تاريخ الكيانات، وربط الأحداث المتسلسلة (correlationId).",
  },
  {
    screenCode: "24-settings",
    labelAr: "إعدادات المصنع العامة والنظام",
    href: "/settings",
    implemented: true,
    noteAr:
      "مركز التحكم الموحد لهوية مصنع سنديان (الرياض)، ساعات العمل والورديات، أزمنة المحطات الخمس وعتبات الركود وSLA، سياسات المالية والمخزون والتتبع العام، والنسخ الاحتياطي والاستعادة الآمنة.",
  },
  {
    screenCode: "25-workflow",
    labelAr: "مركز إدارة ومراقبة سير العمل",
    href: "/workflow",
    implemented: true,
    noteAr:
      "مركز تنسيق ومراقبة دورة حياة الطلبات عبر الأقسام السبعة والمراحل الست — خريطة تفاعلية SVG ومسارات Swimlanes، صندوق مهامي وإعادة الإسناد وفق الصلاحيات، مركز الموانع العامة والجزئية، محرك التحقق من قانونية الانتقالات، وسجل الأحداث المرتبط بالتدقيق.",
  },
];

export function getNextStationCode(
  station: ProductionStationCode
): ProductionStationCode | null {
  const idx = PRODUCTION_STATIONS_ORDER.indexOf(station);
  if (idx < 0 || idx >= PRODUCTION_STATIONS_ORDER.length - 1) return null;
  return PRODUCTION_STATIONS_ORDER[idx + 1] ?? null;
}
