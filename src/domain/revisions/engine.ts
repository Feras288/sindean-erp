import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
  CPQ_VAT_RATE,
} from "@/domain/cpq/config";
import { calculateLinePricing } from "@/domain/cpq/pricing-bom";
import type { DoorConfiguration } from "@/domain/cpq/types";
import { validateOrderLine } from "@/domain/cpq/validator";
import type { Door5StationCode } from "@/domain/order-detail/types";
import { QC_ADDITIONAL_MINUTES, REVISION_STATIONS_ORDERED } from "./config";
import {
  REVISION_SCHEMA_VERSION,
  type DoorProcessingPlan,
  type DoorProductionImpactEval,
  type EngineeringRevisionDto,
  type RevisionDoorUnit,
  type RevisionMaterialImpactRow,
  type RevisionMaterialImpactSummary,
  type RevisionOrderContextDto,
  type RevisionPriceImpactSummary,
  type RevisionProductionImpactSummary,
  type RevisionValidationItem,
  type SpecFieldDiff,
} from "./types";

const STATION_INDEX: Record<Door5StationCode, number> = {
  CLADDING: 0,
  CUTTING: 1,
  AUTO_LINE: 2,
  FRAMES: 3,
  PACKAGING: 4,
};

/**
 * Dynamic Change Detection Engine (Section 13).
 * Compares BEFORE (approved) vs AFTER (proposed) and returns ONLY actually changed fields.
 * Reverting back to original values drops diff count cleanly to 0!
 */
export function detectConfigurationDiffs(
  before: DoorConfiguration,
  after: DoorConfiguration
): SpecFieldDiff[] {
  const diffs: SpecFieldDiff[] = [];

  if (before.openingWidthMm !== after.openingWidthMm) {
    diffs.push({
      fieldKey: "openingWidthMm",
      fieldLabelAr: "عرض الفتحة الإنشائية",
      category: "dimensions",
      beforeAr: `${before.openingWidthMm} مم`,
      afterAr: `${after.openingWidthMm} مم`,
      impactNoteAr: "يؤثر مباشرةً في محطتي القص والخط الآلي وحساب البراويز.",
      svgZone: "width",
    });
  }

  if (before.openingHeightMm !== after.openingHeightMm) {
    diffs.push({
      fieldKey: "openingHeightMm",
      fieldLabelAr: "ارتفاع الفتحة الإنشائية",
      category: "dimensions",
      beforeAr: `${before.openingHeightMm} مم`,
      afterAr: `${after.openingHeightMm} مم`,
      impactNoteAr: "يؤثر في محطة القص، طول الربر العازل، وعدد المفصلات للارتفاعات > 2300 مم.",
      svgZone: "height",
    });
  }

  if (before.wallThicknessMm !== after.wallThicknessMm) {
    diffs.push({
      fieldKey: "wallThicknessMm",
      fieldLabelAr: "سماكة الجدار",
      category: "dimensions",
      beforeAr: `${before.wallThicknessMm} مم`,
      afterAr: `${after.wallThicknessMm} مم`,
      impactNoteAr: "يؤثر في عرض الحلق وملحقاته بمحطة الحلوق والبراويز.",
      svgZone: "wall",
    });
  }

  if (before.model !== after.model) {
    diffs.push({
      fieldKey: "model",
      fieldLabelAr: "الموديل الهندسي",
      category: "model",
      beforeAr: `${CPQ_MODELS[before.model].nameAr} (${before.model})`,
      afterAr: `${CPQ_MODELS[after.model].nameAr} (${after.model})`,
      impactNoteAr:
        after.model === "GLASS-S"
          ? "يتطلب شريحة زجاج أمان مصنفر وتفريغ قص خاص."
          : "يؤثر في برنامج الحفر الآلي CNC وتفاصيل الدرفة.",
      svgZone: "leaf",
    });
  }

  if (before.color !== after.color) {
    diffs.push({
      fieldKey: "color",
      fieldLabelAr: "اللون والتشطيب",
      category: "finish",
      beforeAr: CPQ_COLORS[before.color].nameAr,
      afterAr: CPQ_COLORS[after.color].nameAr,
      impactNoteAr: "يتطلب استبدال فيلم قشرة PVC بمحطة التلبيس (لا يؤثر في أبعاد الدرفة).",
      svgZone: "finish",
    });
  }

  if (before.hingeSide !== after.hingeSide) {
    diffs.push({
      fieldKey: "hingeSide",
      fieldLabelAr: "جهة المفصلات",
      category: "swing",
      beforeAr: before.hingeSide === "right" ? "يمين" : "يسار",
      afterAr: after.hingeSide === "right" ? "يمين" : "يسار",
      impactNoteAr: "يؤثر في مواقع تفريغ المفصلات والقفل على الخط الآلي.",
      svgZone: "swing",
    });
  }

  if (before.swingDirection !== after.swingDirection) {
    diffs.push({
      fieldKey: "swingDirection",
      fieldLabelAr: "اتجاه الفتح",
      category: "swing",
      beforeAr: before.swingDirection === "push" ? "دفع (للداخل)" : "سحب (للخارج)",
      afterAr: after.swingDirection === "push" ? "دفع (للداخل)" : "سحب (للخارج)",
      impactNoteAr: "يؤثر في تجميع الحلق ولسان القفل.",
      svgZone: "swing",
    });
  }

  if (before.frameOption !== after.frameOption) {
    diffs.push({
      fieldKey: "frameOption",
      fieldLabelAr: "الحلق",
      category: "hardware",
      beforeAr: CPQ_FRAME_OPTIONS[before.frameOption].nameAr,
      afterAr: CPQ_FRAME_OPTIONS[after.frameOption].nameAr,
      impactNoteAr: "يؤثر في مكونات محطة الحلوق والبراويز والأبعاد الصافية للدرفة.",
      svgZone: "frame",
    });
  }

  if (before.architraveOption !== after.architraveOption) {
    diffs.push({
      fieldKey: "architraveOption",
      fieldLabelAr: "البراويز",
      category: "hardware",
      beforeAr: CPQ_ARCHITRAVE_OPTIONS[before.architraveOption].nameAr,
      afterAr: CPQ_ARCHITRAVE_OPTIONS[after.architraveOption].nameAr,
      impactNoteAr: "يعدل كمية قطع براويز WPC المطلوبة في قائمة المواد.",
      svgZone: "frame",
    });
  }

  if (before.lockType !== after.lockType) {
    diffs.push({
      fieldKey: "lockType",
      fieldLabelAr: "نوع القفل",
      category: "hardware",
      beforeAr: CPQ_LOCK_OPTIONS[before.lockType].nameAr,
      afterAr: CPQ_LOCK_OPTIONS[after.lockType].nameAr,
      impactNoteAr: "يغير صنف القفل وبرنامج التفريغ بالخط الآلي.",
      svgZone: "lock",
    });
  }

  return diffs;
}

