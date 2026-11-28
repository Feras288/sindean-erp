import { APPROVAL_BOM_RULES, APPROVAL_DEFAULT_WASTE_RATES } from "@/domain/approval/config";
import type { ApprovalMaterialStockDto } from "@/domain/approval/types";
import { CPQ_COLORS, CPQ_VAT_RATE, formatSarFromHalala } from "@/domain/cpq/config";
import { calculateLinePricing } from "@/domain/cpq/pricing-bom";
import type { DoorConfiguration } from "@/domain/cpq/types";
import {
  DELIVERY_PERMIT_BLOCKED_MESSAGE_AR,
  LABEL_SIZE_PRESETS,
  MATERIAL_ISSUE_DISCLAIMER_AR,
  MATERIAL_ISSUE_STATUS_META,
  SINDEAN_FACTORY_IDENTITY,
} from "./config";
import {
  DOCUMENTS_SCHEMA_VERSION,
  type DeliveryPermitCheckItem,
  type DeliveryPermitEligibility,
  type DocumentAccountStatement,
  type DocumentApprovedSnapshot,
  type DocumentCompleteness,
  type DocumentDoorUnit,
  type DocumentLineItem,
  type DocumentMaterialIssue,
  type DocumentMaterialRow,
  type DocumentOrderDto,
  type DocumentPaymentEntry,
  type DocumentStatusKey,
  type DocumentTabKey,
  type LabelInstance,
  type LabelPrintMode,
  type LabelPrintPlan,
  type LabelSizeKey,
  type MaterialIssueStatusKey,
} from "./types";

/**
 * Technical QR payload builders — strictly non-sensitive technical IDs.
 * NEVER encodes phone numbers, prices, addresses, or file:// URLs.
 */
export function buildOrderQrPayload(orderCode: string): string {
  return `SINDEAN:ORDER:${orderCode.trim()}`;
}

export function buildDoorQrPayload(doorId: string): string {
  return `SINDEAN:DOOR:${doorId.trim()}`;
}

/**
 * Exact BOM + waste + shortage calculator for Material Issue Order (Tab 3).
 * Matches Screen 07 reference math:
 * - On 20 doors (both_sides architraves):
 *   20 locks (0% waste), 80 hinges (0% waste),
 *   108 architraves (8% waste -> 18 shortage when 90 available),
 *   126 m rubber seal (5% waste).
 * - Dynamically adapts to 12-door ORD-2026-0042 or any other order configuration!
 * NEVER mutates stock quantities.
 */
