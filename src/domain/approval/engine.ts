import { CPQ_LIMITS, CPQ_VAT_RATE } from "@/domain/cpq/config";
import {
  evaluatePublishedCatalogBomForDoorLine,
  type PublishedCatalogRuntimeContext,
} from "@/domain/cpq/published-catalog-bridge";
import type { ValidationMessage } from "@/domain/cpq/types";
import { validateOrderLine } from "@/domain/cpq/validator";
import { APPROVAL_BOM_RULES, APPROVAL_ROLE_META } from "./config";
import {
  APPROVAL_SCHEMA_VERSION,
  type ApprovalLineItem,
  type ApprovalMaterialStockDto,
  type ApprovalOrderDto,
  type ApprovalPaymentSummary,
  type ApprovalReadinessEvaluation,
  type ApprovalRoleKey,
  type BomAvailabilitySummary,
  type MaterialRequirementEval,
  type PaymentEvaluationSummary,
  type TechnicalEvaluationSummary,
  type UnusualDimensionDiagnostic,
} from "./types";

/**
 * Centralized Rounding Rules (Section 12):
 * - Piece materials: ALWAYS round UP to whole pieces (Math.ceil) so waste rounding never under-allocates!
 * - Meter materials: Round UP to nearest 0.1 meter for precision.
 */
export function roundMaterialQuantity(value: number, isPieceUnit: boolean): number {
  if (value <= 0) return 0;
  if (isPieceUnit) {
    return Math.ceil(value - 1e-9);
  }
  return Math.ceil((value - 1e-9) * 10) / 10;
}

/**
 * Evaluates ALL order lines live using Screen 03's central validateOrderLine engine.
 * NEVER trusts pre-stored "valid" flags and NEVER auto-corrects customer specs!
 */
export function evaluateOrderTechnicalRules(
  lines: ApprovalLineItem[],
  publishedCatalog?: PublishedCatalogRuntimeContext | null
): TechnicalEvaluationSummary {
  const messagesByLine: Record<string, ValidationMessage[]> = {};
  const allFindings: Array<{ lineId: string; message: ValidationMessage }> = [];
  const unusualDimensions: UnusualDimensionDiagnostic[] = [];

  let validLinesCount = 0;
  let warningLinesCount = 0;
  let blockingLinesCount = 0;
  let totalBlockingErrors = 0;
  let totalWarnings = 0;

  for (const line of lines) {
    const msgs = validateOrderLine(line, publishedCatalog);
    messagesByLine[line.lineId] = msgs;

    const blocking = msgs.filter((m) => m.severity === "blocking");
    const warnings = msgs.filter((m) => m.severity === "warning");

    totalBlockingErrors += blocking.length;
    totalWarnings += warnings.length;

    if (blocking.length > 0) blockingLinesCount += 1;
    else if (warnings.length > 0) warningLinesCount += 1;
    else validLinesCount += 1;

    for (const m of msgs) {
      if (m.severity !== "info") {
        allFindings.push({ lineId: line.lineId, message: m });
      }
      if (m.code === "WIDTH_NEAR_LIMIT") {
        unusualDimensions.push({
          lineId: line.lineId,
          dimensionAr: "عرض الفتحة الإنشائية",
          enteredValueAr: `${line.configuration.openingWidthMm} مم`,
          referenceRangeAr: `${CPQ_LIMITS.openingWidthMm.min}–${CPQ_LIMITS.openingWidthMm.max} مم (تنبيه فوق ${CPQ_LIMITS.openingWidthMm.warnAbove} مم)`,
          reasonAr:
            "المقاس قريب من الحد الأقصى المسموح في قواعد المحاكاة. يُنصح بالتحقق من القياس.",
          recommendationAr:
            "مراجعة استقامة الفتحة والمفصلات مع المندوب قبل اعتماد التصنيع (فحص إرشادي وليس هندسياً نهائياً).",
        });
      } else if (m.code === "HEIGHT_NEAR_LIMIT") {
        unusualDimensions.push({
          lineId: line.lineId,
          dimensionAr: "ارتفاع الفتحة الإنشائية",
          enteredValueAr: `${line.configuration.openingHeightMm} مم`,
          referenceRangeAr: `${CPQ_LIMITS.openingHeightMm.min}–${CPQ_LIMITS.openingHeightMm.max} مم (تنبيه فوق ${CPQ_LIMITS.openingHeightMm.warnAbove} مم)`,
          reasonAr:
            "ارتفاع الباب قريب من الحد الأقصى التجريبي لخطوط البثق ويتطلب تأكيد القياس.",
          recommendationAr: "التحقق من استقامة الحلق العلوي وإمكانية النقل والتركيب بالموقع.",
        });
      } else if (m.code === "WALL_THIN_WARNING" || m.code === "WALL_THICK_WARNING") {
        unusualDimensions.push({
          lineId: line.lineId,
          dimensionAr: "سماكة الجدار",
          enteredValueAr: `${line.configuration.wallThicknessMm} مم`,
          referenceRangeAr: "المعتاد 80–220 مم (الحد الأقصى 250 مم)",
          reasonAr: m.reasonAr,
          recommendationAr: m.suggestionAr,
        });
      }
    }
  }

  return {
    validLinesCount,
    warningLinesCount,
    blockingLinesCount,
    totalBlockingErrors,
    totalWarnings,
    messagesByLine,
    allFindings,
    unusualDimensions,
  };
}

