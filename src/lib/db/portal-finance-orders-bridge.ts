import { Prisma } from "@prisma/client";
import type { ApprovalOrderDto, ApprovalOrderStatus } from "@/domain/approval/types";
import { CPQ_COLORS } from "@/domain/cpq/config";
import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";
import type { SubmittedOrderContract } from "@/domain/order-review/types";
import { PAYMENT_METHOD_META } from "@/domain/payments/config";
import { formatSarMinor } from "@/domain/payments/engine";
import type { PaymentMethodKey, PaymentReceiptMetadata } from "@/domain/payments/types";
import { PORTAL_MODEL_LABELS_AR } from "@/domain/portal/config";
import { computePortalOrderProgress } from "@/domain/portal/engine";
import type {
  PortalCorrectionDetailsDto,
  PortalDoorUnitDto,
  PortalOrderStatusKey,
  PortalOrderTimelineStepDto,
  PortalPaymentMethodKey,
  PortalReceiptMetadataDto,
} from "@/domain/portal/types";
import { emitLiveBusinessNotification } from "./notifications-event-bridge";
import { prisma } from "./prisma";

/**
 * SINDEAN Cross-Department Bidirectional Live Sync Bridge:
 *   Screen 20 (Dealer & Customer Portal) <-> Screen 15 (Payments & Collections)
 *   <-> Screens 04/05/07/12/16 (Order Submission, Approval, Quality & Delivery)
 *
 * Non-negotiable domain & security invariants enforced here:
 * 1. Pending payments registered from Portal ALWAYS land in Finance as `PENDING_CONFIRMATION`
 *    and NEVER reduce `unpaidBalance` until Finance explicitly confirms receipt in Screen 15.
 * 2. Strict account isolation & anti-duplication: billing notifications go ONLY to the single
 *    obligated `billingPartyId` (never leaking distributor billing data to `BP-CUST-BAINA` or
 *    cross-leaking between accounts).
 * 3. External sanitization: NEVER copy internal worker names, BOM costs, warehouse stock quantities,
 *    or private internal comments into Portal DTOs / PortalOrderRecord / PortalNotification.
 * 4. Canonical fixture safety: never silently overwrite canonical `ORD-2026-0042` lifecycle state
 *    during unrelated demo operations.
 */

const SANITIZED_FINANCE_LABEL_AR = "الإدارة المالية — مصنع سنديان";
const PROTECTED_CANONICAL_PORTAL_LIFECYCLE = new Set(["ORD-2026-0042"]);

interface PortalRecipientRef {
  userId: string;
  accountId: string;
}

const PORTAL_ACCOUNT_RECIPIENTS: Record<string, PortalRecipientRef> = {
  "BP-DIST-MODERN": { userId: "USR-DIST-001", accountId: "BP-DIST-MODERN" },
  "BP-CUST-RAYYAN": { userId: "USR-CUST-001", accountId: "BP-CUST-RAYYAN" },
  "BP-CUST-BAINA": { userId: "USR-CUST-002", accountId: "BP-CUST-BAINA" },
};

