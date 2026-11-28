import type {
  CatalogBomConditionField,
  CatalogBomConditionOperator,
  CatalogMaterialCategory,
  CatalogPricingPolicy,
  CatalogStation5Code,
  CatalogStudioRoleKey,
  CatalogStudioTabKey,
  SandboxDoorConfig,
} from "./types";

/**
 * Centralized SINDEAN Catalog Studio Policies, Limits, Stations & RBAC Matrix.
 * All prices, thresholds, allowed formula variables, and routing dependencies
 * are managed here as a single authoritative configuration registry.
 */

export const CATALOG_DIMENSION_LIMITS = {
  widthMm: { min: 600, max: 1200, warnAbove: 1120 },
  heightMm: { min: 1900, max: 2600, warnAbove: 2450 },
  wallThicknessMm: { min: 1, max: 250, warnBelow: 80, warnAbove: 220 },
  doorCount: { min: 1, max: 1000 },
  maxReasonableBomQty: 100_000,
} as const;

export const DEFAULT_CATALOG_PRICING_POLICY: CatalogPricingPolicy = {
  vatRate: 0.15,
  oversizedWidthThresholdMm: 1000,
  oversizedWidthSurchargeHalala: 12000, // +120.00 SAR illustrative oversize width surcharge
  oversizedHeightThresholdMm: 2200,
  oversizedHeightSurchargeHalala: 14000, // +140.00 SAR illustrative oversize height surcharge
  allowNegativeFinishDelta: true,
  illustrativeDisclaimerAr:
    "الأسعار المعروضة أرقام تجريبية لأغراض النمذجة والمعاينة الصناعية وليست قائمة أسعار رسمية معتمدة للمصنع.",
};

export const CANONICAL_5_STATIONS: Array<{
  stationCode: CatalogStation5Code;
  standardOrder: number;
  nameAr: string;
  shortNameAr: string;
  defaultMinutes: number;
  mandatory: boolean;
  mustPrecede: CatalogStation5Code[];
  descriptionAr: string;
}> = [
  {
    stationCode: "CLADDING",
    standardOrder: 1,
    nameAr: "التلبيس",
    shortNameAr: "التلبيس",
    defaultMinutes: 14,
    mandatory: true,
    mustPrecede: ["CUTTING", "AUTO_LINE", "PACKAGING"],
    descriptionAr: "تجهيز وتلبيس سطح WPC بفيلم التشطيب المحدد عبر مكبس PUR.",
  },
  {
    stationCode: "CUTTING",
    standardOrder: 2,
    nameAr: "القص",
    shortNameAr: "القص",
    defaultMinutes: 12,
    mandatory: true,
    mustPrecede: ["AUTO_LINE", "FRAMES", "PACKAGING"],
    descriptionAr: "قص الدرفة والزوائد بدقة الأبعاد المعتمدة (مم).",
  },
  {
    stationCode: "AUTO_LINE",
    standardOrder: 3,
    nameAr: "الخط الآلي",
    shortNameAr: "الخط الآلي",
    defaultMinutes: 18,
    mandatory: true,
    mustPrecede: ["PACKAGING"],
    descriptionAr: "حفر CNC لخطوط الموديل وفتحات الأقفال والمفصلات وقناة الزجاج.",
  },
  {
    stationCode: "FRAMES",
    standardOrder: 4,
    nameAr: "الحلوق والبراويز",
    shortNameAr: "الحلوق والبراويز",
    defaultMinutes: 15,
    mandatory: true,
    mustPrecede: ["PACKAGING"],
    descriptionAr: "تشكيل وتجهيز الحلق والبراويز وتركيب مجرى ربر العزل.",
  },
  {
    stationCode: "PACKAGING",
    standardOrder: 5,
    nameAr: "التغليف",
    shortNameAr: "التغليف",
    defaultMinutes: 10,
    mandatory: true,
    mustPrecede: [],
    descriptionAr: "حماية الزوايا والتغليف الحراري وإصدار جاهزية الانتقال لفحص الجودة.",
  },
];

export const STATION_META_BY_CODE = Object.fromEntries(
  CANONICAL_5_STATIONS.map((s) => [s.stationCode, s])
) as Record<CatalogStation5Code, (typeof CANONICAL_5_STATIONS)[number]>;

export const INDEPENDENT_QC_GATE_INFO = {
  code: "QUALITY_CHECK",
  nameAr: "فحص الجودة النهائي (بوابة مستقلة)",
  noteAr:
    "مرحلة تحقق مستقلة إلزامية بعد إتمام التغليف — ليست «محطة سادسة» ولا يمكن حذفها أو تجاوزها بإعادة ترتيب المحطات.",
} as const;

