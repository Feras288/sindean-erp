import type { PrismaClient } from "@prisma/client";
import { CPQ_VAT_RATE } from "../src/domain/cpq/config";
import { calculateLinePricing } from "../src/domain/cpq/pricing-bom";
import type { DoorConfiguration } from "../src/domain/cpq/types";
import type {
  EngineeringRevisionDto,
  RevisionDoorUnit,
  RevisionMaterialStock,
  RevisionOrderContextDto,
} from "../src/domain/revisions/types";

function unitPrice(cfg: DoorConfiguration): number {
  return calculateLinePricing(
    { lineId: "LN-01", quantity: 1, locationNote: "", notes: "", configuration: cfg },
    false
  ).unitTotalHalala;
}

const DEFAULT_ECM_STOCKS: RevisionMaterialStock[] = [
  {
    materialCode: "MAT-PVC-FILM",
    nameAr: "فيلم قشرة PVC للتلبيس",
    unitAr: "م²",
    isPieceUnit: false,
    wasteRate: 0.06,
    availableStock: 45,
  },
  {
    materialCode: "MAT-ARCH-WPC",
    nameAr: "براويز WPC قياسية",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0.08,
    availableStock: 28,
  },
  {
    materialCode: "MAT-GLASS-S",
    nameAr: "شريحة زجاج أمان مصنفر (GLASS-S)",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    availableStock: 1, // Deliberately tight stock (1 pc) so upgrading 2+ doors to GLASS-S demonstrates Scenario 8 shortage!
  },
  {
    materialCode: "MAT-LOCK-HEAVY",
    nameAr: "أقفال خدمة شاقة خاصة",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    availableStock: 6,
  },
  {
    materialCode: "MAT-HINGE-HD",
    nameAr: "مفصلات فولاذية ثقيلة",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    availableStock: 80,
  },
  {
    materialCode: "MAT-RUBBER-SEAL",
    nameAr: "ربر عزل صوتي ورطوبة",
    unitAr: "متر",
    isPieceUnit: false,
    wasteRate: 0.05,
    availableStock: 120,
  },
];

