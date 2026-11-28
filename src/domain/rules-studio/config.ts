import type { CatalogStation5Code, SandboxDoorConfig } from "@/domain/catalog-studio/types";
import type { QualityChecklistType } from "@/domain/quality/types";
import type {
  BusinessRuleSeverity,
  BusinessRuleType,
  DemoWorkerProfile,
  RuleActionType,
  RuleConditionOperator,
  RuleFieldDataType,
  RuleFieldKey,
  RuleScopeKey,
  RulesStudioRoleKey,
  RulesStudioTabKey,
} from "./types";

/**
 * Centralized Configuration Registry for SINDEAN Screen 17 — Visual Business Rules
 * Engine, Rule Testing & Manufacturing Stations Configuration Studio (/rules).
 */

export const RULES_STUDIO_TABS: Array<{
  key: RulesStudioTabKey;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
}> = [
  {
    key: "rules",
    labelAr: "القواعد",
    shortLabelAr: "القواعد",
    descriptionAr:
      "سجل القواعد الخمس، البحث والفرز، المحرر البصري دون كود، كشف التعارضات، ومعاينة رسائل العميل.",
  },
  {
    key: "sandbox_tests",
    labelAr: "منطقة التجربة والاختبارات",
    shortLabelAr: "التجربة والاختبارات",
    descriptionAr:
      "تجربة تكوينات أبواب حية مع معاينة SVG وتفسير كل قاعدة، وتشغيل حالات الاختبار الإلزامية قبل النشر.",
  },
  {
    key: "stations",
    labelAr: "المحطات",
    shortLabelAr: "المحطات",
    descriptionAr:
      "ترتيب المحطات الخمس، المدد المرجعية، سياسة الركود (4 ساعات)، ربط الفرق والعمال، وأسباب رفض الجودة.",
  },
];

export const RULE_TYPE_META: Record<
  BusinessRuleType,
  {
    key: BusinessRuleType;
    labelAr: string;
    shortAr: string;
    codePrefix: string;
    badgeClass: string;
    darkBadgeClass: string;
    allowedActions: RuleActionType[];
  }
> = {
  NUMERIC_RANGE: {
    key: "NUMERIC_RANGE",
    labelAr: "مدى رقمي",
    shortAr: "مدى رقمي",
    codePrefix: "R-RNG",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900",
    darkBadgeClass: "border-indigo-500/40 bg-indigo-950/60 text-indigo-200",
    allowedActions: [
      "BLOCK_CONFIGURATION",
      "WARN_CONFIGURATION",
      "SHOW_INFO",
      "REQUIRE_REVIEW",
    ],
  },
  COMPATIBILITY: {
    key: "COMPATIBILITY",
    labelAr: "توافق",
    shortAr: "توافق",
    codePrefix: "R-CMP",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
    darkBadgeClass: "border-rose-500/40 bg-rose-950/60 text-rose-200",
    allowedActions: [
      "BLOCK_CONFIGURATION",
      "WARN_CONFIGURATION",
      "SHOW_INFO",
      "REQUIRE_REVIEW",
    ],
  },
  MATERIAL_BOM: {
    key: "MATERIAL_BOM",
    labelAr: "مواد (BOM)",
    shortAr: "مواد",
    codePrefix: "R-MAT",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
    darkBadgeClass: "border-amber-500/40 bg-amber-950/60 text-amber-200",
    allowedActions: ["ADD_BOM_MATERIAL", "REPLACE_BOM_MATERIAL"],
  },
  PRICING: {
    key: "PRICING",
    labelAr: "تسعير",
    shortAr: "تسعير",
    codePrefix: "R-PRC",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    darkBadgeClass: "border-emerald-500/40 bg-emerald-950/60 text-emerald-200",
    allowedActions: [
      "ADD_FIXED_PRICE_HALALA",
      "APPLY_PRICE_DELTA_HALALA",
      "APPLY_PRICE_PERCENT",
    ],
  },
  ROUTING: {
    key: "ROUTING",
    labelAr: "مسار تصنيع",
    shortAr: "مسار تصنيع",
    codePrefix: "R-RTE",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    darkBadgeClass: "border-sky-500/40 bg-sky-950/60 text-sky-200",
    allowedActions: [
      "SELECT_ROUTING_SEQUENCE",
      "REQUIRE_STATION",
      "APPLY_STATION_DURATION_BONUS",
    ],
  },
};

