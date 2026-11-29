import type {
  AttachmentMeta,
  CpqCustomer,
  CpqDraft,
  CpqOrderLine,
  CpqPaymentInfo,
  CpqRoleContext,
} from "@/domain/cpq/types";
import { CPQ_VAT_RATE } from "@/domain/cpq/config";
import { createBlankPaymentInfo, createDraftCode } from "@/domain/cpq/demo-scenarios";
import {
  ALL_COMMERCIAL_SCOPE,
  buildOwnerWhere,
  canAccessOwnedRecord,
  ownerStampForScope,
  type CommercialDataScope,
} from "@/lib/auth/data-scope";
import {
  isDemoToolsDisabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";
import {
  convertCpqDraftToReviewDraft,
  evaluateOrderReview,
  formatRiyadhTimestamp,
} from "@/domain/order-review/engine";
import { buildReferenceDemoDraft } from "@/domain/order-review/scenarios";
import {
  ORDER_REVIEW_SCHEMA_VERSION,
  type OrderReviewBootstrapPayload,
  type OrderReviewDraft,
  type ReviewDeclarations,
  type ReviewPaymentMethod,
  type ReviewPaymentStatus,
  type SubmittedOrderActivityEntry,
  type SubmittedOrderContract,
} from "@/domain/order-review/types";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";
import { getPublishedCatalogForConsumers } from "./catalog-studio-service";
import { getPublishedRulesForConsumers } from "./rules-studio-service";
import { buildPublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";

export class OrderReviewDomainError extends Error {
  statusCode: number;
  details?: string[];

  constructor(message: string, statusCode = 400, details?: string[]) {
    super(message);
    this.name = "OrderReviewDomainError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

function mapSubmissionRowToContract(row: {
  orderCode: string;
  draftCode: string;
  schemaVersion: string;
  isReferenceDemo: boolean;
  customerName: string;
  customerMobile: string;
  customerCity: string;
  customerAddress: string;
  distributorName: string | null;
  salesRepName: string | null;
  subtotalHalala: number;
  vatHalala: number;
  grandTotalHalala: number;
  recordedDepositHalala: number;
  confirmedPaidHalala: number;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference: string | null;
  paymentDetailsJson: unknown;
  pricingSummaryJson?: unknown;
  linesSnapshotJson: unknown;
  attachmentsMetaJson: unknown;
  declarationsJson: unknown;
  acknowledgedWarnJson: unknown;
  activityLogJson: unknown;
  notes: string | null;
  submittedAt: Date;
}): SubmittedOrderContract {
  const payDetails = (row.paymentDetailsJson ?? {}) as Record<string, unknown>;
  const declarations = (row.declarationsJson ?? {}) as Record<string, unknown>;

  const pricingSummaryRaw =
    row.pricingSummaryJson && typeof row.pricingSummaryJson === "object"
      ? (row.pricingSummaryJson as Record<string, unknown>)
      : {};
  const catalogVersion =
    typeof pricingSummaryRaw.catalogVersion === "string"
      ? pricingSummaryRaw.catalogVersion
      : null;
  const rulesVersion =
    typeof pricingSummaryRaw.rulesVersion === "string"
      ? pricingSummaryRaw.rulesVersion
      : null;

  return {
    schemaVersion: row.schemaVersion || ORDER_REVIEW_SCHEMA_VERSION,
    orderId: row.orderCode,
    draftId: row.draftCode,
    submittedAt: row.submittedAt.toISOString(),
    submittedAtRiyadhAr: formatRiyadhTimestamp(row.submittedAt),
    status: "submitted",
    isReferenceDemo: row.isReferenceDemo,
    customer: {
      id: `cust-${row.orderCode}`,
      name: row.customerName,
      mobile: row.customerMobile,
      city: row.customerCity,
      address: row.customerAddress,
    },
    distributorName: row.distributorName,
    salesRepName: row.salesRepName,
    lines: Array.isArray(row.linesSnapshotJson)
      ? (row.linesSnapshotJson as SubmittedOrderContract["lines"])
      : [],
    pricingSummary: {
      currency: "SAR",
      catalogVersion,
      rulesVersion,
      vatRate: CPQ_VAT_RATE,
      subtotalHalala: row.subtotalHalala,
      vatHalala: row.vatHalala,
      grandTotalHalala: row.grandTotalHalala,
      recordedDepositHalala: row.recordedDepositHalala,
      arithmeticRemainingHalala: Math.max(
        0,
        row.grandTotalHalala - row.recordedDepositHalala
      ),
      confirmedPaidHalala: row.confirmedPaidHalala,
      confirmedUnpaidBalanceHalala: Math.max(
        0,
        row.grandTotalHalala - row.confirmedPaidHalala
      ),
      isEstimated: true,
    },
    advancePayment: {
      amountHalala: row.recordedDepositHalala,
      method: (row.paymentMethod || "none") as ReviewPaymentMethod | "none",
      referenceCode: row.paymentReference,
      repName: typeof payDetails.repName === "string" ? payDetails.repName : null,
      handoverDate:
        typeof payDetails.handoverDate === "string"
          ? payDetails.handoverDate
          : null,
      notes: typeof payDetails.notes === "string" ? payDetails.notes : null,
      verificationStatus: (row.paymentStatus ||
        "NO_DEPOSIT") as ReviewPaymentStatus,
      verificationStatusLabelAr:
        typeof payDetails.verificationStatusLabelAr === "string"
          ? payDetails.verificationStatusLabelAr
          : "لا توجد دفعة مقدمة مسجلة",
      receiptMetadata:
        payDetails.receiptMetadata && typeof payDetails.receiptMetadata === "object"
          ? (payDetails.receiptMetadata as SubmittedOrderContract["advancePayment"]["receiptMetadata"])
          : null,
    },
    attachmentsMetadata: Array.isArray(row.attachmentsMetaJson)
      ? (row.attachmentsMetaJson as SubmittedOrderContract["attachmentsMetadata"])
      : [],
    declarations: {
      reviewedDimensionsWithCustomer: Boolean(
        declarations.reviewedDimensionsWithCustomer
      ),
      reviewedColorsAndModels: Boolean(declarations.reviewedColorsAndModels),
      acknowledgedActiveWarnings: Boolean(
        declarations.acknowledgedActiveWarnings
      ),
      declaredAt:
        typeof declarations.declaredAt === "string"
          ? declarations.declaredAt
          : row.submittedAt.toISOString(),
    },
    acknowledgedWarnings: Array.isArray(row.acknowledgedWarnJson)
      ? (row.acknowledgedWarnJson as SubmittedOrderContract["acknowledgedWarnings"])
      : [],
    notes: row.notes ?? "",
    activityLog: Array.isArray(row.activityLogJson)
      ? (row.activityLogJson as SubmittedOrderActivityEntry[])
      : [],
  };
}

function buildBlankScopedReviewDraft(role: CpqRoleContext): OrderReviewDraft {
  const blank: CpqDraft = {
    schemaVersion: ORDER_REVIEW_SCHEMA_VERSION,
    draftId: createDraftCode(),
    roleContext: role,
    customer: null,
    lines: [],
    attachments: [],
    paymentInfo: createBlankPaymentInfo(),
    notes: "",
    updatedAt: new Date().toISOString(),
  };
  return convertCpqDraftToReviewDraft(blank, {
    isDatabaseDraft: false,
    isReferenceScenario: false,
  });
}

export async function getOrderReviewBootstrap(params: {
  draftCode?: string;
  orderId?: string;
  role: CpqRoleContext;
  /** P0-1: ownership scope (defaults to internal ALL for staff/dev callers). */
  scope?: CommercialDataScope;
}): Promise<OrderReviewBootstrapPayload> {
  const scope = params.scope ?? ALL_COMMERCIAL_SCOPE;
  const ownerWhere = buildOwnerWhere(scope);
  const normalizedOrderId = params.orderId?.trim() || null;
  const [recentDraftRows, recentSubmissionRows, rawDraftRow, rawSubForDraft, rawSubByOrder] =
    await Promise.all([
      prisma.configuratorDraft.findMany({
        where: { status: { not: "SUBMITTED" }, ...ownerWhere },
        orderBy: { updatedAt: "desc" },
        take: 8,
      }),
      prisma.orderSubmission.findMany({
        where: ownerWhere,
        orderBy: { submittedAt: "desc" },
        take: 6,
      }),
      params.draftCode
        ? prisma.configuratorDraft.findUnique({
            where: { draftCode: params.draftCode },
          })
        : Promise.resolve(null),
      params.draftCode
        ? prisma.orderSubmission.findFirst({
            where: { draftCode: params.draftCode, ...ownerWhere },
            orderBy: { submittedAt: "desc" },
          })
        : Promise.resolve(null),
      normalizedOrderId && !params.draftCode
        ? prisma.orderSubmission.findUnique({
            where: { orderCode: normalizedOrderId },
          })
        : Promise.resolve(null),
    ]);

  // Foreign records are treated exactly like missing records (no existence oracle).
  const specificDraftRow = canAccessOwnedRecord(scope, rawDraftRow) ? rawDraftRow : null;
  const existingSubForDraft = rawSubForDraft;
  const specificSubByOrder = canAccessOwnedRecord(scope, rawSubByOrder) ? rawSubByOrder : null;

  let initialDraft: OrderReviewDraft;
  if (specificDraftRow) {
    const role: CpqRoleContext =
      specificDraftRow.roleContext === "sales_rep" ||
      specificDraftRow.roleContext === "distributor"
        ? specificDraftRow.roleContext
        : "coordinator";

    const cpqDraft: CpqDraft = {
      schemaVersion: specificDraftRow.schemaVersion || ORDER_REVIEW_SCHEMA_VERSION,
      draftId: specificDraftRow.draftCode,
      roleContext: role,
      customer: (specificDraftRow.customerSnapshotJson as CpqCustomer | null) ?? null,
      lines: Array.isArray(specificDraftRow.linesJson)
        ? (specificDraftRow.linesJson as unknown as CpqOrderLine[])
        : [],
      attachments: Array.isArray(specificDraftRow.attachmentsMetaJson)
        ? (specificDraftRow.attachmentsMetaJson as unknown as AttachmentMeta[])
        : [],
      paymentInfo:
        specificDraftRow.paymentInfoJson &&
        typeof specificDraftRow.paymentInfoJson === "object"
          ? (specificDraftRow.paymentInfoJson as unknown as CpqPaymentInfo)
          : createBlankPaymentInfo(),
      notes: specificDraftRow.notes ?? "",
      updatedAt: specificDraftRow.updatedAt.toISOString(),
    };

    initialDraft = convertCpqDraftToReviewDraft(cpqDraft, {
      isDatabaseDraft: true,
      isReferenceScenario: false,
    });
  } else if (scope.kind === "ACCOUNT" || isDemoToolsDisabled()) {
    // External accounts and locked-down production never receive the ORD-2026-0042 reference
    // demo (it embeds another customer's name, mobile and address).
    initialDraft = buildBlankScopedReviewDraft(params.role);
  } else {
    // Standalone visit without a specific draft opens the canonical ORD-2026-0042 reference demo
    initialDraft = buildReferenceDemoDraft(params.role);
    if (normalizedOrderId && !specificSubByOrder) {
      initialDraft = {
        ...initialDraft,
        referenceOrderCode: normalizedOrderId,
      };
    }
  }

  const recentDrafts = recentDraftRows.map((d) => {
    const cust = d.customerSnapshotJson as CpqCustomer | null;
    const lines = Array.isArray(d.linesJson)
      ? (d.linesJson as unknown as CpqOrderLine[])
      : [];
    const totalDoors = lines.reduce(
      (sum, l) => sum + (Number.isFinite(l.quantity) ? l.quantity : 0),
      0
    );
    return {
      draftCode: d.draftCode,
      customerName: cust?.name || "عميل غير محدد",
      totalDoors,
      status: d.status,
      updatedAt: d.updatedAt.toISOString(),
    };
  });

  const recentSubmissions = recentSubmissionRows.map((s) => ({
    orderCode: s.orderCode,
    draftCode: s.draftCode,
    customerName: s.customerName,
    totalDoors: s.totalDoors,
    grandTotalHalala: s.grandTotalHalala,
    submittedAt: s.submittedAt.toISOString(),
  }));

  return {
    initialDraft,
    alreadySubmittedOrder: specificSubByOrder
      ? mapSubmissionRowToContract(specificSubByOrder)
      : existingSubForDraft && specificDraftRow?.status === "SUBMITTED"
        ? mapSubmissionRowToContract(existingSubForDraft)
        : null,
    recentDrafts,
    recentSubmissions,
    publicTrackingBaseUrl:
      process.env.NEXT_PUBLIC_TRACKING_BASE_URL?.trim() || null,
  };
}

export interface SubmitOrderReviewInput {
  draft: OrderReviewDraft;
  declarations: ReviewDeclarations;
  idempotencyKey: string;
  actorName?: string;
  simulateFailure?: boolean;
  /** P0-1: ownership scope of the submitting actor (defaults to internal ALL). */
  scope?: CommercialDataScope;
}

export async function submitOrderForReview(
  input: SubmitOrderReviewInput
): Promise<{
  submittedOrder: SubmittedOrderContract;
  messageAr: string;
}> {
  if (!input.draft || !input.declarations || !input.idempotencyKey?.trim()) {
    throw new OrderReviewDomainError(
      "بيانات إرسال الطلب غير مكتملة.",
      400
    );
  }

  // Scenario 7: Simulated transient submission failure (preserves draft & creates zero DB rows)
  if (input.simulateFailure) {
    throw new OrderReviewDomainError(
      "تعذر إكمال إرسال الطلب بسبب خلل اتصال مؤقت (محاكاة فشل الإرسال). لم تتغير حالة المسودة ولم تُفقد أي بيانات — يمكنك إعادة المحاولة الآن.",
      503
    );
  }

  const scope = input.scope ?? ALL_COMMERCIAL_SCOPE;

  // P0-1: The canonical ORD-2026-0042 reference demo can only be (re)submitted in demo
  // environments by internal staff — never by external accounts or in locked-down production.
  if (
    input.draft.isReferenceScenario &&
    (scope.kind === "ACCOUNT" || isDemoToolsDisabled() || isProductionAuthEnforced())
  ) {
    throw new OrderReviewDomainError(
      "لا يمكن إرسال سيناريو الطلب المرجعي التجريبي في هذه البيئة.",
      403
    );
  }

  // P0-1: An external account may only submit its own database draft; staff submitting on
  // behalf of an external account keep the draft's original owner on the submission.
  let owner = ownerStampForScope(scope);
  if (input.draft.isDatabaseDraft) {
    const sourceDraft = await prisma.configuratorDraft.findUnique({
      where: { draftCode: input.draft.draftId },
      select: { ownerAccountId: true, ownerUserId: true },
    });
    if (scope.kind === "ACCOUNT" && !canAccessOwnedRecord(scope, sourceDraft)) {
      throw new OrderReviewDomainError(
        "المسودة المطلوبة غير موجودة ضمن نطاق حسابك.",
        404
      );
    }
    if (scope.kind === "ALL" && sourceDraft?.ownerAccountId) {
      owner = {
        ownerAccountId: sourceDraft.ownerAccountId,
        ownerUserId: sourceDraft.ownerUserId,
      };
    }
  }

  // Strict server-side re-evaluation of ALL 8 readiness gates (never trusts client flags!)
  const evaluation = evaluateOrderReview(input.draft, input.declarations);
  if (!evaluation.canSubmit) {
    const reasons = evaluation.missingRequirements.map(
      (m) => `${m.labelAr}: ${m.detailAr}`
    );
    throw new OrderReviewDomainError(
      reasons[0] ?? "الطلب غير مستوفٍ لشروط الإرسال للمراجعة بعد.",
      400,
      reasons
    );
  }

  // Strict duplicate-submission prevention by idempotencyKey
  const existingByKey = await prisma.orderSubmission.findUnique({
    where: { idempotencyKey: input.idempotencyKey.trim() },
  });
  if (existingByKey) {
    throw new OrderReviewDomainError(
      `تم إرسال هذا الطلب مسبقاً برقم ${existingByKey.orderCode} — يُمنع تكرار الإرسال للطلب نفسه.`,
      409
    );
  }

  const now = new Date();
  const actor =
    input.actorName?.trim() ||
    input.draft.salesRepName ||
    input.draft.distributorName ||
    "منسق طلبات سنديان";

  // Determine orderCode:
  // - Canonical ORD-2026-0042 ONLY for the built-in Reference Demo scenario
  // - Unique generated ORD-2026-XXXX for EVERY real or imported draft (never reusing ORD-2026-0042!)
  let orderCode: string;
  if (input.draft.isReferenceScenario && input.draft.referenceOrderCode === "ORD-2026-0042") {
    orderCode = "ORD-2026-0042";
    // Clean up any stale prior reference demo submission from an earlier session with a different idempotencyKey
    await prisma.orderSubmission.deleteMany({
      where: { orderCode: "ORD-2026-0042", isReferenceDemo: true },
    });
  } else {
    let candidate = `ORD-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    for (let tries = 0; tries < 8; tries += 1) {
      if (candidate !== "ORD-2026-0042") {
        const clash = await prisma.orderSubmission.findUnique({
          where: { orderCode: candidate },
          select: { id: true },
        });
        if (!clash) break;
      }
      candidate = `ORD-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    }
    orderCode = candidate;
  }

  const customer = input.draft.customer!;
  const linesWithSnapshot: SubmittedOrderContract["lines"] = input.draft.lines.map(
    (line) => {
      const lineEval = evaluation.lineEvaluations[line.lineId]!;
      return {
        ...line,
        pricingSnapshot: {
          unitTotalHalala: lineEval.pricing.unitTotalHalala,
          lineTotalHalala: lineEval.pricing.lineTotalHalala,
        },
      };
    }
  );

  const acknowledgedWarnings = evaluation.activeWarnings.map((w) => ({
    code: w.code,
    lineId: w.lineId,
    titleAr: w.titleAr,
  }));

  const activityLog: SubmittedOrderActivityEntry[] = [
    {
      at: now.toISOString(),
      actor,
      action: "ORDER_SUBMITTED",
      titleAr: `إرسال الطلب ${orderCode} للمراجعة من مصنع سنديان`,
      detailAr: `الحالة: مرسل (بانتظار المراجعة والتحقق الفني والمالي قبل الاعتماد والإنتاج).`,
    },
  ];
  if (evaluation.financials.recordedDepositHalala > 0 && input.draft.payment.method) {
    activityLog.push({
      at: now.toISOString(),
      actor,
      action: "ADVANCE_PAYMENT_RECORDED",
      titleAr: `تسجيل دفعة مقدمة (${(evaluation.financials.recordedDepositHalala / 100).toFixed(2)} ر.س) — ${evaluation.financials.paymentStatusLabelAr}`,
      detailAr:
        "المبلغ قيد التحقق المالي ولا يُحتسب مستلماً مؤكداً حتى تأكيد الإدارة المالية.",
    });
  }

  const [livePubRaw, liveRulesRaw] = await Promise.all([
    getPublishedCatalogForConsumers(false).catch(() => null),
    getPublishedRulesForConsumers(false).catch(() => null),
  ]);
  const liveCatalogVersion =
    input.draft.catalogVersion ??
    (livePubRaw ? buildPublishedCatalogRuntimeContext(livePubRaw).catalogVersion : null);
  const liveRulesVersion = liveRulesRaw?.rulesVersion ?? null;

  const createdRow = await prisma.$transaction(async (tx) => {
    const sub = await tx.orderSubmission.create({
      data: {
        orderCode,
        draftCode: input.draft.draftId,
        idempotencyKey: input.idempotencyKey.trim(),
        schemaVersion: ORDER_REVIEW_SCHEMA_VERSION,
        // STRICT RULE: Status becomes SUBMITTED only — NEVER APPROVED or IN_PRODUCTION!
        status: "SUBMITTED",
        roleContext: input.draft.roleContext,
        isReferenceDemo: Boolean(input.draft.isReferenceScenario),
        customerName: customer.name,
        customerMobile: customer.mobile,
        customerCity: customer.city,
        customerAddress: customer.address,
        distributorName: input.draft.distributorName,
        salesRepName: input.draft.salesRepName,
        totalLines: evaluation.draftEval.totalLines,
        totalDoors: evaluation.draftEval.totalUnits,
        subtotalHalala: evaluation.financials.subtotalHalala,
        vatHalala: evaluation.financials.vatHalala,
        grandTotalHalala: evaluation.financials.grandTotalHalala,
        recordedDepositHalala: evaluation.financials.recordedDepositHalala,
        // STRICT RULE: Confirmed paid stays 0 on submission (unverified advance payment!)
        confirmedPaidHalala: 0,
        paymentMethod:
          evaluation.financials.recordedDepositHalala > 0 &&
          input.draft.payment.method
            ? input.draft.payment.method
            : "none",
        paymentStatus: evaluation.financials.paymentStatus,
        paymentReference: input.draft.payment.referenceCode.trim() || null,
        paymentDetailsJson: {
          repName: input.draft.payment.repName.trim() || null,
          handoverDate: input.draft.payment.handoverDate || null,
          notes: input.draft.payment.notes.trim() || null,
          verificationStatusLabelAr: evaluation.financials.paymentStatusLabelAr,
          receiptMetadata: input.draft.payment.receipt,
        } as unknown as object,
        linesSnapshotJson: linesWithSnapshot as unknown as object,
        pricingSummaryJson: {
          currency: "SAR",
          catalogVersion: liveCatalogVersion,
          rulesVersion: liveRulesVersion,
          vatRate: CPQ_VAT_RATE,
          subtotalHalala: evaluation.financials.subtotalHalala,
          vatHalala: evaluation.financials.vatHalala,
          grandTotalHalala: evaluation.financials.grandTotalHalala,
          recordedDepositHalala: evaluation.financials.recordedDepositHalala,
          arithmeticRemainingHalala:
            evaluation.financials.arithmeticRemainingHalala,
          confirmedPaidHalala: 0,
          confirmedUnpaidBalanceHalala: evaluation.financials.grandTotalHalala,
          isEstimated: true,
        },
        attachmentsMetaJson: input.draft.attachments as unknown as object,
        declarationsJson: {
          reviewedDimensionsWithCustomer:
            input.declarations.reviewedDimensionsWithCustomer,
          reviewedColorsAndModels: input.declarations.reviewedColorsAndModels,
          acknowledgedActiveWarnings:
            input.declarations.acknowledgedActiveWarnings,
          declaredAt: now.toISOString(),
        },
        acknowledgedWarnJson: acknowledgedWarnings as unknown as object,
        activityLogJson: activityLog as unknown as object,
        notes: input.draft.notes.trim() || null,
        ownerAccountId: owner.ownerAccountId,
        ownerUserId: owner.ownerUserId,
        submittedAt: now,
      },
    });

    if (input.draft.isDatabaseDraft) {
      await tx.configuratorDraft.updateMany({
        where: { draftCode: input.draft.draftId },
        data: { status: "SUBMITTED" },
      });
    }

    return sub;
  });

  const submittedOrder = mapSubmissionRowToContract(createdRow);
  // Propagate immediately to Screen 07 (/approval) & Screen 06 (/orders/[orderCode])
  await runLifecycleJobs([{ kind: "LC_SUBMITTED_ORDER", payload: submittedOrder }]);
  return {
    submittedOrder,
    messageAr: `تم إرسال الطلب ${submittedOrder.orderId} بنجاح بحالة «مرسل» بانتظار مراجعة مصنع سنديان.`,
  };
}