/**
 * Dynamic BOM & Material Availability Engine (Sections 12, 13, 14).
 * Exact formulas:
 *   totalRequired = baseQuantity + wasteQuantity
 *   availableForAllocation = max(0, physicalStock - reservedOtherOrders)
 *   shortageQuantity = max(0, totalRequired - availableForAllocation)
 * NEVER mutates stock during check!
 */
export function calculateOrderBomAndAvailability(
  lines: ApprovalLineItem[],
  stocks: ApprovalMaterialStockDto[],
  customWasteRates?: Record<string, number>,
  publishedCatalog?: PublishedCatalogRuntimeContext | null
): BomAvailabilitySummary {
  const baseByMaterial: Record<
    string,
    { qty: number; affectedLineIds: Set<string>; catalogWasteRate?: number }
  > = {
    "MAT-LOCK-STD": { qty: 0, affectedLineIds: new Set() },
    "MAT-HINGE-HD": { qty: 0, affectedLineIds: new Set() },
    "MAT-ARCH-WPC": { qty: 0, affectedLineIds: new Set() },
    "MAT-RUBBER-SEAL": { qty: 0, affectedLineIds: new Set() },
  };

  const usePublishedBom = Boolean(
    publishedCatalog?.internalBom && publishedCatalog.internalBom.bomRules.length > 0
  );

  for (const line of lines) {
    const qty = Math.max(0, Math.floor(line.quantity));
    if (qty <= 0) continue;

    if (usePublishedBom && publishedCatalog) {
      const liveEval = evaluatePublishedCatalogBomForDoorLine({
        configuration: line.configuration,
        quantity: qty,
        publishedCatalog,
      });
      for (const [stockCode, info] of Object.entries(liveEval)) {
        const bucket = baseByMaterial[stockCode];
        if (!bucket || info.baseQty <= 0) continue;
        bucket.qty += info.baseQty;
        bucket.affectedLineIds.add(line.lineId);
        bucket.catalogWasteRate = info.wasteRate;
      }
      continue;
    }

    // Fallback baseline rules when called without a live PublishedCatalogRuntimeContext
    // 1. Locks: 1 per door
    baseByMaterial["MAT-LOCK-STD"]!.qty += qty * APPROVAL_BOM_RULES.locksPerDoor;
    baseByMaterial["MAT-LOCK-STD"]!.affectedLineIds.add(line.lineId);

    // 2. Hinges: 4 per door (standard baseline matching Section 13 reference)
    baseByMaterial["MAT-HINGE-HD"]!.qty += qty * APPROVAL_BOM_RULES.hingesPerDoorStandard;
    baseByMaterial["MAT-HINGE-HD"]!.affectedLineIds.add(line.lineId);

    // 3. Architraves: 5 pcs/door for both_sides, 3 pcs/door for one_side, 0 for none
    const archPerDoor =
      line.configuration.architraveOption === "both_sides"
        ? APPROVAL_BOM_RULES.architravesBothSidesPerDoor
        : line.configuration.architraveOption === "one_side"
          ? APPROVAL_BOM_RULES.architravesOneSidePerDoor
          : 0;
    if (archPerDoor > 0) {
      baseByMaterial["MAT-ARCH-WPC"]!.qty += qty * archPerDoor;
      baseByMaterial["MAT-ARCH-WPC"]!.affectedLineIds.add(line.lineId);
    }

    // 4. Rubber seal: 6 meters per door
    baseByMaterial["MAT-RUBBER-SEAL"]!.qty += qty * APPROVAL_BOM_RULES.rubberMetersPerDoor;
    baseByMaterial["MAT-RUBBER-SEAL"]!.affectedLineIds.add(line.lineId);
  }

  const requirements: MaterialRequirementEval[] = stocks
    .filter((st) => (baseByMaterial[st.materialCode]?.qty ?? 0) > 0)
    .map((st) => {
      const entry = baseByMaterial[st.materialCode]!;
      const wasteRate =
        customWasteRates && typeof customWasteRates[st.materialCode] === "number"
          ? Math.max(0, customWasteRates[st.materialCode]!)
          : typeof entry.catalogWasteRate === "number"
            ? Math.max(0, entry.catalogWasteRate)
            : st.wasteRate;

      const baseQuantity = entry.qty;
      const wasteQuantity = roundMaterialQuantity(baseQuantity * wasteRate, st.isPieceUnit);
      const totalRequired = st.isPieceUnit
        ? baseQuantity + wasteQuantity
        : Number((baseQuantity + wasteQuantity).toFixed(2));

      const availableForAllocation = Math.max(
        0,
        Number((st.physicalStock - st.reservedOtherOrders).toFixed(2))
      );
      const shortageQuantity = Math.max(
        0,
        Number((totalRequired - availableForAllocation).toFixed(2))
      );

      return {
        materialCode: st.materialCode,
        nameAr: st.nameAr,
        unitAr: st.unitAr,
        isPieceUnit: st.isPieceUnit,
        baseQuantity,
        wasteRate,
        wasteQuantity,
        totalRequired,
        physicalStock: st.physicalStock,
        reservedOtherOrders: st.reservedOtherOrders,
        availableForAllocation,
        shortageQuantity,
        status: shortageQuantity > 0 ? "SHORTAGE" : "AVAILABLE",
        affectedLineIds: Array.from(entry.affectedLineIds),
      };
    });

  const shortageCount = requirements.filter((r) => r.status === "SHORTAGE").length;
  const fullyAvailableCount = requirements.length - shortageCount;

  // Critical if >= 2 materials short OR any core material shortage > 25% of required
  const hasCritical = requirements.some(
    (r) => r.shortageQuantity > 0 && r.shortageQuantity / Math.max(1, r.totalRequired) >= 0.3
  );

  const overallStatus =
    shortageCount === 0
      ? "AVAILABLE"
      : shortageCount >= 2 || hasCritical
        ? "CRITICAL_SHORTAGE"
        : "PARTIAL_SHORTAGE";

  const overallLabelAr =
    overallStatus === "AVAILABLE"
      ? "متوفرة بالكامل"
      : overallStatus === "CRITICAL_SHORTAGE"
        ? "نقص حرج يؤثر على التشغيل"
        : "نقص جزئي في المواد";

  return {
    requirements,
    totalMaterials: requirements.length,
    fullyAvailableCount,
    shortageMaterialsCount: shortageCount,
    overallStatus,
    overallLabelAr,
  };
}