export const ALLOWED_FORMULA_VARIABLES: Array<{
  name: string;
  labelAr: string;
  unitAr: string;
  exampleValue: number;
}> = [
  { name: "door_count", labelAr: "عدد الأبواب", unitAr: "باب", exampleValue: 20 },
  { name: "width_mm", labelAr: "عرض الفتحة", unitAr: "مم", exampleValue: 900 },
  { name: "height_mm", labelAr: "ارتفاع الفتحة", unitAr: "مم", exampleValue: 2100 },
  { name: "wall_thickness_mm", labelAr: "سماكة الجدار", unitAr: "مم", exampleValue: 150 },
  { name: "waste_rate", labelAr: "نسبة الهالك العشرية", unitAr: "نسبة", exampleValue: 0.08 },
  { name: "leaf_area_sqm", labelAr: "مساحة الفتحة التقريبية", unitAr: "م²", exampleValue: 1.89 },
];

export const ALLOWED_FORMULA_FUNCTIONS: Array<{
  name: string;
  signature: string;
  descriptionAr: string;
}> = [
  { name: "ceil", signature: "ceil(x)", descriptionAr: "التقريب للأعلى لأقرب عدد صحيح" },
  { name: "floor", signature: "floor(x)", descriptionAr: "التقريب للأسفل لأقرب عدد صحيح" },
  { name: "round", signature: "round(x, d?)", descriptionAr: "تقريب إلى أقرب عدد صحيح أو d منازل" },
  { name: "min", signature: "min(a, b)", descriptionAr: "القيمة الصغرى" },
  { name: "max", signature: "max(a, b)", descriptionAr: "القيمة الكبرى" },
];

export const MATERIAL_CATEGORY_LABELS_AR: Record<CatalogMaterialCategory, string> = {
  RAW_MATERIALS: "خامات WPC وزجاج",
  DECORATIVE_FILMS: "أفلام التشطيب والألوان",
  LOCKS: "الأقفال والمقابض",
  HINGES: "المفصلات والإكسسوارات",
  ARCHITRAVES: "البراويز",
  RUBBER: "الربر والعوازل",
  FRAMES: "مكونات الحلوق",
  PACKAGING: "مواد التغليف",
  ADHESIVES: "المواد اللاصقة (PUR)",
};

export const BOM_CONDITION_FIELDS_META: Array<{
  field: CatalogBomConditionField;
  labelAr: string;
  valueType: "string" | "number";
}> = [
  { field: "modelCode", labelAr: "رمز الموديل", valueType: "string" },
  { field: "finishCode", labelAr: "رمز اللون", valueType: "string" },
  { field: "lockCode", labelAr: "رمز القفل", valueType: "string" },
  { field: "frameCode", labelAr: "رمز الحلق", valueType: "string" },
  { field: "architraveCode", labelAr: "رمز البرواز", valueType: "string" },
  { field: "wallThicknessMm", labelAr: "سماكة الجدار (مم)", valueType: "number" },
  { field: "widthMm", labelAr: "عرض الفتحة (مم)", valueType: "number" },
  { field: "heightMm", labelAr: "ارتفاع الفتحة (مم)", valueType: "number" },
];

export const BOM_CONDITION_OPERATORS_META: Array<{
  operator: CatalogBomConditionOperator;
  labelAr: string;
}> = [
  { operator: "eq", labelAr: "يساوي (=)" },
  { operator: "neq", labelAr: "لا يساوي (≠)" },
  { operator: "in", labelAr: "ضمن القائمة" },
  { operator: "gte", labelAr: "أكبر أو يساوي (≥)" },
  { operator: "lte", labelAr: "أصغر أو يساوي (≤)" },
  { operator: "gt", labelAr: "أكبر من (>)" },
  { operator: "lt", labelAr: "أصغر من (<)" },
];

export const CATALOG_STUDIO_TABS: Array<{
  key: CatalogStudioTabKey;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
}> = [
  {
    key: "models",
    labelAr: "الموديلات",
    shortLabelAr: "الموديلات",
    descriptionAr: "موديلات أبواب WPC، الرسومات، التسعير الأساسي، مسارات التصنيع، ومصفوفة التوافق.",
  },
  {
    key: "finishes",
    labelAr: "الألوان",
    shortLabelAr: "الألوان",
    descriptionAr: "أفلام التشطيب والملامس وربطها بمواد المخزون وحد الإتاحة وفروق الأسعار.",
  },
  {
    key: "locks",
    labelAr: "الأقفال",
    shortLabelAr: "الأقفال",
    descriptionAr: "خيارات الأقفال والمقابض وفروق أسعارها وربطها بقواعد BOM والموديلات.",
  },
  {
    key: "frames_trims",
    labelAr: "الحلوق والبراويز",
    shortLabelAr: "الحلوق والبراويز",
    descriptionAr: "مكونات الحلوق والبراويز ونطاقات سماكة الجدار ومعادلات الاحتياج.",
  },
  {
    key: "materials",
    labelAr: "المواد",
    shortLabelAr: "المواد",
    descriptionAr: "البيانات المرجعية للأصناف ووحدات القياس والهالك والتبعيات (منفصلة عن رصيد المخزون 14).",
  },
];