/**
 * Dynamic Price Impact Calculator (Section 14).
 * Uses Screen 03's calculateLinePricing for exact halala arithmetic, ONLY on affected doors!
 */
export function calculateRevisionPriceImpact(
  order: RevisionOrderContextDto,
  affectedDoorIds: string[],
  beforeConfigs: Record<string, DoorConfiguration>,
  proposedConfigs: Record<string, DoorConfiguration>
): RevisionPriceImpactSummary {
  const perDoor: RevisionPriceImpactSummary["perDoor"] = [];
  let subtotalDeltaHalala = 0;

  for (const doorId of affectedDoorIds) {
    const door = order.doors.find((d) => d.doorId === doorId);
    const beforeCfg = beforeConfigs[doorId] ?? door?.configuration;
    const afterCfg = proposedConfigs[doorId] ?? beforeCfg;
    if (!beforeCfg || !afterCfg) continue;

    const oldCalc = calculateLinePricing(
      {
        lineId: door?.lineId ?? "LN-01",
        quantity: 1,
        locationNote: "",
        notes: "",
        configuration: beforeCfg,
      },
      false
    );
    const newCalc = calculateLinePricing(
      {
        lineId: door?.lineId ?? "LN-01",
        quantity: 1,
        locationNote: "",
        notes: "",
        configuration: afterCfg,
      },
      false
    );

    const deltaUnitHalala = newCalc.unitTotalHalala - oldCalc.unitTotalHalala;
    perDoor.push({
      doorId,
      oldUnitHalala: oldCalc.unitTotalHalala,
      newUnitHalala: newCalc.unitTotalHalala,
      deltaUnitHalala,
    });
    subtotalDeltaHalala += deltaUnitHalala;
  }

  const vatDeltaHalala = Math.round(subtotalDeltaHalala * CPQ_VAT_RATE);
  const totalDeltaInclVatHalala = subtotalDeltaHalala + vatDeltaHalala;
  const orderTotalBeforeHalala = order.approvedTotalHalala;
  const orderTotalAfterHalala = Math.max(
    0,
    orderTotalBeforeHalala + totalDeltaInclVatHalala
  );

  return {
    perDoor,
    affectedDoorsCount: perDoor.length,
    subtotalDeltaHalala,
    vatDeltaHalala,
    totalDeltaInclVatHalala,
    orderTotalBeforeHalala,
    orderTotalAfterHalala,
    requiresCustomerConfirmation: totalDeltaInclVatHalala > 0,
  };
}

function getDoorMaterialProfile(cfg: DoorConfiguration): Record<string, number> {
  const archQty =
    cfg.architraveOption === "both_sides"
      ? 5
      : cfg.architraveOption === "one_side"
        ? 3
        : 0;
  const hingesQty = cfg.openingHeightMm > 2300 || cfg.lockType === "special_heavy" ? 5 : 4;
  const rubberMeters = Number(((cfg.openingHeightMm * 2 + cfg.openingWidthMm) / 1000 + 0.9).toFixed(1));
  const pvcSqm = Number((((cfg.openingWidthMm * cfg.openingHeightMm) / 1_000_000) * 2.2).toFixed(2));

  return {
    "MAT-PVC-FILM": pvcSqm,
    "MAT-ARCH-WPC": archQty,
    "MAT-GLASS-S": cfg.model === "GLASS-S" ? 1 : 0,
    "MAT-LOCK-HEAVY": cfg.lockType === "special_heavy" ? 1 : 0,
    "MAT-HINGE-HD": hingesQty,
    "MAT-RUBBER-SEAL": rubberMeters,
  };
}

