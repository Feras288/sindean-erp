import {
  CPQ_COLORS,
  CPQ_MODELS,
  CPQ_VAT_RATE,
  formatSarFromHalala,
} from "@/domain/cpq/config";
import { parseImportedDraftJson } from "@/domain/cpq/demo-scenarios";
import { evaluateDraft } from "@/domain/cpq/pricing-bom";
import type { CpqDraft } from "@/domain/cpq/types";
import { isValidSaudiMobile } from "@/domain/cpq/validator";
import {
  ORDER_REVIEW_SCHEMA_VERSION,
  type OrderReviewDraft,
  type ReviewAttachmentItem,
  type ReviewDeclarations,
  type ReviewFinancialSummary,
  type ReviewIssueItem,
  type ReviewLinePricingSnapshot,
  type ReviewPaymentMethod,
  type ReviewPaymentState,
  type ReviewPaymentStatus,
  type ReviewReadinessEvaluation,
} from "./types";

export const MAX_LOCAL_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB local validation cap
export const ALLOWED_RECEIPT_MIMES = [
  "image/png",
  "image/jpeg",
  "application/pdf",
] as const;

export const CASH_WITH_REP_MANDATORY_NOTICE =
  "المبلغ المسجل نقداً مع المندوب لا يُحتسب ضمن المبالغ المستلمة حتى يؤكد مدير المصنع أو الجهة المخولة استلامه.";

export const ESTIMATED_PRICING_NOTICE =
  "الأسعار تقديرية وتخضع للمراجعة والاعتماد النهائي من المصنع.";

export const LOCAL_RECEIPT_STATUS_LABEL = "مرفق محلياً — لم يُرفع إلى خادم.";

export const PAYMENT_METHOD_META: Record<
  ReviewPaymentMethod,
  {
    titleAr: string;
    shortAr: string;
    statusOnSubmit: ReviewPaymentStatus;
    statusLabelAr: string;
    verificationNoteAr: string;
  }
> = {
  bank_transfer: {
    titleAr: "تحويل بنكي",
    shortAr: "تحويل بنكي إلى حساب مصنع سنديان",
    statusOnSubmit: "PENDING_VERIFICATION",
    statusLabelAr: "قيد التحقق من وصول التحويل البنكي",
    verificationNoteAr:
      "إرفاق إيصال التحويل لا يُعدّ إثباتاً قاطعاً لوصول الأموال حتى مطابقة كشف الحساب البنكي.",
  },
  cash_with_rep: {
    titleAr: "نقد مع المندوب",
    shortAr: "تسليم نقدي عبر المندوب",
    statusOnSubmit: "AWAITING_RECEIPT_CONFIRMATION",
    statusLabelAr: "بانتظار تأكيد الاستلام",
    verificationNoteAr: CASH_WITH_REP_MANDATORY_NOTICE,
  },
  pos_mada: {
    titleAr: "شبكة / جهاز نقاط بيع",
    shortAr: "عملية مدى أو بطاقة عبر نقاط البيع",
    statusOnSubmit: "PENDING_SETTLEMENT",
    statusLabelAr: "بانتظار التحقق من السجل والتسوية",
    verificationNoteAr:
      "العملية تحتاج إلى تحقق من السجل البنكي أو تسوية نقاط البيع قبل اعتبارها مؤكدة الاستلام.",
  },
};

export interface OrderReviewNavEntry {
  screenCode: string;
  fileName: string;
  labelAr: string;
  href: string | null;
  implemented: boolean;
}

