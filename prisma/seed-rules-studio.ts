import { Prisma, type PrismaClient } from "@prisma/client";
import { CANONICAL_RULES_STATIONS, DEMO_FACTORY_WORKERS } from "../src/domain/rules-studio/config";
import { computeRulesStudioDiff, runRuleTestCases } from "../src/domain/rules-studio/engine";
import type {
  BusinessRule,
  FrozenApprovedOrderRef,
  FrozenHistoricalOperationRef,
  QualityDefectReasonConfig,
  RulesStudioCatalogRef,
  RulesStudioSnapshotPayload,
  RuleTestCase,
  StaleThresholdPolicy,
  StationConfiguration,
} from "../src/domain/rules-studio/types";
import { buildSeededCatalogStudioData } from "./seed-catalog-studio";

/**
 * Concurrency-safe seed for SINDEAN Screen 17 — Visual Business Rules Engine,
 * Rule Testing & Station Configuration Studio (/rules).
 *
 * Seeds:
 * - RULES-V1 (SUPERSEDED) for historical version comparison
 * - RULES-V2 (PUBLISHED) with all 5 rule types, 5 canonical stations, 4h stale policy, and Quality defect reasons
 * - RULES-V3-DRAFT (Active Draft) with 1 clean non-breaking refinement ready for review/diff
 * - 19 comprehensive saved test cases covering all mandatory scenarios (boundaries, compatibility, 20-door BOM, 975 SAR pricing, 5-station routing)
 * - Frozen historical order snapshots (ORD-2026-0042 = 26,024.50 SAR) & historical station/QC operations
 */

export function buildFallbackCatalogRef(): RulesStudioCatalogRef {
  const { v2Snapshot } = buildSeededCatalogStudioData();
  const compatibilityByPair: Record<
    string,
    { compatible: boolean; blockReasonAr: string | null }
  > = {};
  for (const r of v2Snapshot.compatibilityRules) {
    compatibilityByPair[`${r.modelCode}::${r.finishCode}`] = {
      compatible: r.compatible,
      blockReasonAr: r.blockReasonAr,
    };
  }
  return {
    catalogVersion: v2Snapshot.versionCode,
    models: v2Snapshot.models,
    finishes: v2Snapshot.finishes,
    locks: v2Snapshot.locks,
    framesAndTrims: v2Snapshot.framesAndTrims,
    materials: v2Snapshot.materials,
    compatibilityByPair,
    vatRate: v2Snapshot.pricingPolicy.vatRate,
  };
}

export function buildSeededStations(
  versionLabel: "V1" | "V2"
): StationConfiguration[] {
  const ts =
    versionLabel === "V1"
      ? "2026-10-05T08:00:00.000Z"
      : "2026-11-18T09:15:00.000Z";
  const workersByStation: Record<string, { lead: string; assigned: string[] }> = {
    CLADDING: { lead: "WRK-01", assigned: ["WRK-01", "WRK-02"] },
    CUTTING: { lead: "WRK-03", assigned: ["WRK-03", "WRK-04"] },
    AUTO_LINE: { lead: "WRK-05", assigned: ["WRK-05", "WRK-06"] },
    FRAMES: { lead: "WRK-07", assigned: ["WRK-07", "WRK-08"] },
    PACKAGING: { lead: "WRK-09", assigned: ["WRK-09", "WRK-10"] },
  };

  return CANONICAL_RULES_STATIONS.map((c) => {
    const minutes =
      versionLabel === "V1" && c.stationCode === "CUTTING"
        ? 10
        : versionLabel === "V1" && c.stationCode === "CLADDING"
          ? 22
          : c.illustrativeMinutes;
    const staff = workersByStation[c.stationCode] ?? {
      lead: DEMO_FACTORY_WORKERS[0]!.workerId,
      assigned: [DEMO_FACTORY_WORKERS[0]!.workerId],
    };
    return {
      stationId: c.stationId,
      stationCode: c.stationCode,
      stationNameAr: c.stationNameAr,
      sequence: c.standardOrder,
      expectedDurationMinutes: minutes,
      expectedDurationMs: minutes * 60_000,
      staleThresholdOverrideHours: null,
      staleThresholdOverrideMs: null,
      responsibleTeamId: c.teamId,
      responsibleTeamAr: c.teamNameAr,
      leadWorkerId: staff.lead,
      assignedWorkerIds: staff.assigned,
      shiftLabelAr: "الوردية الصباحية (07:00 – 15:00)",
      dependencies: [...c.dependencies],
      mandatory: true,
      activeStatus: "ACTIVE",
      descriptionAr: c.descriptionAr,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    };
  });
}

export function buildSeededStalePolicy(versionLabel: "V1" | "V2"): StaleThresholdPolicy {
  return {
    globalThresholdHours: versionLabel === "V1" ? 6 : 4,
    shiftPolicyMode: "CONTINUOUS_24H",
    shiftPolicyNoteAr:
      "تُحتسب عتبة الركود كساعات متصلة منذ آخر حدث مسح QR فعلي للباب؛ متوافقة بالكامل مع مركز المتأخرات والركود (الشاشة 13). فتح البطاقة أو إضافة ملاحظة لا يُعد مسحاً جديداً.",
    appliesToLocations: [
      "in_station",
      "interstation_queue",
      "quality_queue",
      "quality_hold",
    ],
    locationOverridesHours: {
      in_station: null,
      interstation_queue: null,
      quality_queue: null,
      quality_hold: null,
    },
    overrunDefinitionAr:
      "التأخر التشغيلي (Overrun): تجاوز مدة التشغيل الفعلي النشط داخل المحطة للمدة المرجعية المعتمدة لها.",
    staleDefinitionAr:
      "الركود (Stale): مرور أكثر من العتبة المعتمدة (4 ساعات افتراضياً) دون تسجيل أي حدث مسح QR فعلي للباب.",
    lastModifiedBy: "م. عبدالكريم السديري",
    lastModifiedAt:
      versionLabel === "V1"
        ? "2026-10-05T08:00:00.000Z"
        : "2026-11-18T09:15:00.000Z",
  };
}

