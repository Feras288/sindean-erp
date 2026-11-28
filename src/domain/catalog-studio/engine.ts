import {
  CANONICAL_5_STATIONS,
  CATALOG_DIMENSION_LIMITS,
  DEFAULT_CATALOG_PRICING_POLICY,
  STATION_META_BY_CODE,
} from "./config";
import { evaluateBomFormula, parseBomFormula } from "./formula-parser";
import {
  CATALOG_STUDIO_SCHEMA_VERSION,
  type AggregatedBomLine,
  type CatalogAuditEventDto,
  type CatalogBomCondition,
  type CatalogBomRule,
  type CatalogCompatibilityRule,
  type CatalogDiffEntry,
  type CatalogDiffSummary,
  type CatalogExportBundle,
  type CatalogFinishItem,
  type CatalogImportValidationPreview,
  type CatalogMaterialMasterItem,
  type CatalogModelItem,
  type CatalogOverviewKpis,
  type CatalogRoutingDefinition,
  type CatalogRoutingStep,
  type CatalogSnapshotPayload,
  type CatalogStation5Code,
  type CatalogValidationError,
  type CatalogVersionRecordDto,
  type ComputedCompatibilityCell,
  type ComputedFinishStockAvailability,
  type ConfigValidationIssue,
  type EvaluatedBomRow,
  type LiveInventoryMaterialRef,
  type RoutingValidationIssue,
  type RoutingValidationResult,
  type SandboxBomEvaluation,
  type SandboxDoorConfig,
  type SandboxPricingBreakdown,
} from "./types";

/**
 * Formatting helpers (strictly halala-based for currency; unit-safe for BOM).
 */
export function formatSarFromHalala(halala: number): string {
  const sar = halala / 100;
  return `${sar.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}

export function formatSignedSarDeltaFromHalala(halala: number): string {
  if (halala === 0) return "0.00 ر.س";
  const sign = halala > 0 ? "+" : "-";
  const absSar = Math.abs(halala) / 100;
  return `${sign}${absSar.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}

export function formatBomQty(value: number, unitKind: "PIECE" | "CONTINUOUS", precision = 2): string {
  if (unitKind === "PIECE") {
    return Math.ceil(value).toLocaleString("en-US");
  }
  const factor = Math.pow(10, precision);
  const rounded = Math.round(value * factor) / factor;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1,
    maximumFractionDigits: precision,
  });
}

/**
 * Rounds BOM quantity safely so rounding NEVER produces less than the exact requirement.
 */
export function roundBomQuantitySafe(
  rawQty: number,
  unitKind: "PIECE" | "CONTINUOUS",
  precision: number
): number {
  const EPS = 1e-9;
  if (rawQty <= 0) return 0;
  if (unitKind === "PIECE") {
    return Math.ceil(rawQty - EPS);
  }
  const factor = Math.pow(10, Math.max(0, Math.min(4, precision)));
  return Math.ceil((rawQty - EPS) * factor) / factor;
}

// ============================================================================
// 1. LIVE FINISH AVAILABILITY (STRICTLY SEPARATED FROM TECHNICAL COMPATIBILITY)
// ============================================================================

export function computeFinishStockAvailability(
  finish: CatalogFinishItem,
  liveInventoryByMaterialId: Record<string, LiveInventoryMaterialRef>
): ComputedFinishStockAvailability {
  const inv = liveInventoryByMaterialId[finish.linkedMaterialId];
  const threshold = Math.max(0, Number(finish.customerAvailabilityThreshold) || 0);

  if (!inv) {
    return {
      finishCode: finish.code,
      linkedMaterialId: finish.linkedMaterialId,
      hasLiveInventoryRef: false,
      onHand: 0,
      reserved: 0,
      available: 0,
      threshold,
      availableForNewOrders: false,
      statusLabelAr: "بدون مرجع مخزني حي",
      blockingReasonAr: `المادة المرتبطة (${finish.linkedMaterialId}) غير مربوطة برصيد نشط في شاشة المخزون 14.`,
    };
  }

  if (finish.status === "ARCHIVED") {
    return {
      finishCode: finish.code,
      linkedMaterialId: finish.linkedMaterialId,
      hasLiveInventoryRef: true,
      onHand: inv.onHand,
      reserved: inv.reserved,
      available: inv.available,
      threshold,
      availableForNewOrders: false,
      statusLabelAr: "لون مؤرشف",
      blockingReasonAr: "اللون مؤرشف في الكتالوج ولا يظهر للطلبات الجديدة.",
    };
  }

  if (finish.visibilityPolicy === "ALWAYS_HIDDEN") {
    return {
      finishCode: finish.code,
      linkedMaterialId: finish.linkedMaterialId,
      hasLiveInventoryRef: true,
      onHand: inv.onHand,
      reserved: inv.reserved,
      available: inv.available,
      threshold,
      availableForNewOrders: false,
      statusLabelAr: "مخفي بسياسة العرض",
      blockingReasonAr: "سياسة ظهور اللون مضبوطة على الإخفاء للطلبات الجديدة.",
    };
  }

  const meetsThreshold = inv.available >= threshold;
  if (!meetsThreshold) {
    return {
      finishCode: finish.code,
      linkedMaterialId: finish.linkedMaterialId,
      hasLiveInventoryRef: true,
      onHand: inv.onHand,
      reserved: inv.reserved,
      available: inv.available,
      threshold,
      availableForNewOrders: false,
      statusLabelAr: "غير متاح حالياً للطلبات الجديدة",
      blockingReasonAr: `المتاح للتخصيص (${inv.available} ${inv.unit}) أقل من حد الإتاحة المعتمد (${threshold} ${inv.unit}).`,
    };
  }

  return {
    finishCode: finish.code,
    linkedMaterialId: finish.linkedMaterialId,
    hasLiveInventoryRef: true,
    onHand: inv.onHand,
    reserved: inv.reserved,
    available: inv.available,
    threshold,
    availableForNewOrders: true,
    statusLabelAr: "متوفر للطلبات الجديدة",
    blockingReasonAr: null,
  };
}

// ============================================================================
// 2. MODEL × FINISH COMPATIBILITY MATRIX (4 DISTINCT VISUAL STATES)
// ============================================================================

export function findCompatibilityRule(
  rules: CatalogCompatibilityRule[],
  modelCode: string,
  finishCode: string
): CatalogCompatibilityRule {
  const existing = rules.find(
    (r) => r.modelCode === modelCode && r.finishCode === finishCode
  );
  if (existing) return existing;
  return {
    id: `${modelCode}::${finishCode}`,
    modelCode,
    finishCode,
    compatible: true,
    blockReasonAr: null,
    technicalNotesAr: null,
    updatedAt: "",
    updatedBy: "النظام",
  };
}

export function buildCompatibilityMatrixCells(
  draftSnapshot: CatalogSnapshotPayload,
  publishedSnapshot: CatalogSnapshotPayload,
  liveInventoryByMaterialId: Record<string, LiveInventoryMaterialRef>
): ComputedCompatibilityCell[] {
  const cells: ComputedCompatibilityCell[] = [];

  for (const model of draftSnapshot.models) {
    for (const finish of draftSnapshot.finishes) {
      const rule = findCompatibilityRule(
        draftSnapshot.compatibilityRules,
        model.code,
        finish.code
      );
      const publishedRule = findCompatibilityRule(
        publishedSnapshot.compatibilityRules,
        model.code,
        finish.code
      );
      const isDraftModified =
        rule.compatible !== publishedRule.compatible ||
        (rule.blockReasonAr ?? "") !== (publishedRule.blockReasonAr ?? "");

      const stockAvail = computeFinishStockAvailability(
        finish,
        liveInventoryByMaterialId
      );

      let visualState: ComputedCompatibilityCell["visualState"];
      let stateLabelAr: string;

      if (model.status === "ARCHIVED" || finish.status === "ARCHIVED") {
        visualState = "ARCHIVED_OR_UNPUBLISHED";
        stateLabelAr =
          model.status === "ARCHIVED" && finish.status === "ARCHIVED"
            ? "الموديل واللون مؤرشفان"
            : model.status === "ARCHIVED"
              ? "موديل مؤرشف"
              : "لون مؤرشف";
      } else if (!rule.compatible) {
        visualState = "INCOMPATIBLE_TECHNICAL";
        stateLabelAr = "غير متوافق فنياً";
      } else if (!stockAvail.availableForNewOrders) {
        visualState = "COMPATIBLE_UNAVAILABLE_STOCK";
        stateLabelAr = "متوافق فنياً — غير متوفر مخزنياً حالياً";
      } else {
        visualState = "COMPATIBLE_AVAILABLE";
        stateLabelAr = "متوافق ومتوفر";
      }

      cells.push({
        modelCode: model.code,
        finishCode: finish.code,
        rule,
        visualState,
        stateLabelAr,
        technicalCompatible: rule.compatible,
        stockAvailable: stockAvail.availableForNewOrders,
        isDraftModified,
      });
    }
  }

  return cells;
}

// ============================================================================
// 3. MANUFACTURING ROUTING ENGINE (5 CANONICAL STATIONS + INDEPENDENT QC GATE)
// ============================================================================

export function createStandardRouting(
  modelCode: string,
  actorName = "م. عبدالكريم السديري",
  nowIso: string = new Date().toISOString()
): CatalogRoutingDefinition {
  const modelBonus = modelCode === "GLASS-S" ? 4 : modelCode === "LINE-H" ? 2 : 0;
  return {
    modelCode,
    routingVersion: "RT-V1",
    stations: CANONICAL_5_STATIONS.map((st) => ({
      stationCode: st.stationCode,
      order: st.standardOrder,
      referenceMinutes:
        st.stationCode === "AUTO_LINE" ? st.defaultMinutes + modelBonus : st.defaultMinutes,
      enabled: true,
      mandatory: st.mandatory,
    })),
    allowCustomException: false,
    exceptionPolicyNoteAr: null,
    independentQcRequired: true,
    updatedAt: nowIso,
    updatedBy: actorName,
  };
}