export const ORDER_REVIEW_NAV_REGISTRY: OrderReviewNavEntry[] = [
  {
    screenCode: "03-configurator",
    fileName: "03-configurator.html",
    labelAr: "معالج تكوين الأبواب",
    href: "/configurator",
    implemented: true,
  },
  {
    screenCode: "04-order-review",
    fileName: "04-order-review.html",
    labelAr: "مراجعة الطلب وإرساله",
    href: "/order-review",
    implemented: true,
  },
  {
    screenCode: "05-orders",
    fileName: "05-orders.html",
    labelAr: "قائمة الطلبات",
    href: "/orders",
    implemented: true,
  },
  {
    screenCode: "06-order-detail",
    fileName: "06-order-detail.html",
    labelAr: "تفاصيل الطلب",
    href: "/order-detail",
    implemented: true,
  },
  {
    screenCode: "07-approval",
    fileName: "07-approval.html",
    labelAr: "المراجعة والاعتماد",
    href: "/approval",
    implemented: true,
  },
  {
    screenCode: "20-portal",
    fileName: "20-portal.html",
    labelAr: "بوابة الموزع والعميل",
    href: "/portal",
    implemented: true,
  },
  {
    screenCode: "21-tracking",
    fileName: "21-tracking.html",
    labelAr: "صفحة التتبع العامة",
    href: "/track",
    implemented: true,
  },
  {
    screenCode: "25-workflow",
    fileName: "25-workflow.html",
    labelAr: "إدارة ومراقبة سير العمل",
    href: "/workflow",
    implemented: true,
  },
];

export function formatRiyadhTimestamp(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
}

/**
 * Converts a Screen 03 CpqDraft (from PostgreSQL or JSON) into a rich OrderReviewDraft.
 */
export function convertCpqDraftToReviewDraft(
  cpq: CpqDraft,
  options?: {
    isDatabaseDraft?: boolean;
    isReferenceScenario?: boolean;
    referenceOrderCode?: string;
    distributorName?: string | null;
    salesRepName?: string | null;
    linePricingSnapshots?: Record<string, ReviewLinePricingSnapshot>;
  }
): OrderReviewDraft {
  let mappedMethod: ReviewPaymentMethod | null = null;
  if (cpq.paymentInfo.hasPreliminaryDeposit && (cpq.paymentInfo.depositAmountSar ?? 0) > 0) {
    if (cpq.paymentInfo.paymentMethod === "pos_mada") mappedMethod = "pos_mada";
    else if (cpq.paymentInfo.paymentMethod === "cash_receipt") mappedMethod = "cash_with_rep";
    else mappedMethod = "bank_transfer";
  }

  const attachments: ReviewAttachmentItem[] = (cpq.attachments ?? []).map((att) => {
    const isPdf = att.mimeType === "application/pdf" || att.fileName.toLowerCase().endsWith(".pdf");
    return {
      ...att,
      kind: isPdf ? "pdf" : "field_photo",
      // Files coming from DB metadata / JSON do NOT include binary bytes in memory!
      hasLivePreview: false,
      reattachRequired: true,
    };
  });

  return {
    schemaVersion: cpq.schemaVersion || ORDER_REVIEW_SCHEMA_VERSION,
    draftId: cpq.draftId,
    roleContext: cpq.roleContext,
    isReferenceScenario: Boolean(options?.isReferenceScenario),
    referenceOrderCode: options?.referenceOrderCode,
    isDatabaseDraft: Boolean(options?.isDatabaseDraft),
    customer: cpq.customer,
    distributorName:
      options?.distributorName !== undefined
        ? options.distributorName
        : cpq.roleContext === "distributor"
          ? "معرض الأبواب الحديثة — جدة"
          : null,
    salesRepName:
      options?.salesRepName !== undefined
        ? options.salesRepName
        : cpq.roleContext === "sales_rep"
          ? "خالد العتيبي"
          : null,
    lines: cpq.lines,
    linePricingSnapshots: options?.linePricingSnapshots,
    attachments,
    payment: {
      amountSar:
        cpq.paymentInfo.hasPreliminaryDeposit &&
        cpq.paymentInfo.depositAmountSar !== null &&
        Number.isFinite(cpq.paymentInfo.depositAmountSar)
          ? Math.max(0, cpq.paymentInfo.depositAmountSar)
          : 0,
      method: mappedMethod,
      referenceCode: cpq.paymentInfo.referenceCode ?? "",
      repName: options?.salesRepName ?? "خالد العتيبي",
      handoverDate: new Date().toISOString().slice(0, 10),
      notes: cpq.paymentInfo.collectionNote ?? "",
      receipt: null,
      confirmedPaidHalala: 0,
    },
    notes: cpq.notes ?? "",
    updatedAt: cpq.updatedAt,
  };
}