/**
 * BOM Difference & Consumed-vs-Reserved Inventory Impact (Sections 15 & 16).
 * STRICT INVARIANT: Consumed materials on started doors are NEVER returned to stock!
 * When color changes on a door whose CLADDING is already completed, the NEW PVC film is 100% additional required!
 */
export function calculateRevisionBomAndInventoryImpact(
  order: RevisionOrderContextDto,
  affectedDoorIds: string[],
  beforeConfigs: Record<string, DoorConfiguration>,
  proposedConfigs: Record<string, DoorConfiguration>
): RevisionMaterialImpactSummary {
  const acc: Record<
    string,
    {
      oldReq: number;
      newReq: number;
      consumed: number;
      additionalNeeded: number;
      releasableReserve: number;
    }
  > = {};

  for (const st of order.materialStocks) {
    acc[st.materialCode] = {
      oldReq: 0,
      newReq: 0,
      consumed: 0,
      additionalNeeded: 0,
      releasableReserve: 0,
    };
  }

  for (const doorId of affectedDoorIds) {
    const door = order.doors.find((d) => d.doorId === doorId);
    const beforeCfg = beforeConfigs[doorId] ?? door?.configuration;
    const afterCfg = proposedConfigs[doorId] ?? beforeCfg;
    if (!door || !beforeCfg || !afterCfg) continue;

    const oldMat = getDoorMaterialProfile(beforeCfg);
    const newMat = getDoorMaterialProfile(afterCfg);
    const colorChanged = beforeCfg.color !== afterCfg.color;
    const sizeIncreased =
      afterCfg.openingWidthMm > beforeCfg.openingWidthMm ||
      afterCfg.openingHeightMm > beforeCfg.openingHeightMm;

    for (const st of order.materialStocks) {
      const code = st.materialCode;
      const entry = acc[code]!;
      const oldQty = oldMat[code] ?? 0;
      const newQty = newMat[code] ?? 0;
      const consumed = door.consumedMaterials[code] ?? 0;

      entry.oldReq += oldQty;
      entry.newReq += newQty;
      entry.consumed += consumed;

      // If PVC cladding film was ALREADY consumed and color or size changed, entire new film is additionally required!
      if (code === "MAT-PVC-FILM" && consumed > 0 && (colorChanged || sizeIncreased)) {
        entry.additionalNeeded += newQty;
      } else {
        // Only unconsumed portion of old requirement can offset new requirement!
        const unconsumedReusable = Math.max(0, oldQty - consumed);
        if (newQty > unconsumedReusable) {
          entry.additionalNeeded += newQty - unconsumedReusable;
        } else if (unconsumedReusable > newQty) {
          entry.releasableReserve += unconsumedReusable - newQty;
        }
      }
    }
  }

  const rows: RevisionMaterialImpactRow[] = [];
  for (const st of order.materialStocks) {
    const e = acc[st.materialCode]!;
    if (e.oldReq === 0 && e.newReq === 0) continue;

    const roundQty = (v: number) =>
      st.isPieceUnit ? Math.ceil(v - 1e-9) : Number(v.toFixed(2));

    const oldRequirement = roundQty(e.oldReq);
    const newRequirement = roundQty(e.newReq);
    const theoreticalDiff = Number((newRequirement - oldRequirement).toFixed(2));
    const consumedQuantity = Number(e.consumed.toFixed(2));
    const additionalRequired = roundQty(e.additionalNeeded * (1 + st.wasteRate));
    const releasableReserveQty = roundQty(e.releasableReserve);
    const shortageQuantity = Math.max(
      0,
      Number((additionalRequired - st.availableStock).toFixed(2))
    );

    let status: RevisionMaterialImpactRow["status"] = "OK";
    let statusLabelAr = "لا يوجد عجز إضافي";
    if (shortageQuantity > 0) {
      status = "SHORTAGE";
      statusLabelAr = `نقص إضافي (${shortageQuantity} ${st.unitAr})`;
    } else if (consumedQuantity > 0 && additionalRequired > 0) {
      status = "CONSUMED_REVIEW";
      statusLabelAr = "مواد مستهلكة سابقاً + متاح إضافي";
    } else if (additionalRequired > 0) {
      status = "ADDITIONAL_AVAILABLE";
      statusLabelAr = "المواد الإضافية متوفرة";
    }

    rows.push({
      materialCode: st.materialCode,
      nameAr: st.nameAr,
      unitAr: st.unitAr,
      oldRequirement,
      newRequirement,
      theoreticalDiff,
      consumedQuantity,
      reservedQuantity: oldRequirement,
      additionalRequired,
      releasableReserveQty,
      availableStock: st.availableStock,
      shortageQuantity,
      status,
      statusLabelAr,
    });
  }

  const hasShortage = rows.some((r) => r.shortageQuantity > 0);
  const hasConsumedMaterialWarning = rows.some(
    (r) => r.consumedQuantity > 0 && (r.additionalRequired > 0 || r.theoreticalDiff < 0)
  );

  const overallStatusAr = hasShortage
    ? "نقص مخزون إضافي — يمنع استئناف العمليات المعتمدة على المواد الناقصة"
    : hasConsumedMaterialWarning
      ? "يحتاج معالجة مواد مستهلكة (المواد المصروفة لا تُعاد للمخزون تلقائياً)"
      : rows.some((r) => r.additionalRequired > 0)
        ? "المواد الإضافية متوفرة للتخصيص"
        : "لا يوجد احتياج مواد إضافي";

  return {
    rows,
    hasShortage,
    hasConsumedMaterialWarning,
    overallStatusAr,
  };
}