export function buildSeededRevisionContexts(now: Date = new Date()): {
  orders: RevisionOrderContextDto[];
  revisions: EngineeringRevisionDto[];
} {
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  // =========================================================================
  // ORDER 1: ORD-2026-0042 (12 doors DR-000481..DR-000492, SPEC-V2 active, R01 & R02 historical)
  // =========================================================================
  const cfgLn1: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: 900,
    openingHeightMm: 2100,
    wallThicknessMm: 150,
    model: "FLAT",
    color: "light_oak",
    hingeSide: "right",
    swingDirection: "push",
    frameOption: "with_frame",
    architraveOption: "both_sides",
    lockType: "standard",
  };

  // DR-000488 specifically starts at 900x2100 so Scenario 2 ("غيّر عرض الفتحة من 900 إلى 1000 مم") works cleanly!
  const cfgDr488: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: 900,
    openingHeightMm: 2100,
    wallThicknessMm: 180,
    model: "LINE-H",
    color: "natural_teak",
    hingeSide: "left",
    swingDirection: "pull",
    frameOption: "with_frame",
    architraveOption: "both_sides",
    lockType: "privacy",
  };

  const cfgLn2Wide: DoorConfiguration = {
    ...cfgDr488,
    openingWidthMm: 1000,
    openingHeightMm: 2200,
  };

  const cfgLn3V2: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: 900,
    openingHeightMm: 2100,
    wallThicknessMm: 150,
    model: "GLASS-S",
    color: "snow_white",
    hingeSide: "right",
    swingDirection: "push",
    frameOption: "with_frame",
    architraveOption: "both_sides",
    lockType: "special_heavy",
  };

  const cfgLn3V1: DoorConfiguration = {
    ...cfgLn3V2,
    lockType: "standard",
  };

  const cfgLn2V1: DoorConfiguration = {
    ...cfgLn2Wide,
    openingWidthMm: 950,
  };

  const ord42Doors: RevisionDoorUnit[] = [
    // DR-000481..DR-000485 (5 READY)
    ...Array.from({ length: 5 }, (_, i) => ({
      doorId: `DR-000${481 + i}`,
      lineId: "LN-01",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgLn1 },
      unitPriceHalala: unitPrice(cfgLn1),
      status: "READY" as const,
      originalStatusBeforeRevisionHold: null,
      currentStation: "FINISHED" as const,
      completedStations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"] as RevisionDoorUnit["completedStations"],
      lastActivityAt: hoursAgo(12 - i),
      lastActivityAr: "اجتياز فحص الجودة المستقل — جاهز للتسليم",
      qualityState: "PASSED" as const,
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: { "MAT-PVC-FILM": 4.16, "MAT-ARCH-WPC": 5, "MAT-HINGE-HD": 4, "MAT-RUBBER-SEAL": 6 },
      historyEvents: [
        { at: hoursAgo(12 - i), titleAr: "اعتماد فحص الجودة المستقل", actorAr: "م. نورة الدوسري", noteAr: "مطابق لمواصفات SPEC-V2" },
      ],
    })),
    // DR-000486..DR-000487 (2 READY -> total 7 READY!)
    ...Array.from({ length: 2 }, (_, i) => ({
      doorId: `DR-000${486 + i}`,
      lineId: "LN-02",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgLn2Wide },
      unitPriceHalala: unitPrice(cfgLn2Wide),
      status: "READY" as const,
      originalStatusBeforeRevisionHold: null,
      currentStation: "FINISHED" as const,
      completedStations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"] as RevisionDoorUnit["completedStations"],
      lastActivityAt: hoursAgo(6 - i),
      lastActivityAr: "اجتياز فحص الجودة المستقل — جاهز للتسليم",
      qualityState: "PASSED" as const,
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: { "MAT-PVC-FILM": 4.84, "MAT-ARCH-WPC": 5, "MAT-HINGE-HD": 4, "MAT-RUBBER-SEAL": 6.3 },
      historyEvents: [
        { at: hoursAgo(6 - i), titleAr: "اعتماد فحص الجودة المستقل", actorAr: "م. نورة الدوسري", noteAr: null },
      ],
    })),
    // DR-000488 (IN_STATION at AUTO_LINE, 900x2100 -> Scenario 2!)
    {
      doorId: "DR-000488",
      lineId: "LN-02",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgDr488 },
      unitPriceHalala: unitPrice(cfgDr488),
      status: "IN_STATION",
      originalStatusBeforeRevisionHold: null,
      currentStation: "AUTO_LINE",
      completedStations: ["CLADDING", "CUTTING"],
      lastActivityAt: hoursAgo(1),
      lastActivityAr: "قيد التنفيذ في محطة الخط الآلي (أتم التلبيس والقص)",
      qualityState: "PENDING",
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: { "MAT-PVC-FILM": 4.16 },
      historyEvents: [
        { at: hoursAgo(3), titleAr: "اكتمال محطة التلبيس (ساج طبيعي)", actorAr: "ف. سلمان العتيبي", noteAr: "استهلاك 4.16 م² قشرة PVC" },
        { at: hoursAgo(2), titleAr: "اكتمال محطة القص (900×2100 مم)", actorAr: "ف. طارق الشمري", noteAr: null },
      ],
    },
    // DR-000489 (IN_STATION at FRAMES)
    {
      doorId: "DR-000489",
      lineId: "LN-02",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgLn2Wide },
      unitPriceHalala: unitPrice(cfgLn2Wide),
      status: "IN_STATION",
      originalStatusBeforeRevisionHold: null,
      currentStation: "FRAMES",
      completedStations: ["CLADDING", "CUTTING", "AUTO_LINE"],
      lastActivityAt: hoursAgo(2),
      lastActivityAr: "قيد التنفيذ في محطة الحلوق والبراويز",
      qualityState: "PENDING",
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: { "MAT-PVC-FILM": 4.84, "MAT-HINGE-HD": 4 },
      historyEvents: [
        { at: hoursAgo(2), titleAr: "اكتمال الخط الآلي والتحويل للحلوق", actorAr: "ف. تركي الحربي", noteAr: null },
      ],
    },
    // DR-000490 (WAITING_PRODUCTION — not started yet!)
    {
      doorId: "DR-000490",
      lineId: "LN-03",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgLn3V2 },
      unitPriceHalala: unitPrice(cfgLn3V2),
      status: "WAITING_PRODUCTION",
      originalStatusBeforeRevisionHold: null,
      currentStation: "CLADDING",
      completedStations: [],
      lastActivityAt: hoursAgo(6),
      lastActivityAr: "بانتظار بدء الإنتاج في محطة التلبيس",
      qualityState: "PENDING",
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: {},
      historyEvents: [],
    },
    // DR-000491 (ON_HOLD — pre-existing stock hold MUST NEVER be erased by revision reject!)
    {
      doorId: "DR-000491",
      lineId: "LN-03",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgLn3V2 },
      unitPriceHalala: unitPrice(cfgLn3V2),
      status: "ON_HOLD",
      originalStatusBeforeRevisionHold: null,
      currentStation: "FRAMES",
      completedStations: ["CLADDING", "CUTTING", "AUTO_LINE"],
      lastActivityAt: hoursAgo(5),
      lastActivityAr: "متوقف أصلاً بسبب نقص براويز WPC أبيض ثلجي (STK-2026-042)",
      qualityState: "PENDING",
      preExistingHoldReasonAr: "توقف أصلي بسبب عجز 8 قطع من براويز WPC أبيض ثلجي (STK-2026-042).",
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: { "MAT-PVC-FILM": 4.16, "MAT-GLASS-S": 1, "MAT-LOCK-HEAVY": 1 },
      historyEvents: [
        { at: hoursAgo(5), titleAr: "تسجيل توقف نقص مواد (STK-2026-042)", actorAr: "م. راشد القحطاني", noteAr: "سبب توقف أصلي مستقل عن المراجعات" },
      ],
    },
    // DR-000492 (REWORK at CLADDING)
    {
      doorId: "DR-000492",
      lineId: "LN-03",
      currentSpecVersion: "SPEC-V2",
      configuration: { ...cfgLn3V2 },
      unitPriceHalala: unitPrice(cfgLn3V2),
      status: "REWORK",
      originalStatusBeforeRevisionHold: null,
      currentStation: "CLADDING",
      completedStations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
      lastActivityAt: hoursAgo(1),
      lastActivityAr: "إعادة عمل في محطة التلبيس بسبب خدش سطحي مرصود بالجودة",
      qualityState: "REWORK",
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: { "MAT-PVC-FILM": 4.16, "MAT-GLASS-S": 1, "MAT-ARCH-WPC": 5 },
      historyEvents: [
        { at: hoursAgo(2), titleAr: "رفض جودة — توجيه لإعادة التلبيس", actorAr: "م. نورة الدوسري", noteAr: "خدش سطحي 4 سم" },
      ],
    },
  ];

  const ord42Sub = ord42Doors.reduce((s, d) => s + d.unitPriceHalala, 0);
  const ord42Total = ord42Sub + Math.round(ord42Sub * CPQ_VAT_RATE);

  const ord42ConfigsV2: Record<string, DoorConfiguration> = {};
  const ord42ConfigsV1: Record<string, DoorConfiguration> = {};
  for (const d of ord42Doors) {
    ord42ConfigsV2[d.doorId] = { ...d.configuration };
    if (d.lineId === "LN-02" && d.doorId !== "DR-000488") {
      ord42ConfigsV1[d.doorId] = { ...cfgLn2V1 };
    } else if (d.lineId === "LN-03") {
      ord42ConfigsV1[d.doorId] = { ...cfgLn3V1 };
    } else {
      ord42ConfigsV1[d.doorId] = { ...d.configuration };
    }
  }

  const order42: RevisionOrderContextDto = {
    orderCode: "ORD-2026-0042",
    orderStatus: "IN_PRODUCTION",
    customer: {
      name: "مؤسسة الريان للمقاولات",
      mobile: "0504421100",
      city: "جدة",
      projectName: "مجمع الريان السكني — حي الشاطئ",
    },
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "خالد العتيبي",
    plannedDeliveryAt: daysAhead(3),
    approvedTotalHalala: ord42Total,
    activeSpecVersion: "SPEC-V2",
    snapshots: [
      {
        versionId: "SPEC-V1",
        orderCode: "ORD-2026-0042",
        sourceRevisionCode: "R01",
        approvedAt: daysAgo(4),
        approvedBy: "م. عبدالكريم السديري",
        effectiveDoorIds: ord42Doors.map((d) => d.doorId),
        configurationsByDoor: ord42ConfigsV1,
        totalHalala: ord42Total - 56925,
        noteAr: "النسخة المعتمدة التأسيسية الأولى (SPEC-V1) قبل تعديل أقفال LN-03 ومقاسات LN-02.",
      },
      {
        versionId: "SPEC-V2",
        orderCode: "ORD-2026-0042",
        sourceRevisionCode: "R02",
        approvedAt: daysAgo(3),
        approvedBy: "م. عبدالكريم السديري",
        effectiveDoorIds: ["DR-000486", "DR-000487", "DR-000489", "DR-000490", "DR-000491", "DR-000492"],
        configurationsByDoor: ord42ConfigsV2,
        totalHalala: ord42Total,
        noteAr: "النسخة المعتمدة السارية حالياً بعد اعتماد المراجعة R02.",
      },
    ],
    doors: ord42Doors,
    materialStocks: DEFAULT_ECM_STOCKS,
  };

  // Historical Revisions R01 & R02 on ORD-2026-0042 (immutable historical records!)
  const rev42R01: EngineeringRevisionDto = {
    revisionKey: "ORD-2026-0042::R01",
    orderCode: "ORD-2026-0042",
    revisionCode: "R01",
    status: "APPROVED",
    changeCategoryAr: "تصحيح مواصفة فنية بعد الاعتماد",
    reasonAr: "تثبيت خط الأساس الفني للطلب وتأكيد مقاسات الليزر الأولية قبل الدخول للخط",
    createdBy: "أ. ريم الشهري",
    createdByRole: "منسق الطلبات",
    createdAt: daysAgo(4),
    submittedAt: daysAgo(4),
    evaluatedBy: "م. راشد القحطاني",
    evaluatedAt: daysAgo(4),
    decidedBy: "م. عبدالكريم السديري",
    decidedAt: daysAgo(4),
    baseSpecVersion: "SPEC-V1",
    resultingSpecVersion: "SPEC-V1",
    affectedDoorIds: ord42Doors.map((d) => d.doorId),
    beforeConfigs: ord42ConfigsV1,
    proposedConfigs: ord42ConfigsV1,
    doorTreatments: {},
    customerAck: { required: false, confirmed: true, confirmedBy: "مؤسسة الريان", confirmedAt: daysAgo(4), noteAr: null },
    historicalSummary: {
      priceDeltaInclVatHalala: 0,
      orderTotalBeforeHalala: ord42Total - 56925,
      orderTotalAfterHalala: ord42Total - 56925,
      materialSummaryAr: "خط الأساس التأسيسي — لا توجد فروقات مواد إضافية.",
      productionSummaryAr: "اعتُمد قبل بدء القطع؛ جميع الوحدات طُبّقت عليها SPEC-V1.",
      recordedDiffs: [
        {
          fieldKey: "openingWidthMm",
          fieldLabelAr: "اعتماد خط الأساس SPEC-V1",
          beforeAr: "مسودة تجارية",
          afterAr: "لقطة معتمدة SPEC-V1 (12 باباً)",
          impactAr: "تثبيت المرجعية الهندسية الأولية للتصنيع.",
        },
      ],
      decisionNoteAr: "اعتماد خط الأساس الفني للطلب.",
    },
    returnOrRejectReasonAr: null,
    auditEvents: [
      {
        eventId: "AUD-R01-APR",
        occurredAt: daysAgo(4),
        actorName: "م. عبدالكريم السديري",
        actorRoleAr: "مدير المصنع",
        actionAr: "اعتماد المراجعة R01 وتثبيت SPEC-V1",
        detailsAr: "تجميد المواصفات الأساسية لـ 12 باباً.",
        beforeStatus: "AWAITING_MANAGER",
        afterStatus: "APPROVED",
      },
    ],
  };

  const rev42R02: EngineeringRevisionDto = {
    revisionKey: "ORD-2026-0042::R02",
    orderCode: "ORD-2026-0042",
    revisionCode: "R02",
    status: "APPROVED",
    changeCategoryAr: "تعديل المقاسات الإنشائية (عرض / ارتفاع / جدار)",
    reasonAr: "تعديل عرض فتحات المجالس من 950 إلى 1000 مم وترقية أقفال LN-03 إلى خدمة شاقة",
    createdBy: "أ. ريم الشهري",
    createdByRole: "منسق الطلبات",
    createdAt: daysAgo(3),
    submittedAt: daysAgo(3),
    evaluatedBy: "م. راشد القحطاني",
    evaluatedAt: daysAgo(3),
    decidedBy: "م. عبدالكريم السديري",
    decidedAt: daysAgo(3),
    baseSpecVersion: "SPEC-V1",
    resultingSpecVersion: "SPEC-V2",
    affectedDoorIds: ["DR-000486", "DR-000487", "DR-000489", "DR-000490", "DR-000491", "DR-000492"],
    beforeConfigs: {
      "DR-000486": cfgLn2V1,
      "DR-000487": cfgLn2V1,
      "DR-000489": cfgLn2V1,
      "DR-000490": cfgLn3V1,
      "DR-000491": cfgLn3V1,
      "DR-000492": cfgLn3V1,
    },
    proposedConfigs: {
      "DR-000486": cfgLn2Wide,
      "DR-000487": cfgLn2Wide,
      "DR-000489": cfgLn2Wide,
      "DR-000490": cfgLn3V2,
      "DR-000491": cfgLn3V2,
      "DR-000492": cfgLn3V2,
    },
    doorTreatments: {},
    customerAck: { required: true, confirmed: true, confirmedBy: "مؤسسة الريان للمقاولات", confirmedAt: daysAgo(3), noteAr: "موافقة العميل على فرق الأقفال الشاقة" },
    historicalSummary: {
      priceDeltaInclVatHalala: 56925, // Historical frozen value (+569.25 SAR incl. VAT) — never rewritten!
      orderTotalBeforeHalala: ord42Total - 56925,
      orderTotalAfterHalala: ord42Total,
      materialSummaryAr: "إضافة 3 أقفال خدمة شاقة (متوفرة بالمخزون دون عجز).",
      productionSummaryAr: "طُبّقت قبل دخول الوحدات لمحطة القص — صفر إعادة عمل.",
      recordedDiffs: [
        {
          fieldKey: "openingWidthMm",
          fieldLabelAr: "عرض الفتحة الإنشائية (LN-02)",
          beforeAr: "950 مم",
          afterAr: "1000 مم",
          impactAr: "تحديث مقاس القص لأبواب DR-000486, DR-000487, DR-000489.",
        },
        {
          fieldKey: "lockType",
          fieldLabelAr: "نوع القفل (LN-03)",
          beforeAr: "قفل داخلي قياسي",
          afterAr: "قفل بمواصفات خاصة / خدمة شاقة",
          impactAr: "فرق +165 ر.س لكل باب (3 أبواب) + برنامج تفريغ خاص.",
        },
      ],
      decisionNoteAr: "اعتماد R02 وإصدار اللقطة السارية SPEC-V2 مع حفظ SPEC-V1 تاريخياً.",
    },
    returnOrRejectReasonAr: null,
    auditEvents: [
      {
        eventId: "AUD-R02-APR",
        occurredAt: daysAgo(3),
        actorName: "م. عبدالكريم السديري",
        actorRoleAr: "مدير المصنع",
        actionAr: "اعتماد المراجعة R02 وإصدار النسخة SPEC-V2",
        detailsAr: "تسجيل فرق السعر التاريخي +569.25 ر.س شامل الضريبة وحفظ SPEC-V1.",
        beforeStatus: "AWAITING_MANAGER",
        afterStatus: "APPROVED",
      },
    ],
  };

  // =========================================================================
  // ORDER 2: ORD-2026-0052 (Scenario 1 — Approved order with ZERO prior revisions -> create R01!)
  // =========================================================================
  const cfg52Base: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: 900,
    openingHeightMm: 2100,
    wallThicknessMm: 150,
    model: "FLAT",
    color: "light_oak",
    hingeSide: "right",
    swingDirection: "push",
    frameOption: "with_frame",
    architraveOption: "both_sides",
    lockType: "standard",
  };

  const ord52Doors: RevisionDoorUnit[] = Array.from({ length: 6 }, (_, i) => ({
    doorId: `DR-000${541 + i}`,
    lineId: i < 4 ? "LN-01" : "LN-02",
    currentSpecVersion: "SPEC-V1",
    configuration: { ...cfg52Base },
    unitPriceHalala: unitPrice(cfg52Base),
    status: i < 2 ? ("IN_STATION" as const) : ("WAITING_PRODUCTION" as const),
    originalStatusBeforeRevisionHold: null,
    currentStation: i < 2 ? ("CUTTING" as const) : ("CLADDING" as const),
    completedStations: i < 2 ? (["CLADDING"] as RevisionDoorUnit["completedStations"]) : [],
    lastActivityAt: hoursAgo(4),
    lastActivityAr:
      i < 2
        ? "في محطة القص بعد إتمام التلبيس"
        : "بانتظار بدء الإنتاج (لم يبدأ بعد)",
    qualityState: "PENDING" as const,
    preExistingHoldReasonAr: null,
    revisionHoldId: null,
    revisionHoldReasonAr: null,
    revisionHoldStartedAt: null,
    consumedMaterials: (i < 2 ? { "MAT-PVC-FILM": 4.16 } : {}) as Record<string, number>,
    historyEvents:
      i < 2
        ? [{ at: hoursAgo(5), titleAr: "اكتمال التلبيس", actorAr: "ف. سلمان العتيبي", noteAr: null }]
        : [],
  }));

  const ord52Sub = ord52Doors.reduce((s, d) => s + d.unitPriceHalala, 0);
  const ord52Total = ord52Sub + Math.round(ord52Sub * CPQ_VAT_RATE);
  const ord52ConfigsV1: Record<string, DoorConfiguration> = {};
  for (const d of ord52Doors) ord52ConfigsV1[d.doorId] = { ...d.configuration };

  const order52: RevisionOrderContextDto = {
    orderCode: "ORD-2026-0052",
    orderStatus: "APPROVED",
    customer: {
      name: "شركة نجد للضيافة الفندقية",
      mobile: "0553129900",
      city: "الرياض",
      projectName: "أجنحة نجد الفندقية — طريق الملك فهد (سيناريو إنشاء R01)",
    },
    distributorName: "دار الأناقة للمشاريع — الرياض",
    salesRepName: "سعد القحطاني",
    plannedDeliveryAt: daysAhead(10),
    approvedTotalHalala: ord52Total,
    activeSpecVersion: "SPEC-V1",
    snapshots: [
      {
        versionId: "SPEC-V1",
        orderCode: "ORD-2026-0052",
        sourceRevisionCode: "INITIAL",
        approvedAt: daysAgo(2),
        approvedBy: "م. عبدالكريم السديري",
        effectiveDoorIds: ord52Doors.map((d) => d.doorId),
        configurationsByDoor: ord52ConfigsV1,
        totalHalala: ord52Total,
        noteAr: "النسخة المعتمدة التأسيسية SPEC-V1 — لا توجد مراجعات سابقة بعد (جاهز لفتح R01).",
      },
    ],
    doors: ord52Doors,
    materialStocks: DEFAULT_ECM_STOCKS,
  };

  return {
    orders: [order42, order52],
    revisions: [rev42R01, rev42R02],
  };
}