/**
 * Deterministic fingerprint of customer + door specifications + quantities.
 * Used to invalidate declarations if specs change after the user checked them!
 */
export function computeOrderReviewSpecsFingerprint(draft: OrderReviewDraft): string {
  const sig = {
    customer: draft.customer
      ? `${draft.customer.name}|${draft.customer.mobile}|${draft.customer.city}|${draft.customer.address}`
      : "NONE",
    lines: draft.lines.map((l) => ({
      id: l.lineId,
      q: l.quantity,
      c: l.configuration,
    })),
    snapshots: draft.linePricingSnapshots ?? null,
  };
  return JSON.stringify(sig);
}

/**
 * Pure integer halala financial calculator.
 * Strictly separates Recorded Advance Deposit from Confirmed Received Payments!
 */
export function computeReviewFinancials(
  subtotalHalala: number,
  vatHalala: number,
  grandTotalHalala: number,
  payment: ReviewPaymentState
): ReviewFinancialSummary {
  const rawSar = payment.amountSar;
  let depositErrorAr: string | null = null;
  let depositWarningAr: string | null = null;

  const isValidNumber = typeof rawSar === "number" && Number.isFinite(rawSar);
  const recordedDepositHalala = isValidNumber ? Math.round(rawSar * 100) : 0;

  if (!isValidNumber || rawSar < 0) {
    depositErrorAr = "مبلغ الدفعة المقدمة يجب أن يكون صفراً أو قيمة موجبة صالحة.";
  } else if (recordedDepositHalala > grandTotalHalala && grandTotalHalala > 0) {
    depositErrorAr = `الدفعة المقدمة (${formatSarFromHalala(recordedDepositHalala)}) تتجاوز إجمالي الطلب (${formatSarFromHalala(grandTotalHalala)}) — لا يُسمح بتجاوز إجمالي الطلب.`;
  } else if (recordedDepositHalala > 0 && !payment.method) {
    depositErrorAr = "يجب اختيار طريقة الدفع عند تسجيل دفعة مقدمة أكبر من صفر.";
  }

  // Optional non-blocking receipt warning for bank transfer / POS when amount > 0
  if (
    !depositErrorAr &&
    recordedDepositHalala > 0 &&
    (payment.method === "bank_transfer" || payment.method === "pos_mada") &&
    !payment.receipt
  ) {
    depositWarningAr =
      payment.method === "bank_transfer"
        ? "لم يُرفق إيصال التحويل البنكي بعد (اختياري، لكنه يُسرّع مطابقة القسم المالي)."
        : "لم يُرفق إيصال عملية نقاط البيع (اختياري، وتخضع العملية للتسوية المالية).";
  }

  const clampedDeposit = Math.max(0, Math.min(grandTotalHalala, recordedDepositHalala));
  const arithmeticRemainingHalala = Math.max(0, grandTotalHalala - clampedDeposit);

  // CRITICAL INVARIANT: Unconfirmed deposits (bank transfer, cash with rep, POS) NEVER reduce confirmed unpaid balance!
  const confirmedPaidHalala = Math.max(
    0,
    Math.min(grandTotalHalala, Math.round(payment.confirmedPaidHalala || 0))
  );
  const confirmedUnpaidBalanceHalala = Math.max(
    0,
    grandTotalHalala - confirmedPaidHalala
  );

  let paymentStatus: ReviewPaymentStatus = "NO_DEPOSIT";
  let paymentStatusLabelAr = "لا توجد دفعة مقدمة مسجلة";
  if (recordedDepositHalala > 0 && payment.method) {
    const meta = PAYMENT_METHOD_META[payment.method];
    paymentStatus = meta.statusOnSubmit;
    paymentStatusLabelAr = meta.statusLabelAr;
  } else if (recordedDepositHalala > 0) {
    paymentStatus = "PENDING_VERIFICATION";
    paymentStatusLabelAr = "بانتظار تحديد طريقة الدفع";
  }

  return {
    subtotalHalala,
    vatHalala,
    grandTotalHalala,
    recordedDepositHalala: Math.max(0, recordedDepositHalala),
    arithmeticRemainingHalala,
    confirmedPaidHalala,
    confirmedUnpaidBalanceHalala,
    paymentStatus,
    paymentStatusLabelAr,
    depositErrorAr,
    depositWarningAr,
    isEstimated: true,
  };
}