/**
 * Production Impact Analysis per Affected Door (Sections 17, 19, 20).
 */
export function evaluateProductionImpactPerDoor(
  order: RevisionOrderContextDto,
  affectedDoorIds: string[],
  beforeConfigs: Record<string, DoorConfiguration>,
  proposedConfigs: Record<string, DoorConfiguration>,
  treatments: Record<string, DoorProcessingPlan>,
  materialImpact: RevisionMaterialImpactSummary
): RevisionProductionImpactSummary {
  const perDoor: DoorProductionImpactEval[] = [];
  let reworkDoorsCount = 0;
  let specialDecisionDoorsCount = 0;
  let totalAdditionalMinutes = 0;

  for (const doorId of affectedDoorIds) {
    const door = order.doors.find((d) => d.doorId === doorId);
    if (!door) continue;

    const beforeCfg = beforeConfigs[doorId] ?? door.configuration;
    const afterCfg = proposedConfigs[doorId] ?? beforeCfg;
    const diffs = detectConfigurationDiffs(beforeCfg, afterCfg);

    const impactedSet = new Set<Door5StationCode>();
    for (const d of diffs) {
      if (d.fieldKey === "color") impactedSet.add("CLADDING");
      if (d.fieldKey === "openingWidthMm" || d.fieldKey === "openingHeightMm") {
        impactedSet.add("CUTTING");
        impactedSet.add("AUTO_LINE");
        impactedSet.add("FRAMES");
      }
      if (d.fieldKey === "model") {
        impactedSet.add("CUTTING");
        impactedSet.add("AUTO_LINE");
      }
      if (d.fieldKey === "hingeSide" || d.fieldKey === "lockType") {
        impactedSet.add("AUTO_LINE");
      }
      if (
        d.fieldKey === "wallThicknessMm" ||
        d.fieldKey === "frameOption" ||
        d.fieldKey === "architraveOption" ||
        d.fieldKey === "swingDirection"
      ) {
        impactedSet.add("FRAMES");
      }
    }

    const impactedStations = Array.from(impactedSet);
    const hasStarted = door.completedStations.length > 0 || door.status !== "WAITING_PRODUCTION";
    const isReadyDoorException = door.status === "READY";
    const isPreExistingHold = Boolean(door.preExistingHoldReasonAr);

    const plan = treatments[doorId];
    let repeatedStations: Door5StationCode[] = [];
    let additionalMinutes = 0;

    if (plan?.decision === "REWORK_FROM_STATION" && plan.restartStation) {
      reworkDoorsCount += 1;
      const startIdx = STATION_INDEX[plan.restartStation];
      repeatedStations = REVISION_STATIONS_ORDERED.filter((s) => s.step - 1 >= startIdx).map(
        (s) => s.code
      );
      additionalMinutes =
        REVISION_STATIONS_ORDERED.filter((s) => repeatedStations.includes(s.code)).reduce(
          (sum, s) => sum + s.refMinutes,
          0
        ) + QC_ADDITIONAL_MINUTES;
    } else if (plan?.decision === "SPECIAL_TECHNICAL") {
      specialDecisionDoorsCount += 1;
      additionalMinutes = 45 + QC_ADDITIONAL_MINUTES;
    }

    totalAdditionalMinutes += additionalMinutes;

    const completedImpacted = impactedStations.some((st) =>
      door.completedStations.includes(st)
    );
    const severity: DoorProductionImpactEval["severity"] =
      isReadyDoorException || completedImpacted
        ? "HIGH"
        : hasStarted
          ? "MEDIUM"
          : "LOW";

    const severityLabelAr =
      severity === "HIGH"
        ? "تأثير مرتفع"
        : severity === "MEDIUM"
          ? "تأثير متوسط"
          : "تأثير منخفض";

    const recommendationAr = !hasStarted
      ? "لم يبدأ التصنيع — يُطبّق التكوين الجديد مباشرةً بعد الاعتماد وقبل دخول التلبيس."
      : isReadyDoorException
        ? "باب جاهز ومفحوص جودة — يتطلب قراراً فنياً خاصاً أو إعادة عمل وفحص جودة جديد (لا يُعاد للإنتاج تلقائياً)."
        : completedImpacted
          ? "التعديل يمس محطات مكتملة سابقاً — يُوصى بـ «إعادة العمل بدءاً من المحطة المتأثرة» أو «قرار فني خاص»."
          : "المحطات المكتملة صالحة للتكوين الجديد — يمكن الاستكمال من المحطة الحالية بعد التأكد من المواد.";

    perDoor.push({
      doorId,
      lineId: door.lineId,
      originalStatus: door.status,
      currentStation: door.currentStation,
      completedStations: door.completedStations,
      impactedStations,
      requiresTreatmentDecision: hasStarted,
      isReadyDoorException,
      isPreExistingHold,
      severity,
      severityLabelAr,
      repeatedStations,
      estimatedAdditionalMinutes: additionalMinutes,
      blockedByMaterialShortage: materialImpact.hasShortage,
      recommendationAr,
    });
  }

  const overallRisk: RevisionProductionImpactSummary["overallRisk"] =
    perDoor.some((d) => d.severity === "HIGH") || materialImpact.hasShortage
      ? "HIGH"
      : perDoor.some((d) => d.severity === "MEDIUM")
        ? "MEDIUM"
        : "LOW";

  const overallRiskLabelAr =
    overallRisk === "HIGH"
      ? "تأثير مرتفع"
      : overallRisk === "MEDIUM"
        ? "تأثير متوسط"
        : "تأثير منخفض";

  const deliveryImpactAr =
    overallRisk === "HIGH" || reworkDoorsCount > 0 || specialDecisionDoorsCount > 0
      ? "يتطلب إعادة جدولة من مدير الإنتاج. (لا يُعدّل موعد التسليم المعتمد تلقائياً)."
      : totalAdditionalMinutes > 0
        ? `زمن إضافي تقديري ${totalAdditionalMinutes} دقيقة — ضمن هامش الوردية الحالية.`
        : "لا يوجد أثر تشغيلي متوقع على موعد التسليم المعتمد.";

  return {
    perDoor,
    reworkDoorsCount,
    specialDecisionDoorsCount,
    totalAdditionalMinutes,
    overallRisk,
    overallRiskLabelAr,
    deliveryImpactAr,
  };
}