export const RULE_SEVERITY_META: Record<
  BusinessRuleSeverity,
  {
    key: BusinessRuleSeverity;
    labelAr: string;
    descriptionAr: string;
    rank: number;
    badgeClass: string;
    darkBadgeClass: string;
    symbol: string;
  }
> = {
  BLOCKER: {
    key: "BLOCKER",
    labelAr: "مانع",
    descriptionAr: "يمنع إكمال التكوين أو اعتماد الإجراء ولا يمكن تجاوزه بتحذير أو معلومة.",
    rank: 3,
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
    darkBadgeClass: "border-rose-500/50 bg-rose-950/70 text-rose-200",
    symbol: "⛔",
  },
  WARNING: {
    key: "WARNING",
    labelAr: "تحذير",
    descriptionAr: "ينبّه المستخدم إلى حالة تتطلب مراجعة دون منع الاستمرار متى سمحت السياسة.",
    rank: 2,
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    darkBadgeClass: "border-amber-500/50 bg-amber-950/70 text-amber-200",
    symbol: "⚠",
  },
  INFO: {
    key: "INFO",
    labelAr: "معلومة",
    descriptionAr: "توضيح إرشادي أو إجراء احتساب (مواد / تسعير / مسار) دون منع أو تحذير.",
    rank: 1,
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    darkBadgeClass: "border-sky-500/40 bg-sky-950/60 text-sky-200",
    symbol: "ℹ",
  },
};

export const RULE_SCOPE_LABELS_AR: Record<RuleScopeKey, string> = {
  ALL_MODELS: "جميع الموديلات",
  SPECIFIC_MODEL: "موديل محدد",
  FINISH_OPTIONS: "خيارات التشطيب والألوان",
  PRICING: "قواعد التسعير",
  BOM_MATERIALS: "قواعد المواد (BOM)",
  PRODUCTION_ROUTING: "مسارات ومحطات التصنيع",
};

export const RULE_ACTION_LABELS_AR: Record<RuleActionType, string> = {
  BLOCK_CONFIGURATION: "منع التكوين وإظهار رسالة مانع",
  WARN_CONFIGURATION: "إظهار تحذير يتطلب مراجعة",
  SHOW_INFO: "إظهار رسالة إرشادية (معلومة)",
  REQUIRE_REVIEW: "طلب مراجعة فنية قبل الاعتماد",
  ADD_BOM_MATERIAL: "إضافة احتياج مادة بمعادلة BOM آمنة",
  REPLACE_BOM_MATERIAL: "استبدال مادة وفق شرط الاختيار",
  ADD_FIXED_PRICE_HALALA: "إضافة مبلغ ثابت على سعر الباب",
  APPLY_PRICE_DELTA_HALALA: "تطبيق فرق سعر للخيار",
  APPLY_PRICE_PERCENT: "تطبيق نسبة تسعير معلنة",
  SELECT_ROUTING_SEQUENCE: "اختيار مسار تصنيع معتمد",
  REQUIRE_STATION: "اشتراط المرور بمحطة معينة",
  APPLY_STATION_DURATION_BONUS: "تطبيق زمن مرجعي إضافي لمحطة",
};

export interface RuleFieldDefinition {
  field: RuleFieldKey;
  labelAr: string;
  dataType: RuleFieldDataType;
  unitAr?: string;
  min?: number;
  max?: number;
  allowedOperators: RuleConditionOperator[];
}