/**
 * Single Source of Truth Order Review Readiness Evaluator.
 * Independently re-validates every line from raw DoorConfiguration (never trusts `valid=true`!),
 * verifies imported pricing snapshots, computes halala financials, and checks all 8 submission gates.
 */
export function evaluateOrderReview(
  draft: OrderReviewDraft,
  declarations: ReviewDeclarations
): ReviewReadinessEvaluation {
  const cpqAdapter: CpqDraft = {
    schemaVersion: draft.schemaVersion,
    draftId: draft.draftId,
    roleContext: draft.roleContext,
    customer: draft.customer,
    lines: draft.lines,
    attachments: draft.attachments,
    paymentInfo: {
      hasPreliminaryDeposit: draft.payment.amountSar > 0,
      depositAmountSar: draft.payment.amountSar > 0 ? draft.payment.amountSar : null,
      paymentMethod:
        draft.payment.method === "pos_mada"
          ? "pos_mada"
          : draft.payment.method === "cash_with_rep"
            ? "cash_receipt"
            : "bank_transfer",
      referenceCode: draft.payment.referenceCode,
      collectionNote: draft.payment.notes,
    },
    notes: draft.notes,
    updatedAt: draft.updatedAt,
  };

  const draftEval = evaluateDraft(cpqAdapter);

  // Verify pricing consistency if imported JSON supplied pricingSnapshots
  let needsRepricing = false;
  let repricingReasonAr: string | null = null;
  let effectiveSubtotalHalala = draftEval.subtotalHalala;

  if (draft.linePricingSnapshots && Object.keys(draft.linePricingSnapshots).length > 0) {
    let snapSubtotal = 0;
    for (const line of draft.lines) {
      const snap = draft.linePricingSnapshots[line.lineId];
      const computed = draftEval.lineEvaluations[line.lineId]?.pricing;
      if (!snap || !computed) continue;
      if (
        !Number.isFinite(snap.unitTotalHalala) ||
        !Number.isFinite(snap.lineTotalHalala) ||
        snap.unitTotalHalala <= 0 ||
        snap.lineTotalHalala <= 0 ||
        Math.abs(snap.unitTotalHalala * line.quantity - snap.lineTotalHalala) > 1
      ) {
        needsRepricing = true;
        repricingReasonAr = `بيانات السعر المستوردة للبند ${line.lineId} غير متسقة حسابياً — يحتاج إعادة تسعير قبل الإرسال.`;
        break;
      }
      if (Math.abs(snap.lineTotalHalala - computed.lineTotalHalala) > 100) {
        needsRepricing = true;
        repricingReasonAr = `السعر المستورد للبند ${line.lineId} (${formatSarFromHalala(snap.lineTotalHalala)}) لا يتطابق مع قواعد تسعير مهيّئ سنديان (${formatSarFromHalala(computed.lineTotalHalala)}) — يحتاج إعادة تسعير.`;
        break;
      }
      snapSubtotal += snap.lineTotalHalala;
    }
    if (!needsRepricing && snapSubtotal > 0 && Object.keys(draft.linePricingSnapshots).length === draft.lines.length) {
      effectiveSubtotalHalala = snapSubtotal;
    }
  }

  const effectiveVatHalala = Math.round(effectiveSubtotalHalala * CPQ_VAT_RATE);
  const effectiveGrandTotalHalala = effectiveSubtotalHalala + effectiveVatHalala;

  const financials = computeReviewFinancials(
    effectiveSubtotalHalala,
    effectiveVatHalala,
    effectiveGrandTotalHalala,
    draft.payment
  );

  const blockingIssues: ReviewIssueItem[] = [];
  const activeWarnings: ReviewIssueItem[] = [];
  const missingRequirements: ReviewReadinessEvaluation["missingRequirements"] = [];

  // 1. Customer completeness
  if (!draft.customer || !draft.customer.name.trim()) {
    const detail = "يجب تحديد العميل واسمه الكامل قبل إرسال الطلب للمراجعة.";
    blockingIssues.push({
      id: "customer-missing",
      severity: "blocking",
      code: "CUSTOMER_MISSING",
      sectionAnchor: "customer",
      titleAr: "بيانات العميل غير مكتملة",
      detailAr: detail,
      suggestionAr: "عد إلى الخطوة 1 أو أكمل بيانات العميل محلياً.",
    });
    missingRequirements.push({
      code: "CUSTOMER_MISSING",
      sectionAnchor: "customer",
      labelAr: "استكمال بيانات العميل",
      detailAr: detail,
    });
  } else {
    const missingFields: string[] = [];
    if (!isValidSaudiMobile(draft.customer.mobile)) missingFields.push("رقم الجوال السعودي");
    if (!draft.customer.city.trim()) missingFields.push("المدينة");
    if (!draft.customer.address.trim()) missingFields.push("العنوان");

    if (missingFields.length > 0) {
      const detail = `الحقول الناقصة أو غير الصالحة للعميل: ${missingFields.join("، ")}.`;
      blockingIssues.push({
        id: "customer-incomplete-fields",
        severity: "blocking",
        code: "CUSTOMER_INCOMPLETE",
        sectionAnchor: "customer",
        titleAr: "بيانات تواصل أو عنوان العميل غير مكتملة",
        detailAr: detail,
        suggestionAr: "استكمل رقم الجوال السعودي والمدينة والعنوان قبل الإرسال.",
      });
      missingRequirements.push({
        code: "CUSTOMER_INCOMPLETE",
        sectionAnchor: "customer",
        labelAr: "استكمال تواصل/عنوان العميل",
        detailAr: detail,
      });
    }
  }

  // 2. At least one door line
  if (draft.lines.length === 0) {
    const detail = "لا يحتوي الطلب على أي بنود أبواب حالياً.";
    blockingIssues.push({
      id: "no-lines",
      severity: "blocking",
      code: "NO_LINES",
      sectionAnchor: "lines",
      titleAr: "الطلب فارغ بدون بنود أبواب",
      detailAr: detail,
      suggestionAr: "عُد إلى معالج تكوين الأبواب 03 لإضافة باب واحد صالح على الأقل.",
    });
    missingRequirements.push({
      code: "NO_LINES",
      sectionAnchor: "lines",
      labelAr: "إضافة بند باب واحد على الأقل",
      detailAr: detail,
    });
  }

  // 3. Re-validated line blocking errors & warnings
  for (const line of draft.lines) {
    const lineEval = draftEval.lineEvaluations[line.lineId];
    if (!lineEval) continue;
    for (const msg of lineEval.messages) {
      if (msg.severity === "blocking") {
        blockingIssues.push({
          id: msg.id,
          severity: "blocking",
          code: msg.code,
          lineId: line.lineId,
          sectionAnchor: "lines",
          titleAr: `البند ${line.lineId}: ${msg.titleAr}`,
          detailAr: msg.reasonAr,
          suggestionAr: msg.suggestionAr,
        });
      } else if (msg.severity === "warning") {
        activeWarnings.push({
          id: msg.id,
          severity: "warning",
          code: msg.code,
          lineId: line.lineId,
          sectionAnchor: "warnings",
          titleAr: `البند ${line.lineId}: ${msg.titleAr}`,
          detailAr: msg.reasonAr,
          suggestionAr: msg.suggestionAr,
        });
      }
    }
  }

  if (draftEval.totalBlockingCount > 0) {
    missingRequirements.push({
      code: "LINE_BLOCKING_ERRORS",
      sectionAnchor: "lines",
      labelAr: `معالجة ${draftEval.totalBlockingCount} خطأ مانع في البنود`,
      detailAr: "توجد مواصفات غير متوافقة أو مقاسات خارج الحدود المسموحة تمنع الإرسال.",
    });
  }

  // 4. Pricing validity & consistency
  if (needsRepricing && repricingReasonAr) {
    blockingIssues.push({
      id: "pricing-mismatch",
      severity: "blocking",
      code: "NEEDS_REPRICING",
      sectionAnchor: "lines",
      titleAr: "يحتاج إعادة تسعير",
      detailAr: repricingReasonAr,
      suggestionAr: "أعد احتساب الأسعار وفق قواعد مهيّئ سنديان أو راجع المسودة في الشاشة 03.",
    });
    missingRequirements.push({
      code: "NEEDS_REPRICING",
      sectionAnchor: "lines",
      labelAr: "إعادة تسعير البنود",
      detailAr: repricingReasonAr,
    });
  }

  // 5 & 6. Advance payment validation & method requirement
  if (financials.depositErrorAr) {
    blockingIssues.push({
      id: "payment-error",
      severity: "blocking",
      code: "PAYMENT_INVALID",
      sectionAnchor: "payment",
      titleAr: "بيانات الدفعة المقدمة غير صالحة",
      detailAr: financials.depositErrorAr,
      suggestionAr: "صحّح مبلغ الدفعة أو اختر طريقة الدفع المناسبة.",
    });
    missingRequirements.push({
      code: "PAYMENT_INVALID",
      sectionAnchor: "payment",
      labelAr: "تصحيح بيانات الدفعة المقدمة",
      detailAr: financials.depositErrorAr,
    });
  }

  if (financials.depositWarningAr) {
    activeWarnings.push({
      id: "payment-missing-receipt-warn",
      severity: "warning",
      code: "PAYMENT_RECEIPT_OPTIONAL_MISSING",
      sectionAnchor: "payment",
      titleAr: "إيصال الدفعة غير مرفق",
      detailAr: financials.depositWarningAr,
      suggestionAr: "يمكنك إرفاق إيصال التحويل/الشبكة محلياً أو المتابعة بعد الإقرار بالتحذير.",
    });
  }

  // Warn if imported attachments lack live files (informational/warning — non-blocking)
  const missingLocalAttachments = draft.attachments.filter((a) => a.reattachRequired && !a.hasLivePreview);
  if (missingLocalAttachments.length > 0) {
    activeWarnings.push({
      id: "attachments-reattach-warn",
      severity: "warning",
      code: "ATTACHMENTS_MISSING_LOCAL_FILE",
      sectionAnchor: "attachments",
      titleAr: `توجد ${missingLocalAttachments.length} مرفقات بدون ملف معاينة محلي`,
      detailAr:
        "تم استيراد البيانات الوصفية للمرفقات من JSON دون الملفات الأصلية؛ يمكنك إعادة إرفاقها أو المتابعة.",
      suggestionAr: "استخدم زر «إعادة إرفاق الملف» في قسم المرفقات للمعاينة قبل الإرسال.",
    });
  }

  // 7 & 8. Declarations check (auto-invalidated if specs changed!)
  const specsFingerprint = computeOrderReviewSpecsFingerprint(draft);
  const fingerprintMatches = declarations.specsFingerprint === specsFingerprint;

  const dimsChecked = fingerprintMatches && declarations.reviewedDimensionsWithCustomer;
  const colorsChecked = fingerprintMatches && declarations.reviewedColorsAndModels;
  const warningsChecked =
    activeWarnings.length === 0 || (fingerprintMatches && declarations.acknowledgedActiveWarnings);

  if (!dimsChecked) {
    missingRequirements.push({
      code: "DECLARATION_DIMENSIONS",
      sectionAnchor: "declarations",
      labelAr: "إقرار مراجعة المقاسات مع العميل",
      detailAr: "يجب تأكيد مراجعة جميع مقاسات الأبواب مع العميل قبل الإرسال.",
    });
  }
  if (!colorsChecked) {
    missingRequirements.push({
      code: "DECLARATION_COLORS",
      sectionAnchor: "declarations",
      labelAr: "إقرار مراجعة الألوان والموديلات",
      detailAr: "يجب تأكيد مراجعة الألوان والموديلات والتشطيبات المطلوبة قبل الإرسال.",
    });
  }
  if (activeWarnings.length > 0 && !warningsChecked) {
    missingRequirements.push({
      code: "DECLARATION_WARNINGS",
      sectionAnchor: "warnings",
      labelAr: `الإقرار بالاطلاع على التحذيرات (${activeWarnings.length})`,
      detailAr: "يجب تأكيد الاطلاع على التحذيرات النشطة قبل إرسال الطلب للمراجعة.",
    });
  }

  const declarationsValid = dimsChecked && colorsChecked && warningsChecked;
  const canSubmit =
    blockingIssues.length === 0 &&
    missingRequirements.length === 0 &&
    declarationsValid;

  return {
    draftEval,
    lineEvaluations: draftEval.lineEvaluations,
    financials,
    needsRepricing,
    repricingReasonAr,
    blockingIssues,
    activeWarnings,
    missingRequirements,
    declarationsValid,
    canSubmit,
    specsFingerprint,
  };
}

