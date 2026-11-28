import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LEAF_TYPES,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
  CPQ_VAT_RATE,
  getEffectiveLeafType,
} from "./config";
import { computeDoorGeometry } from "./geometry";
import {
  mapCpqFrameToCatalogCode,
  type PublishedCatalogRuntimeContext,
} from "./published-catalog-bridge";
import type { PublishedRulesRuntimeContext } from "@/domain/rules-studio/published-rules-bridge";
import type {
  BomItem,
  CpqDraft,
  CpqOrderLine,
  DraftBomSummaryItem,
  DraftEvaluation,
  LineEvaluation,
  UnitPriceBreakdown,
  ValidationMessage,
} from "./types";
import { validateOrderLine } from "./validator";

/**
 * Computes halala-safe unit and line pricing from configuration.
 * Uses integer halala arithmetic to guarantee consistent 2-decimal SAR rounding.
 */
export function calculateLinePricing(
  line: CpqOrderLine,
  hasBlockingErrors: boolean,
  publishedCatalog?: PublishedCatalogRuntimeContext | null
): UnitPriceBreakdown {
  const cfg = line.configuration;
  const leafType = getEffectiveLeafType(cfg);
  const isDouble = leafType === "double";
  const modelDef = CPQ_MODELS[cfg.model];
  const colorDef = CPQ_COLORS[cfg.color];
  const frameDef = CPQ_FRAME_OPTIONS[cfg.frameOption];
  const archDef = CPQ_ARCHITRAVE_OPTIONS[cfg.architraveOption];
  const lockDef = CPQ_LOCK_OPTIONS[cfg.lockType];

  const pubModel = publishedCatalog?.modelsByCode[cfg.model];
  const pubFinish = publishedCatalog?.finishesByCode[cfg.color];
  const pubLock = publishedCatalog?.locksByCpqCode[cfg.lockType];
  const pubFrame = publishedCatalog
    ? publishedCatalog.framesByCatalogCode[
        mapCpqFrameToCatalogCode(cfg.frameOption, cfg.wallThicknessMm)
      ]
    : undefined;
  const pubArch = publishedCatalog?.architravesByCpqCode[cfg.architraveOption];

  const modelBaseHalala = pubModel ? pubModel.basePriceHalala : modelDef.basePriceHalala;
  const doubleLeafHalala = CPQ_LEAF_TYPES[leafType].surchargeHalala;
  const effectiveColorDelta = pubFinish ? pubFinish.priceDeltaHalala : colorDef.priceDeltaHalala;
  const colorDeltaHalala = isDouble ? effectiveColorDelta * 2 : effectiveColorDelta;
  const frameHalala = pubFrame ? pubFrame.priceDeltaHalala : frameDef.priceHalala;
  const architraveHalala = pubArch ? pubArch.priceDeltaHalala : archDef.priceHalala;
  const lockHalala = pubLock ? pubLock.priceDeltaHalala : lockDef.priceDeltaHalala;

  // Deterministic size surcharge for wider/taller valid architectural openings
  let sizeSurchargeHalala = 0;
  const wideThreshold = isDouble
    ? 1600
    : (publishedCatalog?.pricingPolicy.oversizedWidthThresholdMm ?? 1000);
  const tallThreshold = publishedCatalog?.pricingPolicy.oversizedHeightThresholdMm ?? 2200;
  if (Number.isFinite(cfg.openingWidthMm) && cfg.openingWidthMm > wideThreshold) {
    sizeSurchargeHalala +=
      publishedCatalog?.pricingPolicy.oversizedWidthSurchargeHalala ?? 12000;
  }
  if (Number.isFinite(cfg.openingHeightMm) && cfg.openingHeightMm > tallThreshold) {
    sizeSurchargeHalala += isDouble
      ? 20000
      : (publishedCatalog?.pricingPolicy.oversizedHeightSurchargeHalala ?? 14000);
  }
  if (
    !pubFrame &&
    cfg.frameOption === "with_frame" &&
    Number.isFinite(cfg.wallThicknessMm) &&
    cfg.wallThicknessMm > 180
  ) {
    sizeSurchargeHalala += 7500; // +75.00 SAR for wide wall jamb extension (fallback mode)
  }

  const unitTotalHalala =
    modelBaseHalala +
    doubleLeafHalala +
    colorDeltaHalala +
    frameHalala +
    architraveHalala +
    lockHalala +
    sizeSurchargeHalala;

  const safeQty =
    Number.isFinite(line.quantity) && Number.isInteger(line.quantity) && line.quantity > 0
      ? line.quantity
      : 0;

  return {
    modelBaseHalala,
    doubleLeafHalala,
    colorDeltaHalala,
    frameHalala,
    architraveHalala,
    lockHalala,
    sizeSurchargeHalala,
    unitTotalHalala,
    lineTotalHalala: unitTotalHalala * safeQty,
    isConditional: hasBlockingErrors,
  };
}