export interface CatalogStudioRoleMeta {
  key: CatalogStudioRoleKey;
  titleAr: string;
  actorId: string;
  actorName: string;
  canViewInternalStudio: boolean;
  canViewBomAndRouting: boolean;
  canViewAuditAndVersions: boolean;
  canEditDraft: boolean;
  canEditPricing: boolean;
  canPublishVersion: boolean;
  canArchiveOrReactivate: boolean;
  canImportExport: boolean;
  scopeSummaryAr: string;
}

export const CATALOG_STUDIO_ROLES: Record<CatalogStudioRoleKey, CatalogStudioRoleMeta> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorId: "USR-FM-001",
    actorName: "م. عبدالكريم السديري",
    canViewInternalStudio: true,
    canViewBomAndRouting: true,
    canViewAuditAndVersions: true,
    canEditDraft: true,
    canEditPricing: true,
    canPublishVersion: true,
    canArchiveOrReactivate: true,
    canImportExport: true,
    scopeSummaryAr:
      "صلاحية كاملة لتحرير المسودات، إدارة الأسعار، قواعد BOM، مسارات التصنيع، مصفوفة التوافق، الأرشفة، ونشر الإصدارات.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorId: "USR-PM-002",
    actorName: "م. راشد القحطاني",
    canViewInternalStudio: true,
    canViewBomAndRouting: true,
    canViewAuditAndVersions: true,
    canEditDraft: false,
    canEditPricing: false,
    canPublishVersion: false,
    canArchiveOrReactivate: false,
    canImportExport: true,
    scopeSummaryAr:
      "اطلاع تشغيلي على مسارات التصنيع وقواعد المواد BOM وخصائص الموديلات واختبار الاحتياج — دون تعديل الأسعار أو نشر الإصدارات.",
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorId: "USR-CO-003",
    actorName: "أ. ريم الشهري",
    canViewInternalStudio: true,
    canViewBomAndRouting: false,
    canViewAuditAndVersions: false,
    canEditDraft: false,
    canEditPricing: false,
    canPublishVersion: false,
    canArchiveOrReactivate: false,
    canImportExport: false,
    scopeSummaryAr:
      "اطلاع تجاري على المنتجات والخيارات والأسعار المنشورة والتوافقات المتاحة للطلبات الجديدة فقط.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorId: "USR-DIST-004",
    actorName: "معرض الأبواب الحديثة — جدة",
    canViewInternalStudio: false,
    canViewBomAndRouting: false,
    canViewAuditAndVersions: false,
    canEditDraft: false,
    canEditPricing: false,
    canPublishVersion: false,
    canArchiveOrReactivate: false,
    canImportExport: false,
    scopeSummaryAr:
      "دور خارجي: يُسمح بعرض المنتجات والخيارات المنشورة فقط، وتُحجب قواعد BOM الداخلية ومسارات التشغيل وسجل التدقيق الإداري من الخادم.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorId: "USR-CUST-005",
    actorName: "مؤسسة الريان للمقاولات",
    canViewInternalStudio: false,
    canViewBomAndRouting: false,
    canViewAuditAndVersions: false,
    canEditDraft: false,
    canEditPricing: false,
    canPublishVersion: false,
    canArchiveOrReactivate: false,
    canImportExport: false,
    scopeSummaryAr:
      "بوابة العميل الخارجية: لا تُعرض تعريفات BOM أو تكاليف المواد أو المسارات الداخلية؛ تتوفر فقط المنتجات المنشورة للعرض العام.",
  },
};

export const DEFAULT_SANDBOX_CONFIG: SandboxDoorConfig = {
  modelCode: "FLAT",
  finishCode: "light_oak",
  widthMm: 900,
  heightMm: 2100,
  wallThicknessMm: 150,
  openingDirection: "right_push",
  lockCode: "LOCK-STD",
  frameCode: "FRM-STD",
  architraveCode: "TRM-BOTH",
  doorCount: 1,
  usePublishedSource: false,
};

export const SCENARIO_20_DOORS_PRESET: SandboxDoorConfig = {
  modelCode: "FLAT",
  finishCode: "light_oak",
  widthMm: 900,
  heightMm: 2100,
  wallThicknessMm: 150,
  openingDirection: "right_push",
  lockCode: "LOCK-STD",
  frameCode: "FRM-STD",
  architraveCode: "TRM-BOTH",
  doorCount: 20,
  usePublishedSource: false,
};

export const OPENING_DIRECTION_LABELS: Record<
  SandboxDoorConfig["openingDirection"],
  { labelAr: string; shortAr: string }
> = {
  right_push: { labelAr: "يمين دفع (مفصلات يمين • للداخل)", shortAr: "يمين دفع" },
  left_push: { labelAr: "يسار دفع (مفصلات يسار • للداخل)", shortAr: "يسار دفع" },
  right_pull: { labelAr: "يمين سحب (مفصلات يمين • للخارج)", shortAr: "يمين سحب" },
  left_pull: { labelAr: "يسار سحب (مفصلات يسار • للخارج)", shortAr: "يسار سحب" },
};
