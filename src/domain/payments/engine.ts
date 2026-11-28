import {
  DELIVERY_HOLD_UNPAID_LABEL_AR,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
} from "./config";
import {
  PAYMENTS_SCHEMA_VERSION,
  type BillingPartyDto,
  type ComputedBillingPartyStatement,
  type ComputedOrderFinancials,
  type ComputedPaymentLedgerRow,
  type ComputedPaymentsKpis,
  type ComputedScheduleMilestone,
  type DeliveryEligibilityStatus,
  type FinanceAuditEventDto,
  type FinanceCollectionReminderDto,
  type FinanceOrderAccountDto,
  type FinancePaymentAdjustmentDto,
  type FinancePaymentAllocationDto,
  type FinancePaymentRecordDto,
  type FinanceSystemConfigDto,
  type PaymentMethodKey,
  type PaymentsFiltersState,
  type PaymentsImportValidationResult,
  type PaymentVerificationStatus,
  type SalesRepPendingSummary,
} from "./types";

// ============================================================================
// INTEGER HALALA PRECISION & RIYADH TIMEZONE UTILITIES
// ============================================================================

/** Format integer halalas (minor units) to exact 2-decimal SAR string */
export function formatSarMinor(minor: number): string {
  const safe = Number.isFinite(minor) ? Math.round(minor) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const sar = Math.floor(abs / 100);
  const halala = abs % 100;
  const sarFormatted = sar.toLocaleString("en-US");
  const halalaStr = String(halala).padStart(2, "0");
  return `${sign}${sarFormatted}.${halalaStr} ر.س`;
}

export function formatSarMinorNumeric(minor: number): string {
  const safe = Number.isFinite(minor) ? Math.round(minor) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const sar = Math.floor(abs / 100);
  const halala = abs % 100;
  return `${sign}${sar.toLocaleString("en-US")}.${String(halala).padStart(2, "0")}`;
}

/** Parse user-entered SAR decimal string/number strictly into integer halalas without float drift */
export function parseSarToMinor(input: string | number): {
  ok: boolean;
  minor: number;
  errorAr?: string;
} {
  const raw = typeof input === "number" ? String(input) : input.trim();
  if (!raw) {
    return { ok: false, minor: 0, errorAr: "يرجى إدخال مبلغ الدفعة." };
  }
  const normalized = raw.replace(/,/g, "").replace(/\s+/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return {
      ok: false,
      minor: 0,
      errorAr: "صيغة المبلغ غير صحيحة — يُسمح برقم عشري بحد أقصى منزلتين (هللتين).",
    };
  }
  if (normalized.startsWith("-")) {
    return { ok: false, minor: 0, errorAr: "لا يُسمح بمبلغ سالب." };
  }
  const [wholeStr, fracStr = ""] = normalized.split(".");
  const whole = Number.parseInt(wholeStr ?? "0", 10);
  const frac = Number.parseInt(fracStr.padEnd(2, "0"), 10);
  const minor = whole * 100 + frac;
  if (!Number.isSafeInteger(minor) || minor <= 0) {
    return { ok: false, minor: 0, errorAr: "يجب أن يكون المبلغ أكبر من صفر." };
  }
  if (minor > 1_000_000_000) {
    return {
      ok: false,
      minor: 0,
      errorAr: "المبلغ المدخل يتجاوز الحد المنطقي المسموح (10,000,000 ر.س).",
    };
  }
  return { ok: true, minor };
}

/** Extract YYYY-MM and YYYY-MM-DD strictly in Asia/Riyadh timezone (UTC+3) */
export function getRiyadhDateParts(dateInput: Date | number | string): {
  year: number;
  month: number;
  day: number;
  monthKey: string;
  dateKey: string;
  monthLabelAr: string;
} {
  const d =
    dateInput instanceof Date
      ? dateInput
      : new Date(typeof dateInput === "number" ? dateInput : Date.parse(dateInput));
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;

  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(safeDate);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");

  const monthStr = String(month).padStart(2, "0");
  const dayStr = String(day).padStart(2, "0");
  const monthLabelAr = new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "long",
  }).format(safeDate);

  return {
    year,
    month,
    day,
    monthKey: `${year}-${monthStr}`,
    dateKey: `${year}-${monthStr}-${dayStr}`,
    monthLabelAr,
  };
}

/** Start of current Riyadh day in UTC milliseconds */
export function getRiyadhStartOfDayMs(nowMs: number): number {
  const { year, month, day } = getRiyadhDateParts(nowMs);
  // Asia/Riyadh is fixed UTC+03:00 with no DST
  return Date.UTC(year, month - 1, day, 0, 0, 0) - 3 * 3_600_000;
}

export function formatRiyadhDateTimeAr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatRiyadhDateAr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function formatWaitingDurationAr(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours < 0) return "—";
  if (hours < 24) {
    const h = Math.max(1, Math.round(hours));
    return `${h} ساعة`;
  }
  const days = Math.floor(hours / 24);
  const remHours = Math.round(hours % 24);
  if (remHours === 0) return `${days} يوم`;
  return `${days} يوم و ${remHours} س`;
}

// ============================================================================
// SINGLE-SOURCE FINANCIAL ENGINE
// ============================================================================

export interface ComputePaymentsModelInput {
  orders: FinanceOrderAccountDto[];
  billingParties: BillingPartyDto[];
  payments: FinancePaymentRecordDto[];
  allocations: FinancePaymentAllocationDto[];
  adjustments: FinancePaymentAdjustmentDto[];
  reminders: FinanceCollectionReminderDto[];
  config: FinanceSystemConfigDto;
  nowMs: number;
}

export interface ComputedPaymentsModel {
  kpis: ComputedPaymentsKpis;
  orderFinancials: ComputedOrderFinancials[];
  orderByCode: Map<string, ComputedOrderFinancials>;
  ledgerRows: ComputedPaymentLedgerRow[];
  ledgerByPaymentId: Map<string, ComputedPaymentLedgerRow>;
  pendingRows: ComputedPaymentLedgerRow[];
  readyUnpaidOrders: ComputedOrderFinancials[];
  statements: ComputedBillingPartyStatement[];
  statementByPartyId: Map<string, ComputedBillingPartyStatement>;
  repPendingSummaries: SalesRepPendingSummary[];
}

