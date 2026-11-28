import type { DoorConfiguration } from "@/domain/cpq/types";
import { evaluateOrderLine } from "@/domain/cpq/pricing-bom";
import type { PublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";
import type { PublishedRulesRuntimeContext } from "@/domain/rules-studio/published-rules-bridge";
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  ALLOWED_SUPPORT_PHOTO_MIME_TYPES,
  MAX_SUPPORT_PHOTOS,
  MAX_UPLOAD_SIZE_BYTES,
  PORTAL_FINISH_VISUAL_PRESETS,
  PORTAL_MODEL_LABELS_AR,
  PORTAL_ORDER_STATUS_META,
  PORTAL_PAYMENT_METHOD_META,
} from "./config";
import {
  PORTAL_SCHEMA_VERSION,
  type PortalDoorUnitDto,
  type PortalDraftConfigDto,
  type PortalExportPayload,
  type PortalFinishAvailabilityDto,
  type PortalOrderCategoryFilter,
  type PortalOrderDto,
  type PortalOrderProgressDto,
  type PortalOrderStatusKey,
  type PortalPaymentMethodKey,
  type PortalPaymentRecordDto,
  type PortalRoleKey,
  type PortalSupportTicketDto,
  type PortalTemplateValidationIssueDto,
  type PortalTemplateValidationResultDto,
} from "./types";

/**
 * Formats integer halalas (1 SAR = 100 halala) into clean SAR string.
 */