export async function seedRevisionsData(
  prisma: PrismaClient,
  forceReset = false
): Promise<void> {
  if (forceReset) {
    await prisma.engineeringRevisionRecord.deleteMany({});
    await prisma.revisionOrderContext.deleteMany({});
  }

  const { orders, revisions } = buildSeededRevisionContexts(new Date());

  for (const ord of orders) {
    await prisma.revisionOrderContext.upsert({
      where: { orderCode: ord.orderCode },
      update: forceReset
        ? {
            orderStatus: ord.orderStatus,
            customerJson: ord.customer as unknown as object,
            distributorName: ord.distributorName,
            salesRepName: ord.salesRepName,
            plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
            approvedTotalHalala: ord.approvedTotalHalala,
            activeSpecVersion: ord.activeSpecVersion,
            snapshotsJson: ord.snapshots as unknown as object,
            doorsJson: ord.doors as unknown as object,
            materialStocksJson: ord.materialStocks as unknown as object,
          }
        : {},
      create: {
        orderCode: ord.orderCode,
        orderStatus: ord.orderStatus,
        customerJson: ord.customer as unknown as object,
        distributorName: ord.distributorName,
        salesRepName: ord.salesRepName,
        plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
        approvedTotalHalala: ord.approvedTotalHalala,
        activeSpecVersion: ord.activeSpecVersion,
        snapshotsJson: ord.snapshots as unknown as object,
        doorsJson: ord.doors as unknown as object,
        materialStocksJson: ord.materialStocks as unknown as object,
      },
    });
  }

  for (const rev of revisions) {
    await prisma.engineeringRevisionRecord.upsert({
      where: { revisionKey: rev.revisionKey },
      update: forceReset
        ? {
            status: rev.status,
            changeCategoryAr: rev.changeCategoryAr,
            reasonAr: rev.reasonAr,
            baseSpecVersion: rev.baseSpecVersion,
            resultingSpecVersion: rev.resultingSpecVersion,
            affectedDoorIdsJson: rev.affectedDoorIds as unknown as object,
            beforeConfigsJson: rev.beforeConfigs as unknown as object,
            proposedConfigsJson: rev.proposedConfigs as unknown as object,
            doorTreatmentsJson: rev.doorTreatments as unknown as object,
            customerAckJson: rev.customerAck as unknown as object,
            historicalSummaryJson: rev.historicalSummary as unknown as object,
            returnOrRejectReasonAr: rev.returnOrRejectReasonAr,
            auditEventsJson: rev.auditEvents as unknown as object,
          }
        : {},
      create: {
        revisionKey: rev.revisionKey,
        orderCode: rev.orderCode,
        revisionCode: rev.revisionCode,
        status: rev.status,
        changeCategoryAr: rev.changeCategoryAr,
        reasonAr: rev.reasonAr,
        createdBy: rev.createdBy,
        createdByRole: rev.createdByRole,
        createdAt: new Date(rev.createdAt),
        submittedAt: rev.submittedAt ? new Date(rev.submittedAt) : null,
        evaluatedBy: rev.evaluatedBy,
        evaluatedAt: rev.evaluatedAt ? new Date(rev.evaluatedAt) : null,
        decidedBy: rev.decidedBy,
        decidedAt: rev.decidedAt ? new Date(rev.decidedAt) : null,
        baseSpecVersion: rev.baseSpecVersion,
        resultingSpecVersion: rev.resultingSpecVersion,
        affectedDoorIdsJson: rev.affectedDoorIds as unknown as object,
        beforeConfigsJson: rev.beforeConfigs as unknown as object,
        proposedConfigsJson: rev.proposedConfigs as unknown as object,
        doorTreatmentsJson: rev.doorTreatments as unknown as object,
        customerAckJson: rev.customerAck as unknown as object,
        historicalSummaryJson: rev.historicalSummary
          ? (rev.historicalSummary as unknown as object)
          : undefined,
        returnOrRejectReasonAr: rev.returnOrRejectReasonAr,
        auditEventsJson: rev.auditEvents as unknown as object,
      },
    });
  }
}