/**
 * Unified Multi-Message Validation Engine (Section 29).
 * Returns ALL blocking, warning, and info messages simultaneously (never hides secondary issues!).
 */
export function validateRevisionComprehensive(params: {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto;
  priceImpact: RevisionPriceImpactSummary;
  materialImpact: RevisionMaterialImpactSummary;
  productionImpact: RevisionProductionImpactSummary;
  checkProductionPlans: boolean;
}): RevisionValidationItem[] {
  const { order, revision, priceImpact, materialImpact, productionImpact, checkProductionPlans } =
    params;
  const items: RevisionValidationItem[] = [];

  // 1. Stale base specification version guard
  if (
    revision.status !== "APPROVED" &&
    revision.status !== "REJECTED" &&
    revision.status !== "CANCELLED" &&
    revision.baseSpecVersion !== order.activeSpecVersion
  ) {
    items.push({
      id: "stale-base-spec",
      severity: "blocking",
      titleAr: `أساس المراجعة (${revision.baseSpecVersion}) قديم مقارنة بالنسخة السارية (${order.activeSpecVersion})`,
      reasonAr: "تم اعتماد مراجعة أحدث بعد فتح هذه المراجعة ويلزم إعادة التقييم.",
      entityRef: revision.revisionCode,
      suggestionAr: "أعد إنشاء المراجعة على النسخة السارية الأحدث.",
      targetSection: "decision",
    });
  }

  // 2. Mandatory reason
  if (!revision.reasonAr || revision.reasonAr.trim().length < 5) {
    items.push({
      id: "missing-reason",
      severity: "blocking",
      titleAr: "سبب المراجعة مفقود أو قصير جداً",
      reasonAr: "توثيق سبب التعديل إلزامي لتتبع التغييرات الهندسية.",
      entityRef: revision.revisionCode,
      suggestionAr: "أدخل شرحاً واضحاً لسبب التعديل (5 أحرف على الأقل).",
      targetSection: "doors",
    });
  }

  // 3. Affected doors selection
  if (revision.affectedDoorIds.length === 0) {
    items.push({
      id: "no-doors-selected",
      severity: "blocking",
      titleAr: "لم تُحدد أي أبواب متأثرة بالمراجعة",
      reasonAr: "يجب ربط المراجعة بباب واحد على الأقل دون تعديل بقية الأبواب تلقائياً.",
      entityRef: revision.revisionCode,
      suggestionAr: "اختر باباً أو أكثر من قائمة الأبواب المتأثرة.",
      targetSection: "doors",
    });
  }

  // 4. Actual change detection & Screen 03 CPQ validation per affected door
  let totalActualDiffs = 0;
  let colorOnlyAll = true;

  for (const doorId of revision.affectedDoorIds) {
    const door = order.doors.find((d) => d.doorId === doorId);
    const beforeCfg = revision.beforeConfigs[doorId] ?? door?.configuration;
    const afterCfg = revision.proposedConfigs[doorId] ?? beforeCfg;
    if (!beforeCfg || !afterCfg) continue;

    const diffs = detectConfigurationDiffs(beforeCfg, afterCfg);
    totalActualDiffs += diffs.length;
    if (diffs.some((d) => d.fieldKey !== "color")) {
      colorOnlyAll = false;
    }

    const cpqMsgs = validateOrderLine({
      lineId: doorId,
      quantity: 1,
      locationNote: "",
      notes: "",
      configuration: afterCfg,
    });

    for (const m of cpqMsgs) {
      if (m.severity === "blocking") {
        items.push({
          id: `cpq-block-${doorId}-${m.code}`,
          severity: "blocking",
          titleAr: `${doorId}: ${m.titleAr}`,
          reasonAr: m.reasonAr,
          entityRef: doorId,
          suggestionAr: m.suggestionAr,
          targetSection: "editor",
        });
      } else if (m.severity === "warning") {
        items.push({
          id: `cpq-warn-${doorId}-${m.code}`,
          severity: "warning",
          titleAr: `${doorId}: ${m.titleAr}`,
          reasonAr: m.reasonAr,
          entityRef: doorId,
          suggestionAr: m.suggestionAr,
          targetSection: "editor",
        });
      }
    }
  }

  if (revision.affectedDoorIds.length > 0 && totalActualDiffs === 0) {
    items.push({
      id: "no-actual-diffs",
      severity: "blocking",
      titleAr: "لا توجد فروقات فعلية بين النسخة المعتمدة والمواصفات المقترحة",
      reasonAr: "لا يُسمح بتقديم أو اعتماد مراجعة فارغة دون تغيير فعلي في خاصية واحدة على الأقل.",
      entityRef: revision.revisionCode,
      suggestionAr: "عدّل مقاساً أو لوناً أو موديلاً أو خياراً فنياً لإظهار الفرق.",
      targetSection: "editor",
    });
  }

  // 5. Ready door warnings + Production treatment plans validation
  for (const evalDoor of productionImpact.perDoor) {
    if (evalDoor.isReadyDoorException) {
      items.push({
        id: `ready-warn-${evalDoor.doorId}`,
        severity: "warning",
        titleAr: `الباب ${evalDoor.doorId} جاهز بالفعل؛ قد يتطلب التغيير إعادة عمل وفحص جودة جديداً.`,
        reasonAr: "تعديل باب مكتمل الجودة لا يُعيده تلقائياً إلى خط الإنتاج ويتطلب معالجة خاصة.",
        entityRef: evalDoor.doorId,
        suggestionAr: "حدد قرار معالجة مناسب (إعادة عمل من محطة محددة أو قرار فني خاص).",
        targetSection: "production",
      });
    }

    if (checkProductionPlans && evalDoor.requiresTreatmentDecision) {
      const plan = revision.doorTreatments[evalDoor.doorId];
      if (!plan || !plan.decision) {
        items.push({
          id: `missing-plan-${evalDoor.doorId}`,
          severity: "blocking",
          titleAr: `لم تُحدد خطة معالجة الباب ${evalDoor.doorId} بعد تغيير مواصفاته.`,
          reasonAr: "كل باب بدأ تصنيعه يتطلب قرار معالجة فردي قبل اعتماد المراجعة.",
          entityRef: evalDoor.doorId,
          suggestionAr: "اختر الاستكمال أو إعادة العمل من محطة محددة أو قراراً فنياً خاصاً.",
          targetSection: "production",
        });
      } else {
        if (!plan.decisionReasonAr || plan.decisionReasonAr.trim().length < 4) {
          items.push({
            id: `missing-plan-reason-${evalDoor.doorId}`,
            severity: "blocking",
            titleAr: `سبب قرار المعالجة للباب ${evalDoor.doorId} إلزامي.`,
            reasonAr: "يجب توثيق مبرر الاستكمال أو العودة لمحطة سابقة في سجل التصنيع.",
            entityRef: evalDoor.doorId,
            suggestionAr: "أدخل سبباً واضحاً لقرار المعالجة الإنتاجية.",
            targetSection: "production",
          });
        }
        if (plan.decision === "REWORK_FROM_STATION" && !plan.restartStation) {
          items.push({
            id: `missing-restart-station-${evalDoor.doorId}`,
            severity: "blocking",
            titleAr: `حدد المحطة المستهدفة لإعادة عمل الباب ${evalDoor.doorId}.`,
            reasonAr: "يلزم تحديد المحطة (من التلبيس إلى التغليف) لحساب العمليات المتكررة.",
            entityRef: evalDoor.doorId,
            suggestionAr: "اختر إحدى المحطات الخمس لبدء إعادة العمل.",
            targetSection: "production",
          });
        }
      }
    }
  }

  // 6. Material shortage & consumed material warnings
  if (materialImpact.hasShortage) {
    items.push({
      id: "material-shortage-warn",
      severity: "warning",
      titleAr: "يوجد نقص في المواد الإضافية المطلوبة لهذه المراجعة.",
      reasonAr:
        "يمكن تقييم واعتماد التغيير، لكن يُمنع استئناف العمليات المتأثرة حتى توفر المواد الناقصة.",
      entityRef: revision.revisionCode,
      suggestionAr: "راجع جدول فروقات المواد ونسّق التوريد التكميلي مع المستودع.",
      targetSection: "inventory",
    });
  }

  // 7. Customer confirmation warning when price increases
  if (priceImpact.requiresCustomerConfirmation && !revision.customerAck.confirmed) {
    items.push({
      id: "customer-ack-warn",
      severity: "warning",
      titleAr: "زيادة في السعر تتطلب توثيق تأكيد العميل التجاري.",
      reasonAr: "لا يُعدّ فرق السعر محصّلاً تلقائياً ويفضّل توثيق موافقة العميل قبل التنفيذ.",
      entityRef: revision.revisionCode,
      suggestionAr: "سجّل تأكيد العميل التجاري أو راعِ سياسة المصنع عند الاعتماد.",
      targetSection: "decision",
    });
  }

  // 8. Helpful engineering info for color-only changes
  if (totalActualDiffs > 0 && colorOnlyAll) {
    items.push({
      id: "color-only-info",
      severity: "info",
      titleAr: "تغيير اللون لا يؤثر في أبعاد الدرفة وفق قواعد المحاكاة الحالية.",
      reasonAr: "يقتصر الأثر الفني على قشرة التلبيس PVC وتوافق اللون مع الموديل.",
      entityRef: revision.revisionCode,
      suggestionAr: "تأكد من عدم استهلاك قشرة اللون السابق على الأبواب التي أتمت التلبيس.",
      targetSection: "editor",
    });
  }

  return items;
}