export function reorderRoutingStations(
  routing: CatalogRoutingDefinition,
  fromIndex: number,
  toIndex: number,
  actorName: string,
  nowIso: string
): CatalogRoutingDefinition {
  const sorted = [...routing.stations].sort((a, b) => a.order - b.order);
  if (
    fromIndex < 0 ||
    fromIndex >= sorted.length ||
    toIndex < 0 ||
    toIndex >= sorted.length ||
    fromIndex === toIndex
  ) {
    return routing;
  }
  const [moved] = sorted.splice(fromIndex, 1);
  if (!moved) return routing;
  sorted.splice(toIndex, 0, moved);
  const renumbered: CatalogRoutingStep[] = sorted.map((st, idx) => ({
    ...st,
    order: idx + 1,
  }));
  return {
    ...routing,
    stations: renumbered,
    independentQcRequired: true,
    updatedAt: nowIso,
    updatedBy: actorName,
  };
}

export function validateModelRouting(
  routing: CatalogRoutingDefinition
): RoutingValidationResult {
  const issues: RoutingValidationIssue[] = [];
  const violatingSet = new Set<CatalogStation5Code>();

  const validCodes = new Set(CANONICAL_5_STATIONS.map((s) => s.stationCode));
  const seen = new Set<CatalogStation5Code>();

  const sorted = [...routing.stations].sort((a, b) => a.order - b.order);

  // Check unknown / duplicate stations & durations
  for (const step of sorted) {
    if (!validCodes.has(step.stationCode)) {
      issues.push({
        stationCode: "ROUTING",
        severity: "blocking",
        messageAr: `محطة غير معرّفة ضمن محطات سنديان الخمس (${String(step.stationCode)}).`,
      });
      continue;
    }
    if (seen.has(step.stationCode)) {
      violatingSet.add(step.stationCode);
      issues.push({
        stationCode: step.stationCode,
        severity: "blocking",
        messageAr: `تكرار غير مصرح به لمحطة «${STATION_META_BY_CODE[step.stationCode].nameAr}» داخل المسار.`,
      });
    }
    seen.add(step.stationCode);

    if (!Number.isFinite(step.referenceMinutes) || step.referenceMinutes <= 0) {
      violatingSet.add(step.stationCode);
      issues.push({
        stationCode: step.stationCode,
        severity: "blocking",
        messageAr: `المدة المرجعية لمحطة «${STATION_META_BY_CODE[step.stationCode].nameAr}» يجب أن تكون أكبر من صفر.`,
      });
    }
  }

  // Check mandatory stations present and enabled
  for (const canonical of CANONICAL_5_STATIONS) {
    const step = sorted.find((s) => s.stationCode === canonical.stationCode);
    if (!step) {
      violatingSet.add(canonical.stationCode);
      issues.push({
        stationCode: canonical.stationCode,
        severity: "blocking",
        messageAr: `المحطة الإلزامية «${canonical.nameAr}» مفقودة من مسار التصنيع.`,
      });
    } else if (canonical.mandatory && !step.enabled) {
      violatingSet.add(canonical.stationCode);
      issues.push({
        stationCode: canonical.stationCode,
        severity: "blocking",
        messageAr: `لا يجوز تعطيل أو حذف المحطة الإلزامية «${canonical.nameAr}» من مسار التصنيع.`,
      });
    }
  }

  // Build position index map
  const posMap = new Map<CatalogStation5Code, number>();
  sorted.forEach((step, idx) => {
    if (!posMap.has(step.stationCode)) {
      posMap.set(step.stationCode, idx + 1);
    }
  });

  // Check strict engineering dependency rules
  for (const canonical of CANONICAL_5_STATIONS) {
    const posA = posMap.get(canonical.stationCode);
    if (posA == null) continue;
    for (const dependent of canonical.mustPrecede) {
      const posB = posMap.get(dependent);
      if (posB == null) continue;
      if (posA > posB) {
        violatingSet.add(canonical.stationCode);
        violatingSet.add(dependent);
        issues.push({
          stationCode: dependent,
          severity: "blocking",
          messageAr: `مخالفة تبعية تشغيلية: يجب تنفيذ محطة «${canonical.nameAr}» قبل محطة «${STATION_META_BY_CODE[dependent].nameAr}».`,
        });
      }
    }
  }

  // Check PACKAGING must be final station (position 5)
  const packPos = posMap.get("PACKAGING");
  if (packPos != null && packPos !== sorted.length) {
    violatingSet.add("PACKAGING");
    issues.push({
      stationCode: "PACKAGING",
      severity: "blocking",
      messageAr:
        "محطة «التغليف» يجب أن تكون المحطة التصنيعية الأخيرة (رقم 5) مباشرة قبل بوابة فحص الجودة المستقلة.",
    });
  }

  // Check exact canonical sequence
  const isStandardOrder =
    sorted.length === CANONICAL_5_STATIONS.length &&
    CANONICAL_5_STATIONS.every(
      (st, idx) => sorted[idx]?.stationCode === st.stationCode && sorted[idx]?.enabled
    );

  // If order differs from canonical (e.g., FRAMES before AUTO_LINE) and custom exception not explicitly authorized
  if (!isStandardOrder && issues.length === 0) {
    if (!routing.allowCustomException) {
      for (let i = 0; i < sorted.length; i++) {
        const st = sorted[i]!;
        if (CANONICAL_5_STATIONS[i]?.stationCode !== st.stationCode) {
          violatingSet.add(st.stationCode);
        }
      }
      issues.push({
        stationCode: "ROUTING",
        severity: "blocking",
        messageAr:
          "الترتيب القياسي المعتمد في سنديان (التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف) إلزامي ما لم يُفعل استثناء سياسة موثق لهذا الموديل.",
      });
    } else if (!routing.exceptionPolicyNoteAr || routing.exceptionPolicyNoteAr.trim().length < 5) {
      issues.push({
        stationCode: "ROUTING",
        severity: "blocking",
        messageAr:
          "عند تفعيل مسار بديل مستثنى يجب توثيق شروط الاستثناء الفني بوضوح قبل السماح بالنشر.",
      });
    }
  }

  // Independent QC is never removable
  if (!routing.independentQcRequired) {
    issues.push({
      stationCode: "ROUTING",
      severity: "blocking",
      messageAr: "بوابة فحص الجودة النهائي مرحلة مستقلة إلزامية ولا يمكن إلغاؤها.",
    });
  }

  const totalReferenceMinutes = sorted
    .filter((s) => s.enabled)
    .reduce((sum, s) => sum + (Number.isFinite(s.referenceMinutes) ? s.referenceMinutes : 0), 0);

  return {
    modelCode: routing.modelCode,
    isValid: issues.filter((i) => i.severity === "blocking").length === 0,
    isStandardOrder,
    issues,
    violatingStations: Array.from(violatingSet),
    totalReferenceMinutes,
  };
}

// ============================================================================
// 4. BOM RULES CONDITION & FORMULA CALCULATOR
// ============================================================================

export function evaluateBomCondition(
  cond: CatalogBomCondition,
  cfg: SandboxDoorConfig
): boolean {
  const actual = cfg[cond.field];
  if (cond.operator === "eq") return String(actual) === String(cond.value);
  if (cond.operator === "neq") return String(actual) !== String(cond.value);
  if (cond.operator === "in") {
    const list = Array.isArray(cond.value)
      ? cond.value.map(String)
      : String(cond.value)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
    return list.includes(String(actual));
  }
  const numActual = Number(actual);
  const numTarget = Number(cond.value);
  if (!Number.isFinite(numActual) || !Number.isFinite(numTarget)) return false;
  if (cond.operator === "gte") return numActual >= numTarget;
  if (cond.operator === "lte") return numActual <= numTarget;
  if (cond.operator === "gt") return numActual > numTarget;
  if (cond.operator === "lt") return numActual < numTarget;
  return false;
}

export function doesBomRuleMatchConfig(
  rule: CatalogBomRule,
  cfg: SandboxDoorConfig
): boolean {
  if (rule.status !== "ACTIVE") return false;
  return rule.conditions.every((cond) => evaluateBomCondition(cond, cfg));
}