export function computeDocumentMaterialBom(
  lines: DocumentLineItem[],
  stocks: ApprovalMaterialStockDto[],
  options: {
    issueCode: string;
    issuedAt: string;
    specVersion: string;
    sourceRevisionCode: string;
    requesterAr?: string;
    warehouseAr?: string;
    issuedOverrides?: Record<string, number>;
    isHistoricalPreserved?: boolean;
  }
): DocumentMaterialIssue {
  const baseMap: Record<string, number> = {
    "MAT-LOCK-STD": 0,
    "MAT-HINGE-HD": 0,
    "MAT-ARCH-WPC": 0,
    "MAT-RUBBER-SEAL": 0,
  };

  for (const line of lines) {
    const qty = Math.max(0, Math.floor(line.quantity));
    if (qty <= 0) continue;

    baseMap["MAT-LOCK-STD"] = (baseMap["MAT-LOCK-STD"] ?? 0) + qty * APPROVAL_BOM_RULES.locksPerDoor;
    baseMap["MAT-HINGE-HD"] =
      (baseMap["MAT-HINGE-HD"] ?? 0) + qty * APPROVAL_BOM_RULES.hingesPerDoorStandard;

    const archPerDoor =
      line.configuration.architraveOption === "both_sides"
        ? APPROVAL_BOM_RULES.architravesBothSidesPerDoor
        : line.configuration.architraveOption === "one_side"
          ? APPROVAL_BOM_RULES.architravesOneSidePerDoor
          : 0;
    baseMap["MAT-ARCH-WPC"] = (baseMap["MAT-ARCH-WPC"] ?? 0) + qty * archPerDoor;
    baseMap["MAT-RUBBER-SEAL"] =
      (baseMap["MAT-RUBBER-SEAL"] ?? 0) + qty * APPROVAL_BOM_RULES.rubberMetersPerDoor;
  }

  const items: DocumentMaterialRow[] = stocks.map((stock) => {
    const baseQty = baseMap[stock.materialCode] ?? 0;
    const wasteRate =
      typeof stock.wasteRate === "number"
        ? stock.wasteRate
        : (APPROVAL_DEFAULT_WASTE_RATES[stock.materialCode] ?? 0);

    const rawWaste = baseQty * wasteRate;
    const wasteQty = stock.isPieceUnit
      ? Math.ceil(rawWaste)
      : Math.round(rawWaste * 10) / 10;
    const totalRequired = stock.isPieceUnit
      ? baseQty + wasteQty
      : Math.round((baseQty + wasteQty) * 10) / 10;

    const available = Math.max(0, stock.physicalStock - stock.reservedOtherOrders);
    const allocatedQty = stock.isPieceUnit
      ? Math.min(totalRequired, Math.floor(available))
      : Math.round(Math.min(totalRequired, available) * 10) / 10;
    const shortageQty = stock.isPieceUnit
      ? Math.max(0, totalRequired - allocatedQty)
      : Math.round(Math.max(0, totalRequired - allocatedQty) * 10) / 10;

    const issuedQty = Math.min(
      allocatedQty,
      Math.max(0, options.issuedOverrides?.[stock.materialCode] ?? 0)
    );

    const resolutionNoteAr =
      shortageQty > 0
        ? `عجز مرصود (${shortageQty} ${stock.unitAr}) — يتطلب توريداً أو استكمالاً قبل إغلاق الصرف.`
        : issuedQty >= totalRequired && totalRequired > 0
          ? "مصروف بالكامل وفق حركة المستودع الموثقة."
          : issuedQty > 0
            ? `صرف جزئي (${issuedQty} من ${totalRequired} ${stock.unitAr}) — متبقٍ للصرف.`
            : "متاح ومخصص للصرف — بانتظار التنفيذ الفعلي في المستودع.";

    return {
      materialCode: stock.materialCode,
      nameAr: stock.nameAr,
      unitAr: stock.unitAr,
      isPieceUnit: stock.isPieceUnit,
      baseQty,
      wasteRate,
      wasteQty,
      totalRequired,
      allocatedQty,
      issuedQty,
      shortageQty,
      resolutionNoteAr,
    };
  });

  const hasShortage = items.some((i) => i.shortageQty > 0);
  const totalReqSum = items.reduce((s, i) => s + i.totalRequired, 0);
  const totalIssuedSum = items.reduce((s, i) => s + i.issuedQty, 0);

  let statusKey: MaterialIssueStatusKey;
  if (totalReqSum === 0) {
    statusKey = "CREATED";
  } else if (hasShortage) {
    statusKey = totalIssuedSum > 0 ? "PARTIALLY_ISSUED" : "NEEDS_MATERIALS";
  } else if (totalIssuedSum >= totalReqSum) {
    statusKey = "FULLY_ISSUED";
  } else if (totalIssuedSum > 0) {
    statusKey = "PARTIALLY_ISSUED";
  } else {
    statusKey = "AWAITING_EXECUTION";
  }

  return {
    issueCode: options.issueCode,
    issuedAt: options.issuedAt,
    specVersion: options.specVersion,
    sourceRevisionCode: options.sourceRevisionCode,
    requesterAr: options.requesterAr ?? "إدارة الإنتاج — خط تصنيع أبواب WPC",
    warehouseAr: options.warehouseAr ?? "مستودع المواد الخام الرئيسي — الرياض",
    statusKey,
    statusLabelAr: hasShortage
      ? totalIssuedSum > 0
        ? "مصروف جزئياً — يحتاج إلى استكمال مواد"
        : MATERIAL_ISSUE_STATUS_META.NEEDS_MATERIALS.labelAr
      : MATERIAL_ISSUE_STATUS_META[statusKey].labelAr,
    hasShortage,
    items,
    disclaimerAr: MATERIAL_ISSUE_DISCLAIMER_AR,
    isHistoricalPreserved: options.isHistoricalPreserved ?? false,
  };
}

/**
 * Exact Account Statement financial calculator (integer halala).
 * Unpaid Balance = Grand Total (incl. 15% VAT) - Confirmed Payments ONLY.
 * Pending payments (e.g. cash with sales rep) NEVER reduce unpaid balance.
 */
export function computeAccountStatementFinancials(
  lines: DocumentLineItem[],
  payments: DocumentPaymentEntry[],
  options: {
    statementCode: string;
    issuedAt: string;
    specVersion: string;
    hasFinancialData: boolean;
  }
): DocumentAccountStatement {
  const subtotalHalala = lines.reduce((sum, l) => sum + l.lineTotalHalala, 0);
  const vatHalala = Math.round(subtotalHalala * CPQ_VAT_RATE);
  const grandTotalHalala = subtotalHalala + vatHalala;

  const confirmedPayments = payments.filter((p) => p.status === "CONFIRMED");
  const pendingPayments = payments.filter(
    (p) => p.status === "PENDING_VERIFICATION" || p.status === "RECORDED"
  );

  const confirmedPaidHalala = confirmedPayments.reduce((sum, p) => sum + p.amountHalala, 0);
  const pendingPaidHalala = pendingPayments.reduce((sum, p) => sum + p.amountHalala, 0);
  const unpaidBalanceHalala = Math.max(0, grandTotalHalala - confirmedPaidHalala);

  return {
    statementCode: options.statementCode,
    issuedAt: options.issuedAt,
    specVersion: options.specVersion,
    lines,
    subtotalHalala,
    vatRate: CPQ_VAT_RATE,
    vatHalala,
    grandTotalHalala,
    confirmedPaidHalala,
    pendingPaidHalala,
    unpaidBalanceHalala,
    confirmedPayments,
    pendingPayments,
    isComplete: options.hasFinancialData && lines.length > 0,
    missingWarningAr: options.hasFinancialData
      ? null
      : "بيانات المدفوعات غير مكتملة في الملف المستورد — لا يمكن اعتماد الرصيد غير المسدد كرصيد مؤكد.",
    redactedForRole: false,
  };
}

