import {
  Prisma,
  type FinanceAuditEvent,
  type FinanceBillingParty,
  type FinanceCollectionReminder,
  type FinanceOrderAccount,
  type FinancePaymentAdjustment,
  type FinancePaymentAllocation,
  type FinancePaymentRecord,
} from "@prisma/client";
import { seedPaymentsData } from "../../../prisma/seed-payments";
import {
  ACTIVE_SALES_REP_ID,
  ACTIVE_SALES_REP_NAME,
  ALREADY_CONFIRMED_MESSAGE_AR,
  DEFAULT_FINANCE_CONFIG,
  PAYMENT_METHOD_META,
  PAYMENTS_ROLES,
  REJECTION_REASON_OPTIONS,
} from "@/domain/payments/config";
import {
  checkReminderCooldown,
  computePaymentsModel,
  formatSarMinor,
  validatePaymentsImportJson,
} from "@/domain/payments/engine";
import {
  PAYMENTS_SCHEMA_VERSION,
  type BillingPartyDto,
  type BillingPartyType,
  type ContactVerificationStatus,
  type FinanceAuditEventDto,
  type FinanceCollectionReminderDto,
  type FinanceOrderAccountDto,
  type FinancePaymentAdjustmentDto,
  type FinancePaymentAllocationDto,
  type FinancePaymentRecordDto,
  type FinanceSystemConfigDto,
  type OrderRevisionAdjustmentEntry,
  type PaymentAdjustmentType,
  type PaymentDueScheduleItem,
  type PaymentMethodKey,
  type PaymentReceiptMetadata,
  type PaymentRejectionReasonCode,
  type PaymentsRoleKey,
  type PaymentsWorkspaceResponse,
  type PaymentVerificationStatus,
  type ReminderActionStatus,
} from "@/domain/payments/types";
import type { Order360AuditEvent, Order360Payment } from "@/domain/order-detail/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { emitLiveBusinessNotification } from "./notifications-event-bridge";
import {
  restoreCanonicalPortalFinanceTotalsOnReset,
  syncFinancePaymentDecisionToPortal,
  syncFinanceRevisionTotalToPortal,
} from "./portal-finance-orders-bridge";
import { syncPaymentEventToWorkflow } from "./workflow-lifecycle-bridge";
import {
  drainSyncOutbox,
  enqueueSyncJob,
  registerSyncHandler,
  reviveDates,
} from "./sync-outbox";

export class PaymentsServiceError extends Error {
  statusCode: number;
  code?: string;
  meta?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code?: string,
    meta?: Record<string, unknown>
  ) {
    super(message);
    this.name = "PaymentsServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type PaymentsActionPayload =
  | {
      action: "RECORD_PAYMENT";
      role: PaymentsRoleKey;
      idempotencyKey?: string;
      orderCode: string;
      amountMinor: number;
      method: PaymentMethodKey;
      reference: string;
      paidAt?: string;
      salesRepId?: string | null;
      salesRepName?: string | null;
      notesAr?: string | null;
      receiptMetadata?: PaymentReceiptMetadata | null;
      allocations?: Array<{ orderCode: string; amountMinor: number }>;
    }
  | {
      action: "CONFIRM_PAYMENT";
      role: PaymentsRoleKey;
      idempotencyKey?: string;
      paymentId: string;
      verificationAcknowledged: boolean;
      confirmationReference?: string | null;
      notesAr?: string | null;
    }
  | {
      action: "REJECT_PAYMENT";
      role: PaymentsRoleKey;
      paymentId: string;
      reasonCode: PaymentRejectionReasonCode;
      otherReasonAr?: string | null;
      notesAr?: string | null;
    }
  | {
      action: "CANCEL_PENDING_PAYMENT";
      role: PaymentsRoleKey;
      paymentId: string;
      reasonAr: string;
    }
  | {
      action: "CREATE_PAYMENT_ADJUSTMENT";
      role: PaymentsRoleKey;
      idempotencyKey?: string;
      originalPaymentId: string;
      adjustmentType: PaymentAdjustmentType;
      amountMinor: number;
      targetOrderCode?: string | null;
      reasonAr: string;
      notesAr?: string | null;
    }
  | {
      action: "LOG_REMINDER";
      role: PaymentsRoleKey;
      orderCode: string;
      messageAr: string;
      actionStatus: ReminderActionStatus;
      repeatConfirmed?: boolean;
    }
  | {
      action: "APPLY_REVISION_PRICE_ADJUSTMENT";
      role: PaymentsRoleKey;
      orderCode: string;
      revisionCode: string;
      labelAr: string;
      deltaMinor: number;
      notesAr?: string | null;
    }
  | {
      action: "UPDATE_FINANCE_CONFIG";
      role: PaymentsRoleKey;
      requireFullPaymentBeforeDelivery?: boolean;
      defaultDownPaymentPct?: number;
      reminderCooldownHours?: number;
      autoConfirmFactoryCash?: boolean;
      demoModeNoExternalSend?: boolean;
    }
  | {
      action: "IMPORT_JSON";
      role: PaymentsRoleKey;
      rawJson: string;
      confirmReplace?: boolean;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: PaymentsRoleKey;
    };

let activePaymentsSeedPromise: Promise<void> | null = null;

async function ensurePaymentsSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activePaymentsSeedPromise) {
    await activePaymentsSeedPromise;
    return;
  }
  const count = await prisma.financeOrderAccount.count();
  if (count > 0) return;

  activePaymentsSeedPromise = seedPaymentsData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activePaymentsSeedPromise = null;
    });
  await activePaymentsSeedPromise;
}

/**
 * Automatically reconcile live Screen 04 OrderSubmission records into Screen 15
 * with source = "ORDER_LIVE" so submitted orders appear live in Payments without dead ends.
 */
async function reconcileLiveSubmissionsToPayments(): Promise<void> {
  const liveSubs = await prisma.orderSubmission.findMany({
    where: { isReferenceDemo: false },
    orderBy: { submittedAt: "desc" },
    take: 15,
  });
  if (liveSubs.length === 0) return;

  const [existingOrderRows, existingPartyRows] = await Promise.all([
    prisma.financeOrderAccount.findMany({
      select: { orderCode: true, billingPartyId: true, customerName: true, source: true },
    }),
    prisma.financeBillingParty.findMany({
      select: { partyId: true },
    }),
  ]);
  const existingCodes = new Set(existingOrderRows.map((r) => r.orderCode));
  const existingPartyIds = new Set(existingPartyRows.map((r) => r.partyId));

  // Self-heal any preserved ORDER_LIVE accounts whose billing party was missing
  for (const ord of existingOrderRows) {
    if (!existingPartyIds.has(ord.billingPartyId)) {
      await prisma.financeBillingParty
        .upsert({
          where: { partyId: ord.billingPartyId },
          update: {},
          create: {
            partyId: ord.billingPartyId,
            partyType: "CUSTOMER",
            displayName: ord.customerName,
            mobile: null,
            whatsappVerified: false,
            contactStatus: "MISSING",
            city: "الرياض",
            email: null,
            paymentResponsibilityAr: "طلب مرسل من شاشة مراجعة الطلب (04)",
            notesAr: null,
            source: "ORDER_LIVE",
          },
        })
        .catch(() => undefined);
      existingPartyIds.add(ord.billingPartyId);
    }
  }

  for (const sub of liveSubs) {
    if (existingCodes.has(sub.orderCode)) continue;
    const partyId = `BP-LIVE-${sub.orderCode}`;
    await prisma.financeBillingParty.upsert({
      where: { partyId },
      update: {},
      create: {
        partyId,
        partyType: "CUSTOMER",
        displayName: sub.customerName,
        mobile: sub.customerMobile || null,
        whatsappVerified: Boolean(sub.customerMobile),
        contactStatus: sub.customerMobile ? "VERIFIED" : "MISSING",
        city: sub.customerCity || "الرياض",
        email: null,
        paymentResponsibilityAr: "طلب مرسل من شاشة مراجعة الطلب (04)",
        notesAr: null,
        source: "ORDER_LIVE",
      },
    });

    const depositReq = Math.round(sub.grandTotalHalala * 0.4);
    const schedule: PaymentDueScheduleItem[] = [
      {
        dueId: `DUE-${sub.orderCode}-01`,
        titleAr: "الدفعة المقدمة (40%)",
        amountMinor: depositReq,
        dueAt: sub.submittedAt.toISOString(),
        conditionType: "ADVANCE_DEPOSIT",
        conditionLabelAr: "عند اعتماد الطلب",
      },
      {
        dueId: `DUE-${sub.orderCode}-02`,
        titleAr: "الرصيد النهائي عند الجاهزية",
        amountMinor: Math.max(0, sub.grandTotalHalala - depositReq),
        dueAt: new Date(sub.submittedAt.getTime() + 14 * 86_400_000).toISOString(),
        conditionType: "ON_READY",
        conditionLabelAr: "قبل التسليم",
      },
    ];

    await prisma.financeOrderAccount
      .create({
        data: {
          orderCode: sub.orderCode,
          customerPartyId: partyId,
          customerName: sub.customerName,
          distributorPartyId: null,
          distributorName: sub.distributorName,
          billingPartyId: partyId,
          billingPartyType: "CUSTOMER",
          salesRepId: sub.salesRepName === ACTIVE_SALES_REP_NAME ? ACTIVE_SALES_REP_ID : null,
          salesRepName: sub.salesRepName,
          orderStatus: sub.status,
          approvedRevisionCode: "R01",
          baseTotalHalala: sub.grandTotalHalala,
          approvedRevisionDeltaHalala: 0,
          approvedTotalHalala: sub.grandTotalHalala,
          vatRateBps: 1500,
          paymentTermsAr: "40% مقدماً + 60% قبل التسليم",
          downPaymentRequiredHalala: depositReq,
          requireConfirmedDownPayment: true,
          totalDoors: sub.totalDoors,
          readyDoors: 0,
          allDoorsReady: false,
          allQcPassed: false,
          hasOperationalHold: false,
          paymentScheduleJson: schedule as unknown as Prisma.InputJsonValue,
          revisionAdjustmentsJson: [] as unknown as Prisma.InputJsonValue,
          source: "ORDER_LIVE",
          createdAt: sub.submittedAt,
        },
      })
      .catch(() => undefined);

    if (sub.recordedDepositHalala > 0) {
      const payId = `PAY-S04-${sub.orderCode}`;
      await prisma.financePaymentRecord
        .create({
          data: {
            paymentId: payId,
            orderCode: sub.orderCode,
            payerPartyId: partyId,
            payerName: sub.customerName,
            recordedBy: sub.salesRepName ?? sub.customerName,
            recordedByRole: "شاشة 04 — مراجعة الطلب",
            salesRepId: sub.salesRepName === ACTIVE_SALES_REP_NAME ? ACTIVE_SALES_REP_ID : null,
            salesRepName: sub.salesRepName,
            amountMinor: sub.recordedDepositHalala,
            currency: "SAR",
            method:
              sub.paymentMethod === "cash_with_rep"
                ? "CASH_WITH_REP"
                : sub.paymentMethod === "pos_mada"
                  ? "POS_MADA"
                  : "BANK_TRANSFER",
            reference: sub.paymentReference ?? `S04-${sub.orderCode}`,
            recordedAt: sub.submittedAt,
            paidAt: sub.submittedAt,
            verificationStatus: "PENDING_CONFIRMATION",
            receiptMetadataJson: Prisma.JsonNull,
            notesAr: "دفعة مقدمة مسجلة عند إرسال الطلب في الشاشة 04 — بانتظار تأكيد المالية.",
            source: "LIVE",
          },
        })
        .catch(() => undefined);
    }
  }
}