/**
 * Financial & Advance Payment Evaluator (Section 15).
 * STRICT INVARIANT: Pending / cash-with-rep payments NEVER reduce unpaidBalanceHalala!
 */
export function evaluatePaymentStatus(
  summary: ApprovalPaymentSummary,
  requireConfirmedDepositForProduction: boolean
): PaymentEvaluationSummary {
  let confirmedPaidHalala = 0;
  let pendingPaymentsHalala = 0;
  let hasUnconfirmedCashWithRep = false;

  for (const p of summary.payments) {
    if (p.status === "CONFIRMED") {
      confirmedPaidHalala += p.amountHalala;
    } else if (p.status === "PENDING_VERIFICATION") {
      pendingPaymentsHalala += p.amountHalala;
      if (p.method === "cash_with_rep") {
        hasUnconfirmedCashWithRep = true;
      }
    }
  }

  const unpaidBalanceHalala = Math.max(0, summary.totalHalala - confirmedPaidHalala);
  const depositSatisfiedForProduction =
    !requireConfirmedDepositForProduction ||
    summary.requiredDepositHalala <= 0 ||
    confirmedPaidHalala >= summary.requiredDepositHalala;

  let productionPaymentHoldNoteAr: string | null = null;
  if (!depositSatisfiedForProduction) {
    productionPaymentHoldNoteAr = hasUnconfirmedCashWithRep
      ? "سياسة الإنتاج المفعّلة تشترط تأكيد الدفعة المقدمة أولاً: النقد المسجل مع المندوب لا يُعدّ تحصيلاً فعلياً — يمكن اعتماد الطلب تجارياً مع تقييد إطلاق الإنتاج لحين تأكيد الاستلام."
      : "سياسة الإنتاج المفعّلة تشترط تأكيد الدفعة المقدمة قبل إطلاق التصنيع — يمكن الاعتماد الفني والتجاري مع تعليق إطلاق التشغيل لحين التأكيد المالي.";
  }

  return {
    totalHalala: summary.totalHalala,
    requiredDepositHalala: summary.requiredDepositHalala,
    confirmedPaidHalala,
    pendingPaymentsHalala,
    unpaidBalanceHalala,
    hasUnconfirmedCashWithRep,
    depositSatisfiedForProduction,
    productionPaymentHoldNoteAr,
  };
}