/**
 * Safely parses & validates an imported JSON Order Draft from Screen 03 or exported Order Review.
 * Never corrupts current draft on invalid JSON; flags incompatible schema or missing fields cleanly.
 */
export function parseOrderReviewImportedJson(
  rawText: string
): { ok: true; draft: OrderReviewDraft } | { ok: false; errorAr: string } {
  let rawObj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        errorAr: "بنية ملف JSON غير صالحة — يجب أن يكون كائن مسودة سنديان.",
      };
    }
    rawObj = parsed as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      errorAr: "تعذر قراءة الملف: صيغة JSON غير صالحة. تم الاحتفاظ بالطلب الحالي دون تعديل.",
    };
  }

  if (
    rawObj.schemaVersion !== undefined &&
    rawObj.schemaVersion !== ORDER_REVIEW_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      errorAr: `إصدار مخطط البيانات غير متوافق (${String(rawObj.schemaVersion)}). الإصدار المدعوم هو ${ORDER_REVIEW_SCHEMA_VERSION}.`,
    };
  }

  // Use Screen 03 strict parser first
  const cpqRes = parseImportedDraftJson(rawText);
  if (!cpqRes.ok) {
    return cpqRes;
  }

  // Extract optional imported pricingSnapshots per line (for consistency verification!)
  const linePricingSnapshots: Record<string, ReviewLinePricingSnapshot> = {};
  if (Array.isArray(rawObj.lines)) {
    for (let i = 0; i < rawObj.lines.length; i += 1) {
      const rl = rawObj.lines[i] as Record<string, unknown> | undefined;
      const lineId = cpqRes.draft.lines[i]?.lineId;
      if (rl?.pricingSnapshot && typeof rl.pricingSnapshot === "object" && lineId) {
        const ps = rl.pricingSnapshot as Record<string, unknown>;
        linePricingSnapshots[lineId] = {
          unitTotalHalala: Number(ps.unitTotalHalala ?? 0),
          lineTotalHalala: Number(ps.lineTotalHalala ?? 0),
        };
      }
    }
  }

  const reviewDraft = convertCpqDraftToReviewDraft(cpqRes.draft, {
    isDatabaseDraft: false,
    isReferenceScenario: false,
    distributorName:
      typeof rawObj.distributorName === "string" ? rawObj.distributorName : null,
    salesRepName:
      typeof rawObj.salesRepName === "string" ? rawObj.salesRepName : null,
    linePricingSnapshots:
      Object.keys(linePricingSnapshots).length > 0 ? linePricingSnapshots : undefined,
  });

  // Preserve extended payment object if exported from Screen 04
  if (rawObj.payment && typeof rawObj.payment === "object") {
    const p = rawObj.payment as Record<string, unknown>;
    reviewDraft.payment = {
      ...reviewDraft.payment,
      amountSar: typeof p.amountSar === "number" ? p.amountSar : reviewDraft.payment.amountSar,
      method:
        p.method === "bank_transfer" ||
        p.method === "cash_with_rep" ||
        p.method === "pos_mada"
          ? p.method
          : reviewDraft.payment.method,
      referenceCode:
        typeof p.referenceCode === "string"
          ? p.referenceCode
          : reviewDraft.payment.referenceCode,
      repName: typeof p.repName === "string" ? p.repName : reviewDraft.payment.repName,
      handoverDate:
        typeof p.handoverDate === "string"
          ? p.handoverDate
          : reviewDraft.payment.handoverDate,
      notes: typeof p.notes === "string" ? p.notes : reviewDraft.payment.notes,
      confirmedPaidHalala: 0, // Imported unverified draft never claims confirmed payment
    };
  }

  return { ok: true, draft: reviewDraft };
}

