import type {
  DatePeriodPreset,
  DoorFinishCode,
  DoorModelCode,
  MaterialCategoryKey,
  MaterialUnitKey,
  OrderLifecycleStatus,
  ProductSpecBasis,
  ReportsLocalFilters,
  ReportSectionKey,
  ReportsRoleKey,
  ReportsRolePermission,
  StationCode5,
} from "./types";

export const PLACEHOLDER_EXPORT_MESSAGE_AR =
  "تصدير التقارير سيتوفر عند تطوير النسخة التشغيلية من المنصة." as const;

export const RECALCULATED_NOTICE_AR =
  "أُعيد حساب التقارير من بيانات العرض الحالية." as const;

export const INSUFFICIENT_ACTUAL_WASTE_DATA_AR =
  "لا تتوفر بيانات كافية لحساب الهالك الفعلي." as const;

export const APPROVED_VALUE_NOT_REVENUE_DISCLAIMER_AR =
  "قيمة الطلبات المعتمدة تمثل القيمة التجارية المتفق عليها للطلبات المعتمدة خلال الفترة، ولا تُعد إيراداً محاسبياً معترفاً به تلقائياً ولا تُخلط بالتحصيلات المؤكدة." as const;

export const ANTI_DUPLICATION_SALES_NOTICE_AR =
  "تقرير الموزعين وتقرير المندوبين يمثلان بُعدَين تحليليَين مختلفَين للطلبات نفسها — لا يجوز جمع إجمالي الجدولين لاحتساب مبيعات المصنع." as const;

export const REPORT_SECTIONS_META: Array<{
  key: ReportSectionKey;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
  eventDateBasisAr: string;
}> = [
  {
    key: "overview",
    labelAr: "نظرة عامة",
    shortLabelAr: "نظرة عامة",
    descriptionAr:
      "ملخص تنفيذي موحّد لأبرز مؤشرات الطلبات والتصنيع والجودة والمواد والمنتجات من المحرك التحليلي نفسه.",
    eventDateBasisAr: "يعتمد كل مؤشر على تاريخ حدثه الأصلي ضمن الفترة العامة المختارة (توقيت الرياض).",
  },
  {
    key: "orders",
    labelAr: "الطلبات والقيمة التجارية",
    shortLabelAr: "الطلبات والقيمة",
    descriptionAr:
      "حجم الطلبات الجديدة والمعتمدة وتوزيع الحالات والقيمة التجارية وفروقات المراجعات المعتمدة بوضوح ضريبي.",
    eventDateBasisAr:
      "الطلبات الجديدة حسب تاريخ الإنشاء · الطلبات والقيمة المعتمدة حسب تاريخ الاعتماد · فروقات المراجعات حسب تاريخ اعتماد المراجعة.",
  },
  {
    key: "cycle_time",
    labelAr: "زمن دورة الطلب",
    shortLabelAr: "زمن الدورة",
    descriptionAr:
      "قياس المدة الفعلية من اعتماد الطلب حتى اكتمال جاهزية جميع أبوابه بعد اجتياز الجودة (باستبعاد الطلبات غير المكتملة).",
    eventDateBasisAr:
      "الطلبات المكتملة حسب تاريخ اكتمال جاهزية جميع الأبواب (وليس تاريخ التسليم) · الطلبات المفتوحة تعرض منفصلة.",
  },
  {
    key: "stations",
    labelAr: "أداء المحطات",
    shortLabelAr: "أداء المحطات",
    descriptionAr:
      "مقارنة زمن العمل النشط الفعلي بالمدة المرجعية التاريخية للمحطات الخمس، مع فصل أوقات التوقف والانتظار وإعادة العمل.",
    eventDateBasisAr:
      "العمليات المكتملة حسب تاريخ إكمال العملية بالمحطة (العمليات الجارية أو الموقوفة مستبعدة من متوسط المكتمل).",
  },
  {
    key: "quality",
    labelAr: "الجودة وإعادة العمل",
    shortLabelAr: "الجودة وإعادة العمل",
    descriptionAr:
      "تحليل فحوص الجودة، مخطط باريتو لأسباب الرفض، التمييز بين حالات الرفض والأبواب المتأثرة، والمحطة المسؤولة مقابل محطة بدء إعادة العمل.",
    eventDateBasisAr: "فحوص الجودة حسب تاريخ تنفيذ الفحص · الاتجاه الأسبوعي يربط عدد الرفض بحجم الفحوص ومعدل النجاح الأول.",
  },
  {
    key: "sales",
    labelAr: "الموزعون والمندوبون",
    shortLabelAr: "الموزعون والمندوبون",
    descriptionAr:
      "تحليل النشاط التجاري حسب الموزعين المعتمدين ومندوبي المبيعات مع منع ازدواج احتساب الطلبات وإبراز الطلبات غير المنسوبة.",
    eventDateBasisAr: "وفق علاقات الطلب المعتمدة (الموزع / المندوب) دون تشابه نصي وبإجمالي مصنع فريد غير مزدوج.",
  },
  {
    key: "materials",
    labelAr: "المواد والهالك",
    shortLabelAr: "المواد والهالك",
    descriptionAr:
      "الاستهلاك الفعلي الصافي من حركات الصرف والإرجاع (دون الحجوزات)، ومقارنة الهالك المعياري بالفاقد الفعلي الموثق حسب وحدة القياس.",
    eventDateBasisAr: "حركات الصرف والإرجاع حسب تاريخ التنفيذ · قياسات الفاقد الفعلي حسب تاريخ التسجيل مع فصل الوحدات تماماً.",
  },
  {
    key: "products",
    labelAr: "المنتجات الأكثر طلباً",
    shortLabelAr: "المنتجات والألوان",
    descriptionAr:
      "ترتيب موديلات الأبواب وألوان التشطيب حسب عدد وحدات الأبواب المطلوبة وتقاطع الموديل × اللون مع ضبط مرجعية المراجعات.",
    eventDateBasisAr: "عدد وحدات الأبواب للطلبات المعتمدة خلال الفترة وفق مرجعية المواصفة المختارة (معتمد حالي / عند الإنشاء / مصنّع).",
  },
];