export function buildSeededDefectReasons(): QualityDefectReasonConfig[] {
  const ts = "2026-11-18T09:20:00.000Z";
  return [
    {
      reasonId: "QDR-01",
      reasonCode: "DIM_WIDTH_MISMATCH",
      nameAr: "اختلاف المقاس (العرض / الارتفاع)",
      descriptionAr:
        "تفاوت عرض أو ارتفاع الدرفة عن اللقطة الهندسية المعتمدة للمنتج.",
      checklistCategory: "dimensions",
      suggestedResponsibleStationCode: "CUTTING",
      suggestedReworkStartStationCode: "CUTTING",
      severityLevel: "HIGH",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 7,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      reasonId: "QDR-02",
      reasonCode: "CLR_WRONG_FILM",
      nameAr: "اختلاف لون فيلم التشطيب",
      descriptionAr:
        "استخدام رول تلبيس مخالف لعينة اللون المعتمدة أو ظهور تفاوت لوني واضح.",
      checklistCategory: "color",
      suggestedResponsibleStationCode: "CLADDING",
      suggestedReworkStartStationCode: "CLADDING",
      severityLevel: "CRITICAL",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 4,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      reasonId: "QDR-03",
      reasonCode: "DIR_HINGE_POSITION",
      nameAr: "موضع مفصلات أو اتجاه فتح غير مطابق",
      descriptionAr:
        "خطأ في تحديد موضع تفريغ المفصلات؛ العيب ناتج من الخط الآلي وتُعالج المطابقة بدءاً من الحلوق والبراويز عند الإمكان.",
      checklistCategory: "opening_direction",
      suggestedResponsibleStationCode: "AUTO_LINE",
      suggestedReworkStartStationCode: "FRAMES",
      severityLevel: "HIGH",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 3,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      reasonId: "QDR-04",
      reasonCode: "FIN_SURFACE_DAMAGE",
      nameAr: "تلف سطح أو خدش حافة أثناء تجميع الحلوق",
      descriptionAr:
        "مثال معماري مهم: المحطة المسؤولة عن العيب (الحلوق والبراويز) تختلف عن محطة بدء إعادة العمل (التلبيس لإعادة تجديد السطح).",
      checklistCategory: "finishing",
      suggestedResponsibleStationCode: "FRAMES",
      suggestedReworkStartStationCode: "CLADDING",
      severityLevel: "HIGH",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 5,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      reasonId: "QDR-05",
      reasonCode: "FIN_CLADDING_BUBBLES",
      nameAr: "فقاعات أو انفصال في طبقة التلبيس",
      descriptionAr: "ضعف التصاق فيلم PVC/WPC على السطح أو الحواف بعد الكبس.",
      checklistCategory: "finishing",
      suggestedResponsibleStationCode: "CLADDING",
      suggestedReworkStartStationCode: "CLADDING",
      severityLevel: "CRITICAL",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 6,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      reasonId: "QDR-06",
      reasonCode: "LCK_VISIBLE_FAULT",
      nameAr: "خلل في القفل والمفصلات",
      descriptionAr:
        "عدم تطابق نوع القفل أو خلل ظاهر في التثبيت والتجهيز؛ تُعالج في محطة الحلوق والتجهيز.",
      checklistCategory: "lock_hinges",
      suggestedResponsibleStationCode: "FRAMES",
      suggestedReworkStartStationCode: "FRAMES",
      severityLevel: "MEDIUM",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 4,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      reasonId: "QDR-07",
      reasonCode: "PKG_DAMAGE_DURING_PACK",
      nameAr: "تلف التغليف أو فقدان حماية الزوايا",
      descriptionAr: "تمزق الغلاف الحراري أو نقص واقيات الحواف أو خطأ ملصق QR.",
      checklistCategory: "packaging",
      suggestedResponsibleStationCode: "PACKAGING",
      suggestedReworkStartStationCode: "PACKAGING",
      severityLevel: "LOW",
      activeStatus: "ACTIVE",
      historicallyUsedCount: 8,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
  ];
}

export function buildSeededRules(versionLabel: "V1" | "V2"): BusinessRule[] {
  const ts =
    versionLabel === "V1"
      ? "2026-10-05T08:00:00.000Z"
      : "2026-11-18T09:00:00.000Z";
  const maxWidth = versionLabel === "V1" ? 1150 : 1200;
  const verStr = versionLabel === "V1" ? "RULES-V1" : "RULES-V2";

  return [
    // 1. Numeric Range Rules
    {
      ruleId: "rule-rng-01",
      ruleCode: "R-RNG-01",
      nameAr: "حدود عرض الفتحة",
      descriptionAr: `التحقق الإلزامي من وقوع عرض الفتحة ضمن المدى المعتمد من 600 إلى ${maxWidth} مم (شامل الحدين).`,
      ruleType: "NUMERIC_RANGE",
      severity: "BLOCKER",
      enabled: true,
      priority: 10,
      scope: "ALL_MODELS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["CUTTING"],
      conditionTree: {
        kind: "group",
        groupId: "grp-rng-01",
        logicalOperator: "OR",
        children: [
          {
            kind: "condition",
            conditionId: "c-rng-01-min",
            field: "widthMm",
            operator: "lt",
            value: 600,
            dataType: "number",
          },
          {
            kind: "condition",
            conditionId: "c-rng-01-max",
            field: "widthMm",
            operator: "gt",
            value: maxWidth,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "BLOCK_CONFIGURATION",
        affectedFields: ["widthMm"],
        parameters: {},
      },
      userMessageAr: `عرض الفتحة ({{widthMm}} مم) يجب أن يكون بين 600 و${maxWidth} مم.`,
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-rng-02",
      ruleCode: "R-RNG-02",
      nameAr: "حدود ارتفاع الفتحة",
      descriptionAr:
        "التحقق الإلزامي من وقوع ارتفاع الفتحة بين 1900 و2600 مم (شامل الحدين).",
      ruleType: "NUMERIC_RANGE",
      severity: "BLOCKER",
      enabled: true,
      priority: 12,
      scope: "ALL_MODELS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["CUTTING"],
      conditionTree: {
        kind: "group",
        groupId: "grp-rng-02",
        logicalOperator: "OR",
        children: [
          {
            kind: "condition",
            conditionId: "c-rng-02-min",
            field: "heightMm",
            operator: "lt",
            value: 1900,
            dataType: "number",
          },
          {
            kind: "condition",
            conditionId: "c-rng-02-max",
            field: "heightMm",
            operator: "gt",
            value: 2600,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "BLOCK_CONFIGURATION",
        affectedFields: ["heightMm"],
        parameters: {},
      },
      userMessageAr:
        "ارتفاع الفتحة ({{heightMm}} مم) يجب أن يكون بين 1900 و2600 مم.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-rng-03",
      ruleCode: "R-RNG-03",
      nameAr: "حدود سماكة الجدار",
      descriptionAr:
        "سماكة الجدار يجب أن تكون قيمة موجبة أكبر من صفر وبحد أعلى 250 مم.",
      ruleType: "NUMERIC_RANGE",
      severity: "BLOCKER",
      enabled: true,
      priority: 14,
      scope: "ALL_MODELS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["FRAMES"],
      conditionTree: {
        kind: "group",
        groupId: "grp-rng-03",
        logicalOperator: "OR",
        children: [
          {
            kind: "condition",
            conditionId: "c-rng-03-min",
            field: "wallThicknessMm",
            operator: "lte",
            value: 0,
            dataType: "number",
          },
          {
            kind: "condition",
            conditionId: "c-rng-03-max",
            field: "wallThicknessMm",
            operator: "gt",
            value: 250,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "BLOCK_CONFIGURATION",
        affectedFields: ["wallThicknessMm"],
        parameters: {},
      },
      userMessageAr:
        "سماكة الجدار ({{wallThicknessMm}} مم) يجب أن تكون أكبر من صفر ولا تتجاوز 250 مم.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-rng-04",
      ruleCode: "R-RNG-04",
      nameAr: "تحذير اقتراب العرض من الحد الأعلى",
      descriptionAr:
        "تنبيه إشرافي عندما يتجاوز عرض الباب 1100 مم وحتى 1200 مم دون منع التكوين.",
      ruleType: "NUMERIC_RANGE",
      severity: "WARNING",
      enabled: true,
      priority: 18,
      scope: "ALL_MODELS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["CUTTING", "FRAMES"],
      conditionTree: {
        kind: "group",
        groupId: "grp-rng-04",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-rng-04-gt",
            field: "widthMm",
            operator: "gt",
            value: 1100,
            dataType: "number",
          },
          {
            kind: "condition",
            conditionId: "c-rng-04-lte",
            field: "widthMm",
            operator: "lte",
            value: 1200,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "WARN_CONFIGURATION",
        affectedFields: ["widthMm"],
        parameters: {},
      },
      userMessageAr:
        "عرض الباب ({{widthMm}} مم) قريب من الحد الأعلى المعتمد لموديل {{modelName}}. يرجى مراجعة المواصفات.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },

    // 2. Compatibility Rules
    {
      ruleId: "rule-cmp-01",
      ruleCode: "R-CMP-01",
      nameAr: "عدم توافق الزجاج المصنفر مع جوز داكن",
      descriptionAr:
        "مانع فني معتمد يمنع الجمع بين موديل الزجاج المصنفر (GLASS-S) ولون جوز داكن، متوافق مع مصفوفة الشاشة 16.",
      ruleType: "COMPATIBILITY",
      severity: "BLOCKER",
      enabled: true,
      priority: 20,
      scope: "FINISH_OPTIONS",
      relatedModelCodes: ["GLASS-S"],
      relatedStationCodes: ["CLADDING", "AUTO_LINE"],
      conditionTree: {
        kind: "group",
        groupId: "grp-cmp-01",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-cmp-01-model",
            field: "modelCode",
            operator: "eq",
            value: "GLASS-S",
            dataType: "enum",
          },
          {
            kind: "condition",
            conditionId: "c-cmp-01-color",
            field: "finishCode",
            operator: "eq",
            value: "dark_walnut",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "BLOCK_CONFIGURATION",
        affectedFields: ["modelCode", "finishCode"],
        parameters: {},
      },
      userMessageAr:
        "لون {{finishName}} غير متوافق مع موديل {{modelName}}. يرجى اختيار لون آخر.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-cmp-02",
      ruleCode: "R-CMP-02",
      nameAr: "إرشاد مطابقة اتجاه الفتح للزجاج المصنفر",
      descriptionAr:
        "رسالة معلوماتية للمنسق والفني للتحقق من اتجاه شريحة الزجاج مع اتجاه الفتح.",
      ruleType: "COMPATIBILITY",
      severity: "INFO",
      enabled: true,
      priority: 25,
      scope: "SPECIFIC_MODEL",
      relatedModelCodes: ["GLASS-S"],
      relatedStationCodes: ["AUTO_LINE"],
      conditionTree: {
        kind: "group",
        groupId: "grp-cmp-02",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-cmp-02-model",
            field: "modelCode",
            operator: "eq",
            value: "GLASS-S",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "SHOW_INFO",
        affectedFields: ["openingDirection"],
        parameters: {},
      },
      userMessageAr:
        "موديل {{modelName}} يتطلب فحصاً إضافياً لمطابقة اتجاه الفتح ({{openingDirectionLabel}}).",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },

    // 3. Material / BOM Rules (Exact 20-door benchmark: 20 locks, 80 hinges, 108 architraves [+8%], 126m rubber [+5%])
    {
      ruleId: "rule-mat-01",
      ruleCode: "R-MAT-01",
      nameAr: "احتياج الأقفال (قفل واحد لكل باب)",
      descriptionAr: "يحتسب قفلاً واحداً لكل باب دون هالك إضافي (20 باباً = 20 قفلاً).",
      ruleType: "MATERIAL_BOM",
      severity: "INFO",
      enabled: true,
      priority: 40,
      scope: "BOM_MATERIALS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["FRAMES"],
      conditionTree: {
        kind: "group",
        groupId: "grp-mat-01",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-mat-01-qty",
            field: "doorCount",
            operator: "gte",
            value: 1,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_BOM_MATERIAL",
        affectedFields: ["doorCount", "lockCode"],
        parameters: {
          materialId: "MAT-LOCK-001",
          formula: "1 * door_count",
          wasteRate: 0,
          formulaIncludesWaste: false,
          exclusivityGroup: "LOCK_PRIMARY",
          roundingPolicy: "CEIL_INTEGER",
        },
      },
      userMessageAr: "احتساب قفل واحد لكل باب ضمن قائمة المواد (BOM).",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-mat-02",
      ruleCode: "R-MAT-02",
      nameAr: "احتياج المفصلات (4 مفصلات لكل باب)",
      descriptionAr: "يحتسب 4 مفصلات ستانلس لكل باب (20 باباً = 80 مفصلة).",
      ruleType: "MATERIAL_BOM",
      severity: "INFO",
      enabled: true,
      priority: 42,
      scope: "BOM_MATERIALS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["FRAMES"],
      conditionTree: {
        kind: "group",
        groupId: "grp-mat-02",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-mat-02-qty",
            field: "doorCount",
            operator: "gte",
            value: 1,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_BOM_MATERIAL",
        affectedFields: ["doorCount"],
        parameters: {
          materialId: "MAT-HINGE-001",
          formula: "4 * door_count",
          wasteRate: 0,
          formulaIncludesWaste: false,
          exclusivityGroup: null,
          roundingPolicy: "CEIL_INTEGER",
        },
      },
      userMessageAr: "احتساب 4 مفصلات ستانلس 304 لكل باب.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-mat-03",
      ruleCode: "R-MAT-03",
      nameAr: "احتياج البراويز (5 قطع لكل باب + هالك 8%)",
      descriptionAr:
        "5 قطع براويز لكل باب مع نسبة هالك 8% تُطبق مرة واحدة فقط (20 باباً = 108 قطع بعد الهالك).",
      ruleType: "MATERIAL_BOM",
      severity: "INFO",
      enabled: true,
      priority: 44,
      scope: "BOM_MATERIALS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["FRAMES"],
      conditionTree: {
        kind: "group",
        groupId: "grp-mat-03",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-mat-03-arch",
            field: "architraveCode",
            operator: "neq",
            value: "TRM-NONE",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_BOM_MATERIAL",
        affectedFields: ["architraveCode", "doorCount"],
        parameters: {
          materialId: "MAT-ARCH-001",
          formula: "5 * door_count",
          wasteRate: 0.08,
          formulaIncludesWaste: false,
          exclusivityGroup: null,
          roundingPolicy: "CEIL_INTEGER",
        },
      },
      userMessageAr: "احتساب 5 قطع براويز لكل باب مضافاً إليها 8% هالك قص.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-mat-04",
      ruleCode: "R-MAT-04",
      nameAr: "احتياج ربر العزل (6 أمتار لكل باب + هالك 5%)",
      descriptionAr:
        "6 أمتار ربر عزل لكل باب مع نسبة هالك 5% تُطبق مرة واحدة فقط (20 باباً = 126 متراً).",
      ruleType: "MATERIAL_BOM",
      severity: "INFO",
      enabled: true,
      priority: 46,
      scope: "BOM_MATERIALS",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: ["FRAMES"],
      conditionTree: {
        kind: "group",
        groupId: "grp-mat-04",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-mat-04-qty",
            field: "doorCount",
            operator: "gte",
            value: 1,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_BOM_MATERIAL",
        affectedFields: ["doorCount"],
        parameters: {
          materialId: "MAT-RUBBER-001",
          formula: "6 * door_count",
          wasteRate: 0.05,
          formulaIncludesWaste: false,
          exclusivityGroup: null,
          roundingPolicy: "ROUND_UNIT_PRECISION",
        },
      },
      userMessageAr: "احتساب 6 أمتار ربر عزل لكل باب مضافاً إليها 5% هالك.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },

    // 4. Pricing Rules (FLAT 850 + light_oak +80 + LOCK-SPEC +45 = 975 SAR pre-tax!)
    {
      ruleId: "rule-prc-01",
      ruleCode: "R-PRC-01",
      nameAr: "إضافة تسعير لون بلوط فاتح (+80 ر.س)",
      descriptionAr:
        "تضيف 80 ر.س على السعر الأساسي عند اختيار لون بلوط فاتح (تُطبق مرة واحدة دون ازدواجية مع الكتالوج).",
      ruleType: "PRICING",
      severity: "INFO",
      enabled: true,
      priority: 60,
      scope: "PRICING",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: [],
      conditionTree: {
        kind: "group",
        groupId: "grp-prc-01",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-prc-01-color",
            field: "finishCode",
            operator: "eq",
            value: "light_oak",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_FIXED_PRICE_HALALA",
        affectedFields: ["finishCode"],
        parameters: {
          amountHalala: 8000,
          pricingSlot: "FINISH_DELTA",
          pricingLabelAr: "إضافة لون بلوط فاتح",
        },
      },
      userMessageAr: "تمت إضافة 80.00 ر.س لخيار تشطيب {{finishName}}.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-prc-02",
      ruleCode: "R-PRC-02",
      nameAr: "إضافة تسعير القفل الخاص (+45 ر.س)",
      descriptionAr:
        "تضيف 45 ر.س على السعر الأساسي عند اختيار القفل الخاص (LOCK-SPEC).",
      ruleType: "PRICING",
      severity: "INFO",
      enabled: true,
      priority: 62,
      scope: "PRICING",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: [],
      conditionTree: {
        kind: "group",
        groupId: "grp-prc-02",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-prc-02-lock",
            field: "lockCode",
            operator: "eq",
            value: "LOCK-SPEC",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_FIXED_PRICE_HALALA",
        affectedFields: ["lockCode"],
        parameters: {
          amountHalala: 4500,
          pricingSlot: "LOCK_DELTA",
          pricingLabelAr: "إضافة قفل خاص (خدمة شاقة)",
        },
      },
      userMessageAr: "تمت إضافة 45.00 ر.س لخيار {{lockName}}.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-prc-03",
      ruleCode: "R-PRC-03",
      nameAr: "إضافة عرض خاص أكبر من 1000 مم (معطّلة تجريبياً)",
      descriptionAr:
        "قاعدة تسعير إضافية للعرض فوق 1000 مم — معطلة حالياً لإظهار الفرق الواضح بين حالة التفعيل وحالة النشر.",
      ruleType: "PRICING",
      severity: "INFO",
      enabled: false,
      priority: 65,
      scope: "PRICING",
      relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
      relatedStationCodes: [],
      conditionTree: {
        kind: "group",
        groupId: "grp-prc-03",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-prc-03-w",
            field: "widthMm",
            operator: "gt",
            value: 1000,
            dataType: "number",
          },
        ],
      },
      actionDefinition: {
        actionType: "ADD_FIXED_PRICE_HALALA",
        affectedFields: ["widthMm"],
        parameters: {
          amountHalala: 12000,
          pricingSlot: "OVERSIZE_WIDTH",
          pricingLabelAr: "إضافة عرض أكبر من 1000 مم",
        },
      },
      userMessageAr: "إضافة 120.00 ر.س للمقاسات العريضة فوق 1000 مم.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },

    // 5. Routing Rules (5 canonical stations + locked independent Quality Check)
    {
      ruleId: "rule-rte-01",
      ruleCode: "R-RTE-01",
      nameAr: "المسار القياسي لموديلات FLAT و LINE-H",
      descriptionAr:
        "مسار المحطات الخمس المرجعي: التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف ثم فحص الجودة.",
      ruleType: "ROUTING",
      severity: "INFO",
      enabled: true,
      priority: 80,
      scope: "PRODUCTION_ROUTING",
      relatedModelCodes: ["FLAT", "LINE-H"],
      relatedStationCodes: [
        "CLADDING",
        "CUTTING",
        "AUTO_LINE",
        "FRAMES",
        "PACKAGING",
      ],
      conditionTree: {
        kind: "group",
        groupId: "grp-rte-01",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-rte-01-models",
            field: "modelCode",
            operator: "in",
            value: ["FLAT", "LINE-H"],
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "SELECT_ROUTING_SEQUENCE",
        affectedFields: ["modelCode"],
        parameters: {
          routingSequence: [
            "CLADDING",
            "CUTTING",
            "AUTO_LINE",
            "FRAMES",
            "PACKAGING",
          ],
        },
      },
      userMessageAr:
        "مسار التصنيع القياسي المعتمد (5 محطات) متبوعاً بفحص الجودة النهائي.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-rte-02",
      ruleCode: "R-RTE-02",
      nameAr: "مسار تصنيع موديل الزجاج المصنفر (GLASS-S)",
      descriptionAr:
        "يعتمد المسار الخماسي القياسي لموديل GLASS-S مع إضافة +4 دقائق زمن مرجعي في الخط الآلي لتفريغ قناة الزجاج.",
      ruleType: "ROUTING",
      severity: "INFO",
      enabled: true,
      priority: 82,
      scope: "PRODUCTION_ROUTING",
      relatedModelCodes: ["GLASS-S"],
      relatedStationCodes: [
        "CLADDING",
        "CUTTING",
        "AUTO_LINE",
        "FRAMES",
        "PACKAGING",
      ],
      conditionTree: {
        kind: "group",
        groupId: "grp-rte-02",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-rte-02-model",
            field: "modelCode",
            operator: "eq",
            value: "GLASS-S",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "SELECT_ROUTING_SEQUENCE",
        affectedFields: ["modelCode"],
        parameters: {
          routingSequence: [
            "CLADDING",
            "CUTTING",
            "AUTO_LINE",
            "FRAMES",
            "PACKAGING",
          ],
        },
      },
      userMessageAr:
        "مسار التصنيع المعتمد لموديل {{modelName}} (5 محطات) مع فحص جودة إلزامي للزجاج.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
    {
      ruleId: "rule-rte-03",
      ruleCode: "R-RTE-03",
      nameAr: "زمن إضافي لتفريغ قناة الزجاج (+4 دقائق بالخط الآلي)",
      descriptionAr:
        "يطبق زمناً مرجعياً إضافياً قدره 4 دقائق على محطة الخط الآلي عند تصنيع موديل GLASS-S.",
      ruleType: "ROUTING",
      severity: "INFO",
      enabled: true,
      priority: 84,
      scope: "PRODUCTION_ROUTING",
      relatedModelCodes: ["GLASS-S"],
      relatedStationCodes: ["AUTO_LINE"],
      conditionTree: {
        kind: "group",
        groupId: "grp-rte-03",
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: "c-rte-03-model",
            field: "modelCode",
            operator: "eq",
            value: "GLASS-S",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "APPLY_STATION_DURATION_BONUS",
        affectedFields: ["modelCode"],
        parameters: {
          targetStationCode: "AUTO_LINE",
          durationBonusMinutes: 4,
        },
      },
      userMessageAr:
        "يضاف +4 دقائق للزمن المرجعي في الخط الآلي لتجهيز شريحة الزجاج.",
      version: verStr,
      historicallyPublished: true,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: ts,
    },
  ];
}

const BASE_TEST_CFG = {
  modelCode: "FLAT",
  finishCode: "snow_white",
  widthMm: 900,
  heightMm: 2100,
  wallThicknessMm: 150,
  openingDirection: "right_push" as const,
  lockCode: "LOCK-STD",
  frameCode: "FRM-STD",
  architraveCode: "TRM-BOTH",
  doorCount: 1,
  usePublishedSource: false,
};

export function buildSeededTestCases(): RuleTestCase[] {
  const ts = "2026-11-18T10:00:00.000Z";
  return [
    // Compatibility mandatory tests (Section 26)
    {
      testId: "TEST-CMP-001",
      nameAr: "رفض GLASS-S مع جوز داكن",
      descriptionAr: "التحقق من إطلاق مانع التوافق R-CMP-01 عند الجمع بين GLASS-S ولون جوز داكن.",
      category: "COMPATIBILITY",
      inputConfiguration: {
        ...BASE_TEST_CFG,
        modelCode: "GLASS-S",
        finishCode: "dark_walnut",
      },
      expectedTriggeredRuleCodes: ["R-CMP-01"],
      expectedNotTriggeredRuleCodes: ["R-RNG-01"],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-CMP-002",
      nameAr: "قبول GLASS-S مع أبيض ثلجي",
      descriptionAr: "التحقق من عدم انطباق مانع الجوز الداكن مع اجتياز بقية القواعد.",
      category: "COMPATIBILITY",
      inputConfiguration: {
        ...BASE_TEST_CFG,
        modelCode: "GLASS-S",
        finishCode: "snow_white",
      },
      expectedTriggeredRuleCodes: ["R-CMP-02"],
      expectedNotTriggeredRuleCodes: ["R-CMP-01"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-CMP-003",
      nameAr: "قبول FLAT مع بلوط فاتح",
      descriptionAr: "تكوين متوافق وقياسي لموديل FLAT مع لون بلوط فاتح.",
      category: "COMPATIBILITY",
      inputConfiguration: {
        ...BASE_TEST_CFG,
        modelCode: "FLAT",
        finishCode: "light_oak",
      },
      expectedTriggeredRuleCodes: ["R-PRC-01"],
      expectedNotTriggeredRuleCodes: ["R-CMP-01", "R-RNG-01"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },

    // Width boundary tests (Section 25 — off-by-one guards)
    {
      testId: "TEST-RNG-W-600",
      nameAr: "حد أدنى مقبول للعرض (600 مم)",
      descriptionAr: "التحقق من شمول الحد الأدنى 600 مم ضمن القيم المقبولة.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, widthMm: 600 },
      expectedTriggeredRuleCodes: [],
      expectedNotTriggeredRuleCodes: ["R-RNG-01"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-W-1200",
      nameAr: "حد أعلى مقبول للعرض (1200 مم)",
      descriptionAr: "1200 مم مقبول دون مانع (مع تحذير اقتراب R-RNG-04 فقط).",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, widthMm: 1200 },
      expectedTriggeredRuleCodes: ["R-RNG-04"],
      expectedNotTriggeredRuleCodes: ["R-RNG-01"],
      expectedOverallResult: "WARNING",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-W-599",
      nameAr: "رفض عرض أقل من الحد (599 مم)",
      descriptionAr: "يجب رفض 599 مم فوراً عبر مانع R-RNG-01 (منع خطأ Off-by-one).",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, widthMm: 599 },
      expectedTriggeredRuleCodes: ["R-RNG-01"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-W-1201",
      nameAr: "رفض عرض أعلى من الحد (1201 مم)",
      descriptionAr: "يجب رفض 1201 مم فوراً عبر مانع R-RNG-01.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, widthMm: 1201 },
      expectedTriggeredRuleCodes: ["R-RNG-01"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-W-1300",
      nameAr: "رفض عرض 1300 مم (السيناريو 5)",
      descriptionAr: "التحقق من إطلاق مانع المدى الرقمي عند إدخال عرض 1300 مم.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, widthMm: 1300 },
      expectedTriggeredRuleCodes: ["R-RNG-01"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },

    // Height boundary tests
    {
      testId: "TEST-RNG-H-1900",
      nameAr: "حد أدنى مقبول للارتفاع (1900 مم)",
      descriptionAr: "التحقق من شمول الحد الأدنى 1900 مم.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, heightMm: 1900 },
      expectedTriggeredRuleCodes: [],
      expectedNotTriggeredRuleCodes: ["R-RNG-02"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-H-2600",
      nameAr: "حد أعلى مقبول للارتفاع (2600 مم)",
      descriptionAr: "التحقق من شمول الحد الأعلى 2600 مم.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, heightMm: 2600 },
      expectedTriggeredRuleCodes: [],
      expectedNotTriggeredRuleCodes: ["R-RNG-02"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-H-1899",
      nameAr: "رفض ارتفاع 1899 مم",
      descriptionAr: "يجب رفض الارتفاع الأقل من 1900 مم بمانع R-RNG-02.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, heightMm: 1899 },
      expectedTriggeredRuleCodes: ["R-RNG-02"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-H-2601",
      nameAr: "رفض ارتفاع 2601 مم",
      descriptionAr: "يجب رفض الارتفاع الأكبر من 2600 مم بمانع R-RNG-02.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, heightMm: 2601 },
      expectedTriggeredRuleCodes: ["R-RNG-02"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },

    // Wall thickness boundary tests
    {
      testId: "TEST-RNG-T-100",
      nameAr: "سماكة جدار مقبولة (100 مم)",
      descriptionAr: "سماكة الجدار 100 مم مقبولة ضمن النطاق.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, wallThicknessMm: 100 },
      expectedTriggeredRuleCodes: [],
      expectedNotTriggeredRuleCodes: ["R-RNG-03"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-T-250",
      nameAr: "حد أعلى مقبول لسماكة الجدار (250 مم)",
      descriptionAr: "سماكة الجدار 250 مم مقبولة ضمن الحد الأعلى.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, wallThicknessMm: 250 },
      expectedTriggeredRuleCodes: [],
      expectedNotTriggeredRuleCodes: ["R-RNG-03"],
      expectedOverallResult: "VALID",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-T-0",
      nameAr: "رفض سماكة جدار صفر (0 مم)",
      descriptionAr: "يجب رفض قيمة صفر بمانع R-RNG-03.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, wallThicknessMm: 0 },
      expectedTriggeredRuleCodes: ["R-RNG-03"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
    {
      testId: "TEST-RNG-T-251",
      nameAr: "رفض سماكة جدار 251 مم",
      descriptionAr: "يجب رفض 251 مم لتجاوز الحد الأعلى 250 مم.",
      category: "NUMERIC_RANGE",
      inputConfiguration: { ...BASE_TEST_CFG, wallThicknessMm: 251 },
      expectedTriggeredRuleCodes: ["R-RNG-03"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "BLOCKED",
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },

    // BOM 20 doors test (Section 16, 27 & Scenario 10)
    {
      testId: "TEST-BOM-020",
      nameAr: "احتياج BOM لـ 20 باباً (20 / 80 / 108 / 126)",
      descriptionAr:
        "التحقق من إنتاج 20 قفلاً و80 مفصلة و108 براويز (+8%) و126 متر ربر (+5%) دون احتساب الهالك مرتين.",
      category: "MATERIAL_BOM",
      inputConfiguration: { ...BASE_TEST_CFG, doorCount: 20 },
      expectedTriggeredRuleCodes: ["R-MAT-01", "R-MAT-02", "R-MAT-03", "R-MAT-04"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "VALID",
      expectedBomQuantities: {
        "MAT-LOCK-001": 20,
        "MAT-HINGE-001": 80,
        "MAT-ARCH-001": 108,
        "MAT-RUBBER-001": 126,
      },
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },

    // Pricing test (Section 17, 27 & Scenario 11)
    {
      testId: "TEST-PRC-001",
      nameAr: "تسعير FLAT (850) + بلوط فاتح (80) + قفل خاص (45) = 975 ر.س",
      descriptionAr:
        "التحقق من احتساب السعر قبل الضريبة بدقة 975.00 ر.س دون تطبيق إضافات مكررة.",
      category: "PRICING",
      inputConfiguration: {
        ...BASE_TEST_CFG,
        modelCode: "FLAT",
        finishCode: "light_oak",
        lockCode: "LOCK-SPEC",
      },
      expectedTriggeredRuleCodes: ["R-PRC-01", "R-PRC-02"],
      expectedNotTriggeredRuleCodes: [],
      expectedOverallResult: "VALID",
      expectedPreTaxUnitHalala: 97500,
      expectedPreTaxTotalHalala: 97500,
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },

    // Routing test (Section 18 & 27)
    {
      testId: "TEST-RTE-001",
      nameAr: "المسار المرجعي الخماسي + بوابة الجودة المستقلة",
      descriptionAr:
        "التحقق من التسلسل القياسي: التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف.",
      category: "ROUTING",
      inputConfiguration: {
        ...BASE_TEST_CFG,
        modelCode: "GLASS-S",
        finishCode: "snow_white",
      },
      expectedTriggeredRuleCodes: ["R-RTE-02", "R-RTE-03"],
      expectedNotTriggeredRuleCodes: ["R-CMP-01"],
      expectedOverallResult: "VALID",
      expectedRoutingSequence: [
        "CLADDING",
        "CUTTING",
        "AUTO_LINE",
        "FRAMES",
        "PACKAGING",
      ],
      expectRoutingValid: true,
      requiredForPublish: true,
      createdBy: "م. عبدالكريم السديري",
      updatedAt: ts,
    },
  ];
}

export function buildSeededFrozenApprovedOrders(): FrozenApprovedOrderRef[] {
  return [
    {
      orderCode: "ORD-2026-0042",
      customerName: "مؤسسة الريان للمقاولات",
      approvedAt: "2026-11-15T10:20:00.000Z",
      specVersion: "SPEC-V2 / R02",
      catalogVersion: "CAT-V2",
      rulesVersion: "RULES-V2",
      doorCount: 12,
      readyDoorsCount: 7,
      grandTotalHalala: 2602450, // 26,024.50 SAR canonical!
      confirmedPaidHalala: 1000000, // 10,000.00 SAR
      pendingPaidHalala: 500000, // 5,000.00 SAR
      unpaidBalanceHalala: 1602450, // 16,024.50 SAR
      frozenPricingNoteAr:
        "لقطة تسعير مجمدة وقت الاعتماد وفق RULES-V2 — لا تتغير تلقائياً عند نشر قواعد تسعير جديدة (التعديل يتطلب مراجعة ECM في الشاشة 08).",
      frozenBomNoteAr:
        "12 باباً (DR-000481..DR-000492) — قائمة المواد والمسار الخماسي مجمدة مع لقطة الاعتماد.",
    },
    {
      orderCode: "ORD-2026-0038",
      customerName: "شركة أفق التعمير السكني",
      approvedAt: "2026-11-08T13:10:00.000Z",
      specVersion: "SPEC-V1 / R01",
      catalogVersion: "CAT-V1",
      rulesVersion: "RULES-V1",
      doorCount: 20,
      readyDoorsCount: 20,
      grandTotalHalala: 2242500, // 22,425.00 SAR
      confirmedPaidHalala: 2242500,
      pendingPaidHalala: 0,
      unpaidBalanceHalala: 0,
      frozenPricingNoteAr:
        "طلب تاريخي معتمد وفق RULES-V1 — محفوظ بالكامل دون أي أثر رجعي من الإصدارات اللاحقة.",
      frozenBomNoteAr: "20 باباً مكتملة ومسلمة وفق قواعد الإصدار RULES-V1.",
    },
  ];
}

export function buildSeededHistoricalOperations(): FrozenHistoricalOperationRef[] {
  return [
    {
      recordId: "HIST-OP-0486",
      kind: "OPERATION",
      doorCode: "DR-000486",
      orderCode: "ORD-2026-0042",
      stationCode: "CUTTING",
      operatorName: "أحمد الحربي",
      recordedReferenceMinutes: 12,
      actualMinutes: 11,
      recordedAt: "2026-11-23T08:15:00.000Z",
      rulesVersionAtTime: "RULES-V2",
      immutabilityNoteAr:
        "تبقى المدة المرجعية المسجلة (12 دقيقة) واسم المنفذ (أحمد الحربي) ثابتين تاريخياً حتى لو تغيرت مدة القص أو مسؤول المحطة اليوم.",
    },
    {
      recordId: "HIST-QC-0492",
      kind: "QC_INSPECTION",
      doorCode: "DR-000492",
      orderCode: "ORD-2026-0042",
      stationCode: "CLADDING",
      operatorName: "م. ناصر العتيبي",
      defectReasonCode: "CLR_WRONG_FILM",
      responsibleStationAtTime: "CLADDING",
      reworkStartStationAtTime: "CLADDING",
      recordedAt: "2026-11-24T09:40:00.000Z",
      rulesVersionAtTime: "RULES-V2",
      immutabilityNoteAr:
        "تقرير فحص جودة معتمد — لا تتغير المحطة المسؤولة أو خطة إعادة العمل السابقة عند تعديل كتالوج أسباب الجودة مستقبلاً.",
    },
    {
      recordId: "HIST-STL-0574",
      kind: "STALE_INCIDENT",
      doorCode: "DR-000574",
      orderCode: "ORD-2026-0058",
      stationCode: "AUTO_LINE",
      operatorName: "م. راشد القحطاني",
      staleThresholdAtTimeHours: 4,
      recordedAt: "2026-11-24T10:15:00.000Z",
      rulesVersionAtTime: "RULES-V2",
      immutabilityNoteAr:
        "حادثة ركود تاريخية مسجلة تحت عتبة 4 ساعات — تعديل عتبة الركود لا يغير وقت آخر مسح ولا يمحو إصدار السياسة وقت التسجيل.",
    },
  ];
}

export function buildSeededRulesSnapshots() {
  const catalogRef = buildFallbackCatalogRef();

  const v1: RulesStudioSnapshotPayload = {
    versionCode: "RULES-V1",
    linkedCatalogVersion: "CAT-V1",
    rules: buildSeededRules("V1"),
    stationConfigurations: buildSeededStations("V1"),
    stalePolicy: buildSeededStalePolicy("V1"),
    defectReasons: buildSeededDefectReasons(),
    independentQcGateLocked: true,
  };

  const v2: RulesStudioSnapshotPayload = {
    versionCode: "RULES-V2",
    linkedCatalogVersion: "CAT-V2",
    rules: buildSeededRules("V2"),
    stationConfigurations: buildSeededStations("V2"),
    stalePolicy: buildSeededStalePolicy("V2"),
    defectReasons: buildSeededDefectReasons(),
    independentQcGateLocked: true,
  };

  // Active draft RULES-V3-DRAFT starts with 1 clean non-breaking refinement on R-RNG-04
  // so Version Comparison & Draft counter show realistic live data right out of the box
  const v3Draft: RulesStudioSnapshotPayload = structuredClone(v2);
  v3Draft.versionCode = "RULES-V3-DRAFT";
  const rRng04 = v3Draft.rules.find((r) => r.ruleCode === "R-RNG-04");
  if (rRng04) {
    rRng04.userMessageAr =
      "عرض الباب ({{widthMm}} مم) قريب من الحد الأعلى المعتمد لموديل {{modelName}}. يرجى مراجعة المواصفات ومقاس الحلق قبل الاعتماد.";
    rRng04.editReasonAr = "توضيح إضافي لمراجعة مقاس الحلق للمقاسات فوق 1100 مم";
    rRng04.lastModifiedAt = "2026-11-24T13:30:00.000Z";
  }

  const testCases = buildSeededTestCases();
  const initialTestRun = runRuleTestCases({
    testCases,
    snapshot: v3Draft,
    draftRevision: 1,
    catalogRef,
    executedBy: "م. عبدالكريم السديري",
    executedAt: "2026-11-24T13:35:00.000Z",
  });

  return { v1, v2, v3Draft, testCases, initialTestRun, catalogRef };
}

let activeRulesSeedPromise: Promise<void> | null = null;

export async function seedRulesStudioData(
  prisma: PrismaClient,
  forceReset = false
): Promise<void> {
  if (!forceReset && activeRulesSeedPromise) {
    return activeRulesSeedPromise;
  }

  const run = async () => {
    const existing = await prisma.rulesStudioState.findUnique({
      where: { id: "singleton" },
    });
    if (existing && !forceReset) return;

    const { v1, v2, v3Draft, testCases, initialTestRun, catalogRef } =
      buildSeededRulesSnapshots();
    const diffV1V2 = computeRulesStudioDiff(v1, v2, catalogRef);
    const frozenOrders = buildSeededFrozenApprovedOrders();
    const frozenOps = buildSeededHistoricalOperations();

    await prisma.$transaction(async (tx) => {
      if (forceReset) {
        await tx.rulesStudioAuditEvent.deleteMany({});
        await tx.rulesStudioVersion.deleteMany({});
        await tx.rulesStudioState.deleteMany({});
      }

      await tx.rulesStudioState.upsert({
        where: { id: "singleton" },
        update: {
          currentPublishedVersion: "RULES-V2",
          activeDraftCode: "RULES-V3-DRAFT",
          draftRevision: 1,
          publishedSnapshotJson: v2 as unknown as Prisma.InputJsonValue,
          draftSnapshotJson: v3Draft as unknown as Prisma.InputJsonValue,
          testCasesJson: testCases as unknown as Prisma.InputJsonValue,
          lastTestRunJson: initialTestRun as unknown as Prisma.InputJsonValue,
          testRunHistoryJson: [initialTestRun] as unknown as Prisma.InputJsonValue,
          approvedOrderSnapshotsJson: frozenOrders as unknown as Prisma.InputJsonValue,
          historicalOperationsJson: frozenOps as unknown as Prisma.InputJsonValue,
          draftUpdatedAt: new Date("2026-11-24T13:30:00.000Z"),
          draftUpdatedBy: "م. عبدالكريم السديري",
          lastPublishIdempotencyKey: null,
        },
        create: {
          id: "singleton",
          currentPublishedVersion: "RULES-V2",
          activeDraftCode: "RULES-V3-DRAFT",
          draftRevision: 1,
          publishedSnapshotJson: v2 as unknown as Prisma.InputJsonValue,
          draftSnapshotJson: v3Draft as unknown as Prisma.InputJsonValue,
          testCasesJson: testCases as unknown as Prisma.InputJsonValue,
          lastTestRunJson: initialTestRun as unknown as Prisma.InputJsonValue,
          testRunHistoryJson: [initialTestRun] as unknown as Prisma.InputJsonValue,
          approvedOrderSnapshotsJson: frozenOrders as unknown as Prisma.InputJsonValue,
          historicalOperationsJson: frozenOps as unknown as Prisma.InputJsonValue,
          draftUpdatedAt: new Date("2026-11-24T13:30:00.000Z"),
          draftUpdatedBy: "م. عبدالكريم السديري",
          lastPublishIdempotencyKey: null,
        },
      });

      await tx.rulesStudioVersion.upsert({
        where: { versionCode: "RULES-V1" },
        update: {},
        create: {
          versionCode: "RULES-V1",
          previousVersionCode: null,
          linkedCatalogVersion: "CAT-V1",
          status: "SUPERSEDED",
          summaryAr:
            "الإصدار التأسيسي الأول لقواعد سنديان (حد العرض 1150 مم، زمن القص 10 دقائق، حد الركود 6 ساعات).",
          changedItemsCount: v1.rules.length,
          diffSummaryJson: {
            totalChanges: v1.rules.length,
            rulesAdded: v1.rules.length,
            rulesModified: 0,
            rulesDisabledOrEnabled: 0,
            stationsChanged: 5,
            stalePolicyChanged: 1,
            defectReasonsChanged: v1.defectReasons.length,
            entries: [],
          } as unknown as Prisma.InputJsonValue,
          snapshotJson: v1 as unknown as Prisma.InputJsonValue,
          validationSummaryJson: {
            blockingIssuesCount: 0,
            warningIssuesCount: 0,
            conflictsCount: 0,
          } as unknown as Prisma.InputJsonValue,
          testRunReferenceJson: {
            runId: "TRUN-V1-SEED",
            executedAt: "2026-10-05T07:55:00.000Z",
            passedCount: 15,
            totalCount: 15,
            mandatoryFailedCount: 0,
          } as unknown as Prisma.InputJsonValue,
          publishedBy: "م. عبدالكريم السديري",
          publishedByRole: "factory_manager",
          publishedAt: new Date("2026-10-05T08:00:00.000Z"),
          source: "SEEDED",
        },
      });

      await tx.rulesStudioVersion.upsert({
        where: { versionCode: "RULES-V2" },
        update: {},
        create: {
          versionCode: "RULES-V2",
          previousVersionCode: "RULES-V1",
          linkedCatalogVersion: "CAT-V2",
          status: "PUBLISHED",
          summaryAr:
            "توسيع حد عرض الفتحة إلى 1200 مم، ضبط مدة محطة القص إلى 12 دقيقة، وتوحيد عتبة الركود العام على 4 ساعات مع الشاشة 13.",
          changedItemsCount: diffV1V2.totalChanges,
          diffSummaryJson: diffV1V2 as unknown as Prisma.InputJsonValue,
          snapshotJson: v2 as unknown as Prisma.InputJsonValue,
          validationSummaryJson: {
            blockingIssuesCount: 0,
            warningIssuesCount: 0,
            conflictsCount: 0,
          } as unknown as Prisma.InputJsonValue,
          testRunReferenceJson: {
            runId: "TRUN-V2-SEED",
            executedAt: "2026-11-18T08:55:00.000Z",
            passedCount: testCases.length,
            totalCount: testCases.length,
            mandatoryFailedCount: 0,
          } as unknown as Prisma.InputJsonValue,
          publishedBy: "م. عبدالكريم السديري",
          publishedByRole: "factory_manager",
          publishedAt: new Date("2026-11-18T09:00:00.000Z"),
          source: "SEEDED",
        },
      });

      const seedEvents = [
        {
          eventId: "RUL-AUD-SEED-01",
          entityType: "VERSION",
          entityId: "RULES-V1",
          entityCode: "RULES-V1",
          action: "VERSION_PUBLISHED",
          previousValueAr: null,
          nextValueAr: "نشر الإصدار التأسيسي RULES-V1 (16 قاعدة + 5 محطات)",
          reasonAr: "إطلاق منظومة القواعد المركزية لمصنع سنديان",
          versionOrDraftRef: "RULES-V1",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "factory_manager",
          occurredAt: new Date("2026-10-05T08:00:00.000Z"),
        },
        {
          eventId: "RUL-AUD-SEED-02",
          entityType: "STALE_POLICY",
          entityId: "STALE_POLICY",
          entityCode: "STALE_POLICY",
          action: "STALE_THRESHOLD_UPDATED",
          previousValueAr: "6 ساعات دون مسح",
          nextValueAr: "4 ساعات دون مسح",
          reasonAr: "توحيد سياسة الركود مع الشاشة 13 (مركز المتأخرات والركود)",
          versionOrDraftRef: "RULES-V2",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "factory_manager",
          occurredAt: new Date("2026-11-18T08:40:00.000Z"),
        },
        {
          eventId: "RUL-AUD-SEED-03",
          entityType: "VERSION",
          entityId: "RULES-V2",
          entityCode: "RULES-V2",
          action: "VERSION_PUBLISHED",
          previousValueAr: "RULES-V1",
          nextValueAr: `RULES-V2 (${diffV1V2.totalChanges} تعديلاً معتمداً بعد اجتياز ${testCases.length}/${testCases.length} اختباراً)`,
          reasonAr: "اعتماد نطاق العرض 600–1200 مم ومدة القص 12 دقيقة وعتبة الركود 4 ساعات",
          versionOrDraftRef: "RULES-V2",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "factory_manager",
          occurredAt: new Date("2026-11-18T09:00:00.000Z"),
        },
        {
          eventId: "RUL-AUD-SEED-04",
          entityType: "RULE",
          entityId: "rule-rng-04",
          entityCode: "R-RNG-04",
          action: "RULE_MESSAGE_UPDATED",
          previousValueAr: "عرض الباب ({{widthMm}} مم) قريب من الحد الأعلى المعتمد لموديل {{modelName}}. يرجى مراجعة المواصفات.",
          nextValueAr:
            "عرض الباب ({{widthMm}} مم) قريب من الحد الأعلى المعتمد لموديل {{modelName}}. يرجى مراجعة المواصفات ومقاس الحلق قبل الاعتماد.",
          reasonAr: "تحسين رسالة التنبيه للعرض فوق 1100 مم داخل المسودة RULES-V3-DRAFT",
          versionOrDraftRef: "RULES-V3-DRAFT",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "factory_manager",
          occurredAt: new Date("2026-11-24T13:30:00.000Z"),
        },
        {
          eventId: "RUL-AUD-SEED-05",
          entityType: "TEST_RUN",
          entityId: initialTestRun.runId,
          entityCode: "TEST-SUITE",
          action: "TESTS_EXECUTED",
          previousValueAr: null,
          nextValueAr: `ناجحة: ${initialTestRun.passedCount}/${initialTestRun.totalCount} (الإلزامية: ${initialTestRun.mandatoryTotalCount}/${initialTestRun.mandatoryTotalCount})`,
          reasonAr: "تشغيل التحقق المبدئي للمسودة RULES-V3-DRAFT (مراجعة #1)",
          versionOrDraftRef: "RULES-V3-DRAFT",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "factory_manager",
          occurredAt: new Date("2026-11-24T13:35:00.000Z"),
        },
      ];

      for (const ev of seedEvents) {
        await tx.rulesStudioAuditEvent.upsert({
          where: { eventId: ev.eventId },
          update: {},
          create: {
            ...ev,
            detailsJson: Prisma.JsonNull,
            source: "SEEDED",
          },
        });
      }
    });
  };

  if (forceReset) {
    await run();
    return;
  }

  activeRulesSeedPromise = run().finally(() => {
    activeRulesSeedPromise = null;
  });
  return activeRulesSeedPromise;
}