export const RULE_FIELD_DEFINITIONS: RuleFieldDefinition[] = [
  {
    field: "modelCode",
    labelAr: "الموديل",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "finishCode",
    labelAr: "اللون / التشطيب",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "widthMm",
    labelAr: "عرض الفتحة",
    dataType: "number",
    unitAr: "مم",
    min: 0,
    max: 3000,
    allowedOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between"],
  },
  {
    field: "heightMm",
    labelAr: "ارتفاع الفتحة",
    dataType: "number",
    unitAr: "مم",
    min: 0,
    max: 4000,
    allowedOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between"],
  },
  {
    field: "wallThicknessMm",
    labelAr: "سماكة الجدار",
    dataType: "number",
    unitAr: "مم",
    min: 0,
    max: 600,
    allowedOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between"],
  },
  {
    field: "openingDirection",
    labelAr: "اتجاه الفتح",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "lockCode",
    labelAr: "القفل",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "frameCode",
    labelAr: "نوع الحلق",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "architraveCode",
    labelAr: "نوع البراويز",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "doorCount",
    labelAr: "عدد الأبواب",
    dataType: "number",
    unitAr: "باب",
    min: 1,
    max: 5000,
    allowedOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between"],
  },
  {
    field: "stationCode",
    labelAr: "المحطة",
    dataType: "enum",
    allowedOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    field: "referenceMinutes",
    labelAr: "المدة المرجعية",
    dataType: "number",
    unitAr: "دقيقة",
    min: 1,
    max: 480,
    allowedOperators: ["eq", "neq", "gt", "gte", "lt", "lte", "between"],
  },
];

export const RULE_FIELD_MAP: Record<RuleFieldKey, RuleFieldDefinition> =
  Object.fromEntries(RULE_FIELD_DEFINITIONS.map((f) => [f.field, f])) as Record<
    RuleFieldKey,
    RuleFieldDefinition
  >;

export const RULE_OPERATOR_META: Record<
  RuleConditionOperator,
  { operator: RuleConditionOperator; labelAr: string; symbol: string }
> = {
  eq: { operator: "eq", labelAr: "يساوي", symbol: "=" },
  neq: { operator: "neq", labelAr: "لا يساوي", symbol: "≠" },
  gt: { operator: "gt", labelAr: "أكبر من", symbol: ">" },
  gte: { operator: "gte", labelAr: "أكبر من أو يساوي", symbol: "≥" },
  lt: { operator: "lt", labelAr: "أصغر من", symbol: "<" },
  lte: { operator: "lte", labelAr: "أصغر من أو يساوي", symbol: "≤" },
  between: { operator: "between", labelAr: "ضمن مدى (شامل الحدين)", symbol: "∈[a..b]" },
  in: { operator: "in", labelAr: "ضمن مجموعة", symbol: "∈" },
  not_in: { operator: "not_in", labelAr: "خارج مجموعة", symbol: "∉" },
};

export const MESSAGE_DYNAMIC_TOKENS: Array<{
  token: string;
  labelAr: string;
  exampleAr: string;
}> = [
  { token: "{{modelName}}", labelAr: "اسم الموديل", exampleAr: "زجاج مصنفر" },
  { token: "{{modelCode}}", labelAr: "رمز الموديل", exampleAr: "GLASS-S" },
  { token: "{{finishName}}", labelAr: "اسم اللون", exampleAr: "جوز داكن" },
  { token: "{{widthMm}}", labelAr: "العرض (مم)", exampleAr: "900" },
  { token: "{{heightMm}}", labelAr: "الارتفاع (مم)", exampleAr: "2100" },
  { token: "{{wallThicknessMm}}", labelAr: "سماكة الجدار (مم)", exampleAr: "150" },
  { token: "{{lockName}}", labelAr: "نوع القفل", exampleAr: "قفل خاص" },
  { token: "{{openingDirectionLabel}}", labelAr: "اتجاه الفتح", exampleAr: "يمين دفع" },
  { token: "{{doorCount}}", labelAr: "عدد الأبواب", exampleAr: "20" },
];