/**
 * Deterministic Rule-Based Decision Readiness Engine (Sections 16, 17, 18, 20).
 * Guarantees:
 * - Coordinator CANNOT finalize approval.
 * - Manager CANNOT approve SUBMITTED order before coordinator review.
 * - Technical blocking errors (e.g. 1300mm or dark_walnut+GLASS-S) CANNOT be bypassed by Approve-with-Shortage!
 */
export function evaluateApprovalReadiness(
  order: ApprovalOrderDto,
  tech: TechnicalEvaluationSummary,
  bom: BomAvailabilitySummary,
  payment: PaymentEvaluationSummary,
  role: ApprovalRoleKey
): ApprovalReadinessEvaluation {
  const roleMeta = APPROVAL_ROLE_META[role];
  const blockingReasonsAr: string[] = [];
  const warningReasonsAr: string[] = [];

  if (!order.customer.name.trim() || !order.customer.mobile.trim()) {
    blockingReasonsAr.push("بيانات العميل غير مكتملة.");
  }
  if (order.lines.length === 0) {
    blockingReasonsAr.push("الطلب لا يحتوي على أي بنود أبواب.");
  }
  if (tech.totalBlockingErrors > 0) {
    blockingReasonsAr.push(
      `يوجد ${tech.totalBlockingErrors} خطأ فني مانع في المواصفات — لا يمكن تجاوزه حتى بخيار نقص المخزون.`
    );
  }

  // Price consistency check
  const recomputedSubtotal = order.lines.reduce((s, l) => s + l.lineTotalHalala, 0);
  const recomputedTotal = recomputedSubtotal + Math.round(recomputedSubtotal * CPQ_VAT_RATE);
  if (Math.abs(recomputedTotal - order.paymentSummary.totalHalala) > 500) {
    blockingReasonsAr.push("عدم تطابق في الإجمالي المالي للطلب مع مجموع البنود.");
  }

  if (tech.totalWarnings > 0) {
    warningReasonsAr.push(
      `توجد ${tech.totalWarnings} ملاحظات/تحذيرات فنية تتطلب الإقرار قبل الاعتماد.`
    );
  }
  if (bom.shortageMaterialsCount > 0) {
    warningReasonsAr.push(
      `يوجد نقص مخزون في ${bom.shortageMaterialsCount} مادة — يتطلب استخدام خيار «اعتماد مع تسجيل النقص».`
    );
  }
  if (payment.hasUnconfirmedCashWithRep) {
    warningReasonsAr.push(
      "توجد دفعة نقدية مع المندوب بانتظار التحقق — لم تُخصم من الرصيد غير المسدد."
    );
  }
  if (payment.productionPaymentHoldNoteAr) {
    warningReasonsAr.push(payment.productionPaymentHoldNoteAr);
  }

  const isProcessed =
    order.status === "APPROVED" ||
    order.status === "REJECTED" ||
    order.status === "CORRECTION_REQUIRED";

  const hasTechnicalBlockers = blockingReasonsAr.length > 0;
  const hasShortage = bom.shortageMaterialsCount > 0;

  const canCoordinatorStartReview =
    roleMeta.canStartReview && order.status === "SUBMITTED";
  const canCoordinatorForward =
    roleMeta.canForwardToApproval &&
    order.status === "IN_REVIEW" &&
    !hasTechnicalBlockers;
  const canCoordinatorRequestCorrection =
    roleMeta.canRequestCorrection &&
    (order.status === "SUBMITTED" || order.status === "IN_REVIEW");

  // Manager ONLY approves AWAITING_APPROVAL orders with ZERO technical blockers!
  const managerEligibleStatus =
    roleMeta.canApproveFinal && order.status === "AWAITING_APPROVAL";
  const canManagerApproveClean =
    managerEligibleStatus && !hasTechnicalBlockers && !hasShortage;
  const canManagerApproveWithShortage =
    managerEligibleStatus && !hasTechnicalBlockers && hasShortage;
  const canManagerReject =
    roleMeta.canRejectFinal &&
    (order.status === "AWAITING_APPROVAL" || order.status === "IN_REVIEW");

  if (isProcessed) {
    return {
      readinessState: "ALREADY_PROCESSED",
      headlineAr:
        order.status === "APPROVED"
          ? "تم اعتماد هذا الطلب مسبقاً"
          : order.status === "REJECTED"
            ? "تم رفض هذا الطلب إدارياً"
            : "الطلب محوّل إلى «مطلوب تصحيح»",
      summaryAr:
        order.status === "APPROVED"
          ? "لقطة المواصفات مجمّدة ومعرفات الأبواب وأمر الصرف محفوظة — لا يمكن تكرار الاعتماد."
          : order.status === "REJECTED"
            ? "الطلب مرفوض ضمن المسار الحالي ولم تُنشأ له معرفات أبواب أو مستندات تشغيل."
            : "بانتظار تعديل المواصفات وإعادة الإرسال من المندوب أو الموزع.",
      blockingReasonsAr,
      warningReasonsAr,
      canCoordinatorStartReview: false,
      canCoordinatorForward: false,
      canCoordinatorRequestCorrection: false,
      canManagerApproveClean: false,
      canManagerApproveWithShortage: false,
      canManagerReject: false,
    };
  }

  if (hasTechnicalBlockers) {
    return {
      readinessState: "BLOCKED_TECHNICAL",
      headlineAr: `يحتاج إلى معالجة ${blockingReasonsAr.length} من الموانع الفنية`,
      summaryAr:
        "توجد أخطاء فنية مانعة تمنع الإحالة أو الاعتماد. استخدم «طلب تصحيح» لإعادة الطلب للتعديل.",
      blockingReasonsAr,
      warningReasonsAr,
      canCoordinatorStartReview,
      canCoordinatorForward: false,
      canCoordinatorRequestCorrection,
      canManagerApproveClean: false,
      canManagerApproveWithShortage: false,
      canManagerReject,
    };
  }

  if (order.status === "SUBMITTED") {
    return {
      readinessState: "READY_FOR_COORDINATOR_START",
      headlineAr: "بانتظار بدء المراجعة الفنية من منسق الطلبات",
      summaryAr:
        "لا يُسمح باعتماد الطلب المرسل مباشرة قبل استيفاء مرحلة المراجعة الفنية وإحالته من المنسق.",
      blockingReasonsAr,
      warningReasonsAr,
      canCoordinatorStartReview,
      canCoordinatorForward: false,
      canCoordinatorRequestCorrection,
      canManagerApproveClean: false,
      canManagerApproveWithShortage: false,
      canManagerReject: false,
    };
  }

  if (order.status === "IN_REVIEW") {
    return {
      readinessState: "READY_TO_FORWARD",
      headlineAr: "مستوفٍ للمراجعة الفنية — جاهز للإحالة للاعتماد",
      summaryAr:
        "جميع البنود مطابقة لقواعد التكوين دون أخطاء مانعة؛ يمكن للمنسق إحالة الطلب الآن لمدير المصنع.",
      blockingReasonsAr,
      warningReasonsAr,
      canCoordinatorStartReview: false,
      canCoordinatorForward,
      canCoordinatorRequestCorrection,
      canManagerApproveClean: false,
      canManagerApproveWithShortage: false,
      canManagerReject,
    };
  }

  if (hasShortage) {
    return {
      readinessState: "READY_WITH_SHORTAGE",
      headlineAr: "مستوفٍ فنياً — يتطلب اعتماداً مع تسجيل نقص المخزون",
      summaryAr:
        "المواصفات صالحة بالكامل، ويوجد نقص مواد موثّق؛ يمكن لمدير المصنع الاعتماد مع تسجيل النقص وتخصيص المتاح فقط.",
      blockingReasonsAr,
      warningReasonsAr,
      canCoordinatorStartReview: false,
      canCoordinatorForward: false,
      canCoordinatorRequestCorrection: false,
      canManagerApproveClean: false,
      canManagerApproveWithShortage,
      canManagerReject,
    };
  }

  return {
    readinessState: "READY_CLEAN_APPROVAL",
    headlineAr: "مستوفٍ للمراجعة الفنية والمخزنية — جاهز للاعتماد",
    summaryAr:
      "جميع المواصفات صالحة والمواد المطلوبة متوفرة؛ يمكن لمدير المصنع اعتماد الطلب الآن.",
    blockingReasonsAr,
    warningReasonsAr,
    canCoordinatorStartReview: false,
    canCoordinatorForward: false,
    canCoordinatorRequestCorrection: false,
    canManagerApproveClean,
    canManagerApproveWithShortage: false,
    canManagerReject,
  };
}