export function evaluateBomForConfig(
  snapshot: CatalogSnapshotPayload,
  cfg: SandboxDoorConfig
): SandboxBomEvaluation {
  const materialById = new Map(snapshot.materials.map((m) => [m.id, m]));
  const rows: EvaluatedBomRow[] = [];
  const errors: string[] = [];

  const matchingRules = snapshot.bomRules.filter((rule) =>
    doesBomRuleMatchConfig(rule, cfg)
  );

  // Detect mutually exclusive rule conflicts (e.g., two active rules in the same exclusivity group matching simultaneously)
  const exclusivityMatches = new Map<string, CatalogBomRule[]>();
  for (const rule of matchingRules) {
    if (rule.exclusivityGroup) {
      const list = exclusivityMatches.get(rule.exclusivityGroup) ?? [];
      list.push(rule);
      exclusivityMatches.set(rule.exclusivityGroup, list);
    }
  }
  const conflictedRuleIds = new Set<string>();
  const conflictMsgByGroup = new Map<string, string>();
  for (const [group, list] of exclusivityMatches.entries()) {
    if (list.length > 1) {
      const codes = list.map((r) => r.code).join(" ، ");
      const msg = `تعارض قواعد بديلة ضمن مجموعة «${group}»: تطابقت القواعد (${codes}) في نفس الوقت ولا يجوز جمعها صامتاً.`;
      errors.push(msg);
      conflictMsgByGroup.set(group, msg);
      list.forEach((r) => conflictedRuleIds.add(r.id));
    }
  }

  const safeDoorCount =
    Number.isFinite(cfg.doorCount) && cfg.doorCount > 0 ? cfg.doorCount : 1;
  const safeWidth = Number.isFinite(cfg.widthMm) ? cfg.widthMm : 900;
  const safeHeight = Number.isFinite(cfg.heightMm) ? cfg.heightMm : 2100;
  const safeWall = Number.isFinite(cfg.wallThicknessMm) ? cfg.wallThicknessMm : 150;

  for (const rule of matchingRules) {
    const mat = materialById.get(rule.materialId);
    const isConflict = conflictedRuleIds.has(rule.id);

    if (!mat) {
      const msg = `القاعدة (${rule.code}) مرتبطة بمادة غير موجودة (${rule.materialId}).`;
      errors.push(msg);
      rows.push({
        ruleId: rule.id,
        ruleCode: rule.code,
        ruleNameAr: rule.nameAr,
        materialId: rule.materialId,
        materialCode: rule.materialId,
        materialNameAr: "مادة غير معرّفة",
        unit: "—",
        formula: rule.formula,
        baseQty: 0,
        wasteRate: rule.wasteRate,
        wasteQty: 0,
        totalQty: 0,
        formulaIncludedWaste: rule.formulaIncludesWaste,
        geometryNoteAr: rule.geometryNoteAr,
        errorAr: msg,
        isConflict,
      });
      continue;
    }

    const evalRes = evaluateBomFormula(rule.formula, {
      door_count: safeDoorCount,
      width_mm: safeWidth,
      height_mm: safeHeight,
      wall_thickness_mm: safeWall,
      waste_rate: rule.wasteRate,
      leaf_area_sqm: (safeWidth * safeHeight) / 1_000_000,
    });

    if (!evalRes.valid || evalRes.value === null) {
      const msg = `خطأ في معادلة القاعدة (${rule.code}): ${evalRes.errorAr ?? "صيغة غير صالحة"}`;
      errors.push(msg);
      rows.push({
        ruleId: rule.id,
        ruleCode: rule.code,
        ruleNameAr: rule.nameAr,
        materialId: mat.id,
        materialCode: mat.code,
        materialNameAr: mat.nameAr,
        unit: mat.unit,
        formula: rule.formula,
        baseQty: 0,
        wasteRate: rule.wasteRate,
        wasteQty: 0,
        totalQty: 0,
        formulaIncludedWaste: rule.formulaIncludesWaste || evalRes.usesWasteRate,
        geometryNoteAr: rule.geometryNoteAr,
        errorAr: evalRes.errorAr ?? msg,
        isConflict,
      });
      continue;
    }

    // Strict Anti-Double-Waste Guarantee:
    // If the formula itself references `waste_rate` OR rule.formulaIncludesWaste is true, DO NOT apply waste again!
    const formulaAlreadyAppliedWaste = rule.formulaIncludesWaste || evalRes.usesWasteRate;
    const rawBase = evalRes.value;
    const rawWaste = formulaAlreadyAppliedWaste ? 0 : rawBase * Math.max(0, rule.wasteRate);
    const rawTotal = rawBase + rawWaste;

    const unitKind = rule.roundingPolicy === "CEIL_INTEGER" ? "PIECE" : mat.unitKind;
    const baseQty = roundBomQuantitySafe(rawBase, unitKind, mat.decimalPrecision);
    const wasteQty = formulaAlreadyAppliedWaste
      ? 0
      : roundBomQuantitySafe(rawWaste, unitKind, mat.decimalPrecision);
    const totalQty = formulaAlreadyAppliedWaste
      ? roundBomQuantitySafe(rawTotal, unitKind, mat.decimalPrecision)
      : roundBomQuantitySafe(baseQty + wasteQty, unitKind, mat.decimalPrecision);

    rows.push({
      ruleId: rule.id,
      ruleCode: rule.code,
      ruleNameAr: rule.nameAr,
      materialId: mat.id,
      materialCode: mat.code,
      materialNameAr: mat.nameAr,
      unit: mat.unit,
      formula: rule.formula,
      baseQty,
      wasteRate: rule.wasteRate,
      wasteQty,
      totalQty,
      formulaIncludedWaste: formulaAlreadyAppliedWaste,
      geometryNoteAr: rule.geometryNoteAr,
      errorAr: mat.status === "ARCHIVED" ? `المادة (${mat.code}) مؤرشفة في المسودة.` : null,
      isConflict,
    });
  }

  // Aggregate legitimate additive rules per materialId
  const aggMap = new Map<string, AggregatedBomLine>();
  for (const row of rows) {
    const existing = aggMap.get(row.materialId);
    const ruleRef = {
      ruleCode: row.ruleCode,
      ruleNameAr: row.ruleNameAr,
      formula: row.formula,
    };
    if (existing) {
      if (!row.isConflict) {
        const mat = materialById.get(row.materialId);
        const unitKind = mat?.unitKind ?? "CONTINUOUS";
        const prec = mat?.decimalPrecision ?? 2;
        existing.baseQty = roundBomQuantitySafe(existing.baseQty + row.baseQty, unitKind, prec);
        existing.wasteQty = roundBomQuantitySafe(existing.wasteQty + row.wasteQty, unitKind, prec);
        existing.totalQty = roundBomQuantitySafe(existing.totalQty + row.totalQty, unitKind, prec);
      } else {
        existing.hasConflict = true;
        existing.conflictMessageAr =
          existing.conflictMessageAr ?? "تعارض بين قاعدتين بديلتين على المادة نفسها.";
      }
      existing.contributingRules.push(ruleRef);
    } else {
      aggMap.set(row.materialId, {
        materialId: row.materialId,
        materialCode: row.materialCode,
        materialNameAr: row.materialNameAr,
        unit: row.unit,
        baseQty: row.baseQty,
        wasteQty: row.wasteQty,
        totalQty: row.totalQty,
        contributingRules: [ruleRef],
        hasConflict: row.isConflict,
        conflictMessageAr: row.isConflict
          ? "تعارض بين قواعد بديلة — لم يُجمع الاحتياج صامتاً."
          : null,
      });
    }
  }

  return {
    rows,
    aggregated: Array.from(aggMap.values()),
    errors,
    hasBlockingErrors:
      errors.length > 0 || rows.some((r) => Boolean(r.errorAr) || r.isConflict),
  };
}

// ============================================================================
// 5. PRICING ENGINE (INTEGER HALALA ARITHMETIC, SINGLE 15% VAT APPLICATION)
// ============================================================================

export function calculateSandboxPricing(
  snapshot: CatalogSnapshotPayload,
  cfg: SandboxDoorConfig
): SandboxPricingBreakdown {
  const policy = snapshot.pricingPolicy ?? DEFAULT_CATALOG_PRICING_POLICY;
  const model = snapshot.models.find((m) => m.code === cfg.modelCode);
  const finish = snapshot.finishes.find((f) => f.code === cfg.finishCode);
  const lock = snapshot.locks.find((l) => l.code === cfg.lockCode);
  const frame = snapshot.framesAndTrims.find(
    (ft) => ft.code === cfg.frameCode && ft.itemKind === "FRAME"
  );
  const architrave = snapshot.framesAndTrims.find(
    (ft) => ft.code === cfg.architraveCode && ft.itemKind === "ARCHITRAVE"
  );

  const modelBaseHalala = model?.basePriceHalala ?? 0;
  const finishDeltaHalala = finish?.priceDeltaHalala ?? 0;
  const lockDeltaHalala = lock?.priceDeltaHalala ?? 0;
  const frameDeltaHalala = frame?.priceDeltaHalala ?? 0;
  const architraveDeltaHalala = architrave?.priceDeltaHalala ?? 0;

  // Deterministic size surcharge rules (only when dimensions exceed standard thresholds)
  let sizeSurchargeHalala = 0;
  if (
    Number.isFinite(cfg.widthMm) &&
    cfg.widthMm > policy.oversizedWidthThresholdMm &&
    cfg.widthMm <= CATALOG_DIMENSION_LIMITS.widthMm.max
  ) {
    sizeSurchargeHalala += policy.oversizedWidthSurchargeHalala;
  }
  if (
    Number.isFinite(cfg.heightMm) &&
    cfg.heightMm > policy.oversizedHeightThresholdMm &&
    cfg.heightMm <= CATALOG_DIMENSION_LIMITS.heightMm.max
  ) {
    sizeSurchargeHalala += policy.oversizedHeightSurchargeHalala;
  }

  const unitSubtotalHalala =
    modelBaseHalala +
    finishDeltaHalala +
    lockDeltaHalala +
    frameDeltaHalala +
    architraveDeltaHalala +
    sizeSurchargeHalala;

  const safeQty =
    Number.isFinite(cfg.doorCount) && Number.isInteger(cfg.doorCount) && cfg.doorCount > 0
      ? cfg.doorCount
      : 1;

  const subtotalBeforeVatHalala = unitSubtotalHalala * safeQty;
  // VAT 15% applied ONCE on pre-tax subtotal (NEVER double taxed!)
  const vatHalala = Math.round(subtotalBeforeVatHalala * policy.vatRate);
  const grandTotalHalala = subtotalBeforeVatHalala + vatHalala;

  return {
    modelBaseHalala,
    finishDeltaHalala,
    lockDeltaHalala,
    frameDeltaHalala,
    architraveDeltaHalala,
    sizeSurchargeHalala,
    unitSubtotalHalala,
    doorCount: safeQty,
    subtotalBeforeVatHalala,
    vatRate: policy.vatRate,
    vatHalala,
    grandTotalHalala,
    hasNegativePriceError: unitSubtotalHalala <= 0,
  };
}

// ============================================================================
// 6. PRODUCT CONFIGURATION VALIDATOR (SANDBOX & PREVIEW)
// ============================================================================