export function computePaymentsModel(
  input: ComputePaymentsModelInput
): ComputedPaymentsModel {
  const {
    orders,
    billingParties,
    payments,
    allocations,
    adjustments,
    reminders,
    config,
    nowMs,
  } = input;

  const partyById = new Map<string, BillingPartyDto>(
    billingParties.map((p) => [p.partyId, p])
  );
  const orderAccountByCode = new Map<string, FinanceOrderAccountDto>(
    orders.map((o) => [o.orderCode, o])
  );

  // Group allocations by paymentId & orderCode
  const allocationsByPayment = new Map<string, FinancePaymentAllocationDto[]>();
  const allocationsByOrder = new Map<string, FinancePaymentAllocationDto[]>();
  for (const alloc of allocations) {
    const pList = allocationsByPayment.get(alloc.paymentId) ?? [];
    pList.push(alloc);
    allocationsByPayment.set(alloc.paymentId, pList);

    const oList = allocationsByOrder.get(alloc.orderCode) ?? [];
    oList.push(alloc);
    allocationsByOrder.set(alloc.orderCode, oList);
  }

  // Group adjustments by originalPaymentId and by effective orderCode
  const adjustmentsByPayment = new Map<string, FinancePaymentAdjustmentDto[]>();
  const adjustmentsByOrder = new Map<string, FinancePaymentAdjustmentDto[]>();
  for (const adj of adjustments) {
    const pList = adjustmentsByPayment.get(adj.originalPaymentId) ?? [];
    pList.push(adj);
    adjustmentsByPayment.set(adj.originalPaymentId, pList);

    const oList = adjustmentsByOrder.get(adj.orderCode) ?? [];
    oList.push(adj);
    adjustmentsByOrder.set(adj.orderCode, oList);
  }

  // Group reminders by orderCode (newest first)
  const remindersByOrder = new Map<string, FinanceCollectionReminderDto[]>();
  const sortedReminders = [...reminders].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  for (const r of sortedReminders) {
    const list = remindersByOrder.get(r.orderCode) ?? [];
    list.push(r);
    remindersByOrder.set(r.orderCode, list);
  }

  const paymentById = new Map<string, FinancePaymentRecordDto>(
    payments.map((p) => [p.paymentId, p])
  );

  // 1. Build Ledger Rows (one row per payment record, never duplicated)
  const sortedPayments = [...payments].sort(
    (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
  );
  const ledgerRows: ComputedPaymentLedgerRow[] = sortedPayments.map((payment) => {
    const order = orderAccountByCode.get(payment.orderCode) ?? null;
    const billingParty = order ? partyById.get(order.billingPartyId) ?? null : null;
    const pAllocs = allocationsByPayment.get(payment.paymentId) ?? [];
    const pAdjs = adjustmentsByPayment.get(payment.paymentId) ?? [];

    const allocatedTotalMinor =
      pAllocs.length > 0
        ? pAllocs.reduce((sum, a) => sum + a.amountMinor, 0)
        : payment.verificationStatus === "CONFIRMED"
          ? payment.amountMinor
          : 0;

    const unallocatedMinor =
      payment.verificationStatus === "CONFIRMED"
        ? Math.max(0, payment.amountMinor - allocatedTotalMinor)
        : 0;

    // Adjustments reducing this payment (reversals / refunds on source order)
    const selfAdjustmentsDelta = pAdjs
      .filter((a) => a.signedAmountMinor < 0)
      .reduce((sum, a) => sum + a.signedAmountMinor, 0);

    const netEffectiveConfirmedMinor =
      payment.verificationStatus === "CONFIRMED"
        ? Math.max(0, payment.amountMinor + selfAdjustmentsDelta)
        : 0;

    const hasAdjustments = pAdjs.length > 0;
    const effectiveDisplayStatus: ComputedPaymentLedgerRow["effectiveDisplayStatus"] =
      payment.verificationStatus === "CONFIRMED" && hasAdjustments
        ? "CONFIRMED_ADJUSTED"
        : payment.verificationStatus;

    return {
      payment,
      order,
      billingPartyName: billingParty?.displayName ?? payment.payerName,
      billingPartyType:
        billingParty?.partyType ?? order?.billingPartyType ?? "CUSTOMER",
      customerName: order?.customerName ?? payment.payerName,
      allocatedTotalMinor,
      unallocatedMinor,
      allocations: pAllocs,
      adjustments: pAdjs,
      hasAdjustments,
      netEffectiveConfirmedMinor,
      effectiveDisplayStatus,
    };
  });

  const ledgerByPaymentId = new Map(
    ledgerRows.map((row) => [row.payment.paymentId, row])
  );
  const pendingRows = ledgerRows.filter(
    (row) => row.payment.verificationStatus === "PENDING_CONFIRMATION"
  );

  // 2. Compute per-order financial truth (Single Source of Truth)
  const riyadhStartOfTodayMs = getRiyadhStartOfDayMs(nowMs);
  const orderFinancials: ComputedOrderFinancials[] = orders.map((order) => {
    const billingParty = partyById.get(order.billingPartyId) ?? null;
    const customerParty = partyById.get(order.customerPartyId) ?? null;
    const distributorParty = order.distributorPartyId
      ? partyById.get(order.distributorPartyId) ?? null
      : null;

    const directPayments = sortedPayments.filter(
      (p) => p.orderCode === order.orderCode
    );
    const orderAllocs = allocationsByOrder.get(order.orderCode) ?? [];
    const orderAdjs = adjustmentsByOrder.get(order.orderCode) ?? [];
    const orderReminders = remindersByOrder.get(order.orderCode) ?? [];

    // Calculate gross confirmed paid allocated to THIS order without double counting
    const accountedPaymentIds = new Set<string>();
    let grossConfirmedPaidMinor = 0;

    for (const alloc of orderAllocs) {
      const p = paymentById.get(alloc.paymentId);
      if (p && p.verificationStatus === "CONFIRMED") {
        grossConfirmedPaidMinor += alloc.amountMinor;
        accountedPaymentIds.add(p.paymentId);
      }
    }
    // Fallback for any CONFIRMED direct payment that didn't have an explicit allocation row
    for (const p of directPayments) {
      if (
        p.verificationStatus === "CONFIRMED" &&
        !accountedPaymentIds.has(p.paymentId)
      ) {
        const hasAnyAlloc = (allocationsByPayment.get(p.paymentId)?.length ?? 0) > 0;
        if (!hasAnyAlloc) {
          grossConfirmedPaidMinor += p.amountMinor;
          accountedPaymentIds.add(p.paymentId);
        }
      }
    }

    // Apply documented financial adjustments targeting this order
    const adjustmentsNetMinor = orderAdjs.reduce(
      (sum, a) => sum + a.signedAmountMinor,
      0
    );
    const netConfirmedPaidMinor = Math.max(
      0,
      grossConfirmedPaidMinor + adjustmentsNetMinor
    );

    // Pending & Rejected sums (NEVER deducted from balance!)
    const pendingList = directPayments.filter(
      (p) => p.verificationStatus === "PENDING_CONFIRMATION"
    );
    const pendingPaymentsMinor = pendingList.reduce(
      (sum, p) => sum + p.amountMinor,
      0
    );
    const rejectedList = directPayments.filter(
      (p) => p.verificationStatus === "REJECTED"
    );
    const rejectedPaymentsMinor = rejectedList.reduce(
      (sum, p) => sum + p.amountMinor,
      0
    );

    const approvedTotalMinor = Math.max(0, order.approvedTotalHalala);
    const rawBalance = approvedTotalMinor - netConfirmedPaidMinor;
    const unpaidBalanceMinor = rawBalance > 0 ? rawBalance : 0;
    const creditOverpaymentMinor = rawBalance < 0 ? Math.abs(rawBalance) : 0;

    // Schedule Due vs Overdue vs Future Not Yet Due (Section 6)
    const hasDueSchedule = order.paymentSchedule.length > 0;
    let remainingConfirmedToApply = netConfirmedPaidMinor;
    let totalMaturedMinor = 0;
    let totalOverdueMaturedMinor = 0;

    const scheduleBreakdown: ComputedScheduleMilestone[] = order.paymentSchedule.map(
      (item) => {
        const dueMs = item.dueAt ? Date.parse(item.dueAt) : Number.NaN;
        const hasValidDueDate = Number.isFinite(dueMs);

        const isMatured =
          item.conditionType === "ON_READY"
            ? order.allDoorsReady || (hasValidDueDate && dueMs <= nowMs)
            : hasValidDueDate
              ? dueMs <= nowMs
              : false;

        const isOverdue =
          isMatured && hasValidDueDate && dueMs < riyadhStartOfTodayMs;

        const paidAllocatedMinor = Math.min(
          item.amountMinor,
          Math.max(0, remainingConfirmedToApply)
        );
        remainingConfirmedToApply = Math.max(
          0,
          remainingConfirmedToApply - paidAllocatedMinor
        );
        const remainingMinor = Math.max(0, item.amountMinor - paidAllocatedMinor);

        if (isMatured) {
          totalMaturedMinor += item.amountMinor;
        }
        if (isOverdue) {
          totalOverdueMaturedMinor += item.amountMinor;
        }

        let derivedStatus: ComputedScheduleMilestone["derivedStatus"];
        if (remainingMinor === 0) {
          derivedStatus = "PAID";
        } else if (isOverdue) {
          derivedStatus = "OVERDUE";
        } else if (isMatured) {
          derivedStatus = paidAllocatedMinor > 0 ? "PARTIAL_DUE" : "DUE_NOW";
        } else {
          derivedStatus = "UPCOMING";
        }

        return {
          ...item,
          isMatured,
          isOverdue,
          paidAllocatedMinor,
          remainingMinor,
          derivedStatus,
        };
      }
    );

    const cappedMatured = Math.min(approvedTotalMinor, totalMaturedMinor);
    const cappedOverdueMatured = Math.min(
      approvedTotalMinor,
      totalOverdueMaturedMinor
    );
    const currentlyDueMinor = hasDueSchedule
      ? Math.min(
          unpaidBalanceMinor,
          Math.max(0, cappedMatured - netConfirmedPaidMinor)
        )
      : 0;
    const overdueMinor = hasDueSchedule
      ? Math.min(
          currentlyDueMinor,
          Math.max(0, cappedOverdueMatured - netConfirmedPaidMinor)
        )
      : 0;
    const futureNotYetDueMinor = Math.max(
      0,
      unpaidBalanceMinor - currentlyDueMinor
    );

    // Down payment requirement status (Section 28)
    const downPaymentConfirmedMinor = Math.min(
      order.downPaymentRequiredHalala,
      netConfirmedPaidMinor
    );
    const downPaymentShortfallMinor = Math.max(
      0,
      order.downPaymentRequiredHalala - netConfirmedPaidMinor
    );
    const downPaymentPendingMinor = Math.min(
      downPaymentShortfallMinor,
      pendingPaymentsMinor
    );
    const downPaymentSatisfied =
      !order.requireConfirmedDownPayment || downPaymentShortfallMinor === 0;

    // Delivery Eligibility strictly derived from Doors + QC + Confirmed Zero Balance (Sections 22 & 23)
    const deliveryBlockingReasonsAr: string[] = [];
    if (!order.allDoorsReady || order.readyDoors < order.totalDoors) {
      deliveryBlockingReasonsAr.push(
        `الأبواب غير مكتملة الجاهزية (${order.readyDoors} من ${order.totalDoors} باباً جاهزاً فقط).`
      );
    }
    if (!order.allQcPassed) {
      deliveryBlockingReasonsAr.push(
        "لم تكتمل جميع متطلبات فحص الجودة النهائي لجميع وحدات الطلب."
      );
    }
    if (config.requireFullPaymentBeforeDelivery && unpaidBalanceMinor > 0) {
      deliveryBlockingReasonsAr.push(
        `يوجد رصيد مؤكد غير مسدد بقيمة ${formatSarMinor(unpaidBalanceMinor)} (الدفعات المعلقة لا ترفع الحجز).`
      );
    }
    if (order.hasOperationalHold) {
      deliveryBlockingReasonsAr.push(
        order.operationalHoldReasonAr ??
          "يوجد قيد تشغيلي أو إداري فعّال يمنع إصدار إذن التسليم."
      );
    }

    let deliveryEligibility: DeliveryEligibilityStatus;
    let deliveryEligibilityLabelAr: string;
    if (order.hasOperationalHold) {
      deliveryEligibility = "HOLD_OPERATIONAL";
      deliveryEligibilityLabelAr = "محجوز — قيد تشغيلي/إداري";
    } else if (!order.allDoorsReady || !order.allQcPassed) {
      deliveryEligibility = "NOT_READY_YET";
      deliveryEligibilityLabelAr = "قيد التصنيع — لم تكتمل الجاهزية";
    } else if (
      config.requireFullPaymentBeforeDelivery &&
      unpaidBalanceMinor > 0
    ) {
      deliveryEligibility = "HOLD_UNPAID";
      deliveryEligibilityLabelAr = DELIVERY_HOLD_UNPAID_LABEL_AR;
    } else {
      deliveryEligibility = "ELIGIBLE";
      deliveryEligibilityLabelAr = "مستوفٍ للشروط — جاهز لمسار إذن التسليم";
    }

    const isReadyUnpaidHold =
      order.allDoorsReady &&
      order.allQcPassed &&
      order.totalDoors > 0 &&
      order.readyDoors >= order.totalDoors &&
      unpaidBalanceMinor > 0;

    const waitingHoursSinceReady =
      order.allDoorsReady && order.readyCompletedAt
        ? Math.max(
            0,
            (nowMs - Date.parse(order.readyCompletedAt)) / 3_600_000
          )
        : null;

    const lastReminder =
      orderReminders.find((r) => r.actionStatus !== "CANCELLED") ?? null;

    return {
      order,
      billingParty,
      customerParty,
      distributorParty,
      approvedTotalMinor,
      grossConfirmedPaidMinor,
      adjustmentsNetMinor,
      netConfirmedPaidMinor,
      pendingPaymentsMinor,
      pendingPaymentsCount: pendingList.length,
      rejectedPaymentsMinor,
      rejectedPaymentsCount: rejectedList.length,
      unpaidBalanceMinor,
      creditOverpaymentMinor,
      currentlyDueMinor,
      overdueMinor,
      futureNotYetDueMinor,
      hasDueSchedule,
      scheduleBreakdown,
      downPaymentConfirmedMinor,
      downPaymentPendingMinor,
      downPaymentShortfallMinor,
      downPaymentSatisfied,
      deliveryEligibility,
      deliveryEligibilityLabelAr,
      deliveryBlockingReasonsAr,
      isReadyUnpaidHold,
      waitingHoursSinceReady,
      lastReminder,
      remindersCount: orderReminders.filter(
        (r) => r.actionStatus !== "CANCELLED"
      ).length,
      payments: directPayments,
      adjustments: orderAdjs,
    };
  });

  const orderByCode = new Map(
    orderFinancials.map((of) => [of.order.orderCode, of])
  );

  // 3. Ready & Unpaid Orders (STRICTLY all doors ready + QC passed + unpaid > 0)
  const readyUnpaidOrders = orderFinancials
    .filter((o) => o.isReadyUnpaidHold)
    .sort((a, b) => (b.waitingHoursSinceReady ?? 0) - (a.waitingHoursSinceReady ?? 0));

  // 4. Monthly Collections KPI — STRICTLY by confirmedAt in Asia/Riyadh! (Section 5)
  const currentMonthRiyadh = getRiyadhDateParts(nowMs);
  let collectedThisMonthMinor = 0;
  let collectedThisMonthCount = 0;

  for (const p of payments) {
    if (p.verificationStatus !== "CONFIRMED" || !p.confirmedAt) continue;
    const confirmedParts = getRiyadhDateParts(p.confirmedAt);
    if (confirmedParts.monthKey === currentMonthRiyadh.monthKey) {
      collectedThisMonthMinor += p.amountMinor;
      collectedThisMonthCount += 1;
    }
  }
  // Account for documented reversals/refunds recorded during the current Riyadh month
  for (const adj of adjustments) {
    if (adj.adjustmentType === "REALLOCATION") continue; // net 0 across factory total
    const adjParts = getRiyadhDateParts(adj.createdAt);
    if (adjParts.monthKey === currentMonthRiyadh.monthKey) {
      collectedThisMonthMinor += adj.signedAmountMinor;
    }
  }
  collectedThisMonthMinor = Math.max(0, collectedThisMonthMinor);

  // Aggregate KPIs strictly from derived order financials & pending queue
  const currentlyDueNowMinor = orderFinancials.reduce(
    (s, o) => s + o.currentlyDueMinor,
    0
  );
  const currentlyDueOrdersCount = orderFinancials.filter(
    (o) => o.currentlyDueMinor > 0
  ).length;
  const overdueNowMinor = orderFinancials.reduce(
    (s, o) => s + o.overdueMinor,
    0
  );
  const totalUnpaidBalanceMinor = orderFinancials.reduce(
    (s, o) => s + o.unpaidBalanceMinor,
    0
  );
  const futureNotYetDueMinor = orderFinancials.reduce(
    (s, o) => s + o.futureNotYetDueMinor,
    0
  );

  const pendingConfirmationMinor = pendingRows.reduce(
    (s, r) => s + r.payment.amountMinor,
    0
  );
  const pendingRepCashRows = pendingRows.filter(
    (r) => r.payment.method === "CASH_WITH_REP"
  );
  const pendingRepCashMinor = pendingRepCashRows.reduce(
    (s, r) => s + r.payment.amountMinor,
    0
  );
  const readyUnpaidBalanceMinor = readyUnpaidOrders.reduce(
    (s, o) => s + o.unpaidBalanceMinor,
    0
  );

  const kpis: ComputedPaymentsKpis = {
    collectedThisMonthMinor,
    collectedThisMonthCount,
    currentMonthLabelAr: currentMonthRiyadh.monthLabelAr,
    currentMonthKeyRiyadh: currentMonthRiyadh.monthKey,
    currentlyDueNowMinor,
    currentlyDueOrdersCount,
    overdueNowMinor,
    totalUnpaidBalanceMinor,
    futureNotYetDueMinor,
    pendingConfirmationMinor,
    pendingConfirmationCount: pendingRows.length,
    pendingRepCashMinor,
    pendingRepCashCount: pendingRepCashRows.length,
    readyUnpaidOrdersCount: readyUnpaidOrders.length,
    readyUnpaidBalanceMinor,
  };

  // 5. Billing Party Statements (Strict Single Billing Party — Zero Debt Duplication!)
  const statements: ComputedBillingPartyStatement[] = billingParties.map((party) => {
    const responsibleOrders = orderFinancials.filter(
      (o) => o.order.billingPartyId === party.partyId
    );
    const commercialReferenceOnlyOrders = orderFinancials.filter(
      (o) =>
        o.order.billingPartyId !== party.partyId &&
        (o.order.customerPartyId === party.partyId ||
          o.order.distributorPartyId === party.partyId)
    );
    const responsibleOrderCodes = new Set(
      responsibleOrders.map((o) => o.order.orderCode)
    );
    const partyPayments = ledgerRows.filter(
      (row) =>
        responsibleOrderCodes.has(row.payment.orderCode) ||
        row.payment.payerPartyId === party.partyId
    );

    return {
      party,
      responsibleOrders,
      commercialReferenceOnlyOrders,
      responsibleOrdersCount: responsibleOrders.length,
      totalApprovedOrdersMinor: responsibleOrders.reduce(
        (s, o) => s + o.approvedTotalMinor,
        0
      ),
      totalConfirmedPaidMinor: responsibleOrders.reduce(
        (s, o) => s + o.netConfirmedPaidMinor,
        0
      ),
      totalUnpaidBalanceMinor: responsibleOrders.reduce(
        (s, o) => s + o.unpaidBalanceMinor,
        0
      ),
      totalCreditOverpaymentMinor: responsibleOrders.reduce(
        (s, o) => s + o.creditOverpaymentMinor,
        0
      ),
      totalCurrentlyDueMinor: responsibleOrders.reduce(
        (s, o) => s + o.currentlyDueMinor,
        0
      ),
      totalOverdueMinor: responsibleOrders.reduce(
        (s, o) => s + o.overdueMinor,
        0
      ),
      totalPendingPaymentsMinor: responsibleOrders.reduce(
        (s, o) => s + o.pendingPaymentsMinor,
        0
      ),
      payments: partyPayments,
    };
  });

  const statementByPartyId = new Map(
    statements.map((st) => [st.party.partyId, st])
  );

  // 6. Sales Rep Pending Collections Summary (Answers Q4: "أي المندوبين لديهم تحصيلات معلقة؟")
  const repMap = new Map<string, SalesRepPendingSummary>();
  for (const row of pendingRows) {
    const repId = row.payment.salesRepId ?? "unassigned";
    const repName = row.payment.salesRepName ?? "تسجيل مباشر (بدون مندوب)";
    const cur = repMap.get(repId) ?? {
      salesRepId: repId,
      salesRepName: repName,
      pendingCount: 0,
      pendingAmountMinor: 0,
      cashWithRepMinor: 0,
      cashWithRepCount: 0,
    };
    cur.pendingCount += 1;
    cur.pendingAmountMinor += row.payment.amountMinor;
    if (row.payment.method === "CASH_WITH_REP") {
      cur.cashWithRepCount += 1;
      cur.cashWithRepMinor += row.payment.amountMinor;
    }
    repMap.set(repId, cur);
  }
  const repPendingSummaries = Array.from(repMap.values()).sort(
    (a, b) => b.pendingAmountMinor - a.pendingAmountMinor
  );

  return {
    kpis,
    orderFinancials,
    orderByCode,
    ledgerRows,
    ledgerByPaymentId,
    pendingRows,
    readyUnpaidOrders,
    statements,
    statementByPartyId,
    repPendingSummaries,
  };
}

// ============================================================================
// FILTERING & SEARCH ENGINE
// ============================================================================

export function filterLedgerRows(
  rows: ComputedPaymentLedgerRow[],
  filters: PaymentsFiltersState,
  nowMs: number
): ComputedPaymentLedgerRow[] {
  const q = filters.search.trim().toLowerCase();
  const minParsed = filters.minAmountSar.trim()
    ? parseSarToMinor(filters.minAmountSar)
    : null;
  const maxParsed = filters.maxAmountSar.trim()
    ? parseSarToMinor(filters.maxAmountSar)
    : null;
  const currentMonthKey = getRiyadhDateParts(nowMs).monthKey;

  return rows.filter((row) => {
    const p = row.payment;
    if (filters.onlyConfirmedThisMonth) {
      if (p.verificationStatus !== "CONFIRMED" || !p.confirmedAt) return false;
      if (getRiyadhDateParts(p.confirmedAt).monthKey !== currentMonthKey) {
        return false;
      }
    }
    if (filters.status !== "ALL") {
      if (filters.status === "CONFIRMED_ADJUSTED") {
        if (row.effectiveDisplayStatus !== "CONFIRMED_ADJUSTED") return false;
      } else if (p.verificationStatus !== filters.status) {
        return false;
      }
    }
    if (filters.method !== "ALL" && p.method !== filters.method) return false;
    if (filters.salesRepId !== "ALL" && p.salesRepId !== filters.salesRepId) {
      return false;
    }
    if (
      filters.billingPartyId !== "ALL" &&
      row.order?.billingPartyId !== filters.billingPartyId &&
      p.payerPartyId !== filters.billingPartyId
    ) {
      return false;
    }
    if (filters.orderCode !== "ALL" && p.orderCode !== filters.orderCode) {
      return false;
    }
    if (
      filters.confirmedBy !== "ALL" &&
      p.confirmedBy !== filters.confirmedBy &&
      p.rejectedBy !== filters.confirmedBy
    ) {
      return false;
    }
    if (filters.dateFrom) {
      const recDateKey = getRiyadhDateParts(p.recordedAt).dateKey;
      if (recDateKey < filters.dateFrom) return false;
    }
    if (filters.dateTo) {
      const recDateKey = getRiyadhDateParts(p.recordedAt).dateKey;
      if (recDateKey > filters.dateTo) return false;
    }
    if (minParsed?.ok && p.amountMinor < minParsed.minor) return false;
    if (maxParsed?.ok && p.amountMinor > maxParsed.minor) return false;

    if (q) {
      const haystack = [
        p.paymentId,
        p.orderCode,
        p.reference,
        p.payerName,
        row.customerName,
        row.billingPartyName,
        p.salesRepName ?? "",
        p.confirmedBy ?? "",
        p.notesAr ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

// ============================================================================
// WHATSAPP REMINDER COMPOSER & COOLDOWN CHECKER (Sections 24-26)
// ============================================================================

export function buildDefaultWhatsAppReminderText(
  orderFin: ComputedOrderFinancials
): string {
  const amountFormatted = formatSarMinor(orderFin.unpaidBalanceMinor);
  const partyName =
    orderFin.billingParty?.displayName ?? orderFin.order.customerName;
  return `مرحباً ${partyName}، نود إشعاركم بأن طلبكم رقم ${orderFin.order.orderCode} أصبح جاهزاً للتسليم (${orderFin.order.readyDoors} من ${orderFin.order.totalDoors} باباً). يتبقى مبلغ ${amountFormatted} لإتمام إجراءات التسليم. نرجو التواصل مع مصنع سنديان لترتيب السداد والاستلام. شكراً لكم.`;
}

export function normalizeSaudiWhatsAppNumber(
  phone: string | null | undefined
): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("9665") && digits.length === 12) return digits;
  if (digits.startsWith("05") && digits.length === 10) {
    return `966${digits.slice(1)}`;
  }
  if (digits.startsWith("5") && digits.length === 9) {
    return `966${digits}`;
  }
  return null;
}

export function buildWhatsAppLaunchUrl(params: {
  billingParty: BillingPartyDto | null;
  messageAr: string;
  demoModeNoExternalSend: boolean;
}): {
  canOpenWhatsApp: boolean;
  isDemoPreviewOnly: boolean;
  normalizedPhone: string | null;
  waUrl: string | null;
  blockReasonAr: string | null;
} {
  const { billingParty, messageAr, demoModeNoExternalSend } = params;
  if (
    !billingParty ||
    !billingParty.mobile ||
    billingParty.contactStatus === "MISSING" ||
    !billingParty.whatsappVerified
  ) {
    return {
      canOpenWhatsApp: false,
      isDemoPreviewOnly: false,
      normalizedPhone: null,
      waUrl: null,
      blockReasonAr: "لا يوجد رقم واتساب معتمد لهذه الجهة.",
    };
  }
  const normalizedPhone = normalizeSaudiWhatsAppNumber(billingParty.mobile);
  if (!normalizedPhone) {
    return {
      canOpenWhatsApp: false,
      isDemoPreviewOnly: false,
      normalizedPhone: null,
      waUrl: null,
      blockReasonAr: "صيغة رقم الهاتف المسجل غير صالحة لفتح محادثة واتساب.",
    };
  }
  if (billingParty.contactStatus === "UNVERIFIED_DEMO") {
    return {
      canOpenWhatsApp: false,
      isDemoPreviewOnly: true,
      normalizedPhone,
      waUrl: null,
      blockReasonAr:
        "بيانات الاتصال التجريبية غير مؤكدة — متاح وضع معاينة ونسخ الرسالة فقط منعاً للإرسال لأرقام حقيقية.",
    };
  }
  const waUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(messageAr.trim())}`;
  return {
    canOpenWhatsApp: !demoModeNoExternalSend,
    isDemoPreviewOnly: demoModeNoExternalSend,
    normalizedPhone,
    waUrl,
    blockReasonAr: demoModeNoExternalSend
      ? "وضع العرض التجريبي الآمن مفعّل (معاينة ونسخ الرسالة دون فتح رابط خارجي). يمكنك تفعيل فتح رابط واتساب من إعدادات السياسة."
      : null,
  };
}

export function checkReminderCooldown(params: {
  orderReminders: FinanceCollectionReminderDto[];
  cooldownHours: number;
  nowMs: number;
}): {
  withinCooldown: boolean;
  lastReminder: FinanceCollectionReminderDto | null;
  hoursSinceLast: number | null;
} {
  const active = params.orderReminders
    .filter((r) => r.actionStatus !== "CANCELLED")
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const last = active[0] ?? null;
  if (!last) {
    return { withinCooldown: false, lastReminder: null, hoursSinceLast: null };
  }
  const diffHours = (params.nowMs - Date.parse(last.createdAt)) / 3_600_000;
  return {
    withinCooldown: diffHours >= 0 && diffHours < params.cooldownHours,
    lastReminder: last,
    hoursSinceLast: Math.max(0, diffHours),
  };
}

// ============================================================================
// SAFE CSV EXPORT (UTF-8 BOM + Formula Injection Protection — Section 35)
// ============================================================================

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const trimmed = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // Prevent Excel/Sheets formula execution when cell starts with =, +, -, @, tab
  const neutralized = /^[=+\-@\t]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (
    neutralized.includes(",") ||
    neutralized.includes('"') ||
    neutralized.includes("\n")
  ) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildPaymentsLedgerCsv(rows: ComputedPaymentLedgerRow[]): string {
  const headers = [
    "رقم الدفعة",
    "رقم الطلب",
    "العميل",
    "الجهة الملزمة بالسداد",
    "المندوب",
    "المبلغ (SAR)",
    "العملة",
    "طريقة الدفع",
    "المرجع",
    "تاريخ التسجيل",
    "تاريخ التأكيد",
    "الحالة",
    "المستخدم المؤكد/الرافض",
    "ملاحظات",
  ];

  const lines = [headers.map(sanitizeCsvCell).join(",")];
  for (const row of rows) {
    const p = row.payment;
    const statusLabel = PAYMENT_STATUS_META[row.effectiveDisplayStatus].labelAr;
    const methodLabel = PAYMENT_METHOD_META[p.method]?.labelAr ?? p.method;
    const decider = p.confirmedBy ?? p.rejectedBy ?? p.cancelledBy ?? "—";
    lines.push(
      [
        p.paymentId,
        p.orderCode,
        row.customerName,
        row.billingPartyName,
        p.salesRepName ?? "—",
        formatSarMinorNumeric(p.amountMinor),
        p.currency,
        methodLabel,
        p.reference,
        formatRiyadhDateTimeAr(p.recordedAt),
        p.confirmedAt ? formatRiyadhDateTimeAr(p.confirmedAt) : "—",
        statusLabel,
        decider,
        p.notesAr ?? "",
      ]
        .map(sanitizeCsvCell)
        .join(",")
    );
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

// ============================================================================
// JSON EXPORT & STRICT VALIDATING IMPORT (Section 35)
// ============================================================================

export interface PaymentsJsonExportPayload {
  schemaVersion: string;
  exportedAt: string;
  sourceScreen: "15-payments";
  orders: FinanceOrderAccountDto[];
  payments: FinancePaymentRecordDto[];
  paymentAllocations: FinancePaymentAllocationDto[];
  paymentSchedules: Array<{
    orderCode: string;
    items: FinanceOrderAccountDto["paymentSchedule"];
  }>;
  billingParties: BillingPartyDto[];
  adjustments: FinancePaymentAdjustmentDto[];
  reminders: FinanceCollectionReminderDto[];
  auditEvents: FinanceAuditEventDto[];
}

export function buildPaymentsExportPayload(params: {
  orders: FinanceOrderAccountDto[];
  payments: FinancePaymentRecordDto[];
  allocations: FinancePaymentAllocationDto[];
  billingParties: BillingPartyDto[];
  adjustments: FinancePaymentAdjustmentDto[];
  reminders: FinanceCollectionReminderDto[];
  auditEvents: FinanceAuditEventDto[];
}): PaymentsJsonExportPayload {
  return {
    schemaVersion: PAYMENTS_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sourceScreen: "15-payments",
    orders: params.orders,
    payments: params.payments,
    paymentAllocations: params.allocations,
    paymentSchedules: params.orders.map((o) => ({
      orderCode: o.orderCode,
      items: o.paymentSchedule,
    })),
    billingParties: params.billingParties,
    adjustments: params.adjustments,
    reminders: params.reminders,
    auditEvents: params.auditEvents,
  };
}

const VALID_PAYMENT_METHODS = new Set<PaymentMethodKey>([
  "CASH_WITH_REP",
  "CASH_AT_FACTORY",
  "BANK_TRANSFER",
  "POS_MADA",
  "CERTIFIED_CHEQUE",
  "OTHER",
]);

const VALID_VERIFICATION_STATUSES = new Set<PaymentVerificationStatus>([
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "REJECTED",
  "CANCELLED_BEFORE_CONFIRMATION",
]);

export function validatePaymentsImportJson(
  rawJson: string
): PaymentsImportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      errors: ["ملف JSON غير صالح نحوياً (تعذر تحليل البنية)."],
      warnings: [],
    };
  }

  if (!parsedRaw || typeof parsedRaw !== "object" || Array.isArray(parsedRaw)) {
    return {
      ok: false,
      errors: ["يجب أن يكون الجذر كائن JSON يحتوي على بيانات المدفوعات والطلبات."],
      warnings: [],
    };
  }

  const root = parsedRaw as Record<string, unknown>;
  const schemaVersion =
    typeof root.schemaVersion === "string" ? root.schemaVersion.trim() : "";
  if (!schemaVersion || !schemaVersion.startsWith("1.")) {
    errors.push(
      `إصدار المخطط (schemaVersion) غير مدعوم أو مفقود (المتوقع 1.x، الوارد: "${schemaVersion || "فارغ"}").`
    );
  }

  const rawParties = Array.isArray(root.billingParties) ? root.billingParties : [];
  const rawOrders = Array.isArray(root.orders) ? root.orders : [];
  const rawPayments = Array.isArray(root.payments) ? root.payments : [];
  const rawAllocations = Array.isArray(root.paymentAllocations)
    ? root.paymentAllocations
    : [];
  const rawAdjustments = Array.isArray(root.adjustments) ? root.adjustments : [];
  const rawReminders = Array.isArray(root.reminders) ? root.reminders : [];
  const rawAudits = Array.isArray(root.auditEvents) ? root.auditEvents : [];

  if (rawOrders.length === 0) {
    errors.push("قائمة الطلبات (orders) فارغة أو مفقودة.");
  }
  if (rawParties.length === 0) {
    errors.push("قائمة الجهات الملزمة بالسداد (billingParties) فارغة أو مفقودة.");
  }

  // Validate billing parties
  const partyIds = new Set<string>();
  const billingParties: BillingPartyDto[] = [];
  for (const item of rawParties) {
    const obj = item as Record<string, unknown>;
    const partyId = typeof obj?.partyId === "string" ? obj.partyId.trim() : "";
    const displayName =
      typeof obj?.displayName === "string" ? obj.displayName.trim() : "";
    const partyType = obj?.partyType;
    if (!partyId || !displayName) {
      errors.push("توجد جهة ملزمة بالسداد تفتقد المعرف أو الاسم.");
      continue;
    }
    if (partyIds.has(partyId)) {
      errors.push(`تكرار معرف الجهة الملزمة بالسداد: ${partyId}.`);
      continue;
    }
    if (
      partyType !== "CUSTOMER" &&
      partyType !== "DISTRIBUTOR" &&
      partyType !== "OTHER"
    ) {
      errors.push(`نوع جهة غير صالح للجهة ${partyId}.`);
      continue;
    }
    partyIds.add(partyId);
    billingParties.push({
      partyId,
      partyType,
      displayName,
      mobile: typeof obj.mobile === "string" ? obj.mobile : null,
      whatsappVerified: Boolean(obj.whatsappVerified),
      contactStatus:
        obj.contactStatus === "VERIFIED" ||
        obj.contactStatus === "UNVERIFIED_DEMO" ||
        obj.contactStatus === "MISSING"
          ? obj.contactStatus
          : "MISSING",
      city: typeof obj.city === "string" ? obj.city : null,
      email: typeof obj.email === "string" ? obj.email : null,
      paymentResponsibilityAr:
        typeof obj.paymentResponsibilityAr === "string"
          ? obj.paymentResponsibilityAr
          : "الجهة الملزمة بالسداد",
      notesAr: typeof obj.notesAr === "string" ? obj.notesAr : null,
      source: "IMPORTED_JSON",
    });
  }

  // Validate orders
  const orderCodes = new Set<string>();
  const orders: FinanceOrderAccountDto[] = [];
  for (const item of rawOrders) {
    const obj = item as Record<string, unknown>;
    const orderCode =
      typeof obj?.orderCode === "string" ? obj.orderCode.trim() : "";
    const billingPartyId =
      typeof obj?.billingPartyId === "string" ? obj.billingPartyId.trim() : "";
    const approvedTotalHalala =
      typeof obj?.approvedTotalHalala === "number"
        ? obj.approvedTotalHalala
        : Number.NaN;

    if (!orderCode) {
      errors.push("يوجد طلب بدون معرف orderCode.");
      continue;
    }
    if (orderCodes.has(orderCode)) {
      errors.push(`تكرار معرف الطلب في ملف الاستيراد: ${orderCode}.`);
      continue;
    }
    if (!billingPartyId || !partyIds.has(billingPartyId)) {
      errors.push(
        `الطلب ${orderCode} يشير إلى جهة ملزمة بالسداد غير معرفة (${billingPartyId || "فارغ"}).`
      );
      continue;
    }
    if (!Number.isInteger(approvedTotalHalala) || approvedTotalHalala <= 0) {
      errors.push(
        `إجمالي الطلب المعتمد للطلب ${orderCode} يجب أن يكون عدداً صحيحاً موجباً بالهللة.`
      );
      continue;
    }
    const schedule = Array.isArray(obj.paymentSchedule)
      ? (obj.paymentSchedule as FinanceOrderAccountDto["paymentSchedule"])
      : [];
    const scheduleSum = schedule.reduce(
      (s, m) => s + (typeof m.amountMinor === "number" ? m.amountMinor : 0),
      0
    );
    if (scheduleSum > approvedTotalHalala) {
      errors.push(
        `مجموع جدول الاستحقاقات للطلب ${orderCode} (${formatSarMinor(scheduleSum)}) يتجاوز إجمالي الطلب المعتمد (${formatSarMinor(approvedTotalHalala)}).`
      );
      continue;
    }

    orderCodes.add(orderCode);
    const totalDoors = typeof obj.totalDoors === "number" ? obj.totalDoors : 0;
    const readyDoors = typeof obj.readyDoors === "number" ? obj.readyDoors : 0;
    orders.push({
      orderCode,
      customerPartyId:
        typeof obj.customerPartyId === "string"
          ? obj.customerPartyId
          : billingPartyId,
      customerName:
        typeof obj.customerName === "string" ? obj.customerName : "عميل مستورد",
      distributorPartyId:
        typeof obj.distributorPartyId === "string"
          ? obj.distributorPartyId
          : null,
      distributorName:
        typeof obj.distributorName === "string" ? obj.distributorName : null,
      billingPartyId,
      billingPartyType:
        obj.billingPartyType === "DISTRIBUTOR" || obj.billingPartyType === "OTHER"
          ? obj.billingPartyType
          : "CUSTOMER",
      salesRepId: typeof obj.salesRepId === "string" ? obj.salesRepId : null,
      salesRepName:
        typeof obj.salesRepName === "string" ? obj.salesRepName : null,
      orderStatus:
        typeof obj.orderStatus === "string" ? obj.orderStatus : "IN_PRODUCTION",
      approvedRevisionCode:
        typeof obj.approvedRevisionCode === "string"
          ? obj.approvedRevisionCode
          : "R01",
      baseTotalHalala:
        typeof obj.baseTotalHalala === "number"
          ? obj.baseTotalHalala
          : approvedTotalHalala,
      approvedRevisionDeltaHalala:
        typeof obj.approvedRevisionDeltaHalala === "number"
          ? obj.approvedRevisionDeltaHalala
          : 0,
      approvedTotalHalala,
      vatRateBps: typeof obj.vatRateBps === "number" ? obj.vatRateBps : 1500,
      paymentTermsAr:
        typeof obj.paymentTermsAr === "string"
          ? obj.paymentTermsAr
          : "دفعة مقدمة + رصيد قبل التسليم",
      downPaymentRequiredHalala:
        typeof obj.downPaymentRequiredHalala === "number"
          ? obj.downPaymentRequiredHalala
          : 0,
      requireConfirmedDownPayment: Boolean(obj.requireConfirmedDownPayment),
      totalDoors,
      readyDoors,
      allDoorsReady: Boolean(obj.allDoorsReady) && totalDoors > 0 && readyDoors >= totalDoors,
      allQcPassed: Boolean(obj.allQcPassed),
      hasOperationalHold: Boolean(obj.hasOperationalHold),
      operationalHoldReasonAr:
        typeof obj.operationalHoldReasonAr === "string"
          ? obj.operationalHoldReasonAr
          : null,
      readyCompletedAt:
        typeof obj.readyCompletedAt === "string" ? obj.readyCompletedAt : null,
      paymentSchedule: schedule,
      revisionAdjustments: Array.isArray(obj.revisionAdjustments)
        ? (obj.revisionAdjustments as FinanceOrderAccountDto["revisionAdjustments"])
        : [],
      source: "IMPORTED_JSON",
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof obj.updatedAt === "string"
          ? obj.updatedAt
          : new Date().toISOString(),
    });
  }

  // Validate payments (NEVER auto-confirm pending payments!)
  const paymentIds = new Set<string>();
  const confirmedRefs = new Set<string>();
  const payments: FinancePaymentRecordDto[] = [];
  const paymentAmountById = new Map<string, number>();

  for (const item of rawPayments) {
    const obj = item as Record<string, unknown>;
    const paymentId =
      typeof obj?.paymentId === "string" ? obj.paymentId.trim() : "";
    const orderCode =
      typeof obj?.orderCode === "string" ? obj.orderCode.trim() : "";
    const amountMinor =
      typeof obj?.amountMinor === "number" ? obj.amountMinor : Number.NaN;
    const currency = typeof obj?.currency === "string" ? obj.currency : "";
    const method = obj?.method as PaymentMethodKey;
    const verificationStatus =
      obj?.verificationStatus as PaymentVerificationStatus;
    const reference =
      typeof obj?.reference === "string" ? obj.reference.trim() : "";

    if (!paymentId) {
      errors.push("توجد دفعة بدون معرف paymentId.");
      continue;
    }
    if (paymentIds.has(paymentId)) {
      errors.push(`تكرار معرف الدفعة: ${paymentId}.`);
      continue;
    }
    if (!orderCodes.has(orderCode)) {
      errors.push(`الدفعة ${paymentId} تشير إلى طلب غير موجود (${orderCode}).`);
      continue;
    }
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      errors.push(
        `مبلغ الدفعة ${paymentId} يجب أن يكون عدداً صحيحاً موجباً بالهللة.`
      );
      continue;
    }
    if (currency !== "SAR") {
      errors.push(
        `عملة الدفعة ${paymentId} غير مدعومة (${currency}) — العملة المعتمدة SAR فقط.`
      );
      continue;
    }
    if (!VALID_PAYMENT_METHODS.has(method)) {
      errors.push(`طريقة الدفع للدفعة ${paymentId} غير معروفة.`);
      continue;
    }
    if (!VALID_VERIFICATION_STATUSES.has(verificationStatus)) {
      errors.push(`حالة التحقق للدفعة ${paymentId} غير صالحة.`);
      continue;
    }
    if (verificationStatus === "CONFIRMED") {
      if (
        typeof obj.confirmedAt !== "string" ||
        Number.isNaN(Date.parse(obj.confirmedAt))
      ) {
        errors.push(
          `الدفعة المؤكدة ${paymentId} تفتقد تاريخ تأكيد صالح (confirmedAt).`
        );
        continue;
      }
      if (reference && confirmedRefs.has(`${orderCode}::${reference}`)) {
        errors.push(
          `تكرار غير مشروع لمرجع التحصيل المؤكد (${reference}) على الطلب ${orderCode}.`
        );
        continue;
      }
      if (reference) confirmedRefs.add(`${orderCode}::${reference}`);
    }
    if (verificationStatus === "REJECTED") {
      if (
        typeof obj.rejectedAt !== "string" ||
        Number.isNaN(Date.parse(obj.rejectedAt))
      ) {
        errors.push(
          `الدفعة المرفوضة ${paymentId} تفتقد تاريخ رفض صالح (rejectedAt).`
        );
        continue;
      }
      if (
        typeof obj.rejectionReasonAr !== "string" ||
        !obj.rejectionReasonAr.trim()
      ) {
        errors.push(`الدفعة المرفوضة ${paymentId} تفتقد سبب الرفض الإلزامي.`);
        continue;
      }
    }

    paymentIds.add(paymentId);
    paymentAmountById.set(paymentId, amountMinor);
    payments.push({
      paymentId,
      orderCode,
      payerPartyId:
        typeof obj.payerPartyId === "string"
          ? obj.payerPartyId
          : orders.find((o) => o.orderCode === orderCode)?.billingPartyId ?? "",
      payerName:
        typeof obj.payerName === "string" ? obj.payerName : "جهة دافعة",
      recordedBy:
        typeof obj.recordedBy === "string" ? obj.recordedBy : "مستورد",
      recordedByRole:
        typeof obj.recordedByRole === "string" ? obj.recordedByRole : "مالية",
      salesRepId: typeof obj.salesRepId === "string" ? obj.salesRepId : null,
      salesRepName:
        typeof obj.salesRepName === "string" ? obj.salesRepName : null,
      amountMinor,
      currency: "SAR",
      method,
      reference: reference || `REF-${paymentId}`,
      recordedAt:
        typeof obj.recordedAt === "string"
          ? obj.recordedAt
          : new Date().toISOString(),
      paidAt:
        typeof obj.paidAt === "string"
          ? obj.paidAt
          : typeof obj.recordedAt === "string"
            ? obj.recordedAt
            : new Date().toISOString(),
      verificationStatus,
      confirmedBy:
        verificationStatus === "CONFIRMED" && typeof obj.confirmedBy === "string"
          ? obj.confirmedBy
          : null,
      confirmedByRole:
        verificationStatus === "CONFIRMED" &&
        typeof obj.confirmedByRole === "string"
          ? obj.confirmedByRole
          : null,
      confirmedAt:
        verificationStatus === "CONFIRMED" && typeof obj.confirmedAt === "string"
          ? obj.confirmedAt
          : null,
      confirmationReference:
        verificationStatus === "CONFIRMED" &&
        typeof obj.confirmationReference === "string"
          ? obj.confirmationReference
          : null,
      verificationAcknowledged:
        verificationStatus === "CONFIRMED"
          ? Boolean(obj.verificationAcknowledged ?? true)
          : false,
      rejectedBy:
        verificationStatus === "REJECTED" && typeof obj.rejectedBy === "string"
          ? obj.rejectedBy
          : null,
      rejectedByRole:
        verificationStatus === "REJECTED" &&
        typeof obj.rejectedByRole === "string"
          ? obj.rejectedByRole
          : null,
      rejectedAt:
        verificationStatus === "REJECTED" && typeof obj.rejectedAt === "string"
          ? obj.rejectedAt
          : null,
      rejectionReasonCode:
        verificationStatus === "REJECTED" &&
        typeof obj.rejectionReasonCode === "string"
          ? (obj.rejectionReasonCode as FinancePaymentRecordDto["rejectionReasonCode"])
          : null,
      rejectionReasonAr:
        verificationStatus === "REJECTED" &&
        typeof obj.rejectionReasonAr === "string"
          ? obj.rejectionReasonAr
          : null,
      rejectionNotesAr:
        typeof obj.rejectionNotesAr === "string" ? obj.rejectionNotesAr : null,
      cancelledBy:
        typeof obj.cancelledBy === "string" ? obj.cancelledBy : null,
      cancelledAt:
        typeof obj.cancelledAt === "string" ? obj.cancelledAt : null,
      cancellationReasonAr:
        typeof obj.cancellationReasonAr === "string"
          ? obj.cancellationReasonAr
          : null,
      receiptMetadata:
        obj.receiptMetadata && typeof obj.receiptMetadata === "object"
          ? (obj.receiptMetadata as FinancePaymentRecordDto["receiptMetadata"])
          : null,
      notesAr: typeof obj.notesAr === "string" ? obj.notesAr : null,
      source: "IMPORTED_JSON",
    });
  }

  // Validate allocations (sum per payment <= payment.amountMinor, no duplicate allocationIds)
  const allocationIds = new Set<string>();
  const allocSumByPayment = new Map<string, number>();
  const allocations: FinancePaymentAllocationDto[] = [];

  for (const item of rawAllocations) {
    const obj = item as Record<string, unknown>;
    const allocationId =
      typeof obj?.allocationId === "string" ? obj.allocationId.trim() : "";
    const paymentId =
      typeof obj?.paymentId === "string" ? obj.paymentId.trim() : "";
    const orderCode =
      typeof obj?.orderCode === "string" ? obj.orderCode.trim() : "";
    const amountMinor =
      typeof obj?.amountMinor === "number" ? obj.amountMinor : Number.NaN;

    if (!allocationId || allocationIds.has(allocationId)) {
      errors.push(`معرف التخصيص غير صالح أو مكرر (${allocationId || "فارغ"}).`);
      continue;
    }
    if (!paymentIds.has(paymentId) || !orderCodes.has(orderCode)) {
      errors.push(
        `التخصيص ${allocationId} يرتبط بدفعة أو طلب غير موجود (${paymentId} / ${orderCode}).`
      );
      continue;
    }
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      errors.push(`قيمة التخصيص ${allocationId} يجب أن تكون موجبة بالهللة.`);
      continue;
    }
    const nextSum = (allocSumByPayment.get(paymentId) ?? 0) + amountMinor;
    const payAmt = paymentAmountById.get(paymentId) ?? 0;
    if (nextSum > payAmt) {
      errors.push(
        `مجموع التخصيصات للدفعة ${paymentId} (${formatSarMinor(nextSum)}) يتجاوز قيمتها (${formatSarMinor(payAmt)}).`
      );
      continue;
    }
    allocSumByPayment.set(paymentId, nextSum);
    allocationIds.add(allocationId);
    allocations.push({
      allocationId,
      paymentId,
      orderCode,
      amountMinor,
      createdBy:
        typeof obj.createdBy === "string" ? obj.createdBy : "استيراد JSON",
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }

  // Validate adjustments
  const adjustments: FinancePaymentAdjustmentDto[] = [];
  for (const item of rawAdjustments) {
    const obj = item as Record<string, unknown>;
    const adjustmentId =
      typeof obj?.adjustmentId === "string" ? obj.adjustmentId.trim() : "";
    const originalPaymentId =
      typeof obj?.originalPaymentId === "string"
        ? obj.originalPaymentId.trim()
        : "";
    const orderCode =
      typeof obj?.orderCode === "string" ? obj.orderCode.trim() : "";
    if (!adjustmentId || !paymentIds.has(originalPaymentId) || !orderCodes.has(orderCode)) {
      warnings.push(`تم تجاوز تسوية غير مرتبطة ببيانات صالحة (${adjustmentId || "غير معرف"}).`);
      continue;
    }
    adjustments.push({
      adjustmentId,
      originalPaymentId,
      orderCode,
      adjustmentType:
        obj.adjustmentType === "REFUND_RECORDED" ||
        obj.adjustmentType === "REALLOCATION"
          ? obj.adjustmentType
          : "REVERSAL_ERRONEOUS_CONFIRMATION",
      signedAmountMinor:
        typeof obj.signedAmountMinor === "number" ? obj.signedAmountMinor : 0,
      targetOrderCode:
        typeof obj.targetOrderCode === "string" ? obj.targetOrderCode : null,
      reasonAr:
        typeof obj.reasonAr === "string" ? obj.reasonAr : "تصحيح مالي مستورد",
      notesAr: typeof obj.notesAr === "string" ? obj.notesAr : null,
      approvedBy:
        typeof obj.approvedBy === "string" ? obj.approvedBy : "مسؤول المالية",
      approvedByRole:
        typeof obj.approvedByRole === "string" ? obj.approvedByRole : "مالية",
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }

  const reminders: FinanceCollectionReminderDto[] = rawReminders
    .filter((r): r is FinanceCollectionReminderDto => {
      const obj = r as Record<string, unknown>;
      return (
        typeof obj?.reminderId === "string" &&
        typeof obj?.orderCode === "string" &&
        orderCodes.has(obj.orderCode)
      );
    })
    .map((r) => ({ ...r }));

  const auditEvents: FinanceAuditEventDto[] = rawAudits
    .filter((e): e is FinanceAuditEventDto => {
      const obj = e as Record<string, unknown>;
      return typeof obj?.eventId === "string" && typeof obj?.eventType === "string";
    })
    .map((e) => ({ ...e }));

  const pendingPaymentsCount = payments.filter(
    (p) => p.verificationStatus === "PENDING_CONFIRMATION"
  ).length;

  if (pendingPaymentsCount > 0) {
    warnings.push(
      `يحتوي الملف على ${pendingPaymentsCount} دفعة معلقة ستبقى «بانتظار التأكيد» ولن تُحتسب محصلة تلقائياً.`
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return {
    ok: true,
    errors: [],
    warnings,
    summary: {
      ordersCount: orders.length,
      billingPartiesCount: billingParties.length,
      paymentsCount: payments.length,
      pendingPaymentsCount,
      allocationsCount: allocations.length,
      adjustmentsCount: adjustments.length,
      remindersCount: reminders.length,
    },
    parsed: {
      schemaVersion,
      billingParties,
      orders,
      payments,
      allocations,
      adjustments,
      reminders,
      auditEvents,
    },
  };
}