export const DATE_PERIOD_PRESETS: Array<{
  key: DatePeriodPreset;
  labelAr: string;
}> = [
  { key: "today", labelAr: "اليوم" },
  { key: "last_7d", labelAr: "آخر 7 أيام" },
  { key: "last_30d", labelAr: "آخر 30 يوماً" },
  { key: "this_month", labelAr: "هذا الشهر" },
  { key: "last_month", labelAr: "الشهر السابق" },
  { key: "this_quarter", labelAr: "هذا الربع" },
  { key: "this_year", labelAr: "هذا العام" },
  { key: "custom", labelAr: "فترة مخصصة" },
];

export const STATIONS_5_META: Record<
  StationCode5,
  { code: StationCode5; step: number; nameAr: string; shortAr: string; defaultRefMin: number }
> = {
  CLADDING: { code: "CLADDING", step: 1, nameAr: "التلبيس", shortAr: "التلبيس", defaultRefMin: 25 },
  CUTTING: { code: "CUTTING", step: 2, nameAr: "القص", shortAr: "القص", defaultRefMin: 12 },
  AUTO_LINE: { code: "AUTO_LINE", step: 3, nameAr: "الخط الآلي", shortAr: "الخط الآلي", defaultRefMin: 18 },
  FRAMES: { code: "FRAMES", step: 4, nameAr: "الحلوق والبراويز", shortAr: "الحلوق", defaultRefMin: 22 },
  PACKAGING: { code: "PACKAGING", step: 5, nameAr: "التغليف", shortAr: "التغليف", defaultRefMin: 10 },
};