export function validateDoorConfiguration(
  snapshot: CatalogSnapshotPayload,
  cfg: SandboxDoorConfig,
  liveInventoryByMaterialId: Record<string, LiveInventoryMaterialRef>
): {
  isValid: boolean;
  blockingCount: number;
  warningCount: number;
  issues: ConfigValidationIssue[];
  summaryMessageAr: string;
} {
  const issues: ConfigValidationIssue[] = [];

  const model = snapshot.models.find((m) => m.code === cfg.modelCode);
  const finish = snapshot.finishes.find((f) => f.code === cfg.finishCode);
  const lock = snapshot.locks.find((l) => l.code === cfg.lockCode);
  const frame = snapshot.framesAndTrims.find(
    (ft) => ft.code === cfg.frameCode && ft.itemKind === "FRAME"
  );
  const architrave = snapshot.framesAndTrims.find(
    (ft) => ft.code === cfg.architraveCode && ft.itemKind === "ARCHITRAVE"
  );

  if (!model) {
    issues.push({
      field: "modelCode",
      severity: "blocking",
      code: "MODEL_NOT_FOUND",
      messageAr: `الموديل المختار (${cfg.modelCode}) غير موجود في الكتالوج.`,
    });
  } else if (model.status === "ARCHIVED") {
    issues.push({
      field: "modelCode",
      severity: "blocking",
      code: "MODEL_ARCHIVED",
      messageAr: `الموديل «${model.nameAr} (${model.code})» مؤرشف ولا يجوز استخدامه في تكوينات جديدة.`,
    });
  }

  if (!finish) {
    issues.push({
      field: "finishCode",
      severity: "blocking",
      code: "FINISH_NOT_FOUND",
      messageAr: `اللون المختار (${cfg.finishCode}) غير معرّف في الكتالوج.`,
    });
  } else if (finish.status === "ARCHIVED") {
    issues.push({
      field: "finishCode",
      severity: "blocking",
      code: "FINISH_ARCHIVED",
      messageAr: `اللون «${finish.nameAr}» مؤرشف ولا يتاح للطلبات الجديدة.`,
    });
  }

  // Opening width 600–1200 mm
  if (
    !Number.isFinite(cfg.widthMm) ||
    cfg.widthMm < CATALOG_DIMENSION_LIMITS.widthMm.min ||
    cfg.widthMm > CATALOG_DIMENSION_LIMITS.widthMm.max
  ) {
    issues.push({
      field: "widthMm",
      severity: "blocking",
      code: "WIDTH_OUT_OF_RANGE",
      messageAr: `عرض الفتحة (${cfg.widthMm} مم) خارج النطاق القياسي المعتمد (${CATALOG_DIMENSION_LIMITS.widthMm.min}–${CATALOG_DIMENSION_LIMITS.widthMm.max} مم).`,
    });
  } else if (cfg.widthMm > CATALOG_DIMENSION_LIMITS.widthMm.warnAbove) {
    issues.push({
      field: "widthMm",
      severity: "warning",
      code: "WIDTH_NEAR_LIMIT",
      messageAr: `عرض الفتحة (${cfg.widthMm} مم) قريب من الحد الأعلى ويتطلب التحقق من المفصلات المعززة.`,
    });
  }

  // Opening height 1900–2600 mm
  if (
    !Number.isFinite(cfg.heightMm) ||
    cfg.heightMm < CATALOG_DIMENSION_LIMITS.heightMm.min ||
    cfg.heightMm > CATALOG_DIMENSION_LIMITS.heightMm.max
  ) {
    issues.push({
      field: "heightMm",
      severity: "blocking",
      code: "HEIGHT_OUT_OF_RANGE",
      messageAr: `ارتفاع الفتحة (${cfg.heightMm} مم) خارج النطاق القياسي المعتمد (${CATALOG_DIMENSION_LIMITS.heightMm.min}–${CATALOG_DIMENSION_LIMITS.heightMm.max} مم).`,
    });
  } else if (cfg.heightMm > CATALOG_DIMENSION_LIMITS.heightMm.warnAbove) {
    issues.push({
      field: "heightMm",
      severity: "warning",
      code: "HEIGHT_NEAR_LIMIT",
      messageAr: `ارتفاع الفتحة (${cfg.heightMm} مم) مرتفع — يُنصح بإضافة مفصلة خامسة.`,
    });
  }

  // Wall thickness > 0 and <= 250 mm
  if (
    !Number.isFinite(cfg.wallThicknessMm) ||
    cfg.wallThicknessMm < CATALOG_DIMENSION_LIMITS.wallThicknessMm.min ||
    cfg.wallThicknessMm > CATALOG_DIMENSION_LIMITS.wallThicknessMm.max
  ) {
    issues.push({
      field: "wallThicknessMm",
      severity: "blocking",
      code: "WALL_OUT_OF_RANGE",
      messageAr: `سماكة الجدار (${cfg.wallThicknessMm} مم) يجب أن تكون موجبة ولا تتجاوز ${CATALOG_DIMENSION_LIMITS.wallThicknessMm.max} مم.`,
    });
  }

  // Door count
  if (
    !Number.isFinite(cfg.doorCount) ||
    !Number.isInteger(cfg.doorCount) ||
    cfg.doorCount < 1 ||
    cfg.doorCount > CATALOG_DIMENSION_LIMITS.doorCount.max
  ) {
    issues.push({
      field: "doorCount",
      severity: "blocking",
      code: "INVALID_DOOR_COUNT",
      messageAr: `عدد الأبواب يجب أن يكون عدداً صحيحاً بين 1 و ${CATALOG_DIMENSION_LIMITS.doorCount.max}.`,
    });
  }

  // Technical Model × Finish Compatibility (STRICTLY independent from warehouse stock!)
  if (model && finish) {
    const compatRule = findCompatibilityRule(
      snapshot.compatibilityRules,
      model.code,
      finish.code
    );
    if (!compatRule.compatible) {
      issues.push({
        field: "compatibility",
        severity: "blocking",
        code: "INCOMPATIBLE_MODEL_FINISH",
        messageAr:
          compatRule.blockReasonAr ??
          `الموديل «${model.nameAr} (${model.code})» غير متوافق فنياً مع اللون «${finish.nameAr}» وفق مصفوفة التوافق الحالية.`,
      });
    }

    // Separate live warehouse availability check (NEVER conflated with technical compatibility!)
    const stockAvail = computeFinishStockAvailability(
      finish,
      liveInventoryByMaterialId
    );
    if (compatRule.compatible && !stockAvail.availableForNewOrders && finish.status === "ACTIVE") {
      issues.push({
        field: "finishCode",
        severity: "warning",
        code: "FINISH_LOW_STOCK_UNAVAILABLE",
        messageAr: `تنبيه توفر مخزني (مستقل عن التوافق الفني): اللون «${finish.nameAr}» متوافق فنياً، لكنه ${stockAvail.statusLabelAr}. ${stockAvail.blockingReasonAr ?? ""}`,
      });
    }
  }

  // Lock compatibility
  if (!lock) {
    issues.push({
      field: "lockCode",
      severity: "blocking",
      code: "LOCK_NOT_FOUND",
      messageAr: "نوع القفل المختار غير معرّف.",
    });
  } else {
    if (lock.status === "ARCHIVED") {
      issues.push({
        field: "lockCode",
        severity: "blocking",
        code: "LOCK_ARCHIVED",
        messageAr: `القفل «${lock.nameAr}» مؤرشف ولا يتاح للطلبات الجديدة.`,
      });
    } else if (model && !lock.compatibleModelCodes.includes(model.code)) {
      issues.push({
        field: "lockCode",
        severity: "blocking",
        code: "LOCK_INCOMPATIBLE_MODEL",
        messageAr: `القفل «${lock.nameAr}» غير متوافق مع موديل ${model.code}.`,
      });
    }
    if (lock.requiresSpecialNote) {
      issues.push({
        field: "lockCode",
        severity: "info",
        code: "LOCK_SPECIAL_NOTE",
        messageAr: `القفل «${lock.nameAr}» يتطلب مطابقة فتحة CNC خاصة في محطة الخط الآلي.`,
      });
    }
  }

  // Frame compatibility & wall thickness range
  if (!frame) {
    issues.push({
      field: "frameCode",
      severity: "blocking",
      code: "FRAME_NOT_FOUND",
      messageAr: "خيار الحلق المختار غير معرّف.",
    });
  } else {
    if (frame.status === "ARCHIVED") {
      issues.push({
        field: "frameCode",
        severity: "blocking",
        code: "FRAME_ARCHIVED",
        messageAr: `الحلق «${frame.nameAr}» مؤرشف.`,
      });
    } else if (model && !frame.compatibleModelCodes.includes(model.code)) {
      issues.push({
        field: "frameCode",
        severity: "blocking",
        code: "FRAME_INCOMPATIBLE_MODEL",
        messageAr: `الحلق «${frame.nameAr}» غير متوافق مع موديل ${model.code}.`,
      });
    }
    if (
      frame.code !== "FRM-NONE" &&
      Number.isFinite(cfg.wallThicknessMm) &&
      (cfg.wallThicknessMm < frame.minWallThicknessMm ||
        cfg.wallThicknessMm > frame.maxWallThicknessMm)
    ) {
      issues.push({
        field: "frameCode",
        severity: "warning",
        code: "FRAME_WALL_RANGE_MISMATCH",
        messageAr: `سماكة الجدار (${cfg.wallThicknessMm} مم) خارج النطاق الموصى به للحلق «${frame.nameAr}» (${frame.minWallThicknessMm}–${frame.maxWallThicknessMm} مم).`,
      });
    }
  }

  // Architrave compatibility
  if (!architrave) {
    issues.push({
      field: "architraveCode",
      severity: "blocking",
      code: "ARCHITRAVE_NOT_FOUND",
      messageAr: "خيار البرواز المختار غير معرّف.",
    });
  } else if (architrave.status === "ARCHIVED") {
    issues.push({
      field: "architraveCode",
      severity: "blocking",
      code: "ARCHITRAVE_ARCHIVED",
      messageAr: `البرواز «${architrave.nameAr}» مؤرشف.`,
    });
  } else if (frame?.code === "FRM-NONE" && architrave.code !== "TRM-NONE") {
    issues.push({
      field: "architraveCode",
      severity: "warning",
      code: "ARCHITRAVE_WITHOUT_FRAME",
      messageAr: "تم اختيار براويز مع خيار «بدون حلق» — تأكد من قابلية التثبيت على الحلق القائم.",
    });
  }

  // Pricing negative check
  const pricing = calculateSandboxPricing(snapshot, cfg);
  if (pricing.hasNegativePriceError) {
    issues.push({
      field: "finishCode",
      severity: "blocking",
      code: "NEGATIVE_SELLING_PRICE",
      messageAr: "أدت فروقات الأسعار السالبة إلى سعر بيع نهائي غير موجب — يجب تعديل التسعير.",
    });
  }

  // BOM rules check
  const bomEval = evaluateBomForConfig(snapshot, cfg);
  for (const err of bomEval.errors) {
    issues.push({
      field: "bom",
      severity: "blocking",
      code: "BOM_EVAL_ERROR",
      messageAr: err,
    });
  }

  const blockingCount = issues.filter((i) => i.severity === "blocking").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    isValid: blockingCount === 0,
    blockingCount,
    warningCount,
    issues,
    summaryMessageAr:
      blockingCount === 0
        ? "التكوين صالح وفق قواعد المحاكاة الحالية."
        : `يوجد ${blockingCount} مانع فني أو تعريفي يمنع اعتماد هذا التكوين.`,
  };
}

// ============================================================================
// 7. CATALOG DIFF ENGINE (PUBLISHED vs DRAFT, OR VERSION A vs VERSION B)
// ============================================================================