/**
 * Formats wait time in queue clearly in Arabic (hours / days).
 */
export function formatQueueWaitDuration(enteredQueueIso: string, now: Date = new Date()): string {
  const diffMs = Math.max(0, now.getTime() - new Date(enteredQueueIso).getTime());
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) return "أقل من ساعة";
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `منذ ${days} يوم و${remH} س` : `منذ ${days} يوم`;
}

/**
 * Validates and converts an imported Screen 04 JSON order into an ApprovalOrderDto
 * without replacing current data on error!
 */
export function parseImportedApprovalOrderJson(
  rawText: string
): { ok: true; order: ApprovalOrderDto } | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorAr: "ملف JSON غير صالح — تم الاحتفاظ ببيانات قائمة الانتظار الحالية دون تغيير.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errorAr: "بنية الملف لا تطابق مخطط طلبات سنديان." };
  }

  const obj = parsed as Record<string, unknown>;
  const orderCode =
    (typeof obj.orderId === "string" && obj.orderId.trim()) ||
    (typeof obj.orderCode === "string" && obj.orderCode.trim()) ||
    null;
  if (!orderCode) {
    return { ok: false, errorAr: "الملف المستورد لا يحتوي على معرف الطلب (orderId / orderCode)." };
  }

  const custObj =
    obj.customer && typeof obj.customer === "object"
      ? (obj.customer as Record<string, unknown>)
      : null;
  const custName =
    (typeof custObj?.name === "string" && custObj.name.trim()) ||
    (typeof obj.customerName === "string" && obj.customerName.trim()) ||
    "";
  if (!custName) {
    return { ok: false, errorAr: "الملف المستورد يفتقر إلى بيانات اسم العميل." };
  }

  const rawLines = Array.isArray(obj.lines) ? obj.lines : [];
  if (rawLines.length === 0) {
    return { ok: false, errorAr: "الملف المستورد لا يحتوي على بنود أبواب (lines)." };
  }

  const nowIso = new Date().toISOString();
  const lines: ApprovalLineItem[] = rawLines.map((rl, idx) => {
    const l = rl as Record<string, unknown>;
    const qty = Math.max(1, Number(l.quantity ?? 1));
    const cfg = (l.configuration ?? {}) as Record<string, unknown>;
    const ps = (l.pricingSnapshot ?? {}) as Record<string, unknown>;
    const unitTotal = Number(ps.unitTotalHalala ?? l.unitTotalHalala ?? 175000);
    const lineTotal = Number(ps.lineTotalHalala ?? l.lineTotalHalala ?? unitTotal * qty);

    return {
      lineId: typeof l.lineId === "string" ? l.lineId : `LN-0${idx + 1}`,
      quantity: qty,
      locationNote: typeof l.locationNote === "string" ? l.locationNote : "",
      notes: typeof l.notes === "string" ? l.notes : "",
      unitTotalHalala: Number.isFinite(unitTotal) ? Math.round(unitTotal) : 175000,
      lineTotalHalala: Number.isFinite(lineTotal) ? Math.round(lineTotal) : 175000 * qty,
      configuration: {
        leafType: cfg.leafType === "double" ? "double" : "single",
        openingWidthMm: Number(cfg.openingWidthMm ?? 900),
        openingHeightMm: Number(cfg.openingHeightMm ?? 2100),
        wallThicknessMm: Number(cfg.wallThicknessMm ?? 150),
        model:
          cfg.model === "LINE-H" || cfg.model === "GLASS-S" ? cfg.model : "FLAT",
        color: (typeof cfg.color === "string"
          ? cfg.color
          : "light_oak") as ApprovalLineItem["configuration"]["color"],
        hingeSide: cfg.hingeSide === "left" ? "left" : "right",
        swingDirection: cfg.swingDirection === "pull" ? "pull" : "push",
        frameOption:
          cfg.frameOption === "without_frame" ? "without_frame" : "with_frame",
        architraveOption:
          cfg.architraveOption === "none" || cfg.architraveOption === "one_side"
            ? cfg.architraveOption
            : "both_sides",
        lockType:
          cfg.lockType === "privacy" || cfg.lockType === "special_heavy"
            ? cfg.lockType
            : "standard",
      },
    };
  });

  const subtotalHalala = lines.reduce((s, l) => s + l.lineTotalHalala, 0);
  const vatHalala = Math.round(subtotalHalala * CPQ_VAT_RATE);
  const totalHalala = subtotalHalala + vatHalala;

  const advPay =
    obj.advancePayment && typeof obj.advancePayment === "object"
      ? (obj.advancePayment as Record<string, unknown>)
      : null;
  const advAmount = Number(advPay?.amountHalala ?? 0);

  const payments: ApprovalOrderDto["paymentSummary"]["payments"] =
    advAmount > 0
      ? [
          {
            paymentRef: `PAY-IMP-${orderCode.slice(-4)}`,
            amountHalala: Math.round(advAmount),
            method:
              advPay?.method === "cash_with_rep" || advPay?.method === "pos_mada"
                ? advPay.method
                : "bank_transfer",
            methodLabelAr:
              advPay?.method === "cash_with_rep"
                ? "نقد مع المندوب"
                : advPay?.method === "pos_mada"
                  ? "شبكة / نقاط بيع"
                  : "تحويل بنكي",
            status: "PENDING_VERIFICATION",
            recordedAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
            recordedBy: typeof obj.salesRepName === "string" ? obj.salesRepName : "استيراد JSON",
            repName: typeof obj.salesRepName === "string" ? obj.salesRepName : null,
            receiptFileName: null,
            notesAr: "دفعة مقدمة مستوردة من الشاشة 04 — بانتظار التحقق المالي.",
          },
        ]
      : [];

  const rawStatus = typeof obj.status === "string" ? obj.status.toUpperCase() : "SUBMITTED";
  const status: ApprovalOrderDto["status"] =
    rawStatus === "AWAITING_APPROVAL"
      ? "AWAITING_APPROVAL"
      : rawStatus === "IN_REVIEW"
        ? "IN_REVIEW"
        : "SUBMITTED";

  return {
    ok: true,
    order: {
      orderCode,
      status,
      priority: "normal",
      scenarioTag: "IMPORTED_JSON",
      customer: {
        name: custName,
        mobile: typeof custObj?.mobile === "string" ? custObj.mobile : "0500000000",
        city: typeof custObj?.city === "string" ? custObj.city : "الرياض",
        address: typeof custObj?.address === "string" ? custObj.address : "عنوان المشروع",
        projectName: typeof obj.notes === "string" && obj.notes.trim() ? obj.notes.slice(0, 80) : null,
      },
      distributorName: typeof obj.distributorName === "string" ? obj.distributorName : null,
      salesRepName: typeof obj.salesRepName === "string" ? obj.salesRepName : "استيراد JSON",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
      submittedAt: typeof obj.submittedAt === "string" ? obj.submittedAt : nowIso,
      enteredQueueAt: nowIso,
      plannedDeliveryAt: null,
      lines,
      paymentSummary: {
        subtotalHalala,
        vatHalala,
        totalHalala,
        requiredDepositHalala: Math.round(totalHalala * 0.3),
        payments,
      },
      reviewRecord: null,
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [],
      auditEvents: [
        {
          eventId: `AUD-IMP-${Date.now()}`,
          action: "ORDER_RECEIVED",
          orderCode,
          actorName: "استيراد JSON (الشاشة 04)",
          actorRoleAr: "مستخدم النظام",
          occurredAt: nowIso,
          titleAr: `استيراد الطلب ${orderCode} إلى قائمة المراجعة والاعتماد`,
          descriptionAr: `تم التحقق من بنية JSON وإدراج الطلب بحالة «${status}» (${lines.length} بنود).`,
          beforeStatus: null,
          afterStatus: status,
          reasonOrNoteAr: null,
        },
      ],
    },
  };
}