/**
 * Validates imported Order JSON from Screen 06 or Screen 07 without fabricating production history!
 */
export function parseImportedOrderForRevisionJson(
  rawText: string
): { ok: true; order: RevisionOrderContextDto } | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorAr: "صيغة ملف JSON غير صالحة — لم تُستبدل البيانات الحالية.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errorAr: "بنية ملف JSON غير متوافقة مع مخطط سنديان." };
  }

  const obj = parsed as Record<string, unknown>;
  const orderCode =
    (typeof obj.orderCode === "string" && obj.orderCode.trim()) ||
    (typeof obj.orderId === "string" && obj.orderId.trim()) ||
    null;
  if (!orderCode) {
    return { ok: false, errorAr: "الملف المستورد لا يحتوي على معرف الطلب (orderCode / orderId)." };
  }

  const custObj =
    obj.customer && typeof obj.customer === "object"
      ? (obj.customer as Record<string, unknown>)
      : null;
  const custName =
    (typeof custObj?.name === "string" && custObj.name.trim()) || "عميل مستورد";

  const rawDoors = Array.isArray(obj.generatedDoorUnits)
    ? obj.generatedDoorUnits
    : Array.isArray(obj.doorUnits)
      ? obj.doorUnits
      : [];

  if (rawDoors.length === 0) {
    return {
      ok: false,
      errorAr:
        "الملف المستورد لا يحتوي على وحدات أبواب معتمدة (generatedDoorUnits / doorUnits).",
    };
  }

  const nowIso = new Date().toISOString();
  const doors: RevisionDoorUnit[] = rawDoors.map((rd, idx) => {
    const d = rd as Record<string, unknown>;
    const cfgRaw = (d.approvedConfiguration ?? d.configuration ?? {}) as Record<string, unknown>;
    const config: DoorConfiguration = {
      leafType: cfgRaw.leafType === "double" ? "double" : "single",
      openingWidthMm: Number(cfgRaw.openingWidthMm ?? d.widthMm ?? 900),
      openingHeightMm: Number(cfgRaw.openingHeightMm ?? d.heightMm ?? 2100),
      wallThicknessMm: Number(cfgRaw.wallThicknessMm ?? d.wallThicknessMm ?? 150),
      model:
        cfgRaw.model === "LINE-H" || cfgRaw.model === "GLASS-S"
          ? cfgRaw.model
          : d.modelCode === "LINE-H" || d.modelCode === "GLASS-S"
            ? d.modelCode
            : "FLAT",
      color: (typeof cfgRaw.color === "string"
        ? cfgRaw.color
        : typeof d.colorCode === "string"
          ? d.colorCode
          : "light_oak") as DoorConfiguration["color"],
      hingeSide: cfgRaw.hingeSide === "left" ? "left" : "right",
      swingDirection: cfgRaw.swingDirection === "pull" ? "pull" : "push",
      frameOption: cfgRaw.frameOption === "without_frame" ? "without_frame" : "with_frame",
      architraveOption:
        cfgRaw.architraveOption === "none" || cfgRaw.architraveOption === "one_side"
          ? cfgRaw.architraveOption
          : "both_sides",
      lockType:
        cfgRaw.lockType === "privacy" || cfgRaw.lockType === "special_heavy"
          ? cfgRaw.lockType
          : "standard",
    };

    const unitPriceHalala = calculateLinePricing(
      { lineId: "LN-01", quantity: 1, locationNote: "", notes: "", configuration: config },
      false
    ).unitTotalHalala;

    return {
      doorId:
        (typeof d.doorId === "string" && d.doorId) ||
        (typeof d.doorCode === "string" && d.doorCode) ||
        `${orderCode}-DR${String(idx + 1).padStart(2, "0")}`,
      lineId: typeof d.lineId === "string" ? d.lineId : "LN-01",
      currentSpecVersion: "SPEC-V1",
      configuration: config,
      unitPriceHalala,
      // Honestly starts as WAITING_PRODUCTION without fabricating production history!
      status: "WAITING_PRODUCTION",
      originalStatusBeforeRevisionHold: null,
      currentStation: "CLADDING",
      completedStations: [],
      lastActivityAt: nowIso,
      lastActivityAr: "مستورد من ملف JSON — لا توجد سجلات تصنيع منفذة بعد.",
      qualityState: "PENDING",
      preExistingHoldReasonAr: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      consumedMaterials: {},
      historyEvents: [],
    };
  });

  const subtotal = doors.reduce((s, d) => s + d.unitPriceHalala, 0);
  const approvedTotalHalala = subtotal + Math.round(subtotal * CPQ_VAT_RATE);
  const configMap: Record<string, DoorConfiguration> = {};
  for (const d of doors) configMap[d.doorId] = d.configuration;

  return {
    ok: true,
    order: {
      orderCode,
      orderStatus: "APPROVED",
      customer: {
        name: custName,
        mobile: typeof custObj?.mobile === "string" ? custObj.mobile : "0500000000",
        city: typeof custObj?.city === "string" ? custObj.city : "الرياض",
        projectName: typeof custObj?.projectName === "string" ? custObj.projectName : null,
      },
      distributorName: typeof obj.distributorName === "string" ? obj.distributorName : null,
      salesRepName: typeof obj.salesRepName === "string" ? obj.salesRepName : null,
      plannedDeliveryAt: null,
      approvedTotalHalala,
      activeSpecVersion: "SPEC-V1",
      snapshots: [
        {
          versionId: "SPEC-V1",
          orderCode,
          sourceRevisionCode: "INITIAL",
          approvedAt: nowIso,
          approvedBy: "مستورد من JSON",
          effectiveDoorIds: doors.map((d) => d.doorId),
          configurationsByDoor: configMap,
          totalHalala: approvedTotalHalala,
          noteAr: "النسخة المعتمدة المستوردة من الشاشة 06 أو 07.",
        },
      ],
      doors,
      materialStocks: [
        { materialCode: "MAT-PVC-FILM", nameAr: "فيلم قشرة PVC للتلبيس", unitAr: "م²", isPieceUnit: false, wasteRate: 0.06, availableStock: 40 },
        { materialCode: "MAT-ARCH-WPC", nameAr: "براويز WPC قياسية", unitAr: "قطعة", isPieceUnit: true, wasteRate: 0.08, availableStock: 35 },
        { materialCode: "MAT-GLASS-S", nameAr: "شريحة زجاج أمان مصنفر (GLASS-S)", unitAr: "قطعة", isPieceUnit: true, wasteRate: 0, availableStock: 1 },
        { materialCode: "MAT-LOCK-HEAVY", nameAr: "أقفال خدمة شاقة خاصة", unitAr: "قطعة", isPieceUnit: true, wasteRate: 0, availableStock: 8 },
        { materialCode: "MAT-HINGE-HD", nameAr: "مفصلات فولاذية ثقيلة", unitAr: "قطعة", isPieceUnit: true, wasteRate: 0, availableStock: 60 },
        { materialCode: "MAT-RUBBER-SEAL", nameAr: "ربر عزل صوتي ورطوبة", unitAr: "متر", isPieceUnit: false, wasteRate: 0.05, availableStock: 90 },
      ],
    },
  };
}

export function buildRevisionExportJson(params: {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto;
  priceImpact: RevisionPriceImpactSummary;
  materialImpact: RevisionMaterialImpactSummary;
  productionImpact: RevisionProductionImpactSummary;
}) {
  const { order, revision, priceImpact, materialImpact, productionImpact } = params;
  return {
    schemaVersion: REVISION_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    orderCode: order.orderCode,
    orderStatus: order.orderStatus,
    revisionCode: revision.revisionCode,
    revisionStatus: revision.status,
    changeCategoryAr: revision.changeCategoryAr,
    reasonAr: revision.reasonAr,
    baseSpecVersion: revision.baseSpecVersion,
    resultingSpecVersion: revision.resultingSpecVersion,
    affectedDoorIds: revision.affectedDoorIds,
    beforeConfigs: revision.beforeConfigs,
    proposedConfigs: revision.proposedConfigs,
    priceImpact,
    materialImpact,
    productionImpact,
    doorTreatments: revision.doorTreatments,
    auditEvents: revision.auditEvents,
  };
}