function makeCode(prefix: string): string {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ts}-${rand}`;
}

function mapPartyRow(r: FinanceBillingParty): BillingPartyDto {
  return {
    partyId: r.partyId,
    partyType: r.partyType as BillingPartyType,
    displayName: r.displayName,
    mobile: r.mobile,
    whatsappVerified: r.whatsappVerified,
    contactStatus: r.contactStatus as ContactVerificationStatus,
    city: r.city,
    email: r.email,
    paymentResponsibilityAr: r.paymentResponsibilityAr,
    notesAr: r.notesAr,
    source: r.source as BillingPartyDto["source"],
  };
}

function mapOrderRow(r: FinanceOrderAccount): FinanceOrderAccountDto {
  return {
    orderCode: r.orderCode,
    customerPartyId: r.customerPartyId,
    customerName: r.customerName,
    distributorPartyId: r.distributorPartyId,
    distributorName: r.distributorName,
    billingPartyId: r.billingPartyId,
    billingPartyType: r.billingPartyType as BillingPartyType,
    salesRepId: r.salesRepId,
    salesRepName: r.salesRepName,
    orderStatus: r.orderStatus,
    approvedRevisionCode: r.approvedRevisionCode,
    baseTotalHalala: r.baseTotalHalala,
    approvedRevisionDeltaHalala: r.approvedRevisionDeltaHalala,
    approvedTotalHalala: r.approvedTotalHalala,
    vatRateBps: r.vatRateBps,
    paymentTermsAr: r.paymentTermsAr,
    downPaymentRequiredHalala: r.downPaymentRequiredHalala,
    requireConfirmedDownPayment: r.requireConfirmedDownPayment,
    totalDoors: r.totalDoors,
    readyDoors: r.readyDoors,
    allDoorsReady: r.allDoorsReady,
    allQcPassed: r.allQcPassed,
    hasOperationalHold: r.hasOperationalHold,
    operationalHoldReasonAr: r.operationalHoldReasonAr,
    readyCompletedAt: r.readyCompletedAt ? r.readyCompletedAt.toISOString() : null,
    paymentSchedule: Array.isArray(r.paymentScheduleJson)
      ? (r.paymentScheduleJson as unknown as PaymentDueScheduleItem[])
      : [],
    revisionAdjustments: Array.isArray(r.revisionAdjustmentsJson)
      ? (r.revisionAdjustmentsJson as unknown as OrderRevisionAdjustmentEntry[])
      : [],
    source: r.source as FinanceOrderAccountDto["source"],
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapPaymentRow(r: FinancePaymentRecord): FinancePaymentRecordDto {
  return {
    paymentId: r.paymentId,
    orderCode: r.orderCode,
    payerPartyId: r.payerPartyId,
    payerName: r.payerName,
    recordedBy: r.recordedBy,
    recordedByRole: r.recordedByRole,
    salesRepId: r.salesRepId,
    salesRepName: r.salesRepName,
    amountMinor: r.amountMinor,
    currency: "SAR",
    method: r.method as PaymentMethodKey,
    reference: r.reference,
    recordedAt: r.recordedAt.toISOString(),
    paidAt: r.paidAt.toISOString(),
    verificationStatus: r.verificationStatus as PaymentVerificationStatus,
    confirmedBy: r.confirmedBy,
    confirmedByRole: r.confirmedByRole,
    confirmedAt: r.confirmedAt ? r.confirmedAt.toISOString() : null,
    confirmationReference: r.confirmationReference,
    verificationAcknowledged: r.verificationAcknowledged,
    rejectedBy: r.rejectedBy,
    rejectedByRole: r.rejectedByRole,
    rejectedAt: r.rejectedAt ? r.rejectedAt.toISOString() : null,
    rejectionReasonCode: (r.rejectionReasonCode as PaymentRejectionReasonCode | null) ?? null,
    rejectionReasonAr: r.rejectionReasonAr,
    rejectionNotesAr: r.rejectionNotesAr,
    cancelledBy: r.cancelledBy,
    cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString() : null,
    cancellationReasonAr: r.cancellationReasonAr,
    receiptMetadata:
      r.receiptMetadataJson && typeof r.receiptMetadataJson === "object"
        ? (r.receiptMetadataJson as unknown as PaymentReceiptMetadata)
        : null,
    notesAr: r.notesAr,
    source: r.source as FinancePaymentRecordDto["source"],
  };
}

function mapAllocationRow(r: FinancePaymentAllocation): FinancePaymentAllocationDto {
  return {
    allocationId: r.allocationId,
    paymentId: r.paymentId,
    orderCode: r.orderCode,
    amountMinor: r.amountMinor,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
  };
}

function mapAdjustmentRow(r: FinancePaymentAdjustment): FinancePaymentAdjustmentDto {
  return {
    adjustmentId: r.adjustmentId,
    originalPaymentId: r.originalPaymentId,
    orderCode: r.orderCode,
    adjustmentType: r.adjustmentType as PaymentAdjustmentType,
    signedAmountMinor: r.signedAmountMinor,
    targetOrderCode: r.targetOrderCode,
    reasonAr: r.reasonAr,
    notesAr: r.notesAr,
    approvedBy: r.approvedBy,
    approvedByRole: r.approvedByRole,
    createdAt: r.createdAt.toISOString(),
  };
}

function mapReminderRow(r: FinanceCollectionReminder): FinanceCollectionReminderDto {
  return {
    reminderId: r.reminderId,
    orderCode: r.orderCode,
    recipientPartyId: r.recipientPartyId,
    recipientName: r.recipientName,
    recipientPhone: r.recipientPhone,
    channel: "WHATSAPP",
    messageAr: r.messageAr,
    createdBy: r.createdBy,
    createdByRole: r.createdByRole,
    createdAt: r.createdAt.toISOString(),
    whatsappOpenedAt: r.whatsappOpenedAt ? r.whatsappOpenedAt.toISOString() : null,
    actionStatus: r.actionStatus as ReminderActionStatus,
    repeatConfirmed: r.repeatConfirmed,
  };
}

function mapAuditRow(r: FinanceAuditEvent): FinanceAuditEventDto {
  return {
    eventId: r.eventId,
    eventType: r.eventType,
    paymentId: r.paymentId,
    orderCode: r.orderCode,
    actorId: r.actorId,
    actorName: r.actorName,
    actorRole: r.actorRole,
    previousState: r.previousState,
    nextState: r.nextState,
    reasonAr: r.reasonAr,
    detailsJson:
      r.detailsJson && typeof r.detailsJson === "object"
        ? (r.detailsJson as Record<string, unknown>)
        : null,
    occurredAt: r.occurredAt.toISOString(),
  };
}

/**
 * Live Cross-Screen Sync: propagates Screen 15 payment totals and audit entries
 * to Screen 05 (ManagedOrder), Screen 06/09 (OrderDetailRecord), Screen 24 (WorkOrderCatalogOrder),
 * and Screen 02 (FactoryActivityLog) cleanly and non-destructively.
 */
async function syncOrderFinancialsToPlatformScreens(params: {
  orderCode: string;
  actorName: string;
  actorRoleAr: string;
  eventTitleAr: string;
  eventDescAr: string;
}, options: { throwOnError?: boolean; jobId?: string } = {}): Promise<void> {
  // Outbox dispatch (P1) must see failures to retry; legacy direct callers stay soft.
  const soft = <T,>(p: Promise<T>): Promise<T | undefined> =>
    options.throwOnError ? p : p.catch(() => undefined);
  try {
    const [orderRow, payRows, allocRows, adjRows, configRow] = await Promise.all([
      prisma.financeOrderAccount.findUnique({ where: { orderCode: params.orderCode } }),
      prisma.financePaymentRecord.findMany({
        where: { orderCode: params.orderCode },
        orderBy: { recordedAt: "asc" },
      }),
      prisma.financePaymentAllocation.findMany({ where: { orderCode: params.orderCode } }),
      prisma.financePaymentAdjustment.findMany({ where: { orderCode: params.orderCode } }),
      prisma.financeSystemConfig.findUnique({ where: { id: "singleton" } }),
    ]);
    if (!orderRow) return;

    const model = computePaymentsModel({
      orders: [mapOrderRow(orderRow)],
      billingParties: [],
      payments: payRows.map(mapPaymentRow),
      allocations: allocRows.map(mapAllocationRow),
      adjustments: adjRows.map(mapAdjustmentRow),
      reminders: [],
      config: configRow
        ? {
            requireFullPaymentBeforeDelivery: configRow.requireFullPaymentBeforeDelivery,
            defaultDownPaymentPct: configRow.defaultDownPaymentPct,
            reminderCooldownHours: configRow.reminderCooldownHours,
            autoConfirmFactoryCash: configRow.autoConfirmFactoryCash,
            demoModeNoExternalSend: configRow.demoModeNoExternalSend,
          }
        : DEFAULT_FINANCE_CONFIG,
      nowMs: Date.now(),
    });
    const orderFin = model.orderByCode.get(params.orderCode);
    if (!orderFin) return;

    // 1. Sync Screen 05 ManagedOrder totals
    await soft(
      prisma.managedOrder.updateMany({
        where: { orderCode: params.orderCode },
        data: {
          confirmedPaymentsHalala: orderFin.netConfirmedPaidMinor,
          pendingPaymentsHalala: orderFin.pendingPaymentsMinor,
          totalHalala: orderFin.approvedTotalMinor,
          lastActivityAt: new Date(),
          lastActivityTitleAr: params.eventTitleAr,
          lastActivityActor: params.actorName,
        },
      })
    );

    // 2. Sync Screen 24 WorkOrderCatalogOrder unpaid balance
    await soft(
      prisma.workOrderCatalogOrder.updateMany({
        where: { orderCode: params.orderCode },
        data: {
          unpaidBalanceHalala: orderFin.unpaidBalanceMinor,
        },
      })
    );

    // 3. Sync Screen 06 / 09 OrderDetailRecord paymentsJson & auditEventsJson
    const detailRec = await prisma.orderDetailRecord.findUnique({
      where: { orderCode: params.orderCode },
    });
    if (detailRec) {
      const mapped360Payments: Order360Payment[] = payRows
        .filter((p) => p.verificationStatus !== "CANCELLED_BEFORE_CONFIRMATION")
        .map((p) => ({
          paymentRef: p.paymentId,
          amountHalala: p.amountMinor,
          method:
            p.method === "CASH_WITH_REP"
              ? "cash_with_rep"
              : p.method === "POS_MADA"
                ? "pos_mada"
                : "bank_transfer",
          methodLabelAr: PAYMENT_METHOD_META[p.method as PaymentMethodKey]?.labelAr ?? p.method,
          recordedAt: p.recordedAt.toISOString(),
          recordedBy: p.recordedBy,
          repName: p.salesRepName,
          status:
            p.verificationStatus === "CONFIRMED"
              ? "CONFIRMED"
              : p.verificationStatus === "REJECTED"
                ? "REJECTED"
                : "PENDING_VERIFICATION",
          confirmedAt: p.confirmedAt ? p.confirmedAt.toISOString() : null,
          confirmedBy: p.confirmedBy,
          receiptFileName:
            (p.receiptMetadataJson as PaymentReceiptMetadata | null)?.fileName ?? null,
          notesAr: p.notesAr,
        }));

      const prevAudit = Array.isArray(detailRec.auditEventsJson)
        ? (detailRec.auditEventsJson as unknown as Order360AuditEvent[])
        : [];
      // Idempotent under outbox retries: one audit entry per job id.
      const auditEventId = options.jobId ? `AUD-FIN-${options.jobId}` : makeCode("AUD-FIN");
      const alreadyAudited = prevAudit.some((e) => e.eventId === auditEventId);
      const newAudit: Order360AuditEvent = {
        eventId: auditEventId,
        category: "payment",
        titleAr: params.eventTitleAr,
        descriptionAr: params.eventDescAr,
        actorName: params.actorName,
        actorRoleAr: params.actorRoleAr,
        occurredAt: new Date().toISOString(),
        entityRef: params.orderCode,
        beforeValueAr: null,
        afterValueAr: `مؤكد: ${formatSarMinor(orderFin.netConfirmedPaidMinor)} · متبقي: ${formatSarMinor(orderFin.unpaidBalanceMinor)}`,
      };

      await soft(
        prisma.orderDetailRecord.update({
          where: { orderCode: params.orderCode },
          data: {
            paymentsJson: mapped360Payments as unknown as Prisma.InputJsonValue,
            auditEventsJson: (alreadyAudited
              ? prevAudit
              : [newAudit, ...prevAudit.slice(0, 40)]) as unknown as Prisma.InputJsonValue,
          },
        })
      );
    }

    // 4. Sync Screen 02 Executive Dashboard Activity Log
    await prisma.factoryActivityLog
      .create({
        data: {
          eventType: "PAYMENT_VERIFICATION",
          titleAr: params.eventTitleAr,
          descriptionAr: params.eventDescAr,
          actorName: params.actorName,
          actorRole: params.actorRoleAr,
          orderCode: params.orderCode,
        },
      })
      .catch(() => undefined);

    // 5. Sync Screen 25 Workflow Control Center financial snapshot & PAYMENT_HOLD blocker
    const wfEventKind = params.eventTitleAr.includes("تأكيد")
      ? "PAYMENT_CONFIRMED"
      : params.eventTitleAr.includes("رفض")
        ? "PAYMENT_REJECTED"
        : params.eventTitleAr.includes("مراجعة")
          ? "REVISION_PRICE_APPLIED"
          : params.eventTitleAr.includes("تسوية") || params.eventTitleAr.includes("استرداد")
            ? "PAYMENT_ADJUSTED"
            : "PAYMENT_PENDING_RECORDED";

    await syncPaymentEventToWorkflow({
      orderCode: params.orderCode,
      eventKind: wfEventKind,
      grandTotalHalala: orderFin.approvedTotalMinor,
      confirmedPaidHalala: orderFin.netConfirmedPaidMinor,
      pendingPaidHalala: orderFin.pendingPaymentsMinor,
      unpaidBalanceHalala: orderFin.unpaidBalanceMinor,
      actorName: params.actorName,
      actorRoleLabelAr: params.actorRoleAr,
      noteAr: params.eventDescAr,
    });

    if (wfEventKind === "PAYMENT_CONFIRMED" || wfEventKind === "PAYMENT_REJECTED") {
      await emitLiveBusinessNotification({
        dedupeSlug: `fin_${wfEventKind.toLowerCase()}_${params.orderCode}_${options.jobId ?? Date.now()}`,
        eventType:
          wfEventKind === "PAYMENT_REJECTED"
            ? "payment.rejected"
            : orderFin.unpaidBalanceMinor === 0
              ? "system.admin_alert"
              : "payment.pending_confirmation",
        entityType: "PAYMENT",
        entityId: params.orderCode,
        orderCode: params.orderCode,
        category: "payments",
        severity: wfEventKind === "PAYMENT_REJECTED" ? "urgent" : "important",
        titleAr: params.eventTitleAr,
        messageAr: `${params.eventDescAr} — المتبقي غير المسدد: ${formatSarMinor(orderFin.unpaidBalanceMinor)}.`,
        sourceLabelAr: "المدفوعات والتحصيلات (15)",
        actionType: "OPEN_PAYMENTS",
        actionLabelAr: "فتح شاشة المدفوعات (15)",
        actionTarget: `/payments?orderId=${encodeURIComponent(params.orderCode)}`,
        requiresAction: orderFin.unpaidBalanceMinor > 0,
        actorId: "USR-FO-001",
        actorName: params.actorName,
        actorRole: params.actorRoleAr,
        recipients: [
          { recipientUserId: "USR-FM-001", recipientRole: "factory_manager" },
          { recipientUserId: "USR-CO-001", recipientRole: "coordinator" },
        ],
      });
    }
  } catch (err) {
    if (options.throwOnError) throw err;
  }
}

// ---------------------------------------------------------------------------
// P1 Transactional Outbox handlers (strict: failures are retried, never swallowed)
// ---------------------------------------------------------------------------
type OrderFinancialsSyncPayload = Parameters<typeof syncOrderFinancialsToPlatformScreens>[0];
type PortalDecisionSyncPayload = Parameters<typeof syncFinancePaymentDecisionToPortal>[0];
type PortalRevisionSyncPayload = Parameters<typeof syncFinanceRevisionTotalToPortal>[0];

registerSyncHandler("FINANCE_ORDER_FINANCIALS", async (payload, jobId) => {
  await syncOrderFinancialsToPlatformScreens(payload as OrderFinancialsSyncPayload, {
    throwOnError: true,
    jobId,
  });
});

registerSyncHandler("FINANCE_PORTAL_DECISION", async (payload) => {
  await syncFinancePaymentDecisionToPortal(
    reviveDates<PortalDecisionSyncPayload & Record<string, unknown>>(payload, [
      "paidAt",
      "confirmedAt",
      "rejectedAt",
    ]),
    { throwOnError: true }
  );
});

registerSyncHandler("FINANCE_PORTAL_REVISION_TOTAL", async (payload) => {
  await syncFinanceRevisionTotalToPortal(payload as PortalRevisionSyncPayload, {
    throwOnError: true,
  });
});

export interface PaymentsActorScope {
  salesRepId?: string | null;
  actorName?: string | null;
}

export async function getPaymentsWorkspace(
  role: PaymentsRoleKey,
  actorScope?: PaymentsActorScope
): Promise<PaymentsWorkspaceResponse> {
  await ensurePaymentsSeeded();
  await reconcileLiveSubmissionsToPayments();
  // P1: self-heal — retry any due projection jobs left pending by an earlier failure.
  await drainSyncOutbox({ limit: 20 }).catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "sync_outbox_drain_failed",
        error: err instanceof Error ? err.message.slice(0, 300) : String(err),
      })
    );
  });

  const perms = PAYMENTS_ROLES[role] ?? PAYMENTS_ROLES.finance_officer;
  const effectiveSalesRepId = actorScope?.salesRepId?.trim() || ACTIVE_SALES_REP_ID;
  const effectiveSalesRepName = actorScope?.actorName?.trim() || ACTIVE_SALES_REP_NAME;
  const generatedAt = new Date().toISOString();

  // STRICT SERVER-SIDE EXTERNAL ROLE ISOLATION (Sections 15 & 36)
  if (!perms.isInternalRole) {
    return {
      schemaVersion: PAYMENTS_SCHEMA_VERSION,
      generatedAt,
      role: perms.key,
      actorName: perms.actorName,
      actorTitleAr: perms.titleAr,
      scopedSalesRepId: null,
      scopedSalesRepName: null,
      restrictedExternalRole: true,
      restrictedMessageAr:
        "مركز إدارة المدفوعات والتحصيلات مخصص لفريق المالية وإدارة المصنع فقط — لا يُعرض سجل التحصيلات الداخلي للأدوار الخارجية. يمكنك الاطلاع على أرصدتك المصرح بها عبر تفاصيل طلبك أو كشف حسابك المخصص.",
      config: DEFAULT_FINANCE_CONFIG,
      billingParties: [],
      orders: [],
      payments: [],
      allocations: [],
      adjustments: [],
      reminders: [],
      auditEvents: [],
    };
  }

  const [
    configRow,
    partyRows,
    orderRows,
    paymentRows,
    allocationRows,
    adjustmentRows,
    reminderRows,
    auditRows,
  ] = await Promise.all([
    prisma.financeSystemConfig.findUnique({ where: { id: "singleton" } }),
    prisma.financeBillingParty.findMany({ orderBy: { displayName: "asc" } }),
    prisma.financeOrderAccount.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.financePaymentRecord.findMany({ orderBy: { recordedAt: "desc" } }),
    prisma.financePaymentAllocation.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.financePaymentAdjustment.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.financeCollectionReminder.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.financeAuditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 150,
    }),
  ]);

  const config: FinanceSystemConfigDto = configRow
    ? {
        requireFullPaymentBeforeDelivery: configRow.requireFullPaymentBeforeDelivery,
        defaultDownPaymentPct: configRow.defaultDownPaymentPct,
        reminderCooldownHours: configRow.reminderCooldownHours,
        autoConfirmFactoryCash: configRow.autoConfirmFactoryCash,
        demoModeNoExternalSend: configRow.demoModeNoExternalSend,
      }
    : DEFAULT_FINANCE_CONFIG;

  let orders = orderRows.map(mapOrderRow);
  let payments = paymentRows.map(mapPaymentRow);
  let allocations = allocationRows.map(mapAllocationRow);
  let adjustments = adjustmentRows.map(mapAdjustmentRow);
  let reminders = reminderRows.map(mapReminderRow);
  let auditEvents = auditRows.map(mapAuditRow);
  let billingParties = partyRows.map(mapPartyRow);

  // STRICT SERVER-SIDE SALES REP SCOPE ISOLATION (Section 15)
  // Applied BEFORE search, filters, details, statements, reports, and exports!
  if (perms.isSalesRepScoped) {
    orders = orders.filter((o) => o.salesRepId === effectiveSalesRepId);
    const allowedOrderCodes = new Set(orders.map((o) => o.orderCode));
    const allowedPartyIds = new Set<string>();
    for (const o of orders) {
      allowedPartyIds.add(o.billingPartyId);
      allowedPartyIds.add(o.customerPartyId);
      if (o.distributorPartyId) allowedPartyIds.add(o.distributorPartyId);
    }

    payments = payments.filter(
      (p) =>
        allowedOrderCodes.has(p.orderCode) || p.salesRepId === effectiveSalesRepId
    );
    const allowedPaymentIds = new Set(payments.map((p) => p.paymentId));
    allocations = allocations.filter(
      (a) => allowedOrderCodes.has(a.orderCode) && allowedPaymentIds.has(a.paymentId)
    );
    adjustments = adjustments.filter((a) => allowedOrderCodes.has(a.orderCode));
    reminders = reminders.filter((r) => allowedOrderCodes.has(r.orderCode));
    auditEvents = auditEvents.filter(
      (e) =>
        (e.orderCode && allowedOrderCodes.has(e.orderCode)) ||
        (e.paymentId && allowedPaymentIds.has(e.paymentId))
    );
    billingParties = billingParties.filter((bp) => allowedPartyIds.has(bp.partyId));
  }

  return {
    schemaVersion: PAYMENTS_SCHEMA_VERSION,
    generatedAt,
    role: perms.key,
    actorName: actorScope?.actorName?.trim() || perms.actorName,
    actorTitleAr: perms.titleAr,
    scopedSalesRepId: perms.isSalesRepScoped ? effectiveSalesRepId : null,
    scopedSalesRepName: perms.isSalesRepScoped ? effectiveSalesRepName : null,
    restrictedExternalRole: false,
    restrictedMessageAr: null,
    config,
    billingParties,
    orders,
    payments,
    allocations,
    adjustments,
    reminders,
    auditEvents,
  };
}

export async function executePaymentsAction(
  payload: PaymentsActionPayload,
  actorScope?: PaymentsActorScope
): Promise<{
  workspace: PaymentsWorkspaceResponse;
  messageAr: string;
  meta?: Record<string, unknown>;
}> {
  await ensurePaymentsSeeded();

  const perms = PAYMENTS_ROLES[payload.role];
  const effectiveSalesRepId = actorScope?.salesRepId?.trim() || ACTIVE_SALES_REP_ID;
  const effectiveSalesRepName = actorScope?.actorName?.trim() || ACTIVE_SALES_REP_NAME;
  if (!perms) {
    throw new PaymentsServiceError("دور المستخدم غير معروف.", 400, "INVALID_ROLE");
  }
  if (!perms.isInternalRole) {
    throw new PaymentsServiceError(
      "الأدوار الخارجية لا تملك صلاحية تنفيذ عمليات مالية في مركز التحصيلات الداخلي.",
      403,
      "FORBIDDEN_EXTERNAL_ROLE"
    );
  }

  switch (payload.action) {
    // -------------------------------------------------------------------------
    // 1. RECORD NEW PAYMENT (Section 14 & 15)
    // -------------------------------------------------------------------------
    case "RECORD_PAYMENT": {
      if (!perms.canRecordPayment) {
        throw new PaymentsServiceError(
          "لا تملك صلاحية تسجيل دفعات جديدة.",
          403,
          "FORBIDDEN"
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.financePaymentRecord.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (dup) {
          const workspace = await getPaymentsWorkspace(payload.role);
          return {
            workspace,
            messageAr: `تم استرجاع تسجيل الدفعة ${dup.paymentId} مسبقاً (منع تكرار التسجيل).`,
            meta: { paymentId: dup.paymentId, idempotentReplay: true },
          };
        }
      }

      if (!Number.isInteger(payload.amountMinor) || payload.amountMinor <= 0) {
        throw new PaymentsServiceError(
          "يجب أن يكون مبلغ الدفعة أكبر من صفر وبصيغة صحيحة (هللة).",
          400,
          "INVALID_AMOUNT"
        );
      }
      if (payload.amountMinor > 1_000_000_000) {
        throw new PaymentsServiceError(
          "المبلغ المدخل غير منطقي ويتجاوز الحد المسموح دون توثيق إداري.",
          400,
          "AMOUNT_TOO_LARGE"
        );
      }

      const order = await prisma.financeOrderAccount.findUnique({
        where: { orderCode: payload.orderCode.trim() },
      });
      if (!order) {
        throw new PaymentsServiceError(
          `الطلب (${payload.orderCode}) غير معروف في سجل الحسابات المالية.`,
          404,
          "ORDER_NOT_FOUND"
        );
      }

      if (perms.isSalesRepScoped && order.salesRepId !== effectiveSalesRepId) {
        throw new PaymentsServiceError(
          `الطلب ${order.orderCode} خارج نطاق صلاحياتك كمندوب مبيعات.`,
          403,
          "OUT_OF_SALES_REP_SCOPE"
        );
      }

      const billingParty = await prisma.financeBillingParty.findUnique({
        where: { partyId: order.billingPartyId },
      });

      const method = payload.method;
      if (!PAYMENT_METHOD_META[method]) {
        throw new PaymentsServiceError("طريقة الدفع المختارة غير معتمدة.", 400);
      }

      // Check optional multi-order allocations
      const requestedAllocations = Array.isArray(payload.allocations)
        ? payload.allocations
        : [];
      if (requestedAllocations.length > 0) {
        const allocSum = requestedAllocations.reduce(
          (s, a) => s + (Number.isInteger(a.amountMinor) ? a.amountMinor : 0),
          0
        );
        if (allocSum > payload.amountMinor) {
          throw new PaymentsServiceError(
            "مجموع تخصيصات الدفعة يتجاوز قيمتها المسجلة.",
            400,
            "ALLOCATION_EXCEEDS_AMOUNT"
          );
        }
        for (const a of requestedAllocations) {
          if (!Number.isInteger(a.amountMinor) || a.amountMinor <= 0) {
            throw new PaymentsServiceError("جميع قيم التخصيص يجب أن تكون موجبة.", 400);
          }
          const exists = await prisma.financeOrderAccount.findUnique({
            where: { orderCode: a.orderCode },
          });
          if (!exists) {
            throw new PaymentsServiceError(
              `الطلب المخصص (${a.orderCode}) غير موجود.`,
              404
            );
          }
          // P1: money paid by one billing party can never settle another party's debt.
          if (exists.billingPartyId !== order.billingPartyId) {
            throw new PaymentsServiceError(
              `لا يمكن تخصيص دفعة الجهة (${order.billingPartyId}) على الطلب ${a.orderCode} التابع لجهة فوترة أخرى.`,
              409,
              "ALLOCATION_PAYER_MISMATCH"
            );
          }
          if (perms.isSalesRepScoped && exists.salesRepId !== effectiveSalesRepId) {
            throw new PaymentsServiceError(
              `الطلب المخصص ${a.orderCode} خارج نطاق صلاحياتك كمندوب مبيعات.`,
              403,
              "OUT_OF_SALES_REP_SCOPE"
            );
          }
        }
      }

      const reference =
        payload.reference?.trim() || `REF-${order.orderCode.slice(-4)}-${Date.now().toString().slice(-4)}`;

      // Check duplicate reference warning (non-blocking for pending, flagged in meta)
      const duplicateRefCount = await prisma.financePaymentRecord.count({
        where: {
          reference,
          verificationStatus: { in: ["PENDING_CONFIRMATION", "CONFIRMED"] },
        },
      });

      const configRow = await prisma.financeSystemConfig.findUnique({
        where: { id: "singleton" },
      });
      const autoConfirmFactoryCash = Boolean(configRow?.autoConfirmFactoryCash);
      // NEVER auto-confirm CASH_WITH_REP or when sales_rep / coordinator records!
      const initialStatus: PaymentVerificationStatus =
        method === "CASH_AT_FACTORY" &&
        autoConfirmFactoryCash &&
        perms.canConfirmPayment
          ? "CONFIRMED"
          : "PENDING_CONFIRMATION";

      const paymentId = makeCode("PAY-2026");
      const now = new Date();
      const paidAt =
        payload.paidAt && !Number.isNaN(Date.parse(payload.paidAt))
          ? new Date(payload.paidAt)
          : now;

      const repId = perms.isSalesRepScoped
        ? effectiveSalesRepId
        : payload.salesRepId ?? order.salesRepId;
      const repName = perms.isSalesRepScoped
        ? effectiveSalesRepName
        : payload.salesRepName ?? order.salesRepName;

      const receiptJson =
        payload.receiptMetadata && payload.receiptMetadata.hasFile
          ? (payload.receiptMetadata as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull;

      const syncJobIds: string[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.financePaymentRecord.create({
          data: {
            paymentId,
            idempotencyKey: payload.idempotencyKey?.trim() || null,
            orderCode: order.orderCode,
            payerPartyId: order.billingPartyId,
            payerName: billingParty?.displayName ?? order.customerName,
            recordedBy: perms.actorName,
            recordedByRole: perms.titleAr,
            salesRepId: repId,
            salesRepName: repName,
            amountMinor: payload.amountMinor,
            currency: "SAR",
            method,
            reference,
            recordedAt: now,
            paidAt,
            verificationStatus: initialStatus,
            confirmedBy: initialStatus === "CONFIRMED" ? perms.actorName : null,
            confirmedByRole: initialStatus === "CONFIRMED" ? perms.titleAr : null,
            confirmedAt: initialStatus === "CONFIRMED" ? now : null,
            confirmationReference:
              initialStatus === "CONFIRMED" ? `AUTO-CASH-${paymentId}` : null,
            verificationAcknowledged: initialStatus === "CONFIRMED",
            receiptMetadataJson: receiptJson,
            notesAr: payload.notesAr?.trim() || null,
            source: "LIVE",
          },
        });

        const allocItems =
          requestedAllocations.length > 0
            ? requestedAllocations
            : [{ orderCode: order.orderCode, amountMinor: payload.amountMinor }];

        for (let i = 0; i < allocItems.length; i += 1) {
          const item = allocItems[i]!;
          await tx.financePaymentAllocation.create({
            data: {
              allocationId: `ALLOC-${paymentId}-${i + 1}`,
              paymentId,
              orderCode: item.orderCode,
              amountMinor: item.amountMinor,
              createdBy: perms.actorName,
              source: "LIVE",
            },
          });
        }

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "PAYMENT_RECORDED",
            paymentId,
            orderCode: order.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: null,
            nextState: initialStatus,
            reasonAr: `تسجيل دفعة جديدة (${PAYMENT_METHOD_META[method].labelAr}) بقيمة ${formatSarMinor(payload.amountMinor)} — مرجع ${reference}.`,
            detailsJson: {
              method,
              amountMinor: payload.amountMinor,
              hasReceiptFile: Boolean(payload.receiptMetadata?.hasFile),
              duplicateReferenceWarning: duplicateRefCount > 0,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        if (payload.receiptMetadata?.hasFile) {
          await tx.financeAuditEvent.create({
            data: {
              eventId: makeCode("FAUD"),
              eventType: "RECEIPT_ATTACHED",
              paymentId,
              orderCode: order.orderCode,
              actorId: perms.actorId,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              previousState: null,
              nextState: "ATTACHED",
              reasonAr: `إرفاق ملف إيصال (${payload.receiptMetadata.fileName ?? "مرفق محلي"}) للدفعة ${paymentId}.`,
              source: "LIVE",
            },
          });
        }

        // P1 outbox: projections are committed atomically with the payment itself.
        syncJobIds.push(
          await enqueueSyncJob(tx, "FINANCE_ORDER_FINANCIALS", {
            orderCode: order.orderCode,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            eventTitleAr: `تسجيل دفعة ${paymentId} (${initialStatus === "CONFIRMED" ? "مؤكدة" : "بانتظار التأكيد"})`,
            eventDescAr: `قيمة ${formatSarMinor(payload.amountMinor)} عبر ${PAYMENT_METHOD_META[method].labelAr}.`,
          }),
          await enqueueSyncJob(tx, "FINANCE_PORTAL_DECISION", {
            financePaymentId: paymentId,
            orderCode: order.orderCode,
            payerPartyId: order.billingPartyId,
            payerName: billingParty?.displayName ?? order.customerName,
            amountMinor: payload.amountMinor,
            method,
            reference,
            paidAt,
            decision: initialStatus === "CONFIRMED" ? "CONFIRMED" : "RECORDED_PENDING",
            confirmationReference:
              initialStatus === "CONFIRMED" ? `AUTO-CASH-${paymentId}` : null,
            confirmedAt: initialStatus === "CONFIRMED" ? now : null,
            notesAr: payload.notesAr?.trim() || null,
          })
        );
      });

      await drainSyncOutbox({ ids: syncJobIds });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          initialStatus === "CONFIRMED"
            ? `تم تسجيل وتأكيد الدفعة ${paymentId} (${formatSarMinor(payload.amountMinor)}) وتحديث الرصيد.`
            : `تم تسجيل الدفعة ${paymentId} (${formatSarMinor(payload.amountMinor)}) بحالة «بانتظار التأكيد» — لن تُخصم من الرصيد حتى يؤكد المصنع استلامها.`,
        meta: {
          paymentId,
          duplicateReferenceWarning: duplicateRefCount > 0,
        },
      };
    }

    // -------------------------------------------------------------------------
    // 2. CONFIRM PAYMENT RECEIPT — ATOMIC DOUBLE-CONFIRM GUARD (Sections 10 & 11)
    // -------------------------------------------------------------------------
    case "CONFIRM_PAYMENT": {
      if (!perms.canConfirmPayment) {
        throw new PaymentsServiceError(
          "صلاحية تأكيد استلام الأموال حصرية لمسؤول المالية ومدير المصنع فقط (لا يمكن للمندوب أو المنسق تأكيد الاستلام).",
          403,
          "FORBIDDEN_CONFIRM"
        );
      }

      if (!payload.verificationAcknowledged) {
        throw new PaymentsServiceError(
          "يجب الإقرار الصريح بالتحقق الفعلي من استلام المال لدى المصنع قبل التأكيد — وجود الإيصال وحده لا يكفي.",
          400,
          "ACK_REQUIRED"
        );
      }

      const existing = await prisma.financePaymentRecord.findUnique({
        where: { paymentId: payload.paymentId },
      });
      if (!existing) {
        throw new PaymentsServiceError("الدفعة المطلوبة غير موجودة.", 404);
      }

      if (existing.verificationStatus === "CONFIRMED") {
        // Record duplicate confirmation attempt in audit log without mutating balance!
        await prisma.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "DUPLICATE_CONFIRM_BLOCKED",
            paymentId: existing.paymentId,
            orderCode: existing.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "CONFIRMED",
            nextState: "CONFIRMED",
            reasonAr: "تم منع محاولة تأكيد مكررة لدفعة مؤكدة مسبقاً — لم يتغير الرصيد أو إجمالي التحصيلات.",
            source: "LIVE",
          },
        });
        throw new PaymentsServiceError(
          ALREADY_CONFIRMED_MESSAGE_AR,
          409,
          "ALREADY_CONFIRMED"
        );
      }

      if (existing.verificationStatus !== "PENDING_CONFIRMATION") {
        throw new PaymentsServiceError(
          "لا يمكن تأكيد هذه الدفعة لأنها ليست في حالة «بانتظار التأكيد».",
          409,
          "INVALID_STATUS_FOR_CONFIRM"
        );
      }

      const now = new Date();
      const confRef =
        payload.confirmationReference?.trim() || `FIN-CONF-${Date.now().toString().slice(-6)}`;

      // Atomic conditional updateMany prevents race-condition double confirmation!
      const confirmJobIds: string[] = [];
      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.financePaymentRecord.updateMany({
          where: {
            paymentId: existing.paymentId,
            verificationStatus: "PENDING_CONFIRMATION",
          },
          data: {
            verificationStatus: "CONFIRMED",
            confirmedBy: perms.actorName,
            confirmedByRole: perms.titleAr,
            confirmedAt: now,
            confirmationReference: confRef,
            verificationAcknowledged: true,
            notesAr: payload.notesAr?.trim()
              ? `${existing.notesAr ? `${existing.notesAr} · ` : ""}تأكيد: ${payload.notesAr.trim()}`
              : existing.notesAr,
          },
        });

        if (res.count === 0) {
          return false;
        }

        // Ensure allocation exists for this confirmed payment
        const existingAllocs = await tx.financePaymentAllocation.count({
          where: { paymentId: existing.paymentId },
        });
        if (existingAllocs === 0) {
          await tx.financePaymentAllocation.create({
            data: {
              allocationId: `ALLOC-${existing.paymentId}`,
              paymentId: existing.paymentId,
              orderCode: existing.orderCode,
              amountMinor: existing.amountMinor,
              createdBy: perms.actorName,
              source: "LIVE",
            },
          });
        }

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "PAYMENT_CONFIRMED",
            paymentId: existing.paymentId,
            orderCode: existing.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "PENDING_CONFIRMATION",
            nextState: "CONFIRMED",
            reasonAr: `تأكيد استلام الدفعة ${existing.paymentId} بقيمة ${formatSarMinor(existing.amountMinor)} (مرجع التأكيد: ${confRef}).`,
            detailsJson: {
              confirmationReference: confRef,
              amountMinor: existing.amountMinor,
              confirmedAt: now.toISOString(),
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        // P1 outbox: projections are committed atomically with the confirmation itself.
        confirmJobIds.push(
          await enqueueSyncJob(tx, "FINANCE_ORDER_FINANCIALS", {
            orderCode: existing.orderCode,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            eventTitleAr: `تأكيد استلام الدفعة ${existing.paymentId}`,
            eventDescAr: `أكد ${perms.actorName} استلام ${formatSarMinor(existing.amountMinor)} لصالح الطلب ${existing.orderCode} (مرجع ${confRef}).`,
          }),
          await enqueueSyncJob(tx, "FINANCE_PORTAL_DECISION", {
            financePaymentId: existing.paymentId,
            orderCode: existing.orderCode,
            payerPartyId: existing.payerPartyId,
            payerName: existing.payerName,
            amountMinor: existing.amountMinor,
            method: existing.method,
            reference: existing.reference,
            paidAt: existing.paidAt,
            decision: "CONFIRMED",
            confirmationReference: confRef,
            confirmedAt: now,
          })
        );

        return true;
      });

      if (!updated) {
        throw new PaymentsServiceError(
          ALREADY_CONFIRMED_MESSAGE_AR,
          409,
          "ALREADY_CONFIRMED"
        );
      }

      await drainSyncOutbox({ ids: confirmJobIds });

      const workspace = await getPaymentsWorkspace(payload.role);
      const model = computePaymentsModel({
        orders: workspace.orders,
        billingParties: workspace.billingParties,
        payments: workspace.payments,
        allocations: workspace.allocations,
        adjustments: workspace.adjustments,
        reminders: workspace.reminders,
        config: workspace.config,
        nowMs: Date.now(),
      });
      const updatedOrderFin = model.orderByCode.get(existing.orderCode);
      const deliveryNowEligible =
        updatedOrderFin?.deliveryEligibility === "ELIGIBLE";

      return {
        workspace,
        messageAr: deliveryNowEligible
          ? `تم تأكيد استلام الدفعة ${existing.paymentId} (${formatSarMinor(existing.amountMinor)}) واكتملت شروط السداد! أصبح الطلب ${existing.orderCode} مستوفياً لأهلية إصدار إذن التسليم (دون إصدار تلقائي).`
          : `تم تأكيد استلام الدفعة ${existing.paymentId} (${formatSarMinor(existing.amountMinor)}) وتحديث الرصيد والمؤشرات وكشف الحساب.`,
        meta: {
          paymentId: existing.paymentId,
          orderCode: existing.orderCode,
          deliveryNowEligible,
        },
      };
    }

    // -------------------------------------------------------------------------
    // 3. REJECT PENDING PAYMENT — MANDATORY REASON, NEVER ON CONFIRMED (Section 12)
    // -------------------------------------------------------------------------
    case "REJECT_PAYMENT": {
      if (!perms.canRejectPayment) {
        throw new PaymentsServiceError(
          "صلاحية رفض الدفعات المعلقة حصرية لمسؤول المالية ومدير المصنع فقط.",
          403,
          "FORBIDDEN_REJECT"
        );
      }

      const existing = await prisma.financePaymentRecord.findUnique({
        where: { paymentId: payload.paymentId },
      });
      if (!existing) {
        throw new PaymentsServiceError("الدفعة المطلوبة غير موجودة.", 404);
      }
      if (existing.verificationStatus === "CONFIRMED") {
        throw new PaymentsServiceError(
          "لا يُسمح برفض دفعة مؤكدة سابقاً — استخدم إجراء «تصحيح مالي موثق / عكس تأكيد» للحفاظ على التاريخ المالي.",
          409,
          "CANNOT_REJECT_CONFIRMED"
        );
      }
      if (existing.verificationStatus !== "PENDING_CONFIRMATION") {
        throw new PaymentsServiceError(
          "الرفض متاح للدفعات المعلقة بانتظار التأكيد فقط.",
          409,
          "INVALID_STATUS_FOR_REJECT"
        );
      }

      const reasonMeta = REJECTION_REASON_OPTIONS.find(
        (r) => r.code === payload.reasonCode
      );
      if (!reasonMeta) {
        throw new PaymentsServiceError(
          "يجب اختيار سبب واضح ومعتمد لرفض الدفعة.",
          400,
          "REJECTION_REASON_REQUIRED"
        );
      }
      if (
        payload.reasonCode === "OTHER" &&
        (!payload.otherReasonAr || payload.otherReasonAr.trim().length < 4)
      ) {
        throw new PaymentsServiceError(
          "عند اختيار «سبب آخر» يجب إدخال توضيح كافٍ لسبب الرفض.",
          400,
          "OTHER_REASON_REQUIRED"
        );
      }

      const finalReasonAr =
        payload.reasonCode === "OTHER"
          ? `سبب آخر: ${payload.otherReasonAr!.trim()}`
          : reasonMeta.labelAr;

      const now = new Date();
      const syncJobIds: string[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.financePaymentRecord.update({
          where: { paymentId: existing.paymentId },
          data: {
            verificationStatus: "REJECTED",
            rejectedBy: perms.actorName,
            rejectedByRole: perms.titleAr,
            rejectedAt: now,
            rejectionReasonCode: payload.reasonCode,
            rejectionReasonAr: finalReasonAr,
            rejectionNotesAr: payload.notesAr?.trim() || null,
          },
        });

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "PAYMENT_REJECTED",
            paymentId: existing.paymentId,
            orderCode: existing.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "PENDING_CONFIRMATION",
            nextState: "REJECTED",
            reasonAr: `رفض الدفعة المعلقة ${existing.paymentId} — السبب: ${finalReasonAr} (تبقى في السجل ولا تؤثر على حالة الطلب التجاري).`,
            detailsJson: {
              reasonCode: payload.reasonCode,
              reasonAr: finalReasonAr,
              notesAr: payload.notesAr?.trim() || null,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        syncJobIds.push(
          await enqueueSyncJob(tx, "FINANCE_ORDER_FINANCIALS", {
            orderCode: existing.orderCode,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            eventTitleAr: `رفض الدفعة المعلقة ${existing.paymentId}`,
            eventDescAr: `تم رفض الدفعة المعلقة (${formatSarMinor(existing.amountMinor)}) للسبب: ${finalReasonAr} — دون التأثير على حالة الطلب التجاري.`,
          }),
          await enqueueSyncJob(tx, "FINANCE_PORTAL_DECISION", {
            financePaymentId: existing.paymentId,
            orderCode: existing.orderCode,
            payerPartyId: existing.payerPartyId,
            payerName: existing.payerName,
            amountMinor: existing.amountMinor,
            method: existing.method,
            reference: existing.reference,
            paidAt: existing.paidAt,
            decision: "REJECTED",
            rejectedAt: now,
            rejectionReasonAr: finalReasonAr,
          })
        );
      });

      await drainSyncOutbox({ ids: syncJobIds });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم رفض الدفعة ${existing.paymentId} وحفظها في السجل التاريخي دون خصمها من الرصيد ودون تغيير حالة الطلب.`,
      };
    }

    // -------------------------------------------------------------------------
    // 4. CANCEL PENDING PAYMENT BEFORE CONFIRMATION
    // -------------------------------------------------------------------------
    case "CANCEL_PENDING_PAYMENT": {
      if (!perms.canCancelPendingPayment) {
        throw new PaymentsServiceError(
          "لا تملك صلاحية إلغاء تسجيل دفعة معلقة.",
          403
        );
      }
      const existing = await prisma.financePaymentRecord.findUnique({
        where: { paymentId: payload.paymentId },
      });
      if (!existing) {
        throw new PaymentsServiceError("الدفعة غير موجودة.", 404);
      }
      if (existing.verificationStatus !== "PENDING_CONFIRMATION") {
        throw new PaymentsServiceError(
          "يمكن إلغاء الدفعات المعلقة قبل التأكيد فقط.",
          409
        );
      }
      if (perms.isSalesRepScoped && existing.salesRepId !== effectiveSalesRepId) {
        throw new PaymentsServiceError(
          "لا يمكنك إلغاء دفعة مسجلة لمندوب آخر.",
          403
        );
      }
      if (!payload.reasonAr?.trim()) {
        throw new PaymentsServiceError("يجب ذكر سبب الإلغاء.", 400);
      }

      const now = new Date();
      const syncJobIds: string[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.financePaymentRecord.update({
          where: { paymentId: existing.paymentId },
          data: {
            verificationStatus: "CANCELLED_BEFORE_CONFIRMATION",
            cancelledBy: perms.actorName,
            cancelledAt: now,
            cancellationReasonAr: payload.reasonAr.trim(),
          },
        });
        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "PAYMENT_CANCELLED",
            paymentId: existing.paymentId,
            orderCode: existing.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "PENDING_CONFIRMATION",
            nextState: "CANCELLED_BEFORE_CONFIRMATION",
            reasonAr: `إلغاء تسجيل دفعة غير مؤكدة: ${payload.reasonAr.trim()}`,
            source: "LIVE",
          },
        });

        syncJobIds.push(
          await enqueueSyncJob(tx, "FINANCE_PORTAL_DECISION", {
            financePaymentId: existing.paymentId,
            orderCode: existing.orderCode,
            payerPartyId: existing.payerPartyId,
            payerName: existing.payerName,
            amountMinor: existing.amountMinor,
            method: existing.method,
            reference: existing.reference,
            paidAt: existing.paidAt,
            decision: "CANCELLED",
            rejectedAt: now,
            rejectionReasonAr: payload.reasonAr.trim(),
          })
        );
      });

      await drainSyncOutbox({ ids: syncJobIds });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم إلغاء تسجيل الدفعة المعلقة ${existing.paymentId} وحفظها في السجل.`,
      };
    }

    // -------------------------------------------------------------------------
    // 5. DOCUMENTED FINANCIAL ADJUSTMENT ON CONFIRMED PAYMENT (Section 13)
    // -------------------------------------------------------------------------
    case "CREATE_PAYMENT_ADJUSTMENT": {
      if (!perms.canCreateAdjustment) {
        throw new PaymentsServiceError(
          "إجراء التصحيح المالي الموثق محصور بمسؤول المالية ومدير المصنع فقط.",
          403,
          "FORBIDDEN_ADJUSTMENT"
        );
      }

      const original = await prisma.financePaymentRecord.findUnique({
        where: { paymentId: payload.originalPaymentId },
      });
      if (!original) {
        throw new PaymentsServiceError("الدفعة الأصلية غير موجودة.", 404);
      }
      if (original.verificationStatus !== "CONFIRMED") {
        throw new PaymentsServiceError(
          "التصحيح المالي الموثق ينطبق فقط على الدفعات المؤكدة الاستلام.",
          409
        );
      }
      if (!payload.reasonAr || payload.reasonAr.trim().length < 4) {
        throw new PaymentsServiceError(
          "يجب إدخال سبب واضح وموثق للتصحيح المالي.",
          400,
          "ADJUSTMENT_REASON_REQUIRED"
        );
      }
      if (!Number.isInteger(payload.amountMinor) || payload.amountMinor <= 0) {
        throw new PaymentsServiceError("مبلغ التصحيح يجب أن يكون موجباً بالهللة.", 400);
      }

      // Compute remaining net confirmed value of this specific payment to prevent over-reversal
      const priorAdjs = await prisma.financePaymentAdjustment.findMany({
        where: {
          originalPaymentId: original.paymentId,
          signedAmountMinor: { lt: 0 },
        },
      });
      const alreadyReversed = priorAdjs.reduce(
        (s, a) => s + Math.abs(a.signedAmountMinor),
        0
      );
      const remainingReversible = Math.max(0, original.amountMinor - alreadyReversed);
      if (payload.amountMinor > remainingReversible) {
        throw new PaymentsServiceError(
          `مبلغ التصحيح (${formatSarMinor(payload.amountMinor)}) يتجاوز الرصيد القابل للتصحيح من هذه الدفعة (${formatSarMinor(remainingReversible)}).`,
          409,
          "EXCEEDS_REVERSIBLE_AMOUNT"
        );
      }

      let targetOrder: FinanceOrderAccount | null = null;
      if (payload.adjustmentType === "REALLOCATION") {
        const targetCode = payload.targetOrderCode?.trim() ?? "";
        if (!targetCode || targetCode === original.orderCode) {
          throw new PaymentsServiceError(
            "عند إعادة التخصيص يجب اختيار طلب هدف مختلف عن الطلب الأصلي.",
            400
          );
        }
        targetOrder = await prisma.financeOrderAccount.findUnique({
          where: { orderCode: targetCode },
        });
        if (!targetOrder) {
          throw new PaymentsServiceError(`الطلب الهدف (${targetCode}) غير موجود.`, 404);
        }
      }

      const adjId = makeCode("ADJ-2026");
      const syncJobIds: string[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.financePaymentAdjustment.create({
          data: {
            adjustmentId: adjId,
            idempotencyKey: payload.idempotencyKey?.trim() || null,
            originalPaymentId: original.paymentId,
            orderCode: original.orderCode,
            adjustmentType: payload.adjustmentType,
            signedAmountMinor: -payload.amountMinor,
            targetOrderCode: targetOrder?.orderCode ?? null,
            reasonAr: payload.reasonAr.trim(),
            notesAr: payload.notesAr?.trim() || null,
            approvedBy: perms.actorName,
            approvedByRole: perms.titleAr,
            source: "LIVE",
          },
        });

        if (payload.adjustmentType === "REALLOCATION" && targetOrder) {
          await tx.financePaymentAdjustment.create({
            data: {
              adjustmentId: `${adjId}-TO`,
              originalPaymentId: original.paymentId,
              orderCode: targetOrder.orderCode,
              adjustmentType: "REALLOCATION",
              signedAmountMinor: payload.amountMinor,
              targetOrderCode: original.orderCode,
              reasonAr: `استلام إعادة تخصيص من الطلب ${original.orderCode}: ${payload.reasonAr.trim()}`,
              notesAr: payload.notesAr?.trim() || null,
              approvedBy: perms.actorName,
              approvedByRole: perms.titleAr,
              source: "LIVE",
            },
          });
        }

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType:
              payload.adjustmentType === "REVERSAL_ERRONEOUS_CONFIRMATION"
                ? "CONFIRMATION_REVERSED"
                : "FINANCIAL_ADJUSTMENT_CREATED",
            paymentId: original.paymentId,
            orderCode: original.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: "CONFIRMED",
            nextState: "CONFIRMED_ADJUSTED",
            reasonAr: `تسجيل تصحيح مالي موثق (${adjId}) بقيمة ${formatSarMinor(-payload.amountMinor)} على الدفعة ${original.paymentId}: ${payload.reasonAr.trim()}`,
            detailsJson: {
              adjustmentId: adjId,
              adjustmentType: payload.adjustmentType,
              amountMinor: payload.amountMinor,
              targetOrderCode: targetOrder?.orderCode ?? null,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        syncJobIds.push(
          await enqueueSyncJob(tx, "FINANCE_ORDER_FINANCIALS", {
            orderCode: original.orderCode,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            eventTitleAr: `تصحيح مالي موثق (${adjId}) على الدفعة ${original.paymentId}`,
            eventDescAr: `الأثر المالي: ${formatSarMinor(-payload.amountMinor)} — السبب: ${payload.reasonAr.trim()} (مع حفظ سجل الدفعة الأصلية).`,
          })
        );
        if (targetOrder) {
          syncJobIds.push(
            await enqueueSyncJob(tx, "FINANCE_ORDER_FINANCIALS", {
              orderCode: targetOrder.orderCode,
              actorName: perms.actorName,
              actorRoleAr: perms.titleAr,
              eventTitleAr: `إعادة تخصيص دفعة (+${formatSarMinor(payload.amountMinor)}) للطلب ${targetOrder.orderCode}`,
              eventDescAr: `من الدفعة المؤكدة ${original.paymentId} (${original.orderCode}).`,
            })
          );
        }
      });

      await drainSyncOutbox({ ids: syncJobIds });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم إنشاء سجل التصحيح المالي الموثق (${adjId}) بنجاح مع الحفاظ الكامل على سجل الدفعة الأصلية ${original.paymentId}.`,
        meta: { adjustmentId: adjId },
      };
    }

    // -------------------------------------------------------------------------
    // 6. LOG WHATSAPP COLLECTION REMINDER (Sections 24-26)
    // -------------------------------------------------------------------------
    case "LOG_REMINDER": {
      if (!perms.canComposeReminder) {
        throw new PaymentsServiceError(
          "لا تملك صلاحية إعداد تذكيرات السداد.",
          403
        );
      }
      const order = await prisma.financeOrderAccount.findUnique({
        where: { orderCode: payload.orderCode },
      });
      if (!order) {
        throw new PaymentsServiceError("الطلب غير موجود.", 404);
      }
      if (!payload.messageAr?.trim()) {
        throw new PaymentsServiceError("نص رسالة التذكير لا يمكن أن يكون فارغاً.", 400);
      }

      const billingParty = await prisma.financeBillingParty.findUnique({
        where: { partyId: order.billingPartyId },
      });

      if (
        payload.actionStatus === "WHATSAPP_OPENED" &&
        (!billingParty || !billingParty.mobile || !billingParty.whatsappVerified)
      ) {
        throw new PaymentsServiceError(
          "لا يوجد رقم واتساب معتمد لهذه الجهة — يمكنك نسخ الرسالة فقط دون فتح رابط واتساب.",
          400,
          "NO_VERIFIED_WHATSAPP"
        );
      }

      const [configRow, existingReminders] = await Promise.all([
        prisma.financeSystemConfig.findUnique({ where: { id: "singleton" } }),
        prisma.financeCollectionReminder.findMany({
          where: { orderCode: order.orderCode },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      const cooldownHours = configRow?.reminderCooldownHours ?? 24;
      const cooldown = checkReminderCooldown({
        orderReminders: existingReminders.map(mapReminderRow),
        cooldownHours,
        nowMs: Date.now(),
      });

      if (
        cooldown.withinCooldown &&
        payload.actionStatus !== "CANCELLED" &&
        !payload.repeatConfirmed
      ) {
        throw new PaymentsServiceError(
          `تم إعداد تذكير لهذا الطلب مؤخراً (قبل أقل من ${cooldownHours} ساعة) — يرجى تأكيد رغبتك في تكرار التذكير أولاً.`,
          409,
          "REMINDER_COOLDOWN_CONFIRM_REQUIRED",
          { lastReminderAt: cooldown.lastReminder?.createdAt ?? null }
        );
      }

      const reminderId = makeCode("REM-2026");
      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.financeCollectionReminder.create({
          data: {
            reminderId,
            orderCode: order.orderCode,
            recipientPartyId: order.billingPartyId,
            recipientName: billingParty?.displayName ?? order.customerName,
            recipientPhone: billingParty?.whatsappVerified ? billingParty.mobile : null,
            channel: "WHATSAPP",
            messageAr: payload.messageAr.trim(),
            createdBy: perms.actorName,
            createdByRole: perms.titleAr,
            whatsappOpenedAt:
              payload.actionStatus === "WHATSAPP_OPENED" ? now : null,
            actionStatus: payload.actionStatus,
            repeatConfirmed: Boolean(payload.repeatConfirmed),
            source: "LIVE",
          },
        });

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType:
              payload.actionStatus === "WHATSAPP_OPENED"
                ? "WHATSAPP_REMINDER_OPENED"
                : "REMINDER_PREPARED",
            paymentId: null,
            orderCode: order.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: null,
            nextState: payload.actionStatus,
            reasonAr:
              payload.actionStatus === "WHATSAPP_OPENED"
                ? `تم فتح رابط واتساب للتذكير التجريبي للطلب ${order.orderCode} (لا يُعد ذلك إثباتاً لوصول الرسالة أو قراءتها).`
                : payload.actionStatus === "TEXT_COPIED"
                  ? `تم نسخ نص تذكير السداد للطلب ${order.orderCode} للجهة ${billingParty?.displayName ?? order.customerName}.`
                  : `توثيق تذكير سداد بحالة (${payload.actionStatus}) للطلب ${order.orderCode}.`,
            source: "LIVE",
          },
        });
      });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          payload.actionStatus === "WHATSAPP_OPENED"
            ? "تم تسجيل «تم فتح واتساب للتذكير» في سجل المتابعة (ملاحظة: فتح الرابط لا يثبت وصول الرسالة)."
            : payload.actionStatus === "TEXT_COPIED"
              ? "تم نسخ نص التذكير وتسجيله في سجل المتابعة."
              : "تم حفظ حالة التذكير في سجل المتابعة.",
        meta: { reminderId },
      };
    }

    // -------------------------------------------------------------------------
    // 7. APPROVED REVISION PRICE ADJUSTMENT (Section 27 / Scenario 16)
    // -------------------------------------------------------------------------
    case "APPLY_REVISION_PRICE_ADJUSTMENT": {
      if (!perms.canSimulateRevisionPrice) {
        throw new PaymentsServiceError(
          "لا تملك صلاحية تطبيق تسويات المراجعات المعتمدة.",
          403
        );
      }
      const order = await prisma.financeOrderAccount.findUnique({
        where: { orderCode: payload.orderCode },
      });
      if (!order) {
        throw new PaymentsServiceError("الطلب غير موجود.", 404);
      }
      if (!Number.isInteger(payload.deltaMinor) || payload.deltaMinor === 0) {
        throw new PaymentsServiceError("قيمة الفارق السعري يجب أن تكون غير صفرية.", 400);
      }
      const nextApprovedTotal = order.approvedTotalHalala + payload.deltaMinor;
      if (nextApprovedTotal <= 0) {
        throw new PaymentsServiceError(
          "لا يمكن أن يصبح إجمالي الطلب المعتمد صفراً أو سالباً.",
          400
        );
      }

      const prevRevs = Array.isArray(order.revisionAdjustmentsJson)
        ? (order.revisionAdjustmentsJson as unknown as OrderRevisionAdjustmentEntry[])
        : [];
      const newRevEntry: OrderRevisionAdjustmentEntry = {
        revisionCode: payload.revisionCode.trim() || `R0${prevRevs.length + 2}`,
        labelAr: payload.labelAr.trim() || "تسوية سعرية لمراجعة مواصفات معتمدة (الشاشة 08)",
        deltaMinor: payload.deltaMinor,
        approvedAt: new Date().toISOString(),
        approvedBy: perms.actorName,
        notesAr: payload.notesAr?.trim() || null,
      };

      // Update final payment schedule milestone so schedule sum stays aligned with approvedTotal
      const prevSchedule = Array.isArray(order.paymentScheduleJson)
        ? (order.paymentScheduleJson as unknown as PaymentDueScheduleItem[])
        : [];
      const updatedSchedule = prevSchedule.map((item, idx) =>
        idx === prevSchedule.length - 1
          ? {
              ...item,
              amountMinor: Math.max(0, item.amountMinor + payload.deltaMinor),
            }
          : item
      );

      const syncJobIds: string[] = [];
      await prisma.$transaction(async (tx) => {
        await tx.financeOrderAccount.update({
          where: { orderCode: order.orderCode },
          data: {
            approvedRevisionCode: newRevEntry.revisionCode,
            approvedRevisionDeltaHalala:
              order.approvedRevisionDeltaHalala + payload.deltaMinor,
            approvedTotalHalala: nextApprovedTotal,
            paymentScheduleJson: updatedSchedule as unknown as Prisma.InputJsonValue,
            revisionAdjustmentsJson: [
              ...prevRevs,
              newRevEntry,
            ] as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "REVISION_PRICE_APPLIED",
            paymentId: null,
            orderCode: order.orderCode,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: formatSarMinor(order.approvedTotalHalala),
            nextState: formatSarMinor(nextApprovedTotal),
            reasonAr: `تطبيق تسوية مراجعة معتمدة (${newRevEntry.revisionCode}) بفارق ${formatSarMinor(payload.deltaMinor)} — الدفعات المؤكدة السابقة محفوظة كما هي دون تغيير.`,
            source: "LIVE",
          },
        });

        syncJobIds.push(
          await enqueueSyncJob(tx, "FINANCE_ORDER_FINANCIALS", {
            orderCode: order.orderCode,
            actorName: perms.actorName,
            actorRoleAr: perms.titleAr,
            eventTitleAr: `تحديث إجمالي الطلب ${order.orderCode} وفق المراجعة ${newRevEntry.revisionCode}`,
            eventDescAr: `الإجمالي المعتمد الجديد: ${formatSarMinor(nextApprovedTotal)} (فارق ${formatSarMinor(payload.deltaMinor)}).`,
          }),
          await enqueueSyncJob(tx, "FINANCE_PORTAL_REVISION_TOTAL", {
            orderCode: order.orderCode,
            nextApprovedTotalMinor: nextApprovedTotal,
            revisionCode: newRevEntry.revisionCode,
          })
        );
      });

      await drainSyncOutbox({ ids: syncJobIds });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تطبيق المراجعة المعتمدة (${newRevEntry.revisionCode}) وتحديث الرصيد المتبقي مع الحفاظ التام على جميع الدفعات السابقة.`,
      };
    }

    // -------------------------------------------------------------------------
    // 8. UPDATE FINANCE POLICY CONFIG (Sections 6, 26, 28)
    // -------------------------------------------------------------------------
    case "UPDATE_FINANCE_CONFIG": {
      if (!perms.canEditPolicy) {
        throw new PaymentsServiceError(
          "تعديل سياسات السداد والتذكير محصور بمسؤول المالية ومدير المصنع.",
          403
        );
      }
      const nextCooldown =
        typeof payload.reminderCooldownHours === "number"
          ? Math.max(1, Math.min(168, Math.round(payload.reminderCooldownHours)))
          : undefined;
      const nextDownPct =
        typeof payload.defaultDownPaymentPct === "number"
          ? Math.max(0, Math.min(100, Math.round(payload.defaultDownPaymentPct)))
          : undefined;

      await prisma.financeSystemConfig.upsert({
        where: { id: "singleton" },
        update: {
          ...(typeof payload.requireFullPaymentBeforeDelivery === "boolean"
            ? {
                requireFullPaymentBeforeDelivery:
                  payload.requireFullPaymentBeforeDelivery,
              }
            : {}),
          ...(nextDownPct !== undefined ? { defaultDownPaymentPct: nextDownPct } : {}),
          ...(nextCooldown !== undefined ? { reminderCooldownHours: nextCooldown } : {}),
          ...(typeof payload.autoConfirmFactoryCash === "boolean"
            ? { autoConfirmFactoryCash: payload.autoConfirmFactoryCash }
            : {}),
          ...(typeof payload.demoModeNoExternalSend === "boolean"
            ? { demoModeNoExternalSend: payload.demoModeNoExternalSend }
            : {}),
        },
        create: {
          id: "singleton",
          ...DEFAULT_FINANCE_CONFIG,
        },
      });

      await prisma.financeAuditEvent.create({
        data: {
          eventId: makeCode("FAUD"),
          eventType: "POLICY_UPDATED",
          paymentId: null,
          orderCode: null,
          actorId: perms.actorId,
          actorName: perms.actorName,
          actorRole: perms.titleAr,
          previousState: null,
          nextState: "UPDATED",
          reasonAr: "تحديث سياسات السداد وفترة التنبيه للتذكيرات وإعدادات العرض التجريبي.",
          source: "LIVE",
        },
      });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr: "تم حفظ إعدادات سياسات السداد والتحصيل بنجاح.",
      };
    }

    // -------------------------------------------------------------------------
    // 9. STRICT JSON IMPORT (Section 35 / Scenario 18)
    // -------------------------------------------------------------------------
    case "IMPORT_JSON": {
      if (!perms.canImportExport) {
        throw new PaymentsServiceError(
          "صلاحية استيراد بيانات المدفوعات محصورة بمسؤول المالية ومدير المصنع.",
          403
        );
      }
      const validation = validatePaymentsImportJson(payload.rawJson);
      if (!validation.ok || !validation.parsed) {
        throw new PaymentsServiceError(
          validation.errors[0] ?? "فشل التحقق من ملف الاستيراد — لم يتم استبدال البيانات.",
          400,
          "INVALID_IMPORT_JSON",
          { errors: validation.errors, warnings: validation.warnings }
        );
      }

      if (!payload.confirmReplace) {
        const workspace = await getPaymentsWorkspace(payload.role);
        return {
          workspace,
          messageAr: "تم التحقق من سلامة ملف JSON بنجاح — جاهز للتطبيق بعد التأكيد.",
          meta: {
            previewOnly: true,
            summary: validation.summary,
            warnings: validation.warnings,
          },
        };
      }

      const data = validation.parsed;
      await prisma.$transaction(async (tx) => {
        // Clear existing seeded/imported rows cleanly so NO duplicate payments or allocations ever occur!
        await tx.financePaymentAllocation.deleteMany({});
        await tx.financePaymentAdjustment.deleteMany({});
        await tx.financeCollectionReminder.deleteMany({});
        await tx.financePaymentRecord.deleteMany({});
        await tx.financeOrderAccount.deleteMany({
          where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
        });
        await tx.financeBillingParty.deleteMany({
          where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
        });

        for (const bp of data.billingParties) {
          await tx.financeBillingParty.upsert({
            where: { partyId: bp.partyId },
            update: {
              partyType: bp.partyType,
              displayName: bp.displayName,
              mobile: bp.mobile,
              whatsappVerified: bp.whatsappVerified,
              contactStatus: bp.contactStatus,
              city: bp.city,
              email: bp.email,
              paymentResponsibilityAr: bp.paymentResponsibilityAr,
              notesAr: bp.notesAr,
              source: "IMPORTED_JSON",
            },
            create: {
              partyId: bp.partyId,
              partyType: bp.partyType,
              displayName: bp.displayName,
              mobile: bp.mobile,
              whatsappVerified: bp.whatsappVerified,
              contactStatus: bp.contactStatus,
              city: bp.city,
              email: bp.email,
              paymentResponsibilityAr: bp.paymentResponsibilityAr,
              notesAr: bp.notesAr,
              source: "IMPORTED_JSON",
            },
          });
        }

        for (const ord of data.orders) {
          await tx.financeOrderAccount.upsert({
            where: { orderCode: ord.orderCode },
            update: {
              customerPartyId: ord.customerPartyId,
              customerName: ord.customerName,
              distributorPartyId: ord.distributorPartyId,
              distributorName: ord.distributorName,
              billingPartyId: ord.billingPartyId,
              billingPartyType: ord.billingPartyType,
              salesRepId: ord.salesRepId,
              salesRepName: ord.salesRepName,
              orderStatus: ord.orderStatus,
              approvedRevisionCode: ord.approvedRevisionCode,
              baseTotalHalala: ord.baseTotalHalala,
              approvedRevisionDeltaHalala: ord.approvedRevisionDeltaHalala,
              approvedTotalHalala: ord.approvedTotalHalala,
              vatRateBps: ord.vatRateBps,
              paymentTermsAr: ord.paymentTermsAr,
              downPaymentRequiredHalala: ord.downPaymentRequiredHalala,
              requireConfirmedDownPayment: ord.requireConfirmedDownPayment,
              totalDoors: ord.totalDoors,
              readyDoors: ord.readyDoors,
              allDoorsReady: ord.allDoorsReady,
              allQcPassed: ord.allQcPassed,
              hasOperationalHold: ord.hasOperationalHold,
              operationalHoldReasonAr: ord.operationalHoldReasonAr,
              readyCompletedAt: ord.readyCompletedAt
                ? new Date(ord.readyCompletedAt)
                : null,
              paymentScheduleJson:
                ord.paymentSchedule as unknown as Prisma.InputJsonValue,
              revisionAdjustmentsJson:
                ord.revisionAdjustments as unknown as Prisma.InputJsonValue,
              source: "IMPORTED_JSON",
            },
            create: {
              orderCode: ord.orderCode,
              customerPartyId: ord.customerPartyId,
              customerName: ord.customerName,
              distributorPartyId: ord.distributorPartyId,
              distributorName: ord.distributorName,
              billingPartyId: ord.billingPartyId,
              billingPartyType: ord.billingPartyType,
              salesRepId: ord.salesRepId,
              salesRepName: ord.salesRepName,
              orderStatus: ord.orderStatus,
              approvedRevisionCode: ord.approvedRevisionCode,
              baseTotalHalala: ord.baseTotalHalala,
              approvedRevisionDeltaHalala: ord.approvedRevisionDeltaHalala,
              approvedTotalHalala: ord.approvedTotalHalala,
              vatRateBps: ord.vatRateBps,
              paymentTermsAr: ord.paymentTermsAr,
              downPaymentRequiredHalala: ord.downPaymentRequiredHalala,
              requireConfirmedDownPayment: ord.requireConfirmedDownPayment,
              totalDoors: ord.totalDoors,
              readyDoors: ord.readyDoors,
              allDoorsReady: ord.allDoorsReady,
              allQcPassed: ord.allQcPassed,
              hasOperationalHold: ord.hasOperationalHold,
              operationalHoldReasonAr: ord.operationalHoldReasonAr,
              readyCompletedAt: ord.readyCompletedAt
                ? new Date(ord.readyCompletedAt)
                : null,
              paymentScheduleJson:
                ord.paymentSchedule as unknown as Prisma.InputJsonValue,
              revisionAdjustmentsJson:
                ord.revisionAdjustments as unknown as Prisma.InputJsonValue,
              source: "IMPORTED_JSON",
              createdAt: new Date(ord.createdAt),
            },
          });
        }

        for (const p of data.payments) {
          await tx.financePaymentRecord.create({
            data: {
              paymentId: p.paymentId,
              orderCode: p.orderCode,
              payerPartyId: p.payerPartyId,
              payerName: p.payerName,
              recordedBy: p.recordedBy,
              recordedByRole: p.recordedByRole,
              salesRepId: p.salesRepId,
              salesRepName: p.salesRepName,
              amountMinor: p.amountMinor,
              currency: p.currency,
              method: p.method,
              reference: p.reference,
              recordedAt: new Date(p.recordedAt),
              paidAt: new Date(p.paidAt),
              verificationStatus: p.verificationStatus,
              confirmedBy: p.confirmedBy,
              confirmedByRole: p.confirmedByRole,
              confirmedAt: p.confirmedAt ? new Date(p.confirmedAt) : null,
              confirmationReference: p.confirmationReference,
              verificationAcknowledged: p.verificationAcknowledged,
              rejectedBy: p.rejectedBy,
              rejectedByRole: p.rejectedByRole,
              rejectedAt: p.rejectedAt ? new Date(p.rejectedAt) : null,
              rejectionReasonCode: p.rejectionReasonCode,
              rejectionReasonAr: p.rejectionReasonAr,
              rejectionNotesAr: p.rejectionNotesAr,
              cancelledBy: p.cancelledBy,
              cancelledAt: p.cancelledAt ? new Date(p.cancelledAt) : null,
              cancellationReasonAr: p.cancellationReasonAr,
              receiptMetadataJson: p.receiptMetadata
                ? (p.receiptMetadata as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              notesAr: p.notesAr,
              source: "IMPORTED_JSON",
            },
          });
        }

        for (const a of data.allocations) {
          await tx.financePaymentAllocation.create({
            data: {
              allocationId: a.allocationId,
              paymentId: a.paymentId,
              orderCode: a.orderCode,
              amountMinor: a.amountMinor,
              createdBy: a.createdBy,
              createdAt: new Date(a.createdAt),
              source: "IMPORTED_JSON",
            },
          });
        }

        for (const adj of data.adjustments) {
          await tx.financePaymentAdjustment.create({
            data: {
              adjustmentId: adj.adjustmentId,
              originalPaymentId: adj.originalPaymentId,
              orderCode: adj.orderCode,
              adjustmentType: adj.adjustmentType,
              signedAmountMinor: adj.signedAmountMinor,
              targetOrderCode: adj.targetOrderCode,
              reasonAr: adj.reasonAr,
              notesAr: adj.notesAr,
              approvedBy: adj.approvedBy,
              approvedByRole: adj.approvedByRole,
              createdAt: new Date(adj.createdAt),
              source: "IMPORTED_JSON",
            },
          });
        }

        for (const rem of data.reminders) {
          await tx.financeCollectionReminder.create({
            data: {
              reminderId: rem.reminderId,
              orderCode: rem.orderCode,
              recipientPartyId: rem.recipientPartyId,
              recipientName: rem.recipientName,
              recipientPhone: rem.recipientPhone,
              channel: rem.channel,
              messageAr: rem.messageAr,
              createdBy: rem.createdBy,
              createdByRole: rem.createdByRole,
              whatsappOpenedAt: rem.whatsappOpenedAt
                ? new Date(rem.whatsappOpenedAt)
                : null,
              actionStatus: rem.actionStatus,
              repeatConfirmed: rem.repeatConfirmed,
              createdAt: new Date(rem.createdAt),
              source: "IMPORTED_JSON",
            },
          });
        }

        await tx.financeAuditEvent.create({
          data: {
            eventId: makeCode("FAUD"),
            eventType: "JSON_IMPORTED",
            paymentId: null,
            orderCode: null,
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            previousState: null,
            nextState: "IMPORTED",
            reasonAr: `استيراد حزمة بيانات مالية (${data.orders.length} طلبات، ${data.payments.length} دفعات، ${data.allocations.length} تخصيصات) دون تكرار أو تأكيد تلقائي للمعلقات.`,
            source: "IMPORTED_JSON",
          },
        });
      });

      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم استيراد ${data.orders.length} طلبات و${data.payments.length} دفعات بنجاح مع الحفاظ على حالات الانتظار ومنع التكرار.`,
        meta: { summary: validation.summary, warnings: validation.warnings },
      };
    }

    // -------------------------------------------------------------------------
    // 10. RESET DEMO DATA (Preserves ORDER_LIVE records per Rule 3.5)
    // -------------------------------------------------------------------------
    case "RESET_DEMO_DATA": {
      if (!perms.canResetDemo) {
        throw new PaymentsServiceError(
          "إعادة تعيين البيانات التجريبية محصورة بمسؤول المالية ومدير المصنع.",
          403
        );
      }
      await seedPaymentsData(prisma, true);
      await restoreCanonicalPortalFinanceTotalsOnReset();
      const workspace = await getPaymentsWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          "تمت استعادة البيانات المالية التجريبية الموحدة بنجاح (مع الحفاظ على الطلبات الحية من الشاشة 04).",
      };
    }
  }
}