export const PRICING_SLOT_OPTIONS: Array<{
  slot: string;
  labelAr: string;
}> = [
  { slot: "FINISH_DELTA", labelAr: "إضافة لون التشطيب" },
  { slot: "LOCK_DELTA", labelAr: "إضافة القفل والمقبض" },
  { slot: "FRAME_DELTA", labelAr: "إضافة الحلق والبراويز" },
  { slot: "OVERSIZE_WIDTH", labelAr: "إضافة مقاس عرض كبير" },
  { slot: "OVERSIZE_HEIGHT", labelAr: "إضافة مقاس ارتفاع كبير" },
  { slot: "CUSTOM_SURCHARGE", labelAr: "إضافة سعرية مخصصة" },
];

/**
 * Canonical 5 stations with Section 36 illustrative reference durations
 * (Cutting=12m, AutoLine=18m, Packaging=10m match Screens 10, 11 & 13!).
 */
export const CANONICAL_RULES_STATIONS: Array<{
  stationId: string;
  stationCode: CatalogStation5Code;
  stationNameAr: string;
  standardOrder: number;
  illustrativeMinutes: number;
  dependencies: CatalogStation5Code[];
  mustPrecede: CatalogStation5Code[];
  teamId: string;
  teamNameAr: string;
  descriptionAr: string;
}> = [
  {
    stationId: "ST-CLADDING",
    stationCode: "CLADDING",
    stationNameAr: "التلبيس",
    standardOrder: 1,
    illustrativeMinutes: 25,
    dependencies: [],
    mustPrecede: ["CUTTING", "AUTO_LINE", "PACKAGING"],
    teamId: "TEAM-CLAD",
    teamNameAr: "فريق التلبيس (الوردية أ)",
    descriptionAr: "تجهيز وتلبيس سطح WPC بفيلم التشطيب المحدد عبر مكبس PUR.",
  },
  {
    stationId: "ST-CUTTING",
    stationCode: "CUTTING",
    stationNameAr: "القص",
    standardOrder: 2,
    illustrativeMinutes: 12,
    dependencies: ["CLADDING"],
    mustPrecede: ["AUTO_LINE", "FRAMES", "PACKAGING"],
    teamId: "TEAM-CUT",
    teamNameAr: "فريق القص الدقيق",
    descriptionAr: "قص الدرفة والزوائد بدقة الأبعاد المعتمدة بالمليمتر.",
  },
  {
    stationId: "ST-AUTO_LINE",
    stationCode: "AUTO_LINE",
    stationNameAr: "الخط الآلي",
    standardOrder: 3,
    illustrativeMinutes: 18,
    dependencies: ["CLADDING", "CUTTING"],
    mustPrecede: ["PACKAGING"],
    teamId: "TEAM-CNC",
    teamNameAr: "مشغّلو خط CNC الآلي",
    descriptionAr: "حفر CNC لخطوط الموديل وفتحات الأقفال والمفصلات وقناة الزجاج.",
  },
  {
    stationId: "ST-FRAMES",
    stationCode: "FRAMES",
    stationNameAr: "الحلوق والبراويز",
    standardOrder: 4,
    illustrativeMinutes: 22,
    dependencies: ["CUTTING"],
    mustPrecede: ["PACKAGING"],
    teamId: "TEAM-FRM",
    teamNameAr: "وحدة الحلوق والبراويز",
    descriptionAr: "تشكيل وتجهيز الحلق والبراويز وتركيب مجرى ربر العزل والأقفال.",
  },
  {
    stationId: "ST-PACKAGING",
    stationCode: "PACKAGING",
    stationNameAr: "التغليف",
    standardOrder: 5,
    illustrativeMinutes: 10,
    dependencies: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES"],
    mustPrecede: [],
    teamId: "TEAM-PKG",
    teamNameAr: "فريق التغليف والحماية",
    descriptionAr: "حماية الزوايا والتغليف الحراري وإصدار جاهزية الانتقال لبوابة فحص الجودة.",
  },
];