/**
 * Builds consistent JSON export contract for Screen 06 / downstream operational screens (Section 28).
 */
export function buildApprovalExportPayload(
  order: ApprovalOrderDto,
  bom: BomAvailabilitySummary
) {
  return {
    schemaVersion: APPROVAL_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    orderId: order.orderCode,
    orderCode: order.orderCode,
    status: order.status,
    customer: order.customer,
    distributorName: order.distributorName,
    salesRepName: order.salesRepName,
    lines: order.lines,
    approvalDecision: order.approvalRecord,
    approvedSpecificationSnapshot: order.approvedSnapshot,
    generatedDoorUnits: (order.generatedDoors ?? []).map((d) => ({
      doorId: d.doorId,
      orderCode: d.orderCode,
      lineId: d.lineId,
      modelCode: d.modelCode,
      colorCode: d.colorCode,
      widthMm: d.widthMm,
      heightMm: d.heightMm,
      wallThicknessMm: d.wallThicknessMm,
      approvedConfiguration: d.approvedConfiguration,
    })),
    inventoryCheckSummary: bom,
    materialAllocations: order.materialAllocations ?? [],
    recordedShortages: order.shortageRecords ?? [],
    materialIssueOrder: order.materialIssueOrder,
    auditEvents: order.auditEvents,
  };
}