/**
 * Authoritative Screen 15 finance-ledger figures for one order (P0-3).
 * Derived from `FinancePaymentRecord` + allocations + adjustments — never from the
 * denormalized `OrderDetailRecord.paymentsJson` projection.
 */
export interface DocumentLedgerFinancials {
  approvedTotalHalala: number;
  netConfirmedPaidHalala: number;
  pendingPaymentsHalala: number;
  unpaidBalanceHalala: number;
  payments: DocumentPaymentEntry[];
}

/**
 * Overlays the authoritative finance ledger onto a document order (account statement +
 * delivery permit payment gate). Pending / unverified payments can never reduce the
 * unpaid balance, regardless of what any downstream JSON projection claims.
 */
export function applyLedgerFinancialsToDocumentOrder(
  order: DocumentOrderDto,
  ledger: DocumentLedgerFinancials | null | undefined
): DocumentOrderDto {
  if (!ledger) return order;

  const confirmedPayments = ledger.payments.filter((p) => p.status === "CONFIRMED");
  const pendingPayments = ledger.payments.filter(
    (p) => p.status === "PENDING_VERIFICATION" || p.status === "RECORDED"
  );

  const accountStatement: DocumentAccountStatement = {
    ...order.accountStatement,
    confirmedPaidHalala: ledger.netConfirmedPaidHalala,
    pendingPaidHalala: ledger.pendingPaymentsHalala,
    unpaidBalanceHalala: ledger.unpaidBalanceHalala,
    confirmedPayments,
    pendingPayments,
    isComplete: order.accountStatement.lines.length > 0,
    missingWarningAr: null,
  };

  const fullPaymentConfirmed = ledger.unpaidBalanceHalala === 0;
  const checks = order.deliveryPermit.checks.map((check) =>
    check.id === "full_payment_confirmed"
      ? {
          ...check,
          passed: fullPaymentConfirmed,
          detailAr: fullPaymentConfirmed
            ? "تم السداد الكامل المؤكد (الرصيد غير المسدد 0.00 ر.س)."
            : `الرصيد غير المسدد المؤكد هو ${formatSarFromHalala(ledger.unpaidBalanceHalala)} (الدفعات المعلقة لا تُحتسب سداداً).`,
        }
      : check
  );
  const eligible = checks.every((c) => c.passed);

  return {
    ...order,
    accountStatement,
    deliveryPermit: {
      ...order.deliveryPermit,
      eligible,
      statusLabelAr: eligible
        ? "مستوفي شروط التسليم — مؤهل لإصدار الإذن"
        : "غير متاح حالياً (شروط غير مستوفاة)",
      requiredBannerAr: eligible
        ? "تم استيفاء جميع شروط الجاهزية والجودة والسداد الكامل المؤكد."
        : DELIVERY_PERMIT_BLOCKED_MESSAGE_AR,
      unpaidBalanceHalala: ledger.unpaidBalanceHalala,
      checks,
      unmetReasonsAr: checks.filter((c) => !c.passed).map((c) => c.detailAr),
    },
  };
}

/**
 * Strict data-driven Delivery Permit Eligibility evaluator (Section 13).
 * Unlocks ONLY when ALL 4 conditions pass:
 * 1. All doors READY
 * 2. All doors QC PASSED
 * 3. Unpaid balance === 0 (confirmed payments only, financial data complete)
 * 4. Zero active operational/administrative holds
 */