/**
 * Computes illustrative Bill of Materials (BOM) for one door unit and full line quantity.
 * Matches canonical reference for 900x2100 FLAT single leaf with frame & both-side architraves:
 * Hinges = 4 pcs, Lock = 1 pc, Architraves = 5 pcs, Anti-vibration Rubber = 6 meters.
 * For Double Leaf: doubles hinges (8 or 10 pcs), adds Flush Bolts + Center Astragal + 2nd glass insert if GLASS-S.
 */
export function calculateLineBom(line: CpqOrderLine): BomItem[] {
  const cfg = line.configuration;
  const isDouble = getEffectiveLeafType(cfg) === "double";
  const safeQty =
    Number.isFinite(line.quantity) && Number.isInteger(line.quantity) && line.quantity > 0
      ? line.quantity
      : 1;

  const items: BomItem[] = [];

  // 1. Hinges (4 per leaf standard; 5 per leaf if tall >2300mm or special heavy lock)
  const hingesPerLeaf =
    cfg.openingHeightMm > 2300 || cfg.lockType === "special_heavy" ? 5 : 4;
  const hingeCount = isDouble ? hingesPerLeaf * 2 : hingesPerLeaf;
  items.push({
    code: "BOM-HINGE",
    nameAr: "مفصلات ستانلس ستيل",
    detailAr: isDouble
      ? `${hingeCount} مفصلات (${hingesPerLeaf} لكل ضلفة في الباب المزدوج)`
      : hingeCount === 5
        ? "5 مفصلات معززة للارتفاع أو الخدمة الشاقة"
        : "4 مفصلات قياسية مقاومة للصدأ",
    unitAr: "قطعة",
    qtyPerUnit: hingeCount,
    qtyForLine: hingeCount * safeQty,
    canvasPart: "hinges",
  });

  // 2. Lock
  const lockDef = CPQ_LOCK_OPTIONS[cfg.lockType];
  items.push({
    code: `BOM-LOCK-${cfg.lockType.toUpperCase()}`,
    nameAr: lockDef.nameAr,
    detailAr: isDouble ? `${lockDef.shortAr} (على الضلفة الرئيسية)` : lockDef.shortAr,
    unitAr: "قطعة",
    qtyPerUnit: 1,
    qtyForLine: 1 * safeQty,
    canvasPart: "lock",
  });

  // 2b. Double-Leaf Hardware (Concealed Flush Bolts + Center Astragal Strip)
  if (isDouble) {
    items.push({
      code: "BOM-FLUSH-BOLT",
      nameAr: "طقم ترابس تثبيت مخفية (للضلفة الثانوية)",
      detailAr: "ترباس علوي وسفلي ستانلس ستيل لتثبيت الضلفة الثانوية",
      unitAr: "طقم",
      qtyPerUnit: 1,
      qtyForLine: 1 * safeQty,
      canvasPart: "lock",
    });
    items.push({
      code: "BOM-ASTRAGAL",
      nameAr: "شريحة التقاء وسطية (T-Astragal WPC)",
      detailAr: "مانع ضوء وفراغ مطابق للتشطيب بين الضلفتين",
      unitAr: "قطعة",
      qtyPerUnit: 1,
      qtyForLine: 1 * safeQty,
      canvasPart: "leaf",
    });
  }

  // 3. Frame (only when included)
  if (cfg.frameOption === "with_frame") {
    items.push({
      code: "BOM-FRAME-WPC",
      nameAr: isDouble ? "طقم حلق WPC عريض (ضلفتان)" : "طقم حلق WPC مقاوم للرطوبة",
      detailAr: `ملائم لسماكة جدار ${Math.max(0, Math.round(cfg.wallThicknessMm || 0))} مم`,
      unitAr: "طقم",
      qtyPerUnit: 1,
      qtyForLine: 1 * safeQty,
      canvasPart: "frame",
    });
  }

  // 4. Architraves (excluded when none!)
  const archDef = CPQ_ARCHITRAVE_OPTIONS[cfg.architraveOption];
  if (archDef.piecesPerDoor > 0) {
    items.push({
      code: "BOM-ARCHITRAVE",
      nameAr: "براويز WPC مطابقة للتشطيب",
      detailAr: archDef.nameAr,
      unitAr: "قطعة",
      qtyPerUnit: archDef.piecesPerDoor,
      qtyForLine: archDef.piecesPerDoor * safeQty,
      canvasPart: "architraves",
    });
  }

  // 5. Anti-vibration EPDM rubber seal (perimeter-derived when frame is included; 6m for 900x2100)
  if (cfg.frameOption === "with_frame") {
    const safeW = Number.isFinite(cfg.openingWidthMm) && cfg.openingWidthMm > 0 ? cfg.openingWidthMm : 900;
    const safeH = Number.isFinite(cfg.openingHeightMm) && cfg.openingHeightMm > 0 ? cfg.openingHeightMm : 2100;
    const perimeterMeters = (safeW + 2 * safeH) / 1000;
    const rubberMetersPerUnit = Math.max(4, Math.ceil(perimeterMeters * 1.15));
    items.push({
      code: "BOM-RUBBER",
      nameAr: "ربر مانع للاهتزاز والصوت (EPDM)",
      detailAr: "محيط الحلق الثلاثي مع هامش تركيب تقديري",
      unitAr: "متر",
      qtyPerUnit: rubberMetersPerUnit,
      qtyForLine: rubberMetersPerUnit * safeQty,
      canvasPart: "rubber",
    });
  }

  // 6. Frosted Safety Glass (1 unit for single, 2 units for double leaf!)
  if (CPQ_MODELS[cfg.model].hasGlassInsert) {
    const glassUnits = isDouble ? 2 : 1;
    items.push({
      code: "BOM-GLASS-FROSTED",
      nameAr: "شريحة زجاج أمان مصنفر (GLASS-S)",
      detailAr: isDouble
        ? "شريحتا زجاج مقسّى مصنفر 6 مم (واحدة لكل ضلفة)"
        : "زجاج مقسّى مصنفر بسماكة 6 مم مع إطار تثبيت",
      unitAr: "وحدة",
      qtyPerUnit: glassUnits,
      qtyForLine: glassUnits * safeQty,
      canvasPart: "glass",
    });
  }

  return items;
}