export function formatPortalSar(amountMinor: number): string {
  const sar = amountMinor / 100;
  return `${sar.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}

export function formatPortalDateAr(iso: string | null | undefined): string {
  if (!iso) return "قيد التحديث";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "قيد التحديث";
  return d.toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Riyadh",
  });
}

export function formatPortalDateTimeAr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
}

/**
 * Single Source of Truth door readiness calculator.
 *
 * STRICT INVARIANTS (Sections 14 & 41):
 * - A door in PACKAGING_PENDING_QC, QUALITY_CHECK, ON_HOLD, or REWORK is NEVER counted as ready!
 * - Only doors that passed QC (qualityState === "PASSED") and reached READY or DELIVERED count.
 * - Readiness percentage is rounded to 1 decimal place (e.g. 7/12 = 58.3%).
 */
export function computePortalOrderProgress(
  doorUnits: PortalDoorUnitDto[]
): PortalOrderProgressDto {
  const totalDoors = doorUnits.length;
  let readyDoors = 0;
  let deliveredDoors = 0;
  let inProductionDoors = 0;
  let stoppedOrReworkDoors = 0;
  let notStartedDoors = 0;

  for (const unit of doorUnits) {
    if (unit.productionState === "DELIVERED" && unit.qualityState === "PASSED") {
      deliveredDoors += 1;
      readyDoors += 1;
    } else if (
      unit.productionState === "READY" &&
      unit.qualityState === "PASSED"
    ) {
      readyDoors += 1;
    } else if (
      unit.productionState === "ON_HOLD" ||
      unit.productionState === "REWORK" ||
      unit.qualityState === "REWORK_REQUIRED"
    ) {
      stoppedOrReworkDoors += 1;
    } else if (unit.productionState === "NOT_STARTED") {
      notStartedDoors += 1;
    } else {
      // IN_PRODUCTION, PACKAGING_PENDING_QC, QUALITY_CHECK
      inProductionDoors += 1;
    }
  }

  const readinessPct =
    totalDoors > 0 ? Math.round((readyDoors / totalDoors) * 1000) / 10 : 0;
  const isFullyReady = totalDoors > 0 && readyDoors === totalDoors;

  const readinessLabelAr =
    totalDoors === 0
      ? "لا توجد أبواب مولّدة بعد"
      : deliveredDoors === totalDoors
        ? `تم تسليم جميع الأبواب (${totalDoors} من ${totalDoors})`
        : `${readyDoors} من ${totalDoors} جاهزة (${readinessPct}%)`;

  return {
    totalDoors,
    readyDoors,
    deliveredDoors,
    inProductionDoors,
    stoppedOrReworkDoors,
    notStartedDoors,
    readinessPct,
    readinessLabelAr,
    isFullyReady,
  };
}

/**
 * Generates an honest, data-backed friendly Arabic sentence for an order.
 * Never overpromises delivery before readiness + payment conditions are met.
 */
export function buildFriendlyOrderStatusMessage(params: {
  orderStatus: PortalOrderStatusKey;
  progress: PortalOrderProgressDto;
  unpaidBalanceMinor: number;
  pendingPaidMinor: number;
  isCurrentAccountBillingParty: boolean;
}): string {
  const { orderStatus, progress, unpaidBalanceMinor, pendingPaidMinor } = params;

  switch (orderStatus) {
    case "CORRECTION_REQUIRED":
      return "يحتاج هذا الطلب إلى استكمال أو تعديل بعض المواصفات قبل إحالته للاعتماد.";
    case "SUBMITTED":
    case "IN_REVIEW":
      return "تم استلام طلبك وهو قيد المراجعة الفنية والتجارية لدى فريق سنديان.";
    case "AWAITING_APPROVAL":
      return "اكتملت المراجعة الأولية والطلب بانتظار الاعتماد النهائي قبل جدولة التصنيع.";
    case "APPROVED":
      return `تم اعتماد الطلب (${progress.totalDoors} باباً) وجارٍ جدولته لبدء التصنيع.`;
    case "IN_PRODUCTION":
    case "QUALITY_CHECK":
      if (progress.readyDoors > 0) {
        return `اكتمل تصنيع وفحص ${progress.readyDoors} أبواب من أصل ${progress.totalDoors}، والعمل جارٍ على بقية الأبواب.`;
      }
      return "نعمل حالياً على تصنيع أبواب طلبك عبر محطات الإنتاج المعتمدة.";
    case "READY":
    case "AWAITING_PAYMENT":
      if (unpaidBalanceMinor > 0) {
        if (pendingPaidMinor > 0) {
          return "جميع الأبواب جاهزة، وهناك دفعة مسجلة بانتظار تأكيد المصنع لاستكمال شروط التسليم.";
        }
        return "جميع الأبواب جاهزة بعد اجتياز فحص الجودة؛ ترتيبات التسليم تعتمد على استكمال السداد والشروط المعتمدة.";
      }
      return "جميع الأبواب جاهزة ومكتملة الشروط، وجارٍ تنسيق موعد التسليم معك.";
    case "ARRANGING_DELIVERY":
      return "جميع الأبواب جاهزة ومكتملة السداد؛ فريق الشحن يعمل على تنسيق موعد التسليم.";
    case "DELIVERED":
      return "تم توثيق تسليم جميع أبواب هذا الطلب بنجاح. شكراً لثقتك بمصنع سنديان.";
    case "CANCELLED":
      return "تم إلغاء هذا الطلب بناءً على السجل التجاري المعتمد.";
    case "REJECTED":
      return "لم يُعتمد هذا الطلب بصورته السابقة؛ يمكنك مراجعة التفاصيل أو إنشاء طلب جديد.";
    default:
      return "الطلب محفوظ كمسودة ولم يُرسل للاعتماد بعد.";
  }
}

/**
 * Strict account-scope predicate (Section 6 & 49).
 * An external user may ONLY see orders linked to their stable commercial account ID.
 */
export function isOrderVisibleToAccount(
  order: {
    customerPartyId: string;
    distributorPartyId: string | null;
    billingPartyId: string;
  },
  account: { accountId: string; accountType: "DISTRIBUTOR" | "CUSTOMER" }
): boolean {
  if (account.accountType === "DISTRIBUTOR") {
    return (
      order.distributorPartyId === account.accountId ||
      order.billingPartyId === account.accountId
    );
  }
  return order.customerPartyId === account.accountId;
}

/**
 * Strict billing-obligation predicate (Section 5, 29 & Scenario 12).
 * Prevents duplicating receivables between distributor and end-customer.
 */
export function isOrderBilledToAccount(
  order: { billingPartyId: string },
  accountId: string
): boolean {
  return order.billingPartyId === accountId;
}

/**
 * Computes financial summary for an order in integer halalas.
 * Pending payments NEVER reduce unpaidBalanceMinor!
 */
export function computeOrderFinancialSummary(params: {
  approvedTotalMinor: number;
  confirmedPaidMinor: number;
  pendingPaidMinor: number;
  currentlyDueMinor: number;
}): {
  unpaidBalanceMinor: number;
  currentlyDueMinor: number;
  paymentStatusLabelAr: string;
} {
  const unpaidBalanceMinor = Math.max(
    0,
    params.approvedTotalMinor - params.confirmedPaidMinor
  );
  const currentlyDueMinor = Math.min(
    unpaidBalanceMinor,
    Math.max(0, params.currentlyDueMinor)
  );

  let paymentStatusLabelAr = "غير مسدد";
  if (params.approvedTotalMinor <= 0) {
    paymentStatusLabelAr = "قيد التسعير (غير معتمد)";
  } else if (unpaidBalanceMinor === 0) {
    paymentStatusLabelAr = "مكتمل السداد";
  } else if (params.pendingPaidMinor > 0 && params.confirmedPaidMinor > 0) {
    paymentStatusLabelAr = "سداد جزئي + دفعة معلقة";
  } else if (params.pendingPaidMinor > 0) {
    paymentStatusLabelAr = "دفعة بانتظار التأكيد";
  } else if (params.confirmedPaidMinor > 0) {
    paymentStatusLabelAr = "سداد جزئي";
  }

  return {
    unpaidBalanceMinor,
    currentlyDueMinor,
    paymentStatusLabelAr,
  };
}

/**
 * Validates a saved door template live against Published Catalog (CAT-V*),
 * Published Rules (RULES-V*), and external Finish Availability (Screen 14).
 * Never treats a saved template as pre-approved pricing or guaranteed availability!
 */
export function validateSavedTemplateLive(params: {
  config: PortalDraftConfigDto;
  savedUnitPriceMinor: number | null;
  finishes: PortalFinishAvailabilityDto[];
  publishedCatalog: PublishedCatalogRuntimeContext | null;
  publishedRules: PublishedRulesRuntimeContext | null;
}): PortalTemplateValidationResultDto {
  const issues: PortalTemplateValidationIssueDto[] = [];
  const finishInfo = params.finishes.find(
    (f) => f.finishId === params.config.finishCode
  );
  const catalogVersion = params.publishedCatalog?.catalogVersion ?? "CAT-V2";
  const rulesVersion = params.publishedRules?.rulesVersion ?? "RULES-V2";

  // 1. Check published model status
  const catalogModel = params.publishedCatalog?.modelsByCode[params.config.modelCode];
  if (catalogModel && catalogModel.status === "ARCHIVED") {
    issues.push({
      code: "MODEL_ARCHIVED",
      severity: "BLOCKER",
      messageAr: `الموديل ${PORTAL_MODEL_LABELS_AR[params.config.modelCode]} لم يعد مفعّلاً في الكتالوج المنشور (${catalogVersion}).`,
    });
  }

  // 2. Check published Model × Finish compatibility (technical rule, separate from stock)
  const compatKey = `${params.config.modelCode}::${params.config.finishCode}`;
  const compat = params.publishedCatalog?.compatibilityByPair[compatKey];
  if (compat && !compat.compatible) {
    issues.push({
      code: "INCOMPATIBLE_PAIR",
      severity: "BLOCKER",
      messageAr:
        compat.blockReasonAr ??
        `اللون «${PORTAL_FINISH_VISUAL_PRESETS[params.config.finishCode]?.nameAr ?? params.config.finishCode}» غير متوافق فنياً مع موديل ${PORTAL_MODEL_LABELS_AR[params.config.modelCode]} في القواعد المنشورة الحالية.`,
    });
  }

  // 3. Check external finish availability (binary only — zero stock numbers!)
  if (finishInfo && finishInfo.externallyAvailable === false) {
    issues.push({
      code: "FINISH_UNAVAILABLE",
      severity: "BLOCKER",
      messageAr: `اللون «${finishInfo.nameAr}» غير متوفر حالياً للطلبات الجديدة — يرجى اختيار لون بديل قبل إنشاء مسودة الطلب.`,
    });
  }

  // 4. Recompute current estimated price + check CPQ & Published Rules
  const doorConfig: DoorConfiguration = {
    leafType: "single",
    openingWidthMm: params.config.widthMm,
    openingHeightMm: params.config.heightMm,
    wallThicknessMm: params.config.wallThicknessMm,
    model: params.config.modelCode,
    color: params.config.finishCode,
    hingeSide: params.config.hingeSide,
    swingDirection: params.config.swingDirection,
    frameOption: params.config.frameOption,
    architraveOption: params.config.architraveOption,
    lockType: params.config.lockType,
  };

  const liveEval = evaluateOrderLine(
    {
      lineId: "TPL-CHECK",
      quantity: 1,
      locationNote: "",
      notes: "",
      configuration: doorConfig,
    },
    params.publishedCatalog,
    params.publishedRules
  );

  for (const msg of liveEval.messages) {
    if (msg.severity === "blocking") {
      const msgText = msg.reasonAr || msg.titleAr;
      const alreadyReported = issues.some((i) => i.messageAr === msgText);
      if (!alreadyReported) {
        issues.push({
          code: "RULE_VIOLATION",
          severity: "BLOCKER",
          messageAr: msgText,
        });
      }
    }
  }

  const currentEstimatedUnitPriceMinor = liveEval.pricing.unitTotalHalala;
  const hasPriceChange =
    params.savedUnitPriceMinor !== null &&
    params.savedUnitPriceMinor > 0 &&
    Math.abs(currentEstimatedUnitPriceMinor - params.savedUnitPriceMinor) >= 100;

  if (hasPriceChange && params.savedUnitPriceMinor !== null) {
    issues.push({
      code: "PRICE_CHANGED",
      severity: "WARNING",
      messageAr: `تغيّر السعر التقديري الحالي (${formatPortalSar(currentEstimatedUnitPriceMinor)}) مقارنةً بالسعر المحفوظ سابقاً (${formatPortalSar(params.savedUnitPriceMinor)}). يُعتمد السعر المنشور الحالي عند إنشاء المسودة.`,
    });
  }

  const hasBlockers = issues.some((i) => i.severity === "BLOCKER");
  const suggestedAlternativeFinishes = params.finishes
    .filter((f) => {
      if (f.finishId === params.config.finishCode) return false;
      if (f.externallyAvailable !== true) return false;
      const pairCompat =
        params.publishedCatalog?.compatibilityByPair[
          `${params.config.modelCode}::${f.finishId}`
        ];
      return !pairCompat || pairCompat.compatible;
    })
    .map((f) => f.finishId);

  return {
    isValidToUseAsIs: !hasBlockers,
    hasBlockers,
    hasPriceChange,
    historicalUnitPriceMinor: params.savedUnitPriceMinor,
    currentEstimatedUnitPriceMinor,
    currentCatalogVersion: catalogVersion,
    currentRulesVersion: rulesVersion,
    issues,
    suggestedAlternativeFinishes,
  };
}

/**
 * Validates payment submission fields before persisting as PENDING_CONFIRMATION.
 */
export function validatePortalPaymentSubmission(input: {
  orderCode: string;
  amountMinor: number;
  method: PortalPaymentMethodKey;
  reference: string;
  paidAt: string;
  receiptFile?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    previewDataUrl?: string | null;
  } | null;
  existingPayments: Array<{
    orderCode: string;
    amountMinor: number;
    reference: string;
    status: string;
  }>;
}): { valid: boolean; errorAr?: string } {
  if (!input.orderCode.trim()) {
    return { valid: false, errorAr: "يرجى اختيار الطلب المراد تسجيل الدفعة عليه." };
  }
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    return { valid: false, errorAr: "يجب أن يكون مبلغ الدفعة أكبر من صفر." };
  }
  const methodMeta = PORTAL_PAYMENT_METHOD_META[input.method];
  if (!methodMeta) {
    return { valid: false, errorAr: "يرجى تحديد طريقة دفع صالحة." };
  }
  const cleanRef = input.reference.trim();
  if (methodMeta.requiresReference && cleanRef.length < 3) {
    return {
      valid: false,
      errorAr: "يرجى إدخال رقم مرجع التحويل أو الإيصال (3 أحرف على الأقل).",
    };
  }
  if (!input.paidAt || Number.isNaN(new Date(input.paidAt).getTime())) {
    return { valid: false, errorAr: "يرجى تحديد تاريخ دفع صحيح." };
  }
  if (methodMeta.requiresReceipt && !input.receiptFile) {
    return {
      valid: false,
      errorAr: `طريقة الدفع «${methodMeta.labelAr}» تتطلب إرفاق صورة إيصال أو مستند إثبات واضح قبل التسجيل.`,
    };
  }
  if (input.receiptFile) {
    if (!ALLOWED_RECEIPT_MIME_TYPES.has(input.receiptFile.mimeType.toLowerCase())) {
      return {
        valid: false,
        errorAr:
          "نوع ملف الإيصال غير مدعوم. يُقبل فقط: JPG أو PNG أو WebP أو PDF (يُمنع رفع SVG أو HTML).",
      };
    }
    if (
      input.receiptFile.sizeBytes <= 0 ||
      input.receiptFile.sizeBytes > MAX_UPLOAD_SIZE_BYTES
    ) {
      return {
        valid: false,
        errorAr: "حجم ملف الإيصال يتجاوز الحد المسموح (5 ميجابايت كحد أقصى).",
      };
    }
  }

  // Prevent obvious duplicate submission (same order + same reference + same amount while not rejected)
  const dup = input.existingPayments.find(
    (p) =>
      p.orderCode === input.orderCode &&
      p.status !== "REJECTED" &&
      p.reference.trim().toUpperCase() === cleanRef.toUpperCase() &&
      p.amountMinor === input.amountMinor
  );
  if (dup) {
    return {
      valid: false,
      errorAr: `يوجد تسجيل سابق مطابق بنفس المرجع (${cleanRef}) والمبلغ لهذا الطلب؛ يُمنع تكرار تسجيل الدفعة نفسها.`,
    };
  }

  return { valid: true };
}

/**
 * Validates support ticket submission (Scenario 18 blocks empty descriptions; validates photos).
 */
export function validatePortalSupportTicketInput(input: {
  orderCode: string;
  title: string;
  description: string;
  attachments?: Array<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }>;
}): { valid: boolean; errorAr?: string } {
  if (!input.orderCode.trim()) {
    return { valid: false, errorAr: "يرجى اختيار الطلب المرتبط بالملاحظة أو الشكوى." };
  }
  if (input.title.trim().length < 4) {
    return {
      valid: false,
      errorAr: "يرجى كتابة عنوان واضح للملاحظة أو الشكوى (4 أحرف على الأقل).",
    };
  }
  if (input.description.trim().length < 10) {
    return {
      valid: false,
      errorAr:
        "يرجى كتابة تفاصيل الملاحظة أو الشكوى بوضوح (10 أحرف على الأقل) قبل الإرسال.",
    };
  }
  const files = input.attachments ?? [];
  if (files.length > MAX_SUPPORT_PHOTOS) {
    return {
      valid: false,
      errorAr: `الحد الأقصى للصور المرفقة هو ${MAX_SUPPORT_PHOTOS} صور في البلاغ الواحد.`,
    };
  }
  for (const f of files) {
    if (!ALLOWED_SUPPORT_PHOTO_MIME_TYPES.has(f.mimeType.toLowerCase())) {
      return {
        valid: false,
        errorAr: `الملف «${f.fileName}» غير مسموح به. يُقبل فقط صور JPG أو PNG أو WebP.`,
      };
    }
    if (f.sizeBytes <= 0 || f.sizeBytes > MAX_UPLOAD_SIZE_BYTES) {
      return {
        valid: false,
        errorAr: `حجم الصورة «${f.fileName}» يتجاوز الحد المسموح (5 ميجابايت).`,
      };
    }
  }
  return { valid: true };
}

/**
 * Filters portal orders by category, search query, and extra filters.
 */
export function filterPortalOrders(
  orders: PortalOrderDto[],
  filters: {
    category: PortalOrderCategoryFilter;
    search: string;
    onlyUnpaid: boolean;
    onlyNeedsCorrection: boolean;
    doorCountBand: "all" | "1_5" | "6_10" | "11_plus";
    periodDays: "all" | "7" | "30" | "90";
    nowIso: string;
  }
): PortalOrderDto[] {
  const q = filters.search.trim().toLowerCase();
  const nowMs = new Date(filters.nowIso).getTime();

  return orders.filter((ord) => {
    if (filters.category !== "all") {
      const cat = PORTAL_ORDER_STATUS_META[ord.orderStatus]?.category ?? "active";
      if (filters.category === "needs_action") {
        if (ord.orderStatus !== "CORRECTION_REQUIRED") return false;
      } else if (filters.category === "active") {
        if (cat !== "active" && cat !== "needs_action") return false;
      } else if (cat !== filters.category) {
        return false;
      }
    }

    if (filters.onlyNeedsCorrection && ord.orderStatus !== "CORRECTION_REQUIRED") {
      return false;
    }

    if (
      filters.onlyUnpaid &&
      (!ord.canViewFinancials || (ord.unpaidBalanceMinor ?? 0) <= 0)
    ) {
      return false;
    }

    if (filters.doorCountBand === "1_5" && ord.progress.totalDoors > 5) {
      return false;
    }
    if (
      filters.doorCountBand === "6_10" &&
      (ord.progress.totalDoors < 6 || ord.progress.totalDoors > 10)
    ) {
      return false;
    }
    if (filters.doorCountBand === "11_plus" && ord.progress.totalDoors < 11) {
      return false;
    }

    if (filters.periodDays !== "all") {
      const days = Number(filters.periodDays);
      const createdMs = new Date(ord.createdAt).getTime();
      if (nowMs - createdMs > days * 86_400_000) return false;
    }

    if (q) {
      const hay = [
        ord.orderId,
        ord.projectName,
        ord.customerName,
        ord.statusLabelAr,
        ord.city,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

/**
 * Validates imported JSON payload against active user's account scope (Scenarios 23 & 24).
 * Rejects malformed JSON, wrong schemaVersion, or cross-account leakage!
 */
export function validatePortalImportJson(params: {
  rawJson: string;
  activeAccountId: string;
  activeRole: PortalRoleKey;
  visibleOrderIds: Set<string>;
  existingDraftIds: Set<string>;
  existingTemplateIds: Set<string>;
  existingPaymentIds: Set<string>;
  existingTicketIds: Set<string>;
}): {
  valid: boolean;
  errorAr?: string;
  warningsAr: string[];
  summary: {
    newDraftsCount: number;
    skippedDuplicateDrafts: number;
    newTemplatesCount: number;
    skippedDuplicateTemplates: number;
    newPaymentsCount: number;
    skippedDuplicatePayments: number;
    newTicketsCount: number;
    skippedDuplicateTickets: number;
  };
  parsed: PortalExportPayload | null;
} {
  const emptySummary = {
    newDraftsCount: 0,
    skippedDuplicateDrafts: 0,
    newTemplatesCount: 0,
    skippedDuplicateTemplates: 0,
    newPaymentsCount: 0,
    skippedDuplicatePayments: 0,
    newTicketsCount: 0,
    skippedDuplicateTickets: 0,
  };

  let raw: unknown;
  try {
    raw = JSON.parse(params.rawJson);
  } catch {
    return {
      valid: false,
      errorAr: "ملف JSON غير صالح برمجياً. يرجى التحقق من سلامة الملف قبل الاستيراد.",
      warningsAr: [],
      summary: emptySummary,
      parsed: null,
    };
  }

  if (!raw || typeof raw !== "object") {
    return {
      valid: false,
      errorAr: "محتوى الملف لا يطابق بنية بيانات بوابة سنديان.",
      warningsAr: [],
      summary: emptySummary,
      parsed: null,
    };
  }

  const data = raw as Partial<PortalExportPayload>;
  if (data.schemaVersion !== PORTAL_SCHEMA_VERSION) {
    return {
      valid: false,
      errorAr: `إصدار مخطط الملف (${String(data.schemaVersion ?? "غير معروف")}) غير متوافق مع الإصدار المدعوم (${PORTAL_SCHEMA_VERSION}).`,
      warningsAr: [],
      summary: emptySummary,
      parsed: null,
    };
  }

  if (
    !data.linkedAccount?.accountId ||
    data.linkedAccount.accountId !== params.activeAccountId
  ) {
    return {
      valid: false,
      errorAr:
        "تم رفض الاستيراد لحماية الخصوصية: بيانات الملف تخص حساباً تجارياً مختلفاً عن الحساب النشط حالياً.",
      warningsAr: [],
      summary: emptySummary,
      parsed: null,
    };
  }

  const warningsAr: string[] = [];
  const summary = { ...emptySummary };

  for (const d of data.drafts ?? []) {
    if (!d.draftId) continue;
    if (d.ownerAccountId && d.ownerAccountId !== params.activeAccountId) {
      warningsAr.push(`تم استبعاد المسودة ${d.draftId} لعدم ارتباطها بالحساب الحالي.`);
      continue;
    }
    if (params.existingDraftIds.has(d.draftId)) {
      summary.skippedDuplicateDrafts += 1;
    } else {
      summary.newDraftsCount += 1;
    }
  }

  for (const t of data.savedTemplates ?? []) {
    if (!t.templateId) continue;
    if (params.existingTemplateIds.has(t.templateId)) {
      summary.skippedDuplicateTemplates += 1;
    } else {
      summary.newTemplatesCount += 1;
    }
  }

  for (const p of data.paymentSubmissions ?? []) {
    if (!p.paymentId || !p.orderCode) continue;
    if (!params.visibleOrderIds.has(p.orderCode)) {
      warningsAr.push(
        `تم استبعاد الدفعة ${p.paymentId} لأن الطلب ${p.orderCode} خارج نطاق حسابك.`
      );
      continue;
    }
    if (params.existingPaymentIds.has(p.paymentId)) {
      summary.skippedDuplicatePayments += 1;
    } else {
      summary.newPaymentsCount += 1;
    }
  }

  for (const tk of data.supportTickets ?? []) {
    if (!tk.ticketId || !tk.orderCode) continue;
    if (!params.visibleOrderIds.has(tk.orderCode)) {
      warningsAr.push(
        `تم استبعاد الشكوى ${tk.ticketId} لأن الطلب ${tk.orderCode} خارج نطاق حسابك.`
      );
      continue;
    }
    if (params.existingTicketIds.has(tk.ticketId)) {
      summary.skippedDuplicateTickets += 1;
    } else {
      summary.newTicketsCount += 1;
    }
  }

  return {
    valid: true,
    warningsAr,
    summary,
    parsed: data as PortalExportPayload,
  };
}

/**
 * Strips any binary image data from JSON exports (with clear note) and guarantees
 * zero internal stock quantities, BOM data, other-account orders, or credentials!
 */
export function buildSafePortalExportPayload(params: {
  scope: PortalExportPayload["exportScope"];
  exportedAt: string;
  portalUser: { userId: string; displayName: string; roleId: PortalRoleKey };
  linkedAccount: {
    accountId: string;
    accountType: "DISTRIBUTOR" | "CUSTOMER";
    displayName: string;
    city: string;
  };
  orders: PortalOrderDto[];
  drafts: PortalExportPayload["drafts"];
  savedTemplates: Array<{
    templateId: string;
    title: string;
    descriptionAr: string | null;
    configurationSnapshot: PortalDraftConfigDto & {
      savedUnitPriceMinor: number | null;
      savedCatalogVersion: string | null;
    };
    createdAt: string;
    updatedAt: string;
  }>;
  payments: PortalPaymentRecordDto[];
  supportTickets: PortalSupportTicketDto[];
  notifications: PortalExportPayload["notifications"];
}): PortalExportPayload {
  const base: PortalExportPayload = {
    schemaVersion: PORTAL_SCHEMA_VERSION,
    exportedAt: params.exportedAt,
    exportScope: params.scope,
    privacyNoticeAr:
      "ملف تصدير مقيد بنطاق الحساب التجاري الحالي فقط — لا يتضمن طلبات حسابات أخرى أو أرصدة مخزون داخلية أو BOM أو بيانات عاملين أو كلمات مرور.",
    portalUser: {
      userId: params.portalUser.userId,
      displayName: params.portalUser.displayName,
      roleId: params.portalUser.roleId,
    },
    linkedAccount: {
      accountId: params.linkedAccount.accountId,
      accountType: params.linkedAccount.accountType,
      displayName: params.linkedAccount.displayName,
      city: params.linkedAccount.city,
    },
  };

  if (params.scope === "FULL_ACCOUNT") {
    base.visibleOrders = params.orders.map((o) => ({
      orderId: o.orderId,
      projectName: o.projectName,
      orderStatus: o.orderStatus,
      totalDoors: o.progress.totalDoors,
      readyDoors: o.progress.readyDoors,
      readinessPct: o.progress.readinessPct,
      expectedReadyAt: o.expectedReadyAt,
      unpaidBalanceMinor: o.canViewFinancials ? o.unpaidBalanceMinor : null,
    }));
    base.savedTemplates = params.savedTemplates;
    base.notifications = params.notifications;
  }

  if (params.scope === "FULL_ACCOUNT" || params.scope === "DRAFTS") {
    base.drafts = params.drafts ?? [];
  }

  if (params.scope === "FULL_ACCOUNT" || params.scope === "PAYMENTS") {
    base.paymentSubmissions = params.payments.map((p) => ({
      ...p,
      receiptMetadata: p.receiptMetadata
        ? {
            hasFile: p.receiptMetadata.hasFile,
            fileName: p.receiptMetadata.fileName,
            mimeType: p.receiptMetadata.mimeType,
            sizeBytes: p.receiptMetadata.sizeBytes,
            imageOmittedFromJsonNoticeAr:
              "تم استبعاد محتوى الصورة الثنائي من ملف JSON لتخفيف الحجم والحفاظ على الخصوصية.",
          }
        : null,
    }));
  }

  if (params.scope === "FULL_ACCOUNT" || params.scope === "SUPPORT_TICKETS") {
    base.supportTickets = params.supportTickets.map((tk) => ({
      ...tk,
      attachments: tk.attachments.map((att) => ({
        attachmentId: att.attachmentId,
        fileName: att.fileName,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        imageOmittedFromJsonNoticeAr:
          "صورة الشكوى محفوظة محلياً للعرض فقط ولم تُضمَّن كملف ثنائي في التصدير.",
      })),
    }));
  }

  return base;
}