function makeBridgeCode(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-6)}-${rand}`;
}

/**
 * Only returns a billing recipient if the obligated billing party has a Portal account
 * authorized to view financials (excludes customer-via-distributor `BP-CUST-BAINA` on distributor debt).
 */
function resolveBillingPortalRecipient(
  billingPartyId: string
): PortalRecipientRef | null {
  if (billingPartyId === "BP-DIST-MODERN") {
    return PORTAL_ACCOUNT_RECIPIENTS["BP-DIST-MODERN"] ?? null;
  }
  if (billingPartyId === "BP-CUST-RAYYAN") {
    return PORTAL_ACCOUNT_RECIPIENTS["BP-CUST-RAYYAN"] ?? null;
  }
  return null;
}

function resolveOrderVisibilityRecipients(order: {
  customerPartyId: string;
  distributorPartyId: string | null;
}): PortalRecipientRef[] {
  const map = new Map<string, PortalRecipientRef>();
  const cust = PORTAL_ACCOUNT_RECIPIENTS[order.customerPartyId];
  if (cust) map.set(cust.userId, cust);
  if (order.distributorPartyId) {
    const dist = PORTAL_ACCOUNT_RECIPIENTS[order.distributorPartyId];
    if (dist) map.set(dist.userId, dist);
  }
  return Array.from(map.values());
}

function resolveKnownAccountPartiesByNames(params: {
  customerName: string;
  distributorName: string | null;
}): {
  customerPartyId: string;
  distributorPartyId: string | null;
  billingPartyId: string;
  billingPartyType: "CUSTOMER" | "DISTRIBUTOR";
  isPortalScoped: boolean;
} {
  const custNorm = params.customerName.trim();
  const distNorm = (params.distributorName ?? "").trim();

  let customerPartyId = "BP-CUST-LIVE";
  let matchedCustomer = false;
  if (custNorm.includes("الريان")) {
    customerPartyId = "BP-CUST-RAYYAN";
    matchedCustomer = true;
  } else if (custNorm.includes("البناء المتقدم")) {
    customerPartyId = "BP-CUST-BAINA";
    matchedCustomer = true;
  }

  let distributorPartyId: string | null = null;
  let matchedDistributor = false;
  if (distNorm.includes("الأبواب الحديثة")) {
    distributorPartyId = "BP-DIST-MODERN";
    matchedDistributor = true;
  }

  // Strict single billing party rule (no duplicate billing between distributor & end customer)
  const billingPartyId =
    distributorPartyId !== null && customerPartyId !== "BP-CUST-RAYYAN"
      ? distributorPartyId
      : customerPartyId;
  const billingPartyType: "CUSTOMER" | "DISTRIBUTOR" =
    distributorPartyId !== null && customerPartyId !== "BP-CUST-RAYYAN"
      ? "DISTRIBUTOR"
      : "CUSTOMER";

  return {
    customerPartyId,
    distributorPartyId,
    billingPartyId,
    billingPartyType,
    isPortalScoped: matchedCustomer || matchedDistributor,
  };
}

function mapFinanceMethodToPortalMethod(method: string): PortalPaymentMethodKey {
  if (
    method === "BANK_TRANSFER" ||
    method === "CASH_WITH_REP" ||
    method === "POS_MADA" ||
    method === "CERTIFIED_CHEQUE"
  ) {
    return method;
  }
  return "BANK_TRANSFER";
}

function buildSanitizedTimeline(params: {
  current: PortalOrderTimelineStepDto[] | null;
  status: PortalOrderStatusKey;
  occurredAtIso: string;
  noteAr?: string | null;
}): PortalOrderTimelineStepDto[] {
  const baseSteps: Array<{
    stepKey: PortalOrderTimelineStepDto["stepKey"];
    labelAr: string;
  }> = [
    { stepKey: "SUBMITTED", labelAr: "أُرسل الطلب" },
    { stepKey: "REVIEWED", labelAr: "تمت المراجعة" },
    { stepKey: "APPROVED", labelAr: "تم الاعتماد" },
    { stepKey: "PRODUCTION_STARTED", labelAr: "بدأ التصنيع" },
    { stepKey: "QUALITY_CHECK", labelAr: "فحص الجودة" },
    { stepKey: "READY", labelAr: "جاهز" },
    { stepKey: "DELIVERED", labelAr: "تم التسليم" },
  ];

  const prevByKey = new Map<string, PortalOrderTimelineStepDto>(
    (params.current ?? []).map((s) => [s.stepKey, s])
  );

  const stageRank: Record<PortalOrderStatusKey, number> = {
    DRAFT: -1,
    SUBMITTED: 0,
    CORRECTION_REQUIRED: 0,
    IN_REVIEW: 1,
    AWAITING_APPROVAL: 1,
    REJECTED: 1,
    CANCELLED: 1,
    APPROVED: 2,
    IN_PRODUCTION: 3,
    QUALITY_CHECK: 4,
    READY: 5,
    AWAITING_PAYMENT: 5,
    ARRANGING_DELIVERY: 5,
    DELIVERED: 6,
  };

  const activeIdx = stageRank[params.status] ?? 0;

  return baseSteps.map((step, idx) => {
    const prev = prevByKey.get(step.stepKey);
    const completed = idx <= activeIdx;
    const active = idx === activeIdx;
    return {
      stepKey: step.stepKey,
      labelAr: step.labelAr,
      completed,
      active,
      occurredAt: active
        ? params.occurredAtIso
        : prev?.occurredAt ?? (completed ? params.occurredAtIso : null),
      noteAr: active ? (params.noteAr ?? prev?.noteAr ?? null) : (prev?.noteAr ?? null),
    };
  });
}

async function upsertScopedPortalNotification(params: {
  notificationId: string;
  recipient: PortalRecipientRef;
  eventType: string;
  orderCode: string | null;
  paymentId?: string | null;
  titleAr: string;
  messageAr: string;
  actionType: "OPEN_CORRECTION" | "OPEN_ORDER" | "OPEN_PAYMENTS" | "OPEN_TICKET" | "OPEN_FINISHES";
  actionLabelAr: string;
  actionTarget: string;
  requiresAction: boolean;
}): Promise<void> {
  await prisma.portalNotification
    .upsert({
      where: { notificationId: params.notificationId },
      update: {
        titleAr: params.titleAr,
        messageAr: params.messageAr,
        requiresAction: params.requiresAction,
      },
      create: {
        notificationId: params.notificationId,
        recipientUserId: params.recipient.userId,
        ownerAccountId: params.recipient.accountId,
        eventType: params.eventType,
        orderCode: params.orderCode,
        paymentId: params.paymentId ?? null,
        titleAr: params.titleAr,
        messageAr: params.messageAr,
        actionType: params.actionType,
        actionLabelAr: params.actionLabelAr,
        actionTarget: params.actionTarget,
        requiresAction: params.requiresAction,
        actionCompleted: false,
        readAt: null,
        isSimulated: false,
        source: "LIVE",
      },
    })
    .catch(() => undefined);
}

// ============================================================================
// BRIDGE 1: PORTAL (20) -> FINANCE (15) + NOTIFICATIONS (19)
// ============================================================================

/**
 * Mirrors a newly registered pending Portal payment (`REGISTER_PAYMENT`) idempotently into
 * Screen 15 (`FinancePaymentRecord` + `FinancePaymentAllocation` + `FinanceAuditEvent`)
 * strictly in `PENDING_CONFIRMATION` status (NEVER auto-confirming, NEVER reducing unpaidBalance!).
 */
export async function syncPortalPaymentToFinance(params: {
  portalPaymentId: string;
  orderCode: string;
  payerAccountId: string;
  payerName: string;
  submittedByUserId: string;
  submittedByName: string;
  submittedByRoleTitleAr: string;
  amountMinor: number;
  method: PortalPaymentMethodKey;
  reference: string;
  paidAt: Date;
  receiptMetadata: PortalReceiptMetadataDto | null;
  notesAr: string | null;
}): Promise<{ syncedToFinance: boolean; financePaymentId: string | null }> {
  try {
    const financeOrder = await prisma.financeOrderAccount.findUnique({
      where: { orderCode: params.orderCode },
    });

    // Only mirror into Finance when the commercial order exists in FinanceOrderAccount
    // (preserves clean isolation for portal-only fixtures like ORD-2026-0074).
    if (!financeOrder) {
      return { syncedToFinance: false, financePaymentId: null };
    }

    // Strict billing-party verification — never let a non-billing party post into Finance!
    if (financeOrder.billingPartyId !== params.payerAccountId) {
      return { syncedToFinance: false, financePaymentId: null };
    }

    const financeIdemKey = `PORTAL-PAY::${params.portalPaymentId}`;
    const financePaymentId = `FIN-${params.portalPaymentId}`;

    const existing = await prisma.financePaymentRecord.findFirst({
      where: {
        OR: [
          { idempotencyKey: financeIdemKey },
          { paymentId: financePaymentId },
        ],
      },
    });

    if (existing) {
      await prisma.portalPaymentRecord
        .updateMany({
          where: { paymentId: params.portalPaymentId },
          data: { linkedFinancePaymentId: existing.paymentId },
        })
        .catch(() => undefined);
      return { syncedToFinance: true, financePaymentId: existing.paymentId };
    }

    const financeReceipt: PaymentReceiptMetadata | null =
      params.receiptMetadata?.hasFile
        ? {
            hasFile: true,
            fileName: params.receiptMetadata.fileName,
            mimeType: params.receiptMetadata.mimeType,
            sizeBytes: params.receiptMetadata.sizeBytes,
            dataUrl: params.receiptMetadata.previewDataUrl ?? null,
            receiptReference: params.reference,
            uploadedAt: params.receiptMetadata.uploadedAt,
            noteAr:
              "إيصال مرفوع من بوابة الموزع والعميل (الشاشة 20) — بانتظار التحقق المالي الفعلي.",
          }
        : null;

    const methodLabelAr =
      PAYMENT_METHOD_META[params.method as PaymentMethodKey]?.labelAr ??
      params.method;

    await prisma.$transaction(async (tx) => {
      await tx.financePaymentRecord.create({
        data: {
          paymentId: financePaymentId,
          idempotencyKey: financeIdemKey,
          orderCode: financeOrder.orderCode,
          payerPartyId: financeOrder.billingPartyId,
          payerName: params.payerName,
          recordedBy: params.submittedByName,
          recordedByRole: `${params.submittedByRoleTitleAr} (بوابة 20)`,
          salesRepId: financeOrder.salesRepId,
          salesRepName: financeOrder.salesRepName,
          amountMinor: params.amountMinor,
          currency: "SAR",
          method: params.method,
          reference: params.reference,
          recordedAt: new Date(),
          paidAt: params.paidAt,
          verificationStatus: "PENDING_CONFIRMATION", // STRICT: NEVER auto-confirm!
          confirmedBy: null,
          confirmedByRole: null,
          confirmedAt: null,
          confirmationReference: null,
          verificationAcknowledged: false,
          receiptMetadataJson: financeReceipt
            ? (financeReceipt as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          notesAr: params.notesAr
            ? `[وارد من بوابة 20] ${params.notesAr}`
            : `دفعة واردة من بوابة الموزع والعميل (${params.portalPaymentId}) بانتظار التحقق المالي.`,
          source: "LIVE",
        },
      });

      await tx.financePaymentAllocation.create({
        data: {
          allocationId: `ALLOC-${financePaymentId}`,
          paymentId: financePaymentId,
          orderCode: financeOrder.orderCode,
          amountMinor: params.amountMinor,
          createdBy: `${params.submittedByName} (بوابة 20)`,
          source: "LIVE",
        },
      });

      await tx.financeAuditEvent.create({
        data: {
          eventId: makeBridgeCode("FAUD-PRT"),
          eventType: "PAYMENT_RECORDED",
          paymentId: financePaymentId,
          orderCode: financeOrder.orderCode,
          actorId: params.submittedByUserId,
          actorName: params.submittedByName,
          actorRole: `${params.submittedByRoleTitleAr} (بوابة 20)`,
          previousState: null,
          nextState: "PENDING_CONFIRMATION",
          reasonAr: `تسجيل دفعة جديدة واردة من بوابة الموزع والعميل (${params.portalPaymentId}) بقيمة ${formatSarMinor(params.amountMinor)} عبر ${methodLabelAr} — بانتظار تأكيد المالية.`,
          detailsJson: {
            portalPaymentId: params.portalPaymentId,
            method: params.method,
            amountMinor: params.amountMinor,
            reference: params.reference,
            hasReceiptFile: Boolean(financeReceipt?.hasFile),
          } as Prisma.InputJsonValue,
          source: "LIVE",
        },
      });

      await tx.portalPaymentRecord.update({
        where: { paymentId: params.portalPaymentId },
        data: { linkedFinancePaymentId: financePaymentId },
      });
    });

    // Notify Finance Officer & Factory Manager in Screen 19 Notifications Center
    await emitLiveBusinessNotification({
      dedupeSlug: `prt_pay_${params.portalPaymentId}`,
      eventType: "payment.pending_confirmation",
      entityType: "PAYMENT",
      entityId: financePaymentId,
      orderCode: financeOrder.orderCode,
      category: "payments",
      severity: "important",
      titleAr: `دفعة واردة من البوابة بانتظار التأكيد (${financeOrder.orderCode})`,
      messageAr: `سجّل ${params.payerName} دفعة بمبلغ ${formatSarMinor(params.amountMinor)} عبر ${methodLabelAr} (مرجع ${params.reference}) — تتطلب تحققاً وتأكيداً مالياً قبل خفض الرصيد.`,
      sourceLabelAr: "بوابة الموزع والعميل (20)",
      actionType: "OPEN_PAYMENTS",
      actionLabelAr: "مراجعة الدفعة في المالية (15)",
      actionTarget: `/payments?orderId=${encodeURIComponent(financeOrder.orderCode)}`,
      requiresAction: true,
      actorId: params.submittedByUserId,
      actorName: params.submittedByName,
      actorRole: params.submittedByRoleTitleAr,
      recipients: [
        { recipientUserId: "USR-FO-001", recipientRole: "finance_officer" },
        { recipientUserId: "USR-FM-001", recipientRole: "factory_manager" },
      ],
    });

    return { syncedToFinance: true, financePaymentId };
  } catch {
    return { syncedToFinance: false, financePaymentId: null };
  }
}

// ============================================================================
// BRIDGE 2: FINANCE (15) -> PORTAL (20) (SANITIZED & ACCOUNT-SCOPED)
// ============================================================================

/**
 * Propagates Finance confirmation, rejection, cancellation, or direct payment recording
 * back into Screen 20 (`PortalPaymentRecord` + scoped `PortalNotification`), strictly
 * respecting billing-party isolation and zero internal leakage.
 */
export async function syncFinancePaymentDecisionToPortal(params: {
  financePaymentId: string;
  orderCode: string;
  payerPartyId: string;
  payerName: string;
  amountMinor: number;
  method: string;
  reference: string;
  paidAt: Date;
  decision: "CONFIRMED" | "REJECTED" | "CANCELLED" | "RECORDED_PENDING";
  confirmationReference?: string | null;
  confirmedAt?: Date | null;
  rejectedAt?: Date | null;
  rejectionReasonAr?: string | null;
  notesAr?: string | null;
}, options: { throwOnError?: boolean } = {}): Promise<void> {
  try {
    const portalOrder = await prisma.portalOrderRecord.findUnique({
      where: { orderCode: params.orderCode },
    });
    if (!portalOrder) return;

    // Enforce strict billing-party match — NEVER leak or cross-post to another account!
    if (portalOrder.billingPartyId !== params.payerPartyId) return;

    const now = new Date();
    const billingRecipient = resolveBillingPortalRecipient(
      portalOrder.billingPartyId
    );

    // 1. Locate existing PortalPaymentRecord by exact linkedFinancePaymentId or paymentId
    let existingPortalPayment = await prisma.portalPaymentRecord.findFirst({
      where: { linkedFinancePaymentId: params.financePaymentId },
    });

    if (!existingPortalPayment) {
      existingPortalPayment = await prisma.portalPaymentRecord.findUnique({
        where: { paymentId: params.financePaymentId },
      });
    }

    // 2. Fallback match for seeded unlinked pending payments with identical order + amount
    if (
      !existingPortalPayment &&
      (params.decision === "CONFIRMED" ||
        params.decision === "REJECTED" ||
        params.decision === "CANCELLED")
    ) {
      existingPortalPayment = await prisma.portalPaymentRecord.findFirst({
        where: {
          orderCode: params.orderCode,
          payerAccountId: portalOrder.billingPartyId,
          amountMinor: params.amountMinor,
          status: "PENDING_CONFIRMATION",
          linkedFinancePaymentId: null,
        },
        orderBy: { recordedAt: "desc" },
      });
    }

    const portalMethod = mapFinanceMethodToPortalMethod(params.method);

    if (params.decision === "CONFIRMED") {
      const confirmedAt = params.confirmedAt ?? now;
      const confRef = params.confirmationReference ?? `FIN-CNF-${params.financePaymentId}`;

      if (existingPortalPayment) {
        await prisma.portalPaymentRecord.update({
          where: { id: existingPortalPayment.id },
          data: {
            status: "CONFIRMED",
            confirmedAt,
            confirmedBy: SANITIZED_FINANCE_LABEL_AR,
            confirmationReference: confRef,
            rejectedAt: null,
            rejectionReasonAr: null,
            linkedFinancePaymentId: params.financePaymentId,
          },
        });
      } else {
        await prisma.portalPaymentRecord.create({
          data: {
            paymentId: params.financePaymentId,
            orderCode: params.orderCode,
            payerAccountId: portalOrder.billingPartyId,
            payerName: params.payerName,
            submittedByUserId: billingRecipient?.userId ?? "SYSTEM-FIN",
            submittedByName: SANITIZED_FINANCE_LABEL_AR,
            amountMinor: params.amountMinor,
            method: portalMethod,
            reference: params.reference,
            paidAt: params.paidAt,
            recordedAt: now,
            status: "CONFIRMED",
            confirmedAt,
            confirmedBy: SANITIZED_FINANCE_LABEL_AR,
            confirmationReference: confRef,
            receiptMetadataJson: Prisma.JsonNull,
            notesAr: "تم تسجيل وتأكيد الاستلام لدى الإدارة المالية لمصنع سنديان.",
            linkedFinancePaymentId: params.financePaymentId,
            source: "LIVE",
          },
        });
      }

      await prisma.portalOrderRecord.update({
        where: { id: portalOrder.id },
        data: { latestEventAt: now },
      });

      if (billingRecipient) {
        await upsertScopedPortalNotification({
          notificationId: `PNTF-FIN-CNF-${params.financePaymentId}`,
          recipient: billingRecipient,
          eventType: "payment.confirmed",
          orderCode: params.orderCode,
          paymentId: existingPortalPayment?.paymentId ?? params.financePaymentId,
          titleAr: `تم تأكيد استلام دفعتك للطلب ${params.orderCode}`,
          messageAr: `أكدت الإدارة المالية استلام مبلغ ${formatSarMinor(params.amountMinor)} (مرجع التأكيد: ${confRef}) وتم تحديث رصيد كشف حسابك مباشرة.`,
          actionType: "OPEN_PAYMENTS",
          actionLabelAr: "عرض الدفعات وكشف الحساب",
          actionTarget: params.orderCode,
          requiresAction: false,
        });
      }
      return;
    }

    if (params.decision === "REJECTED" || params.decision === "CANCELLED") {
      const reasonAr =
        params.decision === "CANCELLED"
          ? params.rejectionReasonAr
            ? `ملغاة قبل التأكيد: ${params.rejectionReasonAr}`
            : "تم إلغاء تسجيل الدفعة المعلقة قبل التأكيد من الإدارة المالية."
          : params.rejectionReasonAr ??
            "لم يتطابق التحويل مع كشف حساب المصنع — يرجى التحقق من المرجع وإعادة رفع الإيصال.";

      if (existingPortalPayment) {
        await prisma.portalPaymentRecord.update({
          where: { id: existingPortalPayment.id },
          data: {
            status: "REJECTED",
            rejectedAt: params.rejectedAt ?? now,
            rejectionReasonAr: reasonAr,
            linkedFinancePaymentId: params.financePaymentId,
          },
        });

        await prisma.portalOrderRecord.update({
          where: { id: portalOrder.id },
          data: { latestEventAt: now },
        });

        if (billingRecipient) {
          await upsertScopedPortalNotification({
            notificationId: `PNTF-FIN-REJ-${params.financePaymentId}`,
            recipient: billingRecipient,
            eventType: "payment.rejected",
            orderCode: params.orderCode,
            paymentId: existingPortalPayment.paymentId,
            titleAr: `تعذر تأكيد الدفعة المسجلة على الطلب ${params.orderCode}`,
            messageAr: `مبلغ ${formatSarMinor(params.amountMinor)} (مرجع ${params.reference}): ${reasonAr}`,
            actionType: "OPEN_PAYMENTS",
            actionLabelAr: "مراجعة الدفعة وإعادة الرفع",
            actionTarget: params.orderCode,
            requiresAction: true,
          });
        }
      }
      return;
    }

    if (params.decision === "RECORDED_PENDING" && !existingPortalPayment) {
      await prisma.portalPaymentRecord.create({
        data: {
          paymentId: params.financePaymentId,
          orderCode: params.orderCode,
          payerAccountId: portalOrder.billingPartyId,
          payerName: params.payerName,
          submittedByUserId: billingRecipient?.userId ?? "SYSTEM-FIN",
          submittedByName: SANITIZED_FINANCE_LABEL_AR,
          amountMinor: params.amountMinor,
          method: portalMethod,
          reference: params.reference,
          paidAt: params.paidAt,
          recordedAt: now,
          status: "PENDING_CONFIRMATION",
          receiptMetadataJson: Prisma.JsonNull,
          notesAr: "دفعة مسجلة لدى المصنع وبانتظار تأكيد الاستلام النهائي.",
          linkedFinancePaymentId: params.financePaymentId,
          source: "LIVE",
        },
      });
    }
  } catch (err) {
    // Outbox dispatch (P1) needs the failure to schedule a retry; legacy callers stay soft.
    if (options.throwOnError) throw err;
  }
}

/**
 * Updates `PortalOrderRecord.approvedTotalMinor` when Finance applies an approved revision
 * price delta (`APPLY_REVISION_PRICE_ADJUSTMENT`).
 */
export async function syncFinanceRevisionTotalToPortal(params: {
  orderCode: string;
  nextApprovedTotalMinor: number;
  revisionCode: string;
}, options: { throwOnError?: boolean } = {}): Promise<void> {
  try {
    const portalOrder = await prisma.portalOrderRecord.findUnique({
      where: { orderCode: params.orderCode },
    });
    if (!portalOrder) return;

    const prevRevs = Array.isArray(portalOrder.revisionsJson)
      ? (portalOrder.revisionsJson as string[])
      : [];
    const nextRevs = prevRevs.includes(params.revisionCode)
      ? prevRevs
      : [...prevRevs, params.revisionCode];

    await prisma.portalOrderRecord.update({
      where: { id: portalOrder.id },
      data: {
        approvedTotalMinor: params.nextApprovedTotalMinor,
        specVersion: `SPEC-V${nextRevs.length} / ${params.revisionCode}`,
        revisionsJson: nextRevs as unknown as Prisma.InputJsonValue,
        latestEventAt: new Date(),
      },
    });
  } catch (err) {
    if (options.throwOnError) throw err;
  }
}

// ============================================================================
// BRIDGE 3: ORDERS / APPROVAL / QUALITY / DELIVERY -> PORTAL (20)
// ============================================================================

/**
 * Materializes a live Screen 04 submitted order into Screen 20 (`PortalOrderRecord`)
 * ONLY when it belongs to a known portal account (strict isolation!).
 */
export async function syncSubmittedOrderToPortal(
  submitted: SubmittedOrderContract
): Promise<void> {
  try {
    if (
      submitted.isReferenceDemo ||
      PROTECTED_CANONICAL_PORTAL_LIFECYCLE.has(submitted.orderId)
    ) {
      return;
    }

    const partyInfo = resolveKnownAccountPartiesByNames({
      customerName: submitted.customer.name,
      distributorName: submitted.distributorName,
    });
    if (!partyInfo.isPortalScoped) return;

    const now = new Date(submitted.submittedAt);
    const nowIso = now.toISOString();

    const preApprovalDoors: PortalDoorUnitDto[] = [];
    let idx = 0;
    for (const line of submitted.lines) {
      const modelCode = line.configuration.model as DoorModelCode;
      const finishCode = line.configuration.color as DoorColorCode;
      const modelNameAr = PORTAL_MODEL_LABELS_AR[modelCode] ?? modelCode;
      const finishNameAr = CPQ_COLORS[finishCode]?.nameAr ?? finishCode;
      for (let i = 0; i < line.quantity; i += 1) {
        idx += 1;
        preApprovalDoors.push({
          doorId: `LN-${String(idx).padStart(2, "0")}`,
          orderId: submitted.orderId,
          modelId: modelCode,
          modelNameAr,
          finishId: finishCode,
          finishNameAr,
          widthMm: line.configuration.openingWidthMm,
          heightMm: line.configuration.openingHeightMm,
          approvedSpecificationVersion: "قيد المراجعة — قبل الاعتماد",
          productionState: "NOT_STARTED",
          qualityState: "PENDING",
        });
      }
    }

    const timeline = buildSanitizedTimeline({
      current: null,
      status: "SUBMITTED",
      occurredAtIso: nowIso,
      noteAr: "تم استلام الطلب عبر المنصة وهو في انتظار المراجعة الفنية.",
    });

    await prisma.portalOrderRecord.upsert({
      where: { orderCode: submitted.orderId },
      update: {
        orderStatus: "SUBMITTED",
        approvedTotalMinor: submitted.pricingSummary.grandTotalHalala,
        doorUnitsJson: preApprovalDoors as unknown as Prisma.InputJsonValue,
        timelineEventsJson: timeline as unknown as Prisma.InputJsonValue,
        latestEventAt: now,
      },
      create: {
        orderCode: submitted.orderId,
        customerPartyId: partyInfo.customerPartyId,
        customerName: submitted.customer.name,
        distributorPartyId: partyInfo.distributorPartyId,
        distributorName: submitted.distributorName,
        billingPartyId: partyInfo.billingPartyId,
        billingPartyType: partyInfo.billingPartyType,
        salesRepName: submitted.salesRepName,
        projectName:
          submitted.notes?.trim() ||
          submitted.lines[0]?.locationNote ||
          `مشروع ${submitted.customer.name}`,
        city: submitted.customer.city,
        orderStatus: "SUBMITTED",
        specVersion: "قيد المراجعة",
        revisionsJson: [] as unknown as Prisma.InputJsonValue,
        orderCreatedAt: now,
        expectedReadyAt: null,
        expectedDeliveryAt: null,
        confirmedDeliveryAt: null,
        latestEventAt: now,
        approvedTotalMinor: submitted.pricingSummary.grandTotalHalala,
        confirmedPaidMinor: 0,
        pendingPaidMinor: 0,
        currentlyDueMinor: 0,
        paymentTermsAr: "تُحدد استحقاقات السداد النهائية بعد اعتماد الطلب.",
        doorUnitsJson: preApprovalDoors as unknown as Prisma.InputJsonValue,
        timelineEventsJson: timeline as unknown as Prisma.InputJsonValue,
        correctionDetailsJson: Prisma.JsonNull,
        source: "LIVE",
      },
    });
  } catch {
    // Non-fatal soft sync
  }
}

/**
 * Syncs Screen 07 (`ApprovalOrderRecord`) transitions (`IN_REVIEW`, `AWAITING_APPROVAL`,
 * `CORRECTION_REQUIRED`, `APPROVED`, `REJECTED`) to matching `PortalOrderRecord` + scoped notifications.
 */
export async function syncApprovalDecisionToPortal(params: {
  order: ApprovalOrderDto;
  status: ApprovalOrderStatus;
  correctionReasonAr?: string | null;
  correctionAffectedLines?: string[];
  correctionIssueTypeAr?: string | null;
  rejectionReasonAr?: string | null;
}): Promise<void> {
  try {
    const orderCode = params.order.orderCode;
    if (PROTECTED_CANONICAL_PORTAL_LIFECYCLE.has(orderCode)) return;

    const existing = await prisma.portalOrderRecord.findUnique({
      where: { orderCode },
    });
    if (!existing) return;

    const now = new Date();
    const nowIso = now.toISOString();
    const portalStatus = params.status as PortalOrderStatusKey;
    const prevTimeline = Array.isArray(existing.timelineEventsJson)
      ? (existing.timelineEventsJson as unknown as PortalOrderTimelineStepDto[])
      : null;

    let nextDoors: PortalDoorUnitDto[] | undefined;
    let nextSpecVersion = existing.specVersion;
    let nextRevisions: string[] | undefined;
    let correctionJson: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined;
    let timelineNote: string | null = null;

    if (params.status === "CORRECTION_REQUIRED") {
      const reason =
        params.correctionReasonAr?.trim() ||
        "يرجى مراجعة المواصفات المطلوبة واستكمال الملاحظات الفنية.";
      const affected = params.correctionAffectedLines ?? [];
      const correctionDetails: PortalCorrectionDetailsDto = {
        isPostApproval: false,
        reviewerNoteAr: reason,
        requestedAt: nowIso,
        targetScreen: "order_review",
        targetDraftCode: null,
        items:
          affected.length > 0
            ? affected.map((lineRef, i) => ({
                itemId: `CORR-${i + 1}`,
                lineRef: `البند ${lineRef}`,
                titleAr: params.correctionIssueTypeAr ?? "تحديث مواصفات مطلوب",
                detailAr: reason,
                severity: "REQUIRED",
              }))
            : [
                {
                  itemId: "CORR-1",
                  lineRef: "مواصفات الطلب",
                  titleAr: params.correctionIssueTypeAr ?? "تحديث مواصفات مطلوب",
                  detailAr: reason,
                  severity: "REQUIRED",
                },
              ],
      };
      correctionJson = correctionDetails as unknown as Prisma.InputJsonValue;
      timelineNote = `مطلوب تصحيح قبل الاعتماد: ${reason}`;
    } else if (params.status === "APPROVED") {
      nextSpecVersion = "SPEC-V1 / R01";
      nextRevisions = ["R01"];
      correctionJson = Prisma.JsonNull;
      const genDoors = params.order.generatedDoors ?? [];
      if (genDoors.length > 0) {
        nextDoors = genDoors.map((gd) => ({
          doorId: gd.doorId,
          orderId: orderCode,
          modelId: gd.modelCode as DoorModelCode,
          modelNameAr:
            PORTAL_MODEL_LABELS_AR[gd.modelCode as DoorModelCode] ?? gd.modelCode,
          finishId: gd.colorCode as DoorColorCode,
          finishNameAr: gd.colorNameAr,
          widthMm: gd.widthMm,
          heightMm: gd.heightMm,
          approvedSpecificationVersion: "SPEC-V1 / R01",
          productionState: "NOT_STARTED",
          qualityState: "PENDING",
        }));
      }
      timelineNote = `تم اعتماد الطلب وتثبيت المواصفات (${genDoors.length} وحدة باب).`;
    } else if (params.status === "REJECTED") {
      correctionJson = Prisma.JsonNull;
      timelineNote =
        params.rejectionReasonAr?.trim() || "تعذر اعتماد الطلب وفق المراجعة الإدارية.";
    } else if (params.status === "IN_REVIEW") {
      timelineNote = "الطلب قيد المراجعة الفنية لدى فريق سنديان.";
    } else if (params.status === "AWAITING_APPROVAL") {
      timelineNote = "اكتملت المراجعة الفنية والطلب بانتظار الاعتماد النهائي.";
    }

    const nextTimeline = buildSanitizedTimeline({
      current: prevTimeline,
      status: portalStatus,
      occurredAtIso: nowIso,
      noteAr: timelineNote,
    });

    await prisma.portalOrderRecord.update({
      where: { id: existing.id },
      data: {
        orderStatus: portalStatus,
        specVersion: nextSpecVersion,
        ...(nextRevisions
          ? { revisionsJson: nextRevisions as unknown as Prisma.InputJsonValue }
          : {}),
        ...(nextDoors
          ? { doorUnitsJson: nextDoors as unknown as Prisma.InputJsonValue }
          : {}),
        ...(correctionJson !== undefined
          ? { correctionDetailsJson: correctionJson }
          : {}),
        timelineEventsJson: nextTimeline as unknown as Prisma.InputJsonValue,
        approvedTotalMinor:
          params.order.paymentSummary.totalHalala > 0
            ? params.order.paymentSummary.totalHalala
            : existing.approvedTotalMinor,
        latestEventAt: now,
      },
    });

    const recipients = resolveOrderVisibilityRecipients(existing);
    if (params.status === "CORRECTION_REQUIRED") {
      for (const recipient of recipients) {
        await upsertScopedPortalNotification({
          notificationId: `PNTF-CORR-${orderCode}-${recipient.userId}`,
          recipient,
          eventType: "order.correction_requested",
          orderCode,
          titleAr: `مطلوب تصحيح على الطلب ${orderCode}`,
          messageAr:
            params.correctionReasonAr?.trim() ||
            "يرجى مراجعة الملاحظات الفنية واستكمال التصحيح المطلوب قبل الاعتماد.",
          actionType: "OPEN_CORRECTION",
          actionLabelAr: "مراجعة ملاحظات التصحيح",
          actionTarget: orderCode,
          requiresAction: true,
        });
      }
    } else if (params.status === "APPROVED") {
      for (const recipient of recipients) {
        await upsertScopedPortalNotification({
          notificationId: `PNTF-APR-${orderCode}-${recipient.userId}`,
          recipient,
          eventType: "order.approved",
          orderCode,
          titleAr: `تم اعتماد طلبك ${orderCode} بنجاح`,
          messageAr: `اكتمل الاعتماد الفني والتجاري وتثبيت المواصفات (${nextSpecVersion}) تمهيداً لإدراج الطلب في خطة التصنيع.`,
          actionType: "OPEN_ORDER",
          actionLabelAr: "عرض تفاصيل الطلب",
          actionTarget: orderCode,
          requiresAction: false,
        });
      }
    }
  } catch {
    // Non-fatal soft sync
  }
}

/**
 * Syncs a passed Quality Check (Screen 12) for a door unit cleanly into `PortalOrderRecord`
 * without exposing inspector identity or internal shop-floor station logs.
 */
export async function syncQualityPassToPortal(params: {
  orderCode: string;
  doorCode: string;
}): Promise<void> {
  try {
    if (PROTECTED_CANONICAL_PORTAL_LIFECYCLE.has(params.orderCode)) return;

    const existing = await prisma.portalOrderRecord.findUnique({
      where: { orderCode: params.orderCode },
    });
    if (!existing) return;

    const doors = Array.isArray(existing.doorUnitsJson)
      ? (existing.doorUnitsJson as unknown as PortalDoorUnitDto[])
      : [];
    const targetIdx = doors.findIndex((d) => d.doorId === params.doorCode);
    if (targetIdx < 0) return;

    const updatedDoors = doors.map((d, idx) =>
      idx === targetIdx
        ? {
            ...d,
            productionState: "READY" as const,
            qualityState: "PASSED" as const,
          }
        : d
    );
    const prog = computePortalOrderProgress(updatedDoors);
    const now = new Date();
    const nextStatus: PortalOrderStatusKey = prog.isFullyReady
      ? "READY"
      : "IN_PRODUCTION";
    const prevTimeline = Array.isArray(existing.timelineEventsJson)
      ? (existing.timelineEventsJson as unknown as PortalOrderTimelineStepDto[])
      : null;

    const nextTimeline = buildSanitizedTimeline({
      current: prevTimeline,
      status: nextStatus,
      occurredAtIso: now.toISOString(),
      noteAr: prog.isFullyReady
        ? `اكتمل فحص الجودة وأصبحت جميع الأبواب (${prog.totalDoors}/${prog.totalDoors}) جاهزة.`
        : `تقدم الجاهزية: ${prog.readyDoors} من ${prog.totalDoors} باباً جاهزاً.`,
    });

    await prisma.portalOrderRecord.update({
      where: { id: existing.id },
      data: {
        doorUnitsJson: updatedDoors as unknown as Prisma.InputJsonValue,
        orderStatus: nextStatus,
        timelineEventsJson: nextTimeline as unknown as Prisma.InputJsonValue,
        latestEventAt: now,
      },
    });

    if (prog.isFullyReady) {
      const recipients = resolveOrderVisibilityRecipients(existing);
      for (const recipient of recipients) {
        await upsertScopedPortalNotification({
          notificationId: `PNTF-RDY-${params.orderCode}-${recipient.userId}`,
          recipient,
          eventType: "order.ready",
          orderCode: params.orderCode,
          titleAr: `طلبك ${params.orderCode} جاهز بالكامل (${prog.totalDoors}/${prog.totalDoors})`,
          messageAr:
            "اجتازت جميع أبواب الطلب فحص الجودة النهائي وهي جاهزة الآن لإجراءات التسليم.",
          actionType: "OPEN_ORDER",
          actionLabelAr: "عرض حالة الطلب",
          actionTarget: params.orderCode,
          requiresAction: false,
        });
      }
    }
  } catch {
    // Non-fatal soft sync
  }
}

/**
 * Syncs Screen 16 Delivery dispatch (`DISPATCH_SHIPMENT`) and field handover
 * (`COMPLETE_FIELD_HANDOVER`) cleanly into `PortalOrderRecord` + scoped notifications.
 */
export async function syncDeliveryMilestoneToPortal(params: {
  orderCode: string;
  phase: "DISPATCHED" | "DELIVERED";
  etaAt?: Date | null;
  deliveredAt?: Date | null;
}): Promise<void> {
  try {
    if (PROTECTED_CANONICAL_PORTAL_LIFECYCLE.has(params.orderCode)) return;

    const existing = await prisma.portalOrderRecord.findUnique({
      where: { orderCode: params.orderCode },
    });
    if (!existing) return;

    const now = params.deliveredAt ?? new Date();
    const prevTimeline = Array.isArray(existing.timelineEventsJson)
      ? (existing.timelineEventsJson as unknown as PortalOrderTimelineStepDto[])
      : null;

    if (params.phase === "DISPATCHED") {
      const nextTimeline = buildSanitizedTimeline({
        current: prevTimeline,
        status: "ARRANGING_DELIVERY",
        occurredAtIso: now.toISOString(),
        noteAr: "تم شحن الطلب وهو في طريقه إلى موقع التسليم.",
      });

      await prisma.portalOrderRecord.update({
        where: { id: existing.id },
        data: {
          orderStatus: "ARRANGING_DELIVERY",
          expectedDeliveryAt: params.etaAt ?? existing.expectedDeliveryAt,
          timelineEventsJson: nextTimeline as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
        },
      });

      const recipients = resolveOrderVisibilityRecipients(existing);
      for (const recipient of recipients) {
        await upsertScopedPortalNotification({
          notificationId: `PNTF-SHP-${params.orderCode}-${recipient.userId}`,
          recipient,
          eventType: "delivery.eta_updated",
          orderCode: params.orderCode,
          titleAr: `انطلاق شحنة الطلب ${params.orderCode}`,
          messageAr:
            "غادرت شحنة أبوابك المصنع وهي في الطريق الآن نحو موقع التسليم المتفق عليه.",
          actionType: "OPEN_ORDER",
          actionLabelAr: "متابعة الطلب",
          actionTarget: params.orderCode,
          requiresAction: false,
        });
      }
      return;
    }

    // DELIVERED
    const doors = Array.isArray(existing.doorUnitsJson)
      ? (existing.doorUnitsJson as unknown as PortalDoorUnitDto[])
      : [];
    const deliveredDoors: PortalDoorUnitDto[] = doors.map((d) => ({
      ...d,
      productionState: "DELIVERED",
      qualityState: "PASSED",
    }));

    const nextTimeline = buildSanitizedTimeline({
      current: prevTimeline,
      status: "DELIVERED",
      occurredAtIso: now.toISOString(),
      noteAr: "تم توثيق استلام جميع الأبواب وتفعيل شهادة الضمان.",
    });

    await prisma.portalOrderRecord.update({
      where: { id: existing.id },
      data: {
        orderStatus: "DELIVERED",
        confirmedDeliveryAt: now,
        doorUnitsJson: deliveredDoors as unknown as Prisma.InputJsonValue,
        timelineEventsJson: nextTimeline as unknown as Prisma.InputJsonValue,
        latestEventAt: now,
      },
    });

    const recipients = resolveOrderVisibilityRecipients(existing);
    for (const recipient of recipients) {
      await upsertScopedPortalNotification({
        notificationId: `PNTF-DEL-${params.orderCode}-${recipient.userId}`,
        recipient,
        eventType: "order.delivered",
        orderCode: params.orderCode,
        titleAr: `تم توثيق تسليم الطلب ${params.orderCode} بنجاح`,
        messageAr:
          "اكتمل تسليم جميع وحدات الطلب بمستند استلام موثق وتم تفعيل الضمان المصنعي.",
        actionType: "OPEN_ORDER",
        actionLabelAr: "عرض ملخص الطلب",
        actionTarget: params.orderCode,
        requiresAction: false,
      });
    }
  } catch {
    // Non-fatal soft sync
  }
}

/**
 * Safely cleans up Finance rows linked to demo-only Portal payments when resetting Portal demo data,
 * while strictly preserving LIVE user-created records.
 */
export async function cleanupDemoLinkedFinancePayments(): Promise<void> {
  try {
    const demoPayments = await prisma.portalPaymentRecord.findMany({
      where: {
        source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] },
        linkedFinancePaymentId: { not: null },
      },
      select: { linkedFinancePaymentId: true },
    });
    const finIds = demoPayments
      .map((p) => p.linkedFinancePaymentId)
      .filter((id): id is string => Boolean(id && id.startsWith("FIN-PAY-PRT-")));
    if (finIds.length === 0) return;

    await prisma.$transaction([
      prisma.financePaymentAllocation.deleteMany({
        where: { paymentId: { in: finIds } },
      }),
      prisma.financeAuditEvent.deleteMany({
        where: { paymentId: { in: finIds } },
      }),
      prisma.financePaymentRecord.deleteMany({
        where: { paymentId: { in: finIds } },
      }),
    ]);
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Restores canonical seeded `ORD-2026-0042` commercial total & revision metadata inside
 * `PortalOrderRecord` when Finance runs `RESET_DEMO_DATA`, preventing cross-screen drift
 * after revision price-adjustment demos (e.g., Scenario 16).
 */
export async function restoreCanonicalPortalFinanceTotalsOnReset(): Promise<void> {
  try {
    await prisma.portalOrderRecord.updateMany({
      where: { orderCode: "ORD-2026-0042" },
      data: {
        approvedTotalMinor: 2602450,
        specVersion: "SPEC-V2 / R02",
        revisionsJson: ["R01", "R02"] as unknown as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Non-fatal reset sync
  }
}