/**
 * Validates a local receipt file (PNG / JPG / PDF) and size limit before previewing locally.
 */
export function validateLocalReceiptFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true } | { ok: false; errorAr: string } {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  const mimeOk =
    ALLOWED_RECEIPT_MIMES.includes(
      file.type as (typeof ALLOWED_RECEIPT_MIMES)[number]
    ) || ["png", "jpg", "jpeg", "pdf"].includes(ext);

  if (!mimeOk) {
    return {
      ok: false,
      errorAr: "نوع الملف غير مدعوم. يُسمح فقط بملفات PNG أو JPG/JPEG أو PDF.",
    };
  }
  if (file.size > MAX_LOCAL_RECEIPT_BYTES) {
    return {
      ok: false,
      errorAr: "حجم الملف يتجاوز الحد المسموح (5 ميجابايت). يرجى اختيار ملف أصغر.",
    };
  }
  return { ok: true };
}

/**
 * Builds privacy-safe WhatsApp share text containing ONLY order number and review status
 * (ZERO customer mobile, prices, financial balances, or file:// links!).
 */
export function buildWhatsAppShareMessage(orderId: string): string {
  return [
    "مرحباً، تم إرسال طلب الأبواب إلى مصنع سنديان للمراجعة.",
    `رقم الطلب: ${orderId}`,
    "الحالة الحالية: مرسل للمراجعة.",
    "سيتم تحديث حالة الطلب بعد مراجعته واعتماده.",
  ].join("\n\n");
}

export function buildWhatsAppShareUrl(orderId: string): string {
  return `https://wa.me/?text=${encodeURIComponent(
    buildWhatsAppShareMessage(orderId)
  )}`;
}

export { CPQ_COLORS, CPQ_MODELS, formatSarFromHalala };
