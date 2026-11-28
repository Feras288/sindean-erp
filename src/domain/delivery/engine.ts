import {
  formatRiyadhDateTimeAr,
  formatSarMinor,
  sanitizeCsvCell,
} from "@/domain/payments/engine";
import { GATE_STATE_META, PERMIT_STATUS_META } from "./config";
import type {
  ComputedDeliveryKpis,
  ComputedDeliveryOrderGate,
  DeliveryGateState,
  DeliveryOrderGateCandidateDto,
  DeliveryPermitDto,
} from "./types";

/**
 * Pure deterministic Dual-Gate Evaluator for Screen 16 (/delivery).
 * Strictly enforces:
 *   1. 100% doors ready (`allDoorsReady && readyDoors >= totalDoors && totalDoors > 0`)
 *   2. Independent QC passed (`allQcPassed`)
 *   3. Zero confirmed unpaid balance (`unpaidBalanceMinor === 0` when policy enabled; pending NEVER unlocks!)
 *   4. Zero active operational holds
 */
export function evaluateDeliveryGate(
  candidate: DeliveryOrderGateCandidateDto,
  permit: DeliveryPermitDto | null
): ComputedDeliveryOrderGate {
  const doorsGatePassed =
    candidate.totalDoors > 0 &&
    candidate.readyDoors >= candidate.totalDoors &&
    candidate.allDoorsReady;
  const qcGatePassed = candidate.allQcPassed;
  const paymentGatePassed =
    !candidate.requireFullPaymentBeforeDelivery ||
    candidate.unpaidBalanceMinor === 0;
  const holdGatePassed = !candidate.hasOperationalHold;

  const blockingReasonsAr: string[] = [];
  if (!doorsGatePassed) {
    blockingReasonsAr.push(
      `الجاهزية الإنتاجية غير مكتملة (${candidate.readyDoors} من ${candidate.totalDoors} باباً جاهزاً فقط).`
    );
  }
  if (!qcGatePassed) {
    blockingReasonsAr.push(
      "لم تجتز جميع الأبواب بوابة فحص الجودة النهائي المستقلة (الشاشة 12)."
    );
  }
  if (!paymentGatePassed) {
    const pendingHint =
      candidate.pendingPaymentsMinor > 0
        ? ` (توجد دفعات معلقة بقيمة ${formatSarMinor(candidate.pendingPaymentsMinor)} لا ترفع الحجز قبل تأكيدها)`
        : "";
    blockingReasonsAr.push(
      `الرصيد المؤكد غير المسدد ${formatSarMinor(candidate.unpaidBalanceMinor)} > 0 ر.س${pendingHint}.`
    );
  }
  if (!holdGatePassed) {
    blockingReasonsAr.push(
      candidate.operationalHoldReasonAr ??
        "يوجد قيد تشغيلي أو إداري فعّال يمنع إصدار إذن التسليم."
    );
  }

  let gateState: DeliveryGateState;
  if (permit?.status === "DELIVERED" || candidate.orderStatus === "DELIVERED") {
    gateState = "DELIVERED";
  } else if (
    permit &&
    permit.status !== "CANCELLED"
  ) {
    gateState = "PERMIT_ACTIVE";
  } else if (!holdGatePassed) {
    gateState = "BLOCKED_HOLD";
  } else if (!doorsGatePassed || !qcGatePassed) {
    gateState = !paymentGatePassed ? "BLOCKED_BOTH" : "BLOCKED_NOT_READY";
  } else if (!paymentGatePassed) {
    gateState = "BLOCKED_PAYMENT";
  } else {
    gateState = "ELIGIBLE_NO_PERMIT";
  }

  const canIssuePermitNow =
    gateState === "ELIGIBLE_NO_PERMIT" &&
    doorsGatePassed &&
    qcGatePassed &&
    paymentGatePassed &&
    holdGatePassed;

  const readinessPct =
    candidate.totalDoors > 0
      ? Math.round((candidate.readyDoors / candidate.totalDoors) * 1000) / 10
      : 0;

  return {
    candidate,
    permit,
    gateState,
    gateLabelAr: GATE_STATE_META[gateState].labelAr,
    canIssuePermitNow,
    blockingReasonsAr,
    doorsGatePassed,
    qcGatePassed,
    paymentGatePassed,
    holdGatePassed,
    readinessPct,
  };
}

export interface ComputedDeliveryModel {
  gates: ComputedDeliveryOrderGate[];
  gateByOrderCode: Map<string, ComputedDeliveryOrderGate>;
  eligibleOrders: ComputedDeliveryOrderGate[];
  blockedPaymentOrders: ComputedDeliveryOrderGate[];
  blockedProductionOrders: ComputedDeliveryOrderGate[];
  dispatchQueuePermits: DeliveryPermitDto[];
  inTransitPermits: DeliveryPermitDto[];
  exceptionPermits: DeliveryPermitDto[];
  completedPermits: DeliveryPermitDto[];
  kpis: ComputedDeliveryKpis;
}