export function evaluateDeliveryPermitEligibility(params: {
  doors: DocumentDoorUnit[];
  unpaidBalanceHalala: number;
  hasFinancialData: boolean;
  hasApprovedSpecs: boolean;
  extraBlockingHolds?: string[];
}): DeliveryPermitEligibility {
  const totalDoorCount = params.doors.length;
  const readyDoorCount = params.doors.filter((d) => d.status === "READY").length;
  const notReadyCount = Math.max(0, totalDoorCount - readyDoorCount);
  const qcPassedCount = params.doors.filter((d) => d.qualityState === "PASSED").length;
  const doorHolds = params.doors.filter(
    (d) => d.status === "ON_HOLD" || d.status === "REWORK" || Boolean(d.holdReasonAr)
  );
  const activeHoldsCount = doorHolds.length + (params.extraBlockingHolds?.length ?? 0);

  const allDoorsReady = totalDoorCount > 0 && readyDoorCount === totalDoorCount;
  const allQcPassed = totalDoorCount > 0 && qcPassedCount === totalDoorCount;
  const fullPaymentConfirmed = params.hasFinancialData && params.unpaidBalanceHalala === 0;
  const noHolds = params.hasApprovedSpecs && activeHoldsCount === 0;

  const checks: DeliveryPermitCheckItem[] = [
    {
      id: "all_doors_ready",
      labelAr: "جاهزية جميع وحدات الأبواب",
      passed: allDoorsReady,
      detailAr:
        totalDoorCount === 0
          ? "لا توجد معرفات أبواب معتمدة بعد."
          : allDoorsReady
            ? `جميع الأبواب جاهزة (${readyDoorCount} من ${totalDoorCount}).`
            : `${readyDoorCount} من ${totalDoorCount} أبواب جاهزة فقط — يتبقى ${notReadyCount} أبواب لم تكتمل جاهزيتها.`,
    },
    {
      id: "all_qc_passed",
      labelAr: "اجتياز فحص الجودة النهائي لكل وحدة",
      passed: allQcPassed,
      detailAr:
        totalDoorCount === 0
          ? "لا توجد سجلات فحص جودة للوحدات."
          : allQcPassed
            ? `جميع الوحدات اجتازت فحص الجودة المستقل (${qcPassedCount} من ${totalDoorCount}).`
            : `اجتاز الجودة ${qcPassedCount} من ${totalDoorCount} — توجد ${totalDoorCount - qcPassedCount} وحدات بانتظار الفحص أو إعادة العمل.`,
    },
    {
      id: "full_payment_confirmed",
      labelAr: "السداد الكامل المؤكد (رصيد متبقٍ صفر)",
      passed: fullPaymentConfirmed,
      detailAr: !params.hasFinancialData
        ? "البيانات المالية وسجل الدفعات المؤكدة غير مكتملين."
        : fullPaymentConfirmed
          ? "تم السداد الكامل المؤكد (الرصيد غير المسدد 0.00 ر.س)."
          : `الرصيد غير المسدد المؤكد هو ${formatSarFromHalala(params.unpaidBalanceHalala)} (الدفعات المعلقة لا تُحتسب سداداً).`,
    },
    {
      id: "no_operational_holds",
      labelAr: "خلو الطلب من أي قيود تشغيلية أو توقفات",
      passed: noHolds,
      detailAr: !params.hasApprovedSpecs
        ? "لا توجد لقطة مواصفات معتمدة للطلب."
        : noHolds
          ? "لا توجد أي توقفات أو قيود إدارية مانعة للتسليم."
          : `يوجد ${activeHoldsCount} قيد/توقف نشط يمنع التسليم (${doorHolds
              .map((d) => d.doorId)
              .join("، ")}${
              params.extraBlockingHolds && params.extraBlockingHolds.length > 0
                ? ` — ${params.extraBlockingHolds.join("، ")}`
                : ""
            }).`,
    },
  ];

  const unmetReasonsAr = checks.filter((c) => !c.passed).map((c) => c.detailAr);
  const eligible = checks.every((c) => c.passed);

  return {
    eligible,
    statusLabelAr: eligible
      ? "مستوفي شروط التسليم — مؤهل لإصدار الإذن"
      : "غير متاح حالياً (شروط غير مستوفاة)",
    requiredBannerAr: eligible
      ? "تم استيفاء جميع شروط الجاهزية والجودة والسداد الكامل المؤكد."
      : DELIVERY_PERMIT_BLOCKED_MESSAGE_AR,
    readyDoorCount,
    totalDoorCount,
    notReadyCount,
    qcPassedCount,
    unpaidBalanceHalala: params.unpaidBalanceHalala,
    activeHoldsCount,
    checks,
    unmetReasonsAr,
  };
}

/**
 * Deterministic label layout & CSS @page calculator (Sections 8, 9, 14).
 * Uses real CSS millimeters (mm) — preview zoom never alters physical print dimensions.
 */