export function evaluateOrderLine(
  line: CpqOrderLine,
  publishedCatalog?: PublishedCatalogRuntimeContext | null,
  publishedRules?: PublishedRulesRuntimeContext | null
): LineEvaluation {
  const messages: ValidationMessage[] = validateOrderLine(
    line,
    publishedCatalog,
    publishedRules
  );
  const blockingCount = messages.filter((m) => m.severity === "blocking").length;
  const warningCount = messages.filter((m) => m.severity === "warning").length;
  const infoCount = messages.filter((m) => m.severity === "info").length;

  const status: LineEvaluation["status"] =
    blockingCount > 0 ? "blocking" : warningCount > 0 ? "warning" : "valid";

  const geometry = computeDoorGeometry(line.configuration);
  const pricing = calculateLinePricing(line, blockingCount > 0, publishedCatalog);
  const bom = calculateLineBom(line);

  return {
    lineId: line.lineId,
    status,
    blockingCount,
    warningCount,
    infoCount,
    messages,
    geometry,
    pricing,
    bom,
  };
}

/**
 * Evaluates the entire draft from a single source of truth so sidebar, canvas,
 * pricing bar, validation panel, and wizard steps can never contradict each other.
 */
export function evaluateDraft(
  draft: CpqDraft,
  publishedCatalog?: PublishedCatalogRuntimeContext | null,
  publishedRules?: PublishedRulesRuntimeContext | null
): DraftEvaluation {
  const lineEvaluations: Record<string, LineEvaluation> = {};
  const bomTotalsMap = new Map<string, DraftBomSummaryItem>();

  let totalUnits = 0;
  let blockingLinesCount = 0;
  let totalBlockingCount = 0;
  let totalWarningCount = 0;
  let subtotalHalala = 0;

  for (const line of draft.lines) {
    const evalResult = evaluateOrderLine(line, publishedCatalog, publishedRules);
    lineEvaluations[line.lineId] = evalResult;

    const safeQty =
      Number.isFinite(line.quantity) && Number.isInteger(line.quantity) && line.quantity > 0
        ? line.quantity
        : 0;

    totalUnits += safeQty;
    if (evalResult.blockingCount > 0) {
      blockingLinesCount += 1;
    }
    totalBlockingCount += evalResult.blockingCount;
    totalWarningCount += evalResult.warningCount;
    subtotalHalala += evalResult.pricing.lineTotalHalala;

    for (const item of evalResult.bom) {
      const key = `${item.code}__${item.unitAr}`;
      const existing = bomTotalsMap.get(key);
      if (existing) {
        existing.totalQty += item.qtyForLine;
      } else {
        bomTotalsMap.set(key, {
          code: item.code,
          nameAr: item.nameAr,
          unitAr: item.unitAr,
          totalQty: item.qtyForLine,
        });
      }
    }
  }

  const effectiveVatRate = publishedCatalog?.pricingPolicy.vatRate ?? CPQ_VAT_RATE;
  const vatHalala = Math.round(subtotalHalala * effectiveVatRate);
  const grandTotalHalala = subtotalHalala + vatHalala;

  return {
    catalogVersion: publishedCatalog?.catalogVersion ?? draft.catalogVersion ?? null,
    lineEvaluations,
    totalLines: draft.lines.length,
    totalUnits,
    blockingLinesCount,
    totalBlockingCount,
    totalWarningCount,
    subtotalHalala,
    vatHalala,
    grandTotalHalala,
    isConditionalTotal: totalBlockingCount > 0,
    bomSummary: Array.from(bomTotalsMap.values()),
  };
}