export const STATION_CODE_TO_NAME_AR: Record<CatalogStation5Code, string> = {
  CLADDING: "التلبيس",
  CUTTING: "القص",
  AUTO_LINE: "الخط الآلي",
  FRAMES: "الحلوق والبراويز",
  PACKAGING: "التغليف",
};

export const STALE_LOCATION_LABELS_AR: Record<
  "in_station" | "interstation_queue" | "quality_queue" | "quality_hold",
  string
> = {
  in_station: "داخل محطة تصنيع",
  interstation_queue: "بين محطتين (طابور نقل)",
  quality_queue: "بانتظار فحص الجودة",
  quality_hold: "موقوف بحجز جودة / مراجعة",
};

export const QUALITY_CHECKLIST_CATEGORY_LABELS_AR: Record<QualityChecklistType, string> = {
  dimensions: "المقاس",
  color: "اللون",
  opening_direction: "اتجاه الفتح",
  finishing: "التشطيب",
  lock_hinges: "القفل والمفصلات",
  packaging: "التغليف",
};

export const DEMO_FACTORY_WORKERS: DemoWorkerProfile[] = [
  {
    workerId: "WRK-01",
    fullName: "م. فهد العنزي",
    roleTitleAr: "مشرف خط التلبيس",
    teamId: "TEAM-CLAD",
    teamNameAr: "فريق التلبيس (الوردية أ)",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-02",
    fullName: "فني خالد الحارثي",
    roleTitleAr: "فني مكبس PUR وتلبيس",
    teamId: "TEAM-CLAD",
    teamNameAr: "فريق التلبيس (الوردية أ)",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-03",
    fullName: "أ. سالم الدوسري",
    roleTitleAr: "مسؤول محطة القص الدقيق",
    teamId: "TEAM-CUT",
    teamNameAr: "فريق القص الدقيق",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-04",
    fullName: "أحمد الحربي",
    roleTitleAr: "فني قص وتشغيل منشار رقمي",
    teamId: "TEAM-CUT",
    teamNameAr: "فريق القص الدقيق",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-05",
    fullName: "فني ماجد القحطاني",
    roleTitleAr: "مشغّل خط CNC الآلي",
    teamId: "TEAM-CNC",
    teamNameAr: "مشغّلو خط CNC الآلي",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-06",
    fullName: "فني سلمان العتيبي",
    roleTitleAr: "فني CNC وتجهيز أقفال",
    teamId: "TEAM-CNC",
    teamNameAr: "مشغّلو خط CNC الآلي",
    shiftLabelAr: "الوردية المسائية (15:00 – 23:00)",
    active: true,
  },
  {
    workerId: "WRK-07",
    fullName: "فني سلطان الحربي",
    roleTitleAr: "مسؤول الحلوق والبراويز",
    teamId: "TEAM-FRM",
    teamNameAr: "وحدة الحلوق والبراويز",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-08",
    fullName: "فني عبدالله الزهراني",
    roleTitleAr: "فني تجميع براويز ومفصلات",
    teamId: "TEAM-FRM",
    teamNameAr: "وحدة الحلوق والبراويز",
    shiftLabelAr: "الوردية المسائية (15:00 – 23:00)",
    active: true,
  },
  {
    workerId: "WRK-09",
    fullName: "فني طارق الشمري",
    roleTitleAr: "مسؤول التغليف وحماية الحواف",
    teamId: "TEAM-PKG",
    teamNameAr: "فريق التغليف والحماية",
    shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
    active: true,
  },
  {
    workerId: "WRK-10",
    fullName: "فني يوسف البقمي",
    roleTitleAr: "فني تغليف وملصقات QR",
    teamId: "TEAM-PKG",
    teamNameAr: "فريق التغليف والحماية",
    shiftLabelAr: "الوردية المسائية (15:00 – 23:00)",
    active: true,
  },
];