export function computeLabelPrintPlan(
  doors: DocumentDoorUnit[],
  selectedDoorIds: string[],
  copiesPerLabelRaw: number,
  sizeKey: LabelSizeKey,
  printMode: LabelPrintMode
): LabelPrintPlan {
  const preset = LABEL_SIZE_PRESETS[sizeKey];
  const copiesPerLabel = Math.max(1, Math.min(5, Math.floor(copiesPerLabelRaw || 1)));
  const selectedSet = new Set(selectedDoorIds);
  const filteredDoors = doors.filter((d) => selectedSet.has(d.doorId));

  const instances: LabelInstance[] = [];
  for (const door of filteredDoors) {
    for (let c = 1; c <= copiesPerLabel; c += 1) {
      instances.push({
        instanceKey: `${door.doorId}::copy-${c}`,
        copyIndex: c,
        copiesTotal: copiesPerLabel,
        door,
      });
    }
  }

  const labelsPerPage = printMode === "thermal_roll" ? 1 : preset.perA4Page;
  const pages: LabelInstance[][] = [];
  for (let i = 0; i < instances.length; i += labelsPerPage) {
    pages.push(instances.slice(i, i + labelsPerPage));
  }

  const atPageCss =
    printMode === "thermal_roll"
      ? `@page { size: ${preset.widthMm}mm ${preset.heightMm}mm; margin: 0mm; }`
      : `@page { size: A4 portrait; margin: ${preset.a4MarginMm}mm; }`;

  return {
    sizeKey,
    printMode,
    totalSelectedDoors: filteredDoors.length,
    copiesPerLabel,
    totalLabels: instances.length,
    labelsPerPage,
    totalPages: pages.length,
    pages,
    atPageCss,
  };
}

/**
 * Computes honest document status driven directly by order/snapshot completeness.
 */
export function computeDocumentStatus(
  tab: DocumentTabKey,
  snapshot: DocumentApprovedSnapshot | null,
  completeness: DocumentCompleteness
): DocumentStatusKey {
  if (!snapshot) return "INCOMPLETE_DATA";

  if (tab === "work_order") {
    if (!completeness.hasApprovedSpecs) return "INCOMPLETE_DATA";
    if (snapshot.isHistorical) return "HISTORICAL_SNAPSHOT";
    return "READY_TO_PRINT";
  }

  if (tab === "qr_labels") {
    if (!completeness.hasDoorIds || snapshot.doors.length === 0) return "INCOMPLETE_DATA";
    if (snapshot.isHistorical) return "HISTORICAL_SNAPSHOT";
    return "READY_TO_PRINT";
  }

  if (tab === "material_issue") {
    if (!completeness.hasMaterialData || snapshot.materialIssue.items.length === 0) {
      return "INCOMPLETE_DATA";
    }
    if (snapshot.isHistorical) return "HISTORICAL_SNAPSHOT";
    return "READY_TO_PRINT";
  }

  if (tab === "account_statement") {
    if (!completeness.hasFinancialData) return "INCOMPLETE_DATA";
    if (snapshot.isHistorical) return "HISTORICAL_SNAPSHOT";
    return "READY_TO_PRINT";
  }

  return "PREVIEW_DRAFT";
}

/**
 * Helper to sanitize/parse DoorConfiguration safely when importing JSON from Screens 06/07/08.
 */
function normalizeConfiguration(raw: unknown): DoorConfiguration {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const model =
    obj.model === "FLAT" || obj.model === "LINE-H" || obj.model === "GLASS-S"
      ? obj.model
      : "FLAT";
  const color =
    typeof obj.color === "string" && obj.color in CPQ_COLORS
      ? (obj.color as DoorConfiguration["color"])
      : "light_oak";
  return {
    leafType: obj.leafType === "double" ? "double" : "single",
    openingWidthMm:
      typeof obj.openingWidthMm === "number" && obj.openingWidthMm > 0
        ? obj.openingWidthMm
        : 900,
    openingHeightMm:
      typeof obj.openingHeightMm === "number" && obj.openingHeightMm > 0
        ? obj.openingHeightMm
        : 2100,
    wallThicknessMm:
      typeof obj.wallThicknessMm === "number" && obj.wallThicknessMm > 0
        ? obj.wallThicknessMm
        : 150,
    model,
    color,
    hingeSide: obj.hingeSide === "left" ? "left" : "right",
    swingDirection: obj.swingDirection === "pull" ? "pull" : "push",
    frameOption: obj.frameOption === "without_frame" ? "without_frame" : "with_frame",
    architraveOption:
      obj.architraveOption === "one_side" || obj.architraveOption === "none"
        ? obj.architraveOption
        : "both_sides",
    lockType:
      obj.lockType === "privacy" || obj.lockType === "special_heavy"
        ? obj.lockType
        : "standard",
  };
}

/**
 * Cross-screen JSON Importer (Screens 06 / 07 / 08 / 09) with strict Scenario 9 Guard.
 * NEVER fabricates missing door IDs, missing approved specs, or missing payment confirmations!
 */