export function computeCatalogDiff(
  base: CatalogSnapshotPayload,
  target: CatalogSnapshotPayload
): CatalogDiffSummary {
  const entries: CatalogDiffEntry[] = [];
  let modelsChanged = 0;
  let finishesChanged = 0;
  let locksChanged = 0;
  let framesChanged = 0;
  let materialsChanged = 0;
  let bomRulesChanged = 0;
  let routingsChanged = 0;
  let compatibilityChanged = 0;
  let archivedOrReactivated = 0;

  // 1. Models
  const baseModels = new Map(base.models.map((m) => [m.id, m]));
  for (const m of target.models) {
    const prev = baseModels.get(m.id);
    if (!prev) {
      modelsChanged += 1;
      entries.push({
        id: `diff-model-add-${m.id}`,
        category: "MODEL",
        entityCode: m.code,
        entityLabelAr: `موديل ${m.nameAr} (${m.code})`,
        changeKind: "ADDED",
        fieldSummaryAr: "إضافة موديل جديد",
        beforeAr: "غير موجود",
        afterAr: `${m.nameAr} — ${formatSarFromHalala(m.basePriceHalala)}`,
      });
      continue;
    }
    const diffs: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];
    if (prev.nameAr !== m.nameAr) {
      diffs.push("الاسم");
      beforeParts.push(`الاسم: ${prev.nameAr}`);
      afterParts.push(`الاسم: ${m.nameAr}`);
    }
    if (prev.descriptionAr !== m.descriptionAr) {
      diffs.push("الوصف");
      beforeParts.push(`الوصف: ${prev.descriptionAr.slice(0, 42)}…`);
      afterParts.push(`الوصف: ${m.descriptionAr.slice(0, 42)}…`);
    }
    if (prev.basePriceHalala !== m.basePriceHalala) {
      diffs.push("السعر الأساسي");
      beforeParts.push(formatSarFromHalala(prev.basePriceHalala));
      afterParts.push(formatSarFromHalala(m.basePriceHalala));
    }
    if (prev.status !== m.status) {
      diffs.push(m.status === "ARCHIVED" ? "أرشفة" : "إعادة تنشيط");
      beforeParts.push(prev.status === "ACTIVE" ? "نشط" : "مؤرشف");
      afterParts.push(m.status === "ACTIVE" ? "نشط" : "مؤرشف");
      archivedOrReactivated += 1;
    }
    if (prev.customImageName !== m.customImageName || prev.svgStyle !== m.svgStyle) {
      diffs.push("الرسم/الصورة");
      beforeParts.push(prev.customImageName ?? prev.svgStyle);
      afterParts.push(m.customImageName ?? m.svgStyle);
    }
    if (diffs.length > 0) {
      modelsChanged += 1;
      entries.push({
        id: `diff-model-mod-${m.id}`,
        category: "MODEL",
        entityCode: m.code,
        entityLabelAr: `موديل ${m.nameAr} (${m.code})`,
        changeKind:
          prev.status !== m.status
            ? m.status === "ARCHIVED"
              ? "ARCHIVED"
              : "REACTIVATED"
            : "MODIFIED",
        fieldSummaryAr: diffs.join("، "),
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }

  // 2. Finishes
  const baseFinishes = new Map(base.finishes.map((f) => [f.id, f]));
  for (const f of target.finishes) {
    const prev = baseFinishes.get(f.id);
    if (!prev) {
      finishesChanged += 1;
      entries.push({
        id: `diff-finish-add-${f.id}`,
        category: "FINISH",
        entityCode: f.sku,
        entityLabelAr: `لون ${f.nameAr} (${f.sku})`,
        changeKind: "ADDED",
        fieldSummaryAr: "إضافة لون جديد",
        beforeAr: "غير موجود",
        afterAr: `${f.nameAr} (${formatSignedSarDeltaFromHalala(f.priceDeltaHalala)})`,
      });
      continue;
    }
    const diffs: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];
    if (prev.nameAr !== f.nameAr) {
      diffs.push("الاسم");
      beforeParts.push(prev.nameAr);
      afterParts.push(f.nameAr);
    }
    if (prev.priceDeltaHalala !== f.priceDeltaHalala) {
      diffs.push("فرق السعر");
      beforeParts.push(formatSignedSarDeltaFromHalala(prev.priceDeltaHalala));
      afterParts.push(formatSignedSarDeltaFromHalala(f.priceDeltaHalala));
    }
    if (prev.customerAvailabilityThreshold !== f.customerAvailabilityThreshold) {
      diffs.push("حد الإتاحة");
      beforeParts.push(`حد الإتاحة: ${prev.customerAvailabilityThreshold} م²`);
      afterParts.push(`حد الإتاحة: ${f.customerAvailabilityThreshold} م²`);
    }
    if (prev.linkedMaterialId !== f.linkedMaterialId) {
      diffs.push("المادة المرتبطة");
      beforeParts.push(prev.linkedMaterialId);
      afterParts.push(f.linkedMaterialId);
    }
    if (prev.visibilityPolicy !== f.visibilityPolicy) {
      diffs.push("سياسة الظهور");
      beforeParts.push(prev.visibilityPolicy);
      afterParts.push(f.visibilityPolicy);
    }
    if (prev.status !== f.status) {
      diffs.push(f.status === "ARCHIVED" ? "أرشفة" : "إعادة تنشيط");
      beforeParts.push(prev.status === "ACTIVE" ? "نشط" : "مؤرشف");
      afterParts.push(f.status === "ACTIVE" ? "نشط" : "مؤرشف");
      archivedOrReactivated += 1;
    }
    if (diffs.length > 0) {
      finishesChanged += 1;
      entries.push({
        id: `diff-finish-mod-${f.id}`,
        category: "FINISH",
        entityCode: f.sku,
        entityLabelAr: `لون ${f.nameAr} (${f.sku})`,
        changeKind:
          prev.status !== f.status
            ? f.status === "ARCHIVED"
              ? "ARCHIVED"
              : "REACTIVATED"
            : "MODIFIED",
        fieldSummaryAr: diffs.join("، "),
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }

  // 3. Locks
  const baseLocks = new Map(base.locks.map((l) => [l.id, l]));
  for (const l of target.locks) {
    const prev = baseLocks.get(l.id);
    if (!prev) {
      locksChanged += 1;
      entries.push({
        id: `diff-lock-add-${l.id}`,
        category: "LOCK",
        entityCode: l.code,
        entityLabelAr: `قفل ${l.nameAr}`,
        changeKind: "ADDED",
        fieldSummaryAr: "إضافة نوع قفل جديد",
        beforeAr: "غير موجود",
        afterAr: `${l.nameAr} (${formatSignedSarDeltaFromHalala(l.priceDeltaHalala)})`,
      });
      continue;
    }
    const diffs: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];
    if (prev.nameAr !== l.nameAr) {
      diffs.push("الاسم");
      beforeParts.push(prev.nameAr);
      afterParts.push(l.nameAr);
    }
    if (prev.priceDeltaHalala !== l.priceDeltaHalala) {
      diffs.push("فرق السعر");
      beforeParts.push(formatSignedSarDeltaFromHalala(prev.priceDeltaHalala));
      afterParts.push(formatSignedSarDeltaFromHalala(l.priceDeltaHalala));
    }
    if (prev.linkedMaterialId !== l.linkedMaterialId) {
      diffs.push("ربط المادة");
      beforeParts.push(prev.linkedMaterialId);
      afterParts.push(l.linkedMaterialId);
    }
    if (prev.status !== l.status) {
      diffs.push(l.status === "ARCHIVED" ? "أرشفة" : "إعادة تنشيط");
      beforeParts.push(prev.status);
      afterParts.push(l.status);
      archivedOrReactivated += 1;
    }
    if (diffs.length > 0) {
      locksChanged += 1;
      entries.push({
        id: `diff-lock-mod-${l.id}`,
        category: "LOCK",
        entityCode: l.code,
        entityLabelAr: `قفل ${l.nameAr}`,
        changeKind:
          prev.status !== l.status
            ? l.status === "ARCHIVED"
              ? "ARCHIVED"
              : "REACTIVATED"
            : "MODIFIED",
        fieldSummaryAr: diffs.join("، "),
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }

  // 4. Frames & Trims
  const baseFrames = new Map(base.framesAndTrims.map((f) => [f.id, f]));
  for (const ft of target.framesAndTrims) {
    const prev = baseFrames.get(ft.id);
    if (!prev) {
      framesChanged += 1;
      entries.push({
        id: `diff-frame-add-${ft.id}`,
        category: "FRAME_TRIM",
        entityCode: ft.code,
        entityLabelAr: `${ft.itemKind === "FRAME" ? "حلق" : "برواز"} ${ft.nameAr}`,
        changeKind: "ADDED",
        fieldSummaryAr: "إضافة مكون حلق/برواز جديد",
        beforeAr: "غير موجود",
        afterAr: `${ft.nameAr} (${formatSignedSarDeltaFromHalala(ft.priceDeltaHalala)})`,
      });
      continue;
    }
    const diffs: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];
    if (prev.nameAr !== ft.nameAr) {
      diffs.push("الاسم");
      beforeParts.push(prev.nameAr);
      afterParts.push(ft.nameAr);
    }
    if (prev.priceDeltaHalala !== ft.priceDeltaHalala) {
      diffs.push("فرق السعر");
      beforeParts.push(formatSignedSarDeltaFromHalala(prev.priceDeltaHalala));
      afterParts.push(formatSignedSarDeltaFromHalala(ft.priceDeltaHalala));
    }
    if (
      prev.minWallThicknessMm !== ft.minWallThicknessMm ||
      prev.maxWallThicknessMm !== ft.maxWallThicknessMm
    ) {
      diffs.push("نطاق السماكة");
      beforeParts.push(`${prev.minWallThicknessMm}–${prev.maxWallThicknessMm} مم`);
      afterParts.push(`${ft.minWallThicknessMm}–${ft.maxWallThicknessMm} مم`);
    }
    if (prev.linkedMaterialId !== ft.linkedMaterialId) {
      diffs.push("المادة المرتبطة");
      beforeParts.push(prev.linkedMaterialId ?? "بدون");
      afterParts.push(ft.linkedMaterialId ?? "بدون");
    }
    if (prev.status !== ft.status) {
      diffs.push(ft.status === "ARCHIVED" ? "أرشفة" : "إعادة تنشيط");
      beforeParts.push(prev.status);
      afterParts.push(ft.status);
      archivedOrReactivated += 1;
    }
    if (diffs.length > 0) {
      framesChanged += 1;
      entries.push({
        id: `diff-frame-mod-${ft.id}`,
        category: "FRAME_TRIM",
        entityCode: ft.code,
        entityLabelAr: `${ft.itemKind === "FRAME" ? "حلق" : "برواز"} ${ft.nameAr}`,
        changeKind:
          prev.status !== ft.status
            ? ft.status === "ARCHIVED"
              ? "ARCHIVED"
              : "REACTIVATED"
            : "MODIFIED",
        fieldSummaryAr: diffs.join("، "),
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }

  // 5. Materials
  const baseMats = new Map(base.materials.map((m) => [m.id, m]));
  for (const mat of target.materials) {
    const prev = baseMats.get(mat.id);
    if (!prev) {
      materialsChanged += 1;
      entries.push({
        id: `diff-mat-add-${mat.id}`,
        category: "MATERIAL",
        entityCode: mat.code,
        entityLabelAr: `مادة ${mat.nameAr}`,
        changeKind: "ADDED",
        fieldSummaryAr: "إضافة تعريف مادة جديد",
        beforeAr: "غير موجود",
        afterAr: `${mat.code} (${mat.unit})`,
      });
      continue;
    }
    const diffs: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];
    if (prev.nameAr !== mat.nameAr) {
      diffs.push("الاسم");
      beforeParts.push(prev.nameAr);
      afterParts.push(mat.nameAr);
    }
    if (prev.defaultWasteRate !== mat.defaultWasteRate) {
      diffs.push("نسبة الهالك الافتراضية");
      beforeParts.push(`${Math.round(prev.defaultWasteRate * 100)}%`);
      afterParts.push(`${Math.round(mat.defaultWasteRate * 100)}%`);
    }
    if (prev.unit !== mat.unit) {
      diffs.push("وحدة القياس");
      beforeParts.push(prev.unit);
      afterParts.push(mat.unit);
    }
    if (prev.status !== mat.status) {
      diffs.push(mat.status === "ARCHIVED" ? "أرشفة" : "إعادة تنشيط");
      beforeParts.push(prev.status);
      afterParts.push(mat.status);
      archivedOrReactivated += 1;
    }
    if (diffs.length > 0) {
      materialsChanged += 1;
      entries.push({
        id: `diff-mat-mod-${mat.id}`,
        category: "MATERIAL",
        entityCode: mat.code,
        entityLabelAr: `مادة ${mat.nameAr}`,
        changeKind:
          prev.status !== mat.status
            ? mat.status === "ARCHIVED"
              ? "ARCHIVED"
              : "REACTIVATED"
            : "MODIFIED",
        fieldSummaryAr: diffs.join("، "),
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }

  // 6. BOM Rules
  const baseBom = new Map(base.bomRules.map((r) => [r.id, r]));
  const targetBomIds = new Set(target.bomRules.map((r) => r.id));
  for (const r of target.bomRules) {
    const prev = baseBom.get(r.id);
    if (!prev) {
      bomRulesChanged += 1;
      entries.push({
        id: `diff-bom-add-${r.id}`,
        category: "BOM_RULE",
        entityCode: r.code,
        entityLabelAr: `قاعدة BOM: ${r.nameAr}`,
        changeKind: "ADDED",
        fieldSummaryAr: "إضافة قاعدة BOM جديدة",
        beforeAr: "غير موجودة",
        afterAr: `${r.formula} (هالك ${Math.round(r.wasteRate * 100)}%)`,
      });
      continue;
    }
    const diffs: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];
    if (prev.formula !== r.formula) {
      diffs.push("المعادلة");
      beforeParts.push(prev.formula);
      afterParts.push(r.formula);
    }
    if (prev.wasteRate !== r.wasteRate) {
      diffs.push("الهالك");
      beforeParts.push(`${Math.round(prev.wasteRate * 100)}%`);
      afterParts.push(`${Math.round(r.wasteRate * 100)}%`);
    }
    if (prev.materialId !== r.materialId) {
      diffs.push("المادة");
      beforeParts.push(prev.materialId);
      afterParts.push(r.materialId);
    }
    if (JSON.stringify(prev.conditions) !== JSON.stringify(r.conditions)) {
      diffs.push("شروط التطبيق");
      beforeParts.push(`${prev.conditions.length} شرط`);
      afterParts.push(`${r.conditions.length} شرط`);
    }
    if (prev.status !== r.status) {
      diffs.push(r.status === "ARCHIVED" ? "أرشفة" : "تنشيط");
      beforeParts.push(prev.status);
      afterParts.push(r.status);
      archivedOrReactivated += 1;
    }
    if (diffs.length > 0) {
      bomRulesChanged += 1;
      entries.push({
        id: `diff-bom-mod-${r.id}`,
        category: "BOM_RULE",
        entityCode: r.code,
        entityLabelAr: `قاعدة BOM: ${r.nameAr}`,
        changeKind: "MODIFIED",
        fieldSummaryAr: diffs.join("، "),
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }
  for (const prev of base.bomRules) {
    if (!targetBomIds.has(prev.id)) {
      bomRulesChanged += 1;
      entries.push({
        id: `diff-bom-rem-${prev.id}`,
        category: "BOM_RULE",
        entityCode: prev.code,
        entityLabelAr: `قاعدة BOM: ${prev.nameAr}`,
        changeKind: "REMOVED",
        fieldSummaryAr: "إزالة قاعدة من المسودة",
        beforeAr: prev.formula,
        afterAr: "محذوفة من المسودة",
      });
    }
  }

  // 7. Routings
  const baseRoutings = new Map(base.routingDefinitions.map((rt) => [rt.modelCode, rt]));
  for (const rt of target.routingDefinitions) {
    const prev = baseRoutings.get(rt.modelCode);
    const fmtSeq = (def: CatalogRoutingDefinition) =>
      [...def.stations]
        .sort((a, b) => a.order - b.order)
        .map((s) => `${STATION_META_BY_CODE[s.stationCode]?.shortNameAr ?? s.stationCode}(${s.referenceMinutes}د)`)
        .join(" ← ");
    if (!prev) {
      routingsChanged += 1;
      entries.push({
        id: `diff-route-add-${rt.modelCode}`,
        category: "ROUTING",
        entityCode: rt.modelCode,
        entityLabelAr: `مسار تصنيع ${rt.modelCode}`,
        changeKind: "ADDED",
        fieldSummaryAr: "تعريف مسار جديد",
        beforeAr: "غير معرّف",
        afterAr: fmtSeq(rt),
      });
      continue;
    }
    if (
      fmtSeq(prev) !== fmtSeq(rt) ||
      prev.allowCustomException !== rt.allowCustomException
    ) {
      routingsChanged += 1;
      entries.push({
        id: `diff-route-mod-${rt.modelCode}`,
        category: "ROUTING",
        entityCode: rt.modelCode,
        entityLabelAr: `مسار تصنيع ${rt.modelCode}`,
        changeKind: "MODIFIED",
        fieldSummaryAr: "تغيير ترتيب أو مدد المحطات",
        beforeAr: fmtSeq(prev),
        afterAr: fmtSeq(rt),
      });
    }
  }

  // 8. Compatibility Rules
  const baseCompat = new Map(base.compatibilityRules.map((c) => [c.id, c]));
  for (const c of target.compatibilityRules) {
    const prev = baseCompat.get(c.id);
    if (!prev || prev.compatible !== c.compatible || (prev.blockReasonAr ?? "") !== (c.blockReasonAr ?? "")) {
      compatibilityChanged += 1;
      entries.push({
        id: `diff-compat-${c.id}`,
        category: "COMPATIBILITY",
        entityCode: c.id,
        entityLabelAr: `توافق ${c.modelCode} × ${c.finishCode}`,
        changeKind: prev ? "MODIFIED" : "ADDED",
        fieldSummaryAr: "تعديل قاعدة توافق",
        beforeAr: prev ? (prev.compatible ? "متوافق" : "غير متوافق") : "افتراضي",
        afterAr: c.compatible ? "متوافق" : `غير متوافق (${c.blockReasonAr ?? "مانع فني"})`,
      });
    }
  }

  return {
    totalChanges: entries.length,
    modelsChanged,
    finishesChanged,
    locksChanged,
    framesChanged,
    materialsChanged,
    bomRulesChanged,
    routingsChanged,
    compatibilityChanged,
    archivedOrReactivated,
    entries,
  };
}

// ============================================================================
// 8. PRE-PUBLISH VALIDATION GATE (BLOCKS INVALID MODELS, FORMULAS, ROUTINGS, ARCHIVES)
// ============================================================================

export function validateCatalogForPublish(
  draft: CatalogSnapshotPayload,
  published: CatalogSnapshotPayload
): CatalogValidationError[] {
  const errors: CatalogValidationError[] = [];

  // 1. Model code uniqueness + archived code reuse prevention + non-negative base price
  const modelCodes = new Set<string>();
  const publishedModelById = new Map(published.models.map((m) => [m.id, m]));
  const archivedPublishedCodes = new Set(
    published.models.filter((m) => m.status === "ARCHIVED").map((m) => m.code.toUpperCase())
  );

  for (const m of draft.models) {
    const upper = m.code.trim().toUpperCase();
    if (!upper) {
      errors.push({
        id: `val-model-empty-${m.id}`,
        entityType: "MODEL",
        entityCode: m.id,
        severity: "blocking",
        messageAr: "رمز الموديل مطلوب.",
      });
    } else if (modelCodes.has(upper)) {
      errors.push({
        id: `val-model-dup-${upper}`,
        entityType: "MODEL",
        entityCode: upper,
        severity: "blocking",
        messageAr: `تكرار رمز الموديل «${upper}» غير مسموح به.`,
      });
    } else {
      modelCodes.add(upper);
    }

    if (!publishedModelById.has(m.id) && archivedPublishedCodes.has(upper)) {
      errors.push({
        id: `val-model-reuse-${upper}`,
        entityType: "MODEL",
        entityCode: upper,
        severity: "blocking",
        messageAr: `لا يسمح بإعادة استخدام رمز موديل مؤرشف (${upper}) لموديل جديد مختلف.`,
      });
    }

    if (!m.nameAr.trim()) {
      errors.push({
        id: `val-model-name-${m.id}`,
        entityType: "MODEL",
        entityCode: m.code,
        severity: "blocking",
        messageAr: `الاسم العربي مطلوب للموديل (${m.code}).`,
      });
    }

    if (!Number.isFinite(m.basePriceHalala) || m.basePriceHalala < 0) {
      errors.push({
        id: `val-model-price-${m.id}`,
        entityType: "MODEL",
        entityCode: m.code,
        severity: "blocking",
        messageAr: `لا يُقبل سعر أساسي سالب للموديل (${m.code}).`,
      });
    }
  }

  // 2. Material master uniqueness + unit safety
  const matCodes = new Set<string>();
  const matById = new Map<string, CatalogMaterialMasterItem>();
  for (const mat of draft.materials) {
    const upper = mat.code.trim().toUpperCase();
    if (matCodes.has(upper)) {
      errors.push({
        id: `val-mat-dup-${upper}`,
        entityType: "MATERIAL",
        entityCode: upper,
        severity: "blocking",
        messageAr: `تكرار رمز المادة «${upper}» ممنوع.`,
      });
    }
    matCodes.add(upper);
    matById.set(mat.id, mat);

    if (!Number.isFinite(mat.defaultWasteRate) || mat.defaultWasteRate < 0 || mat.defaultWasteRate > 0.5) {
      errors.push({
        id: `val-mat-waste-${mat.id}`,
        entityType: "MATERIAL",
        entityCode: mat.code,
        severity: "blocking",
        messageAr: `نسبة الهالك للمادة (${mat.code}) يجب أن تكون بين 0% و 50%.`,
      });
    }
  }

  // 3. Finishes validation (unique code, linked active DECORATIVE_FILMS material, no negative selling price)
  const finishCodes = new Set<string>();
  const minActiveModelPrice = Math.min(
    ...draft.models.filter((m) => m.status === "ACTIVE").map((m) => m.basePriceHalala),
    85000
  );
  for (const f of draft.finishes) {
    const lower = f.code.trim().toLowerCase();
    if (finishCodes.has(lower)) {
      errors.push({
        id: `val-finish-dup-${lower}`,
        entityType: "FINISH",
        entityCode: f.sku,
        severity: "blocking",
        messageAr: `تكرار رمز اللون «${f.code}» ممنوع.`,
      });
    }
    finishCodes.add(lower);

    const linkedMat = matById.get(f.linkedMaterialId);
    if (!linkedMat) {
      errors.push({
        id: `val-finish-mat-${f.id}`,
        entityType: "FINISH",
        entityCode: f.sku,
        severity: "blocking",
        messageAr: `اللون «${f.nameAr}» مرتبط بمادة غير موجودة (${f.linkedMaterialId}).`,
      });
    } else if (f.status === "ACTIVE" && linkedMat.status === "ARCHIVED") {
      errors.push({
        id: `val-finish-mat-arch-${f.id}`,
        entityType: "FINISH",
        entityCode: f.sku,
        severity: "blocking",
        messageAr: `لا يمكن نشر اللون النشط «${f.nameAr}» بينما مادته المرتبطة (${linkedMat.code}) مؤرشفة.`,
      });
    } else if (linkedMat.category !== "DECORATIVE_FILMS") {
      errors.push({
        id: `val-finish-mat-cat-${f.id}`,
        entityType: "FINISH",
        entityCode: f.sku,
        severity: "warning",
        messageAr: `المادة المرتبطة باللون «${f.nameAr}» (${linkedMat.code}) ليست ضمن تصنيف أفلام التشطيب.`,
      });
    }

    if (f.status === "ACTIVE" && minActiveModelPrice + f.priceDeltaHalala <= 0) {
      errors.push({
        id: `val-finish-negprice-${f.id}`,
        entityType: "PRICING",
        entityCode: f.sku,
        severity: "blocking",
        messageAr: `فرق السعر السالب للون «${f.nameAr}» يؤدي إلى سعر بيع نهائي سالب أو صفري.`,
      });
    }
  }

  // 4. Locks validation
  const lockCodes = new Set<string>();
  for (const l of draft.locks) {
    const upper = l.code.trim().toUpperCase();
    if (lockCodes.has(upper)) {
      errors.push({
        id: `val-lock-dup-${upper}`,
        entityType: "LOCK",
        entityCode: upper,
        severity: "blocking",
        messageAr: `تكرار رمز القفل «${upper}» ممنوع.`,
      });
    }
    lockCodes.add(upper);

    const linkedMat = matById.get(l.linkedMaterialId);
    if (!linkedMat) {
      errors.push({
        id: `val-lock-mat-${l.id}`,
        entityType: "LOCK",
        entityCode: l.code,
        severity: "blocking",
        messageAr: `القفل «${l.nameAr}» مرتبط بمادة مجهولة (${l.linkedMaterialId}).`,
      });
    } else if (l.status === "ACTIVE" && linkedMat.status === "ARCHIVED") {
      errors.push({
        id: `val-lock-mat-arch-${l.id}`,
        entityType: "LOCK",
        entityCode: l.code,
        severity: "blocking",
        messageAr: `القفل النشط «${l.nameAr}» يعتمد على مادة مؤرشفة (${linkedMat.code}) — عالج التبعية قبل النشر.`,
      });
    }
  }

  // 5. Frames & Trims validation
  const ftCodes = new Set<string>();
  for (const ft of draft.framesAndTrims) {
    const upper = ft.code.trim().toUpperCase();
    if (ftCodes.has(upper)) {
      errors.push({
        id: `val-ft-dup-${upper}`,
        entityType: "FRAME_TRIM",
        entityCode: upper,
        severity: "blocking",
        messageAr: `تكرار رمز الحلق/البرواز «${upper}» ممنوع.`,
      });
    }
    ftCodes.add(upper);

    if (
      ft.minWallThicknessMm < 0 ||
      ft.maxWallThicknessMm < ft.minWallThicknessMm ||
      ft.maxWallThicknessMm > 300
    ) {
      errors.push({
        id: `val-ft-range-${ft.id}`,
        entityType: "FRAME_TRIM",
        entityCode: ft.code,
        severity: "blocking",
        messageAr: `نطاق سماكة الجدار غير منطقي للمكون «${ft.nameAr}» (${ft.minWallThicknessMm}–${ft.maxWallThicknessMm} مم).`,
      });
    }

    if (ft.linkedMaterialId) {
      const linkedMat = matById.get(ft.linkedMaterialId);
      if (!linkedMat) {
        errors.push({
          id: `val-ft-mat-${ft.id}`,
          entityType: "FRAME_TRIM",
          entityCode: ft.code,
          severity: "blocking",
          messageAr: `المكون «${ft.nameAr}» مرتبط بمادة غير معرّفة (${ft.linkedMaterialId}).`,
        });
      } else if (ft.status === "ACTIVE" && linkedMat.status === "ARCHIVED") {
        errors.push({
          id: `val-ft-mat-arch-${ft.id}`,
          entityType: "FRAME_TRIM",
          entityCode: ft.code,
          severity: "blocking",
          messageAr: `المكون النشط «${ft.nameAr}» يعتمد على مادة مؤرشفة (${linkedMat.code}).`,
        });
      }
    }
  }

  // 6. BOM Rules validation (active rules must reference active materials AND parse/evaluate cleanly!)
  for (const rule of draft.bomRules) {
    if (rule.status !== "ACTIVE") continue;
    const mat = matById.get(rule.materialId);
    if (!mat) {
      errors.push({
        id: `val-bom-mat-${rule.id}`,
        entityType: "BOM_RULE",
        entityCode: rule.code,
        severity: "blocking",
        messageAr: `قاعدة BOM «${rule.nameAr} (${rule.code})» تشير إلى مادة غير موجودة (${rule.materialId}).`,
      });
    } else if (mat.status === "ARCHIVED") {
      errors.push({
        id: `val-bom-mat-arch-${rule.id}`,
        entityType: "BOM_RULE",
        entityCode: rule.code,
        severity: "blocking",
        messageAr: `لا يمكن النشر: المادة (${mat.code} — ${mat.nameAr}) مؤرشفة لكنها لا تزال مستخدمة في قاعدة BOM نشطة (${rule.code}).`,
      });
    }

    const parsed = parseBomFormula(rule.formula);
    if (!parsed.valid) {
      errors.push({
        id: `val-bom-parse-${rule.id}`,
        entityType: "BOM_RULE",
        entityCode: rule.code,
        severity: "blocking",
        messageAr: `معادلة قاعدة BOM (${rule.code}) غير صالحة: ${parsed.errorAr}`,
      });
    } else {
      const testEval = evaluateBomFormula(rule.formula, {
        door_count: 20,
        width_mm: 900,
        height_mm: 2100,
        wall_thickness_mm: 150,
        waste_rate: rule.wasteRate,
        leaf_area_sqm: 1.89,
      });
      if (!testEval.valid) {
        errors.push({
          id: `val-bom-eval-${rule.id}`,
          entityType: "BOM_RULE",
          entityCode: rule.code,
          severity: "blocking",
          messageAr: `فشل التحقق الحسابي لقاعدة BOM (${rule.code}): ${testEval.errorAr}`,
        });
      }
    }
  }

  // 7. Routing validation for every active model
  const routingByModel = new Map(
    draft.routingDefinitions.map((rt) => [rt.modelCode, rt])
  );
  for (const m of draft.models) {
    if (m.status !== "ACTIVE") continue;
    const rt = routingByModel.get(m.code);
    if (!rt) {
      errors.push({
        id: `val-route-missing-${m.code}`,
        entityType: "ROUTING",
        entityCode: m.code,
        severity: "blocking",
        messageAr: `الموديل النشط «${m.nameAr} (${m.code})» لا يمتلك مسار تصنيع معرّفاً.`,
      });
      continue;
    }
    const res = validateModelRouting(rt);
    if (!res.isValid) {
      for (const issue of res.issues) {
        errors.push({
          id: `val-route-${m.code}-${issue.stationCode}-${errors.length}`,
          entityType: "ROUTING",
          entityCode: m.code,
          severity: "blocking",
          messageAr: `مسار الموديل (${m.code}): ${issue.messageAr}`,
        });
      }
    }
  }

  // 8. Compatibility matrix duplicate pair guard
  const compatPairs = new Set<string>();
  for (const c of draft.compatibilityRules) {
    const key = `${c.modelCode}::${c.finishCode}`;
    if (compatPairs.has(key)) {
      errors.push({
        id: `val-compat-dup-${key}`,
        entityType: "COMPATIBILITY",
        entityCode: key,
        severity: "blocking",
        messageAr: `توجد قاعدة توافق مكررة للزوج (${key}).`,
      });
    }
    compatPairs.add(key);
  }

  return errors;
}

// ============================================================================
// 9. DERIVED OVERVIEW KPIS & DEPENDENCY GRAPH
// ============================================================================

export function computeCatalogOverviewKpis(
  published: CatalogSnapshotPayload,
  draft: CatalogSnapshotPayload
): {
  kpis: CatalogOverviewKpis;
  diff: CatalogDiffSummary;
  validationErrors: CatalogValidationError[];
} {
  const diff = computeCatalogDiff(published, draft);
  const validationErrors = validateCatalogForPublish(draft, published);

  const archivedCount =
    draft.models.filter((m) => m.status === "ARCHIVED").length +
    draft.finishes.filter((f) => f.status === "ARCHIVED").length +
    draft.locks.filter((l) => l.status === "ARCHIVED").length +
    draft.framesAndTrims.filter((ft) => ft.status === "ARCHIVED").length +
    draft.materials.filter((m) => m.status === "ARCHIVED").length;

  return {
    kpis: {
      publishedActiveModels: published.models.filter((m) => m.status === "ACTIVE").length,
      publishedActiveFinishes: published.finishes.filter((f) => f.status === "ACTIVE").length,
      activeLocks: draft.locks.filter((l) => l.status === "ACTIVE").length,
      activeFramesAndTrims: draft.framesAndTrims.filter((f) => f.status === "ACTIVE").length,
      definedMaterials: draft.materials.length,
      unpublishedChangesCount: diff.totalChanges,
      archivedItemsCount: archivedCount,
      blockingValidationErrorsCount: validationErrors.filter((e) => e.severity === "blocking").length,
    },
    diff,
    validationErrors,
  };
}

export function getMaterialDependencies(
  snapshot: CatalogSnapshotPayload,
  materialId: string
): {
  bomRules: CatalogBomRule[];
  finishes: CatalogFinishItem[];
  locks: CatalogSnapshotPayload["locks"];
  framesAndTrims: CatalogSnapshotPayload["framesAndTrims"];
  totalActiveDependents: number;
} {
  const bomRules = snapshot.bomRules.filter(
    (r) => r.materialId === materialId && r.status === "ACTIVE"
  );
  const finishes = snapshot.finishes.filter(
    (f) => f.linkedMaterialId === materialId && f.status === "ACTIVE"
  );
  const locks = snapshot.locks.filter(
    (l) => l.linkedMaterialId === materialId && l.status === "ACTIVE"
  );
  const framesAndTrims = snapshot.framesAndTrims.filter(
    (ft) => ft.linkedMaterialId === materialId && ft.status === "ACTIVE"
  );
  return {
    bomRules,
    finishes,
    locks,
    framesAndTrims,
    totalActiveDependents:
      bomRules.length + finishes.length + locks.length + framesAndTrims.length,
  };
}

export function getModelCompatibleFinishesCount(
  snapshot: CatalogSnapshotPayload,
  modelCode: string
): number {
  let count = 0;
  for (const f of snapshot.finishes) {
    if (f.status !== "ACTIVE") continue;
    const rule = findCompatibilityRule(snapshot.compatibilityRules, modelCode, f.code);
    if (rule.compatible) count += 1;
  }
  return count;
}

export function getModelBomRulesCount(
  snapshot: CatalogSnapshotPayload,
  modelCode: string
): number {
  return snapshot.bomRules.filter((r) => {
    if (r.status !== "ACTIVE") return false;
    const modelCond = r.conditions.find((c) => c.field === "modelCode");
    if (!modelCond) return true;
    if (modelCond.operator === "eq") return String(modelCond.value) === modelCode;
    if (modelCond.operator === "neq") return String(modelCond.value) !== modelCode;
    if (modelCond.operator === "in" && Array.isArray(modelCond.value)) {
      return modelCond.value.includes(modelCode);
    }
    return true;
  }).length;
}

// ============================================================================
// 10. JSON EXPORT & IMPORT VALIDATION (ZERO SILENT OVERWRITES OR DUPLICATES)
// ============================================================================

export function buildCatalogExportBundle(params: {
  exportedAt: string;
  currentPublishedVersion: string;
  includesDraft: boolean;
  publishedSnapshot: CatalogSnapshotPayload;
  draftSnapshot: CatalogSnapshotPayload;
  versions: CatalogVersionRecordDto[];
  auditEvents: CatalogAuditEventDto[];
}): CatalogExportBundle {
  return {
    schemaVersion: CATALOG_STUDIO_SCHEMA_VERSION,
    exportedAt: params.exportedAt,
    catalogVersion: params.currentPublishedVersion,
    includesDraft: params.includesDraft,
    publishedSnapshot: params.publishedSnapshot,
    ...(params.includesDraft ? { draftSnapshot: params.draftSnapshot } : {}),
    publishedVersions: params.versions.map((v) => ({
      versionCode: v.versionCode,
      previousVersionCode: v.previousVersionCode,
      status: v.status,
      summaryAr: v.summaryAr,
      publishedBy: v.publishedBy,
      publishedAt: v.publishedAt,
    })),
    auditEvents: params.auditEvents,
  };
}

export function validateCatalogImportJson(
  rawJsonText: string,
  currentPublished: CatalogSnapshotPayload,
  currentDraft: CatalogSnapshotPayload
): CatalogImportValidationPreview {
  const emptyCounts = {
    models: 0,
    finishes: 0,
    locks: 0,
    framesAndTrims: 0,
    materials: 0,
    bomRules: 0,
    routings: 0,
    compatibilityRules: 0,
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return {
      valid: false,
      schemaVersion: null,
      sourceCatalogVersion: null,
      counts: emptyCounts,
      errors: ["ملف JSON غير صالح الصياغة ولا يمكن تحليله."],
      warnings: [],
      conflicts: [],
      diffFromCurrentDraft: null,
      normalizedDraftSnapshot: null,
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      valid: false,
      schemaVersion: null,
      sourceCatalogVersion: null,
      counts: emptyCounts,
      errors: ["بنية ملف الاستيراد يجب أن تكون كائن JSON متكامل."],
      warnings: [],
      conflicts: [],
      diffFromCurrentDraft: null,
      normalizedDraftSnapshot: null,
    };
  }

  const obj = parsed as Record<string, unknown>;
  const errors: string[] = [];
  const warnings: string[] = [];
  const conflicts: string[] = [];

  const schemaVersion = typeof obj.schemaVersion === "string" ? obj.schemaVersion : null;
  if (schemaVersion !== CATALOG_STUDIO_SCHEMA_VERSION) {
    errors.push(
      `إصدار المخطط (${schemaVersion ?? "غير محدد"}) غير مطابق للإصدار المدعوم (${CATALOG_STUDIO_SCHEMA_VERSION}).`
    );
  }

  // Prefer draftSnapshot if included, otherwise publishedSnapshot, otherwise top-level arrays
  const sourceSnapshotRaw =
    (obj.draftSnapshot && typeof obj.draftSnapshot === "object"
      ? obj.draftSnapshot
      : obj.publishedSnapshot && typeof obj.publishedSnapshot === "object"
        ? obj.publishedSnapshot
        : obj) as Record<string, unknown>;

  const requiredArrays = [
    "models",
    "finishes",
    "locks",
    "framesAndTrims",
    "materials",
    "bomRules",
    "routingDefinitions",
    "compatibilityRules",
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(sourceSnapshotRaw[key])) {
      errors.push(`الحقل الإلزامي «${key}» مفقود أو ليس مصفوفة صالحة.`);
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      schemaVersion,
      sourceCatalogVersion:
        typeof obj.catalogVersion === "string" ? obj.catalogVersion : null,
      counts: emptyCounts,
      errors,
      warnings,
      conflicts,
      diffFromCurrentDraft: null,
      normalizedDraftSnapshot: null,
    };
  }

  const candidateSnapshot: CatalogSnapshotPayload = {
    versionCode:
      typeof sourceSnapshotRaw.versionCode === "string"
        ? sourceSnapshotRaw.versionCode
        : typeof obj.catalogVersion === "string"
          ? obj.catalogVersion
          : currentDraft.versionCode,
    models: sourceSnapshotRaw.models as CatalogModelItem[],
    finishes: sourceSnapshotRaw.finishes as CatalogFinishItem[],
    locks: sourceSnapshotRaw.locks as CatalogSnapshotPayload["locks"],
    framesAndTrims:
      sourceSnapshotRaw.framesAndTrims as CatalogSnapshotPayload["framesAndTrims"],
    materials: sourceSnapshotRaw.materials as CatalogMaterialMasterItem[],
    bomRules: sourceSnapshotRaw.bomRules as CatalogBomRule[],
    routingDefinitions:
      sourceSnapshotRaw.routingDefinitions as CatalogRoutingDefinition[],
    compatibilityRules:
      sourceSnapshotRaw.compatibilityRules as CatalogCompatibilityRule[],
    pricingPolicy:
      sourceSnapshotRaw.pricingPolicy && typeof sourceSnapshotRaw.pricingPolicy === "object"
        ? (sourceSnapshotRaw.pricingPolicy as CatalogSnapshotPayload["pricingPolicy"])
        : currentDraft.pricingPolicy,
  };

  // Validate all domain invariants (unique codes, refs, safe BOM formulas, valid 5-station routings!)
  const domainErrors = validateCatalogForPublish(candidateSnapshot, currentPublished);
  for (const de of domainErrors) {
    if (de.severity === "blocking") {
      errors.push(de.messageAr);
    } else {
      warnings.push(de.messageAr);
    }
  }

  // Check if any image metadata is non-embedded local reference
  for (const m of candidateSnapshot.models) {
    if (m.customImageName && !m.customImageDataUrl) {
      warnings.push(
        `الموديل (${m.code}) يشير إلى صورة محلية (${m.customImageName}) غير مضمّنة داخل JSON — سيُعرض الرسم SVG التوضيحي بدلاً منها.`
      );
    }
  }

  // Compute diff & explicit conflicts vs current draft
  const diff = computeCatalogDiff(currentDraft, candidateSnapshot);
  for (const entry of diff.entries) {
    conflicts.push(`${entry.entityLabelAr}: ${entry.fieldSummaryAr} (${entry.beforeAr} ← ${entry.afterAr})`);
  }

  return {
    valid: errors.length === 0,
    schemaVersion,
    sourceCatalogVersion:
      typeof obj.catalogVersion === "string" ? obj.catalogVersion : candidateSnapshot.versionCode,
    counts: {
      models: candidateSnapshot.models.length,
      finishes: candidateSnapshot.finishes.length,
      locks: candidateSnapshot.locks.length,
      framesAndTrims: candidateSnapshot.framesAndTrims.length,
      materials: candidateSnapshot.materials.length,
      bomRules: candidateSnapshot.bomRules.length,
      routings: candidateSnapshot.routingDefinitions.length,
      compatibilityRules: candidateSnapshot.compatibilityRules.length,
    },
    errors,
    warnings,
    conflicts,
    diffFromCurrentDraft: diff,
    normalizedDraftSnapshot: errors.length === 0 ? candidateSnapshot : null,
  };
}