export function computeDeliveryModel(params: {
  candidates: DeliveryOrderGateCandidateDto[];
  permits: DeliveryPermitDto[];
}): ComputedDeliveryModel {
  const permitByOrder = new Map<string, DeliveryPermitDto>();
  for (const p of params.permits) {
    if (p.status !== "CANCELLED") {
      permitByOrder.set(p.orderCode, p);
    }
  }

  const gates = params.candidates.map((c) =>
    evaluateDeliveryGate(c, permitByOrder.get(c.orderCode) ?? null)
  );
  const gateByOrderCode = new Map(
    gates.map((g) => [g.candidate.orderCode, g])
  );

  const eligibleOrders = gates.filter(
    (g) => g.gateState === "ELIGIBLE_NO_PERMIT"
  );
  const blockedPaymentOrders = gates.filter(
    (g) => g.gateState === "BLOCKED_PAYMENT"
  );
  const blockedProductionOrders = gates.filter(
    (g) =>
      g.gateState === "BLOCKED_NOT_READY" ||
      g.gateState === "BLOCKED_BOTH" ||
      g.gateState === "BLOCKED_HOLD"
  );

  const dispatchQueuePermits = params.permits.filter(
    (p) => p.status === "PERMIT_ISSUED" || p.status === "LOADING"
  );
  const inTransitPermits = params.permits.filter(
    (p) => p.status === "DISPATCHED"
  );
  const exceptionPermits = params.permits.filter(
    (p) => p.status === "EXCEPTION_HOLD"
  );
  const completedPermits = params.permits.filter(
    (p) => p.status === "DELIVERED"
  );

  const kpis: ComputedDeliveryKpis = {
    eligibleAwaitingPermitCount: eligibleOrders.length,
    blockedPaymentHoldCount: blockedPaymentOrders.length,
    blockedPaymentHoldBalanceMinor: blockedPaymentOrders.reduce(
      (s, g) => s + g.candidate.unpaidBalanceMinor,
      0
    ),
    loadingAndReadyDispatchCount: dispatchQueuePermits.length,
    inTransitCount: inTransitPermits.length,
    inTransitDoorsCount: inTransitPermits.reduce((s, p) => s + p.totalDoors, 0),
    deliveredCount: completedPermits.length,
    deliveredDoorsCount: completedPermits.reduce((s, p) => s + p.totalDoors, 0),
    exceptionHoldCount: exceptionPermits.length,
  };

  return {
    gates,
    gateByOrderCode,
    eligibleOrders,
    blockedPaymentOrders,
    blockedProductionOrders,
    dispatchQueuePermits,
    inTransitPermits,
    exceptionPermits,
    completedPermits,
    kpis,
  };
}

export function isPermitFullyLoaded(permit: DeliveryPermitDto): boolean {
  if (permit.doorCodes.length === 0) return false;
  const scannedSet = new Set(permit.scannedDoorCodes);
  return permit.doorCodes.every((code) => scannedSet.has(code));
}

export function buildDeliveryPermitQrPayload(permitCode: string, orderCode: string): string {
  return `SINDEAN:DELIVERY:${permitCode.trim()}:${orderCode.trim()}`;
}

export function buildDeliveryHistoryCsv(permits: DeliveryPermitDto[]): string {
  const headers = [
    "رقم إذن التسليم",
    "رقم الشحنة",
    "رقم الطلب",
    "العميل",
    "الجهة الملزمة بالسداد",
    "المدينة",
    "عدد الأبواب",
    "الحالة",
    "السائق",
    "لوحة الشاحنة",
    "تاريخ الإصدار",
    "تاريخ الانطلاق",
    "تاريخ التسليم الميداني",
    "اسم المستلم",
  ];
  const lines = [headers.map(sanitizeCsvCell).join(",")];
  for (const p of permits) {
    lines.push(
      [
        p.permitCode,
        p.shipmentCode ?? "—",
        p.orderCode,
        p.customerName,
        p.billingPartyName,
        p.city,
        p.totalDoors,
        PERMIT_STATUS_META[p.status]?.labelAr ?? p.status,
        p.driverName ?? "—",
        p.vehiclePlate ?? "—",
        formatRiyadhDateTimeAr(p.issuedAt),
        p.dispatchedAt ? formatRiyadhDateTimeAr(p.dispatchedAt) : "—",
        p.deliveredAt ? formatRiyadhDateTimeAr(p.deliveredAt) : "—",
        p.handoverRecipientName ?? "—",
      ]
        .map(sanitizeCsvCell)
        .join(",")
    );
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