export const RULES_SANDBOX_PRESETS: Array<{
  id: string;
  labelAr: string;
  descriptionAr: string;
  config: SandboxDoorConfig;
}> = [
  {
    id: "valid_flat_pricing",
    labelAr: "تسعير مرجعي 975 ر.س",
    descriptionAr: "FLAT (850) + بلوط فاتح (+80) + قفل خاص (+45) = 975 ر.س قبل الضريبة",
    config: {
      modelCode: "FLAT",
      finishCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirection: "right_push",
      lockCode: "LOCK-SPEC",
      frameCode: "FRM-STD",
      architraveCode: "TRM-BOTH",
      doorCount: 1,
      usePublishedSource: false,
    },
  },
  {
    id: "blocked_glass_walnut",
    labelAr: "مانع توافق GLASS-S + جوز داكن",
    descriptionAr: "يطلق القاعدة R-CMP-01 (مانع) + معلومة R-CMP-02",
    config: {
      modelCode: "GLASS-S",
      finishCode: "dark_walnut",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirection: "right_push",
      lockCode: "LOCK-STD",
      frameCode: "FRM-STD",
      architraveCode: "TRM-BOTH",
      doorCount: 1,
      usePublishedSource: false,
    },
  },
  {
    id: "valid_glass_white",
    labelAr: "GLASS-S + أبيض ثلجي (صالح)",
    descriptionAr: "لا ينطبق مانع الجوز الداكن وتجتاز بقية القواعد",
    config: {
      modelCode: "GLASS-S",
      finishCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirection: "left_pull",
      lockCode: "LOCK-STD",
      frameCode: "FRM-STD",
      architraveCode: "TRM-BOTH",
      doorCount: 1,
      usePublishedSource: false,
    },
  },
  {
    id: "blocked_width_1300",
    labelAr: "عرض غير صالح 1300 مم",
    descriptionAr: "يطلق مانع المدى الرقمي R-RNG-01 (أكبر من 1200 مم)",
    config: {
      modelCode: "FLAT",
      finishCode: "light_oak",
      widthMm: 1300,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirection: "right_push",
      lockCode: "LOCK-STD",
      frameCode: "FRM-STD",
      architraveCode: "TRM-BOTH",
      doorCount: 1,
      usePublishedSource: false,
    },
  },
  {
    id: "bom_20_doors",
    labelAr: "نموذج BOM لـ 20 باباً",
    descriptionAr: "20 قفلاً · 80 مفصلة · 108 براويز (+8%) · 126 م ربر (+5%)",
    config: {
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
    },
  },
  {
    id: "warning_width_1150",
    labelAr: "تحذير اقتراب العرض 1150 مم",
    descriptionAr: "يطلق تحذير R-RNG-04 دون منع التكوين",
    config: {
      modelCode: "LINE-H",
      finishCode: "natural_teak",
      widthMm: 1150,
      heightMm: 2100,
      wallThicknessMm: 150,
      openingDirection: "right_push",
      lockCode: "LOCK-STD",
      frameCode: "FRM-STD",
      architraveCode: "TRM-BOTH",
      doorCount: 1,
      usePublishedSource: false,
    },
  },
];

export interface RulesStudioRoleMeta {
  key: RulesStudioRoleKey;
  titleAr: string;
  actorId: string;
  actorName: string;
  canAccessStudio: boolean;
  canViewAllRules: boolean;
  canViewBomAndPricingInternal: boolean;
  canViewStationsAndQuality: boolean;
  canRunSandboxAndTests: boolean;
  canEditDraftRules: boolean;
  canEditStationsAndQuality: boolean;
  canEditTestCases: boolean;
  canPublishVersion: boolean;
  canImportExport: boolean;
  canViewAuditAndVersions: boolean;
  scopeSummaryAr: string;
}