export const STATIONS_5_ORDER: StationCode5[] = [
  "CLADDING",
  "CUTTING",
  "AUTO_LINE",
  "FRAMES",
  "PACKAGING",
];

export const ORDER_STATUS_META: Record<
  OrderLifecycleStatus,
  { labelAr: string; colorHex: string; badgeClass: string }
> = {
  SUBMITTED: {
    labelAr: "بانتظار المراجعة",
    colorHex: "#64748B",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
  },
  IN_REVIEW: {
    labelAr: "قيد المراجعة",
    colorHex: "#0284C7",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
  },
  CORRECTION_REQUIRED: {
    labelAr: "يحتاج تصحيحاً",
    colorHex: "#D97706",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
  },
  AWAITING_APPROVAL: {
    labelAr: "بانتظار الاعتماد",
    colorHex: "#7C3AED",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900",
  },
  APPROVED: {
    labelAr: "معتمد",
    colorHex: "#0E6B4E",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  IN_PRODUCTION: {
    labelAr: "قيد الإنتاج",
    colorHex: "#B87A3D",
    badgeClass: "border-amber-300 bg-orange-50 text-amber-950",
  },
  READY: {
    labelAr: "جاهز",
    colorHex: "#10B981",
    badgeClass: "border-emerald-400 bg-emerald-100 text-emerald-950",
  },
  DELIVERED: {
    labelAr: "مسلّم",
    colorHex: "#0F766E",
    badgeClass: "border-teal-400 bg-teal-50 text-teal-950",
  },
  REJECTED: {
    labelAr: "مرفوض",
    colorHex: "#DC2626",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
  },
  CANCELLED: {
    labelAr: "ملغى",
    colorHex: "#78716C",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
  },
};

export const QUALITY_REASON_CATALOG: Record<
  string,
  { id: string; labelAr: string; defaultResponsible: StationCode5; defaultReworkStart: StationCode5 }
> = {
  DIM_MISMATCH: {
    id: "DIM_MISMATCH",
    labelAr: "اختلاف المقاس",
    defaultResponsible: "CUTTING",
    defaultReworkStart: "CUTTING",
  },
  COLOR_MISMATCH: {
    id: "COLOR_MISMATCH",
    labelAr: "اختلاف اللون",
    defaultResponsible: "CLADDING",
    defaultReworkStart: "CLADDING",
  },
  WRONG_OPENING: {
    id: "WRONG_OPENING",
    labelAr: "اتجاه فتح خاطئ",
    defaultResponsible: "AUTO_LINE",
    defaultReworkStart: "CUTTING",
  },
  FINISH_DEFECT: {
    id: "FINISH_DEFECT",
    labelAr: "عيب تشطيب",
    defaultResponsible: "CLADDING",
    defaultReworkStart: "CLADDING",
  },
  LOCK_ISSUE: {
    id: "LOCK_ISSUE",
    labelAr: "مشكلة في القفل",
    defaultResponsible: "AUTO_LINE",
    defaultReworkStart: "AUTO_LINE",
  },
  HINGE_ISSUE: {
    id: "HINGE_ISSUE",
    labelAr: "مشكلة في المفصلات",
    defaultResponsible: "FRAMES",
    defaultReworkStart: "FRAMES",
  },
  PACKAGING_DAMAGE: {
    id: "PACKAGING_DAMAGE",
    labelAr: "تلف التغليف",
    defaultResponsible: "PACKAGING",
    defaultReworkStart: "PACKAGING",
  },
};

export const DOOR_MODELS_META: Record<
  DoorModelCode,
  { code: DoorModelCode; labelAr: string; shortAr: string; accentHex: string }
> = {
  FLAT: { code: "FLAT", labelAr: "سادة (FLAT)", shortAr: "FLAT", accentHex: "#0E6B4E" },
  "LINE-H": { code: "LINE-H", labelAr: "خطوط أفقية (LINE-H)", shortAr: "LINE-H", accentHex: "#B87A3D" },
  "GLASS-S": { code: "GLASS-S", labelAr: "شريحة زجاج (GLASS-S)", shortAr: "GLASS-S", accentHex: "#0284C7" },
};

export const DOOR_FINISHES_META: Record<
  DoorFinishCode,
  { code: DoorFinishCode; labelAr: string; swatchHex: string; chartHex: string }
> = {
  snow_white: { code: "snow_white", labelAr: "أبيض ثلجي", swatchHex: "#F5F3EE", chartHex: "#94A3B8" },
  light_oak: { code: "light_oak", labelAr: "بلوط فاتح", swatchHex: "#D4B084", chartHex: "#D19A5E" },
  natural_teak: { code: "natural_teak", labelAr: "ساج طبيعي", swatchHex: "#9F6B3E", chartHex: "#99612B" },
  charcoal_gray: { code: "charcoal_gray", labelAr: "رمادي فحمي", swatchHex: "#474B50", chartHex: "#475569" },
  dark_walnut: { code: "dark_walnut", labelAr: "جوز داكن", swatchHex: "#4E3424", chartHex: "#5C3A21" },
};

export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategoryKey, string> = {
  RAW_MATERIALS: "خامات WPC",
  DECORATIVE_FILMS: "أفلام تشطيب",
  LOCKS: "أقفال",
  HINGES: "مفصلات",
  ARCHITRAVES: "براويز",
  RUBBER: "ربر عزل",
  PACKAGING: "مواد تغليف",
};

export const MATERIAL_UNITS_ORDER: MaterialUnitKey[] = ["قطعة", "متر", "متر مربع"];

export const PRODUCT_SPEC_BASIS_META: Record<
  ProductSpecBasis,
  { labelAr: string; descriptionAr: string }
> = {
  APPROVED_CURRENT: {
    labelAr: "التكوين التجاري المعتمد حالياً",
    descriptionAr:
      "يعكس أحدث مواصفات معتمدة للأبواب بما في ذلك المراجعات المعتمدة (R01/R02) مع استبعاد أي مراجعات معلقة.",
  },
  AT_CREATION: {
    labelAr: "التكوين عند لحظة إنشاء الطلب",
    descriptionAr:
      "يعرض اختيارات الموديل واللون الأصلية لحظة تقديم الطلب قبل تطبيق أي مراجعات مواصفات لاحقة.",
  },
  MANUFACTURED: {
    labelAr: "التكوين الذي صُنع فعلياً",
    descriptionAr:
      "يقتصر على الأبواب المصنّعة فعلياً دون إعادة كتابة بيانات الإنتاج التاريخية عند تعديل الكتالوج.",
  },
};

export const REPORTS_ROLES: Record<ReportsRoleKey, ReportsRolePermission> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    allowedSections: [
      "overview",
      "orders",
      "cycle_time",
      "stations",
      "quality",
      "sales",
      "materials",
      "products",
    ],
    defaultSection: "overview",
    canAccessCenter: true,
    canViewCommercialValues: true,
    canViewDealerFinancials: true,
    canViewShopFloorStations: true,
    canViewMaterialsWaste: true,
    canImportJson: true,
    canResetDemo: true,
    scopeNoteAr:
      "صلاحية تنفيذية كاملة لعرض جميع مجموعات التقارير التجارية والإنتاجية والجودة والمخزون والمبيعات والمنتجات.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    allowedSections: [
      "overview",
      "cycle_time",
      "stations",
      "quality",
      "materials",
      "products",
    ],
    defaultSection: "stations",
    canAccessCenter: true,
    canViewCommercialValues: false,
    canViewDealerFinancials: false,
    canViewShopFloorStations: true,
    canViewMaterialsWaste: true,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "نطاق تشغيلي مصرح به: زمن الدورة، أداء المحطات الخمس، الجودة وإعادة العمل، استهلاك المواد والهالك، وتوزيع الموديلات (البيانات المالية والتجارية التفصيلية محجوبة من الخادم).",
  },
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية",
    actorName: "أ. سارة العجلان",
    allowedSections: ["overview", "orders", "sales"],
    defaultSection: "orders",
    canAccessCenter: true,
    canViewCommercialValues: true,
    canViewDealerFinancials: true,
    canViewShopFloorStations: false,
    canViewMaterialsWaste: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "نطاق مالي وتجاري مصرح به: قيمة الطلبات المعتمدة، التحصيلات المؤكدة، فروقات المراجعات، وأداء الموزعين والمندوبين.",
  },
  warehouse_manager: {
    key: "warehouse_manager",
    titleAr: "مسؤول المستودع",
    actorName: "أ. فهد المطيري",
    allowedSections: ["overview", "materials"],
    defaultSection: "materials",
    canAccessCenter: true,
    canViewCommercialValues: false,
    canViewDealerFinancials: false,
    canViewShopFloorStations: false,
    canViewMaterialsWaste: true,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "نطاق المستودع المصرح به: استهلاك المواد الفعلي الصافي، حركات الصرف والإرجاع، ومقارنة الهالك المعياري بالفاقد الفعلي الموثق.",
  },
  sales_rep: {
    key: "sales_rep",
    titleAr: "مندوب المبيعات",
    actorName: "أ. خالد العتيبي",
    allowedSections: [],
    defaultSection: "overview",
    canAccessCenter: false,
    canViewCommercialValues: false,
    canViewDealerFinancials: false,
    canViewShopFloorStations: false,
    canViewMaterialsWaste: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "مركز التحليلات الإداري الشامل للمصنع غير متاح تلقائياً لمندوب المبيعات؛ تتوفر التقارير الشخصية للمندوب في واجهاته الخاصة مستقبلاً.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorName: "معرض الأبواب الحديثة — جدة",
    allowedSections: [],
    defaultSection: "overview",
    canAccessCenter: false,
    canViewCommercialValues: false,
    canViewDealerFinancials: false,
    canViewShopFloorStations: false,
    canViewMaterialsWaste: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "مركز التقارير الإداري مخصص لفريق مصنع سنديان الداخلي فقط؛ يمكن للموزع متابعة طلباته عبر بوابة الموزع (/portal).",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorName: "مؤسسة الريان للمقاولات",
    allowedSections: [],
    defaultSection: "overview",
    canAccessCenter: false,
    canViewCommercialValues: false,
    canViewDealerFinancials: false,
    canViewShopFloorStations: false,
    canViewMaterialsWaste: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "مركز التقارير الإداري محجوب عن العملاء الخارجيين؛ يمكن للعميل متابعة طلبه عبر بوابة الخدمة الذاتية (/portal) أو رابط التتبع العام (/track).",
  },
};

export const DEFAULT_LOCAL_FILTERS: ReportsLocalFilters = {
  orders: {
    status: "ALL",
    distributorId: "ALL",
    salesRepId: "ALL",
  },
  cycleTime: {
    modelId: "ALL",
    orderSize: "ALL",
    reworkFilter: "ALL",
  },
  stations: {
    stationId: "ALL",
    passType: "ALL",
    statusFilter: "COMPLETED_ONLY",
  },
  quality: {
    reasonId: "ALL",
    responsibleStationId: "ALL",
    modelId: "ALL",
    stationAttributionMode: "RESPONSIBLE",
  },
  sales: {
    distributorId: "ALL",
    salesRepId: "ALL",
    metric: "value",
  },
  materials: {
    category: "ALL",
    unit: "قطعة",
    materialId: "ALL",
  },
  products: {
    modelId: "ALL",
    finishId: "ALL",
    specBasis: "APPROVED_CURRENT",
  },
};