export function parseImportedOrderJson(
  rawText: string,
  defaultStocks: ApprovalMaterialStockDto[]
):
  | { ok: true; order: DocumentOrderDto; warningsAr: string[] }
  | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errorAr: "تنسيق JSON غير صالح — يرجى التحقق من بنية الملف وإعادة المحاولة." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errorAr: "الملف لا يحتوي على كائن بيانات طلب صالح." };
  }

  const root = parsed as Record<string, unknown>;
  const nestedOrder =
    root.order && typeof root.order === "object"
      ? (root.order as Record<string, unknown>)
      : null;
  const orderCodeRaw: string =
    (typeof root.orderCode === "string" && root.orderCode) ||
    (typeof root.orderId === "string" && root.orderId) ||
    (nestedOrder && typeof nestedOrder.orderCode === "string"
      ? nestedOrder.orderCode
      : "") ||
    "";

  if (!orderCodeRaw.trim()) {
    return {
      ok: false,
      errorAr: "رقم الطلب (orderCode / orderId) مفقود في ملف JSON المستورد.",
    };
  }

  const orderCode = orderCodeRaw.trim().toUpperCase();
  const nowIso = new Date().toISOString();
  const warningsAr: string[] = [];

  // Extract customer
  const customerObj = (
    root.customer && typeof root.customer === "object" ? root.customer : {}
  ) as Record<string, unknown>;
  const customer = {
    name:
      (typeof customerObj.name === "string" && customerObj.name) ||
      (typeof root.customerName === "string" && root.customerName) ||
      "عميل مستورد (غير محدد)",
    mobile: typeof customerObj.mobile === "string" ? customerObj.mobile : "—",
    city: typeof customerObj.city === "string" ? customerObj.city : "الرياض",
    address: typeof customerObj.address === "string" ? customerObj.address : "—",
  };

  // Detect approved specification presence (Scenario 9 Guard!)
  const hasApprovedSpecs = Boolean(
    root.approvedSpec ||
      root.approvedSnapshot ||
      root.approvedSpecifications ||
      (Array.isArray(root.snapshots) && root.snapshots.length > 0) ||
      root.status === "APPROVED" ||
      root.orderStatus === "IN_PRODUCTION" ||
      root.orderStatus === "APPROVED"
  );

  if (!hasApprovedSpecs) {
    warningsAr.push(
      "الملف المستورد لا يتضمن لقطة مواصفات معتمدة — تم منع إصدار أمر تشغيل معتمد والاكتفاء بوسم البيانات غير المكتملة."
    );
  }

  // Extract lines from root.lines or approvedSpec.lines
  const approvedSpecObj = (
    root.approvedSpec && typeof root.approvedSpec === "object"
      ? root.approvedSpec
      : root.approvedSnapshot && typeof root.approvedSnapshot === "object"
        ? root.approvedSnapshot
        : null
  ) as Record<string, unknown> | null;

  const rawLines = Array.isArray(root.lines)
    ? root.lines
    : approvedSpecObj && Array.isArray(approvedSpecObj.lines)
      ? approvedSpecObj.lines
      : [];

  const lines: DocumentLineItem[] = rawLines.map((item, idx) => {
    const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const lineId =
      typeof obj.lineId === "string" && obj.lineId.trim()
        ? obj.lineId.trim()
        : `LN-${String(idx + 1).padStart(2, "0")}`;
    const quantity =
      typeof obj.quantity === "number" && obj.quantity > 0 ? Math.floor(obj.quantity) : 1;
    const cfg = normalizeConfiguration(obj.configuration ?? obj);
    const calc = calculateLinePricing(
      { lineId, quantity, locationNote: "", notes: "", configuration: cfg },
      false
    );
    const unitTotalHalala =
      typeof obj.unitTotalHalala === "number" && obj.unitTotalHalala > 0
        ? Math.round(obj.unitTotalHalala)
        : calc.unitTotalHalala;
    const lineTotalHalala =
      typeof obj.lineTotalHalala === "number" && obj.lineTotalHalala > 0
        ? Math.round(obj.lineTotalHalala)
        : unitTotalHalala * quantity;

    return {
      lineId,
      quantity,
      locationNote: typeof obj.locationNote === "string" ? obj.locationNote : "موقع مستورد",
      notes: typeof obj.notes === "string" ? obj.notes : "",
      unitTotalHalala,
      lineTotalHalala,
      doorIds: Array.isArray(obj.doorIds)
        ? obj.doorIds.filter((x): x is string => typeof x === "string")
        : [],
      configuration: cfg,
    };
  });

  // Extract Door IDs honestly — NEVER invent fake DR- IDs when missing!
  const rawDoors = Array.isArray(root.doorUnits)
    ? root.doorUnits
    : Array.isArray(root.generatedDoors)
      ? root.generatedDoors
      : Array.isArray(root.doors)
        ? root.doors
        : [];

  const specVersion =
    (typeof root.currentSpecVersion === "string" && root.currentSpecVersion) ||
    (typeof root.activeSpecVersion === "string" && root.activeSpecVersion) ||
    (approvedSpecObj &&
      typeof approvedSpecObj.specVersion === "string" &&
      approvedSpecObj.specVersion) ||
    (hasApprovedSpecs ? "SPEC-V1" : "UNAPPROVED-DRAFT");

  const lineById = new Map(lines.map((l) => [l.lineId, l]));

  const doors: DocumentDoorUnit[] = [];
  for (const raw of rawDoors) {
    const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const doorId =
      (typeof obj.doorId === "string" && obj.doorId) ||
      (typeof obj.doorCode === "string" && obj.doorCode) ||
      "";
    if (!doorId.trim()) continue;

    const lineId = typeof obj.lineId === "string" ? obj.lineId : (lines[0]?.lineId ?? "LN-01");
    const matchedLine = lineById.get(lineId);
    const cfg = obj.configuration
      ? normalizeConfiguration(obj.configuration)
      : matchedLine
        ? matchedLine.configuration
        : normalizeConfiguration(obj);
    const colorMeta = CPQ_COLORS[cfg.color];

    const rawStatus = typeof obj.status === "string" ? obj.status : "WAITING_PRODUCTION";
    const status: DocumentDoorUnit["status"] =
      rawStatus === "READY" ||
      rawStatus === "IN_STATION" ||
      rawStatus === "ON_HOLD" ||
      rawStatus === "REWORK"
        ? rawStatus
        : "WAITING_PRODUCTION";

    const rawQc = typeof obj.qualityState === "string" ? obj.qualityState : "PENDING";
    const qualityState: DocumentDoorUnit["qualityState"] =
      rawQc === "PASSED" || rawQc === "FAILED" || rawQc === "REWORK" ? rawQc : "PENDING";

    doors.push({
      doorId: doorId.trim(),
      lineId,
      modelCode: cfg.model,
      colorCode: cfg.color,
      colorNameAr: colorMeta.nameAr,
      widthMm: typeof obj.widthMm === "number" ? obj.widthMm : cfg.openingWidthMm,
      heightMm: typeof obj.heightMm === "number" ? obj.heightMm : cfg.openingHeightMm,
      wallThicknessMm:
        typeof obj.wallThicknessMm === "number" ? obj.wallThicknessMm : cfg.wallThicknessMm,
      hingeSide: cfg.hingeSide,
      swingDirection: cfg.swingDirection,
      frameOption: cfg.frameOption,
      architraveOption: cfg.architraveOption,
      lockType: cfg.lockType,
      locationNote: matchedLine?.locationNote ?? "—",
      specVersion,
      status,
      qualityState,
      holdReasonAr: typeof obj.holdReasonAr === "string" ? obj.holdReasonAr : null,
      qrPayload: buildDoorQrPayload(doorId.trim()),
      qrSvg: null,
    });
  }

  // Attach doorIds back to lines
  for (const line of lines) {
    const matchedIds = doors.filter((d) => d.lineId === line.lineId).map((d) => d.doorId);
    if (matchedIds.length > 0) line.doorIds = matchedIds;
  }

  const hasDoorIds = doors.length > 0;
  if (!hasDoorIds) {
    warningsAr.push(
      "الملف المستورد لا يتضمن معرفات الأبواب (DR-...) — لن يتم توليد ملصقات QR نهائية مختلقة قبل اعتماد الطلب وتوليد المعرفات."
    );
  }

  // Extract payments honestly — NEVER invent confirmed payments!
  const rawPayments = Array.isArray(root.payments) ? root.payments : null;
  const hasFinancialData = rawPayments !== null && lines.length > 0;
  if (!hasFinancialData) {
    warningsAr.push(
      "الملف المستورد لا يتضمن سجل المدفوعات المؤكدة — لن يُعرض الرصيد على أنه مؤكد."
    );
  }

  const payments: DocumentPaymentEntry[] = (rawPayments ?? []).map((p, idx) => {
    const obj = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    const rawStatus =
      typeof obj.status === "string"
        ? obj.status
        : typeof obj.verificationStatus === "string"
          ? obj.verificationStatus
          : "PENDING_VERIFICATION";
    const status: DocumentPaymentEntry["status"] =
      rawStatus === "CONFIRMED" ||
      rawStatus === "PENDING_VERIFICATION" ||
      rawStatus === "RECORDED" ||
      rawStatus === "REJECTED" ||
      rawStatus === "CANCELLED"
        ? rawStatus
        : "PENDING_VERIFICATION";
    return {
      paymentRef:
        (typeof obj.paymentRef === "string" && obj.paymentRef) ||
        (typeof obj.paymentId === "string" && obj.paymentId) ||
        `PAY-IMP-${idx + 1}`,
      amountHalala:
        typeof obj.amountHalala === "number"
          ? Math.round(obj.amountHalala)
          : typeof obj.amount === "number"
            ? Math.round(obj.amount * 100)
            : 0,
      methodLabelAr:
        (typeof obj.methodLabelAr === "string" && obj.methodLabelAr) ||
        (typeof obj.method === "string" && obj.method) ||
        "دفعة مستوردة",
      recordedAt: typeof obj.recordedAt === "string" ? obj.recordedAt : nowIso,
      status,
      confirmedAt: typeof obj.confirmedAt === "string" ? obj.confirmedAt : null,
      confirmedBy: typeof obj.confirmedBy === "string" ? obj.confirmedBy : null,
      notesAr: typeof obj.notesAr === "string" ? obj.notesAr : "",
    };
  });

  const hasMaterialData = lines.length > 0 && hasApprovedSpecs;
  if (!hasMaterialData) {
    warningsAr.push(
      "قائمة المواد (BOM) المرتبطة بمواصفات معتمدة غير متوفرة لإصدار أمر صرف مواد رسمي."
    );
  }

  const materialIssue = computeDocumentMaterialBom(hasMaterialData ? lines : [], defaultStocks, {
    issueCode: `MI-${orderCode.replace(/^ORD-/, "")}`,
    issuedAt: nowIso,
    specVersion,
    sourceRevisionCode: hasApprovedSpecs ? "R00" : "DRAFT",
  });

  const accountStatement = computeAccountStatementFinancials(lines, payments, {
    statementCode: `STMT-${orderCode.replace(/^ORD-/, "")}`,
    issuedAt: nowIso,
    specVersion,
    hasFinancialData,
  });

  const deliveryPermit = evaluateDeliveryPermitEligibility({
    doors,
    unpaidBalanceHalala: accountStatement.unpaidBalanceHalala,
    hasFinancialData,
    hasApprovedSpecs,
  });

  const snapshot: DocumentApprovedSnapshot = {
    specVersion,
    revisionCode: hasApprovedSpecs ? "R00" : "DRAFT",
    badgeLabelAr: hasApprovedSpecs
      ? `من اللقطة المعتمدة المستوردة — ${specVersion}`
      : "بيانات مستوردة غير معتمدة — لا يُعد أمر تشغيل سارياً",
    isCurrent: true,
    isHistorical: false,
    approvedAt: nowIso,
    approvedBy: hasApprovedSpecs ? "ملف JSON مستورد" : "غير معتمد",
    summaryAr: hasApprovedSpecs
      ? `بيانات طلب مستورد من ملف JSON (${lines.length} بنود / ${doors.length} أبواب).`
      : "بيانات أولية مستوردة تفتقر للاعتماد الرسمي أو معرفات الأبواب.",
    coveredDoorIds: doors.map((d) => d.doorId),
    lines,
    doors,
    materialIssue,
  };

  const order: DocumentOrderDto = {
    schemaVersion: DOCUMENTS_SCHEMA_VERSION,
    orderCode,
    workOrderCode: `WO-${orderCode.replace(/^ORD-/, "")}`,
    sourceKind: "imported_json",
    sourceLabelAr: "بيانات مستوردة عبر JSON (الشاشات 06 / 07 / 08)",
    isDemoData: true,
    orderStatus: hasApprovedSpecs ? "APPROVED" : "INCOMPLETE_IMPORT",
    orderStatusLabelAr: hasApprovedSpecs ? "مستورد (معتمد)" : "بيانات ناقصة — غير معتمد",
    workOrderReleased: false,
    workOrderStatusLabelAr: hasApprovedSpecs
      ? "تم إعداد المستند — لم يُطلق للتنفيذ الفعلي بعد"
      : "معلق — يتطلب استكمال المواصفات المعتمدة",
    factoryNameAr: SINDEAN_FACTORY_IDENTITY.nameAr,
    factoryCityAr: SINDEAN_FACTORY_IDENTITY.locationAr,
    customer,
    distributorName:
      typeof root.distributorName === "string" ? root.distributorName : "—",
    salesRepName: typeof root.salesRepName === "string" ? root.salesRepName : "—",
    createdAt: typeof root.createdAt === "string" ? root.createdAt : nowIso,
    plannedDeliveryAt:
      typeof root.plannedDeliveryAt === "string" ? root.plannedDeliveryAt : null,
    orderQrPayload: buildOrderQrPayload(orderCode),
    orderQrSvg: null,
    currentSpecVersion: specVersion,
    snapshots: [snapshot],
    accountStatement,
    deliveryPermit,
    completeness: {
      hasApprovedSpecs,
      hasDoorIds,
      hasMaterialData,
      hasFinancialData,
      warningsAr,
    },
  };

  return { ok: true, order, warningsAr };
}