export const RULES_STUDIO_ROLES: Record<RulesStudioRoleKey, RulesStudioRoleMeta> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorId: "USR-FM-001",
    actorName: "م. عبدالكريم السديري",
    canAccessStudio: true,
    canViewAllRules: true,
    canViewBomAndPricingInternal: true,
    canViewStationsAndQuality: true,
    canRunSandboxAndTests: true,
    canEditDraftRules: true,
    canEditStationsAndQuality: true,
    canEditTestCases: true,
    canPublishVersion: true,
    canImportExport: true,
    canViewAuditAndVersions: true,
    scopeSummaryAr:
      "المستخدم الأساسي — صلاحية كاملة لإنشاء وتحرير القواعد، إدارة المحطات وأسباب الجودة، حفظ وتشغيل الاختبارات، مقارنة الإصدارات، ونشر الإصدارات المعتمدة.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorId: "USR-PM-002",
    actorName: "م. راشد القحطاني",
    canAccessStudio: true,
    canViewAllRules: true,
    canViewBomAndPricingInternal: true,
    canViewStationsAndQuality: true,
    canRunSandboxAndTests: true,
    canEditDraftRules: false,
    canEditStationsAndQuality: false,
    canEditTestCases: false,
    canPublishVersion: false,
    canImportExport: true,
    canViewAuditAndVersions: true,
    scopeSummaryAr:
      "اطلاع تشغيلي على قواعد الإنتاج ومسارات المحطات والمدد المرجعية وسياسات الركود وأسباب الجودة مع إمكانية إجراء التجارب والاختبارات غير المؤثرة — دون نشر القواعد العامة.",
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorId: "USR-CO-003",
    actorName: "أ. ريم الشهري",
    canAccessStudio: true,
    canViewAllRules: false,
    canViewBomAndPricingInternal: false,
    canViewStationsAndQuality: false,
    canRunSandboxAndTests: true,
    canEditDraftRules: false,
    canEditStationsAndQuality: false,
    canEditTestCases: false,
    canPublishVersion: false,
    canImportExport: false,
    canViewAuditAndVersions: false,
    scopeSummaryAr:
      "اطلاع مخصص على قواعد التكوين والتوافق والمدى الرقمي لتفسير قبول أو رفض مواصفات العملاء في معالج التكوين — دون قواعد BOM الداخلية أو التعديل.",
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل محطة",
    actorId: "USR-SW-004",
    actorName: "أحمد الحربي",
    canAccessStudio: false,
    canViewAllRules: false,
    canViewBomAndPricingInternal: false,
    canViewStationsAndQuality: false,
    canRunSandboxAndTests: false,
    canEditDraftRules: false,
    canEditStationsAndQuality: false,
    canEditTestCases: false,
    canPublishVersion: false,
    canImportExport: false,
    canViewAuditAndVersions: false,
    scopeSummaryAr:
      "محرر القواعد والسياسات مخصص لإدارة المصنع؛ ينفذ العامل مهام المحطة عبر شاشة المحطة (11-station).",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorId: "USR-DIST-005",
    actorName: "معرض الأبواب الحديثة — جدة",
    canAccessStudio: false,
    canViewAllRules: false,
    canViewBomAndPricingInternal: false,
    canViewStationsAndQuality: false,
    canRunSandboxAndTests: false,
    canEditDraftRules: false,
    canEditStationsAndQuality: false,
    canEditTestCases: false,
    canPublishVersion: false,
    canImportExport: false,
    canViewAuditAndVersions: false,
    scopeSummaryAr:
      "القواعد الصناعية ومعادلات BOM وسياسات المحطات محجوبة من الخادم عن الموزعين؛ تصل رسائل التحقق المنشورة فقط داخل شاشة تكوين الأبواب.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorId: "USR-CUST-006",
    actorName: "مؤسسة الريان للمقاولات",
    canAccessStudio: false,
    canViewAllRules: false,
    canViewBomAndPricingInternal: false,
    canViewStationsAndQuality: false,
    canRunSandboxAndTests: false,
    canEditDraftRules: false,
    canEditStationsAndQuality: false,
    canEditTestCases: false,
    canPublishVersion: false,
    canImportExport: false,
    canViewAuditAndVersions: false,
    scopeSummaryAr:
      "قواعد BOM الداخلية وسياسات التصنيع محجوبة عن العملاء؛ تصل رسائل التحقق المعتمدة فقط عبر بوابة التكوين والطلبات.",
  },
};
