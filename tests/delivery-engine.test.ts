import { describe, expect, it } from "vitest";
import {
  buildDeliveryHistoryCsv,
  computeDeliveryModel,
  evaluateDeliveryGate,
  isPermitFullyLoaded,
} from "@/domain/delivery/engine";
import type {
  DeliveryOrderGateCandidateDto,
  DeliveryPermitDto,
} from "@/domain/delivery/types";

function makeCandidate(
  overrides: Partial<DeliveryOrderGateCandidateDto> = {}
): DeliveryOrderGateCandidateDto {
  return {
    orderCode: "ORD-2026-0063",
    customerName: "شركة دار المعمار للتطوير",
    distributorName: null,
    billingPartyName: "شركة دار المعمار للتطوير",
    city: "الرياض",
    siteAddress: "الرياض — حي الملقا",
    recipientMobile: "+966562291188",
    orderStatus: "READY",
    totalDoors: 5,
    readyDoors: 5,
    deliveredDoorsCount: 0,
    allDoorsReady: true,
    allQcPassed: true,
    hasOperationalHold: false,
    operationalHoldReasonAr: null,
    doorCodes: ["DR-006301", "DR-006302", "DR-006303", "DR-006304", "DR-006305"],
    approvedTotalMinor: 1150000,
    netConfirmedPaidMinor: 1150000,
    pendingPaymentsMinor: 0,
    unpaidBalanceMinor: 0,
    requireFullPaymentBeforeDelivery: true,
    readyCompletedAt: "2026-11-24T09:00:00.000Z",
    ...overrides,
  };
}

describe("Screen 16 — Delivery Dual-Gate & Dispatch Engine", () => {
  it("enforces the Dual-Gate strictly: blocks partial readiness, unpaid balance, and pending-only payments", () => {
    // 1. Fully ready + QC passed + 0 unpaid -> ELIGIBLE
    const eligible = evaluateDeliveryGate(makeCandidate(), null);
    expect(eligible.canIssuePermitNow).toBe(true);
    expect(eligible.gateState).toBe("ELIGIBLE_NO_PERMIT");
    expect(eligible.blockingReasonsAr).toHaveLength(0);

    // 2. Ready 100% but unpaid 3,000 SAR (even with 3,000 pending) -> BLOCKED_PAYMENT
    const unpaid = evaluateDeliveryGate(
      makeCandidate({
        orderCode: "ORD-2026-0058",
        unpaidBalanceMinor: 300000,
        pendingPaymentsMinor: 300000,
      }),
      null
    );
    expect(unpaid.canIssuePermitNow).toBe(false);
    expect(unpaid.gateState).toBe("BLOCKED_PAYMENT");
    expect(unpaid.paymentGatePassed).toBe(false);

    // 3. Canonical ORD-2026-0042 (7/12 ready + 16,024.50 unpaid) -> BLOCKED_BOTH
    const ord42 = evaluateDeliveryGate(
      makeCandidate({
        orderCode: "ORD-2026-0042",
        totalDoors: 12,
        readyDoors: 7,
        allDoorsReady: false,
        allQcPassed: false,
        unpaidBalanceMinor: 1602450,
      }),
      null
    );
    expect(ord42.canIssuePermitNow).toBe(false);
    expect(ord42.gateState).toBe("BLOCKED_BOTH");
    expect(ord42.readinessPct).toBe(58.3);
  });

  it("derives unified KPIs across eligibility, dispatch, in-transit, and delivered stages", () => {
    const candidates = [
      makeCandidate({ orderCode: "ORD-2026-0063" }),
      makeCandidate({ orderCode: "ORD-2026-0058", unpaidBalanceMinor: 300000 }),
    ];
    const permits: DeliveryPermitDto[] = [
      {
        permitCode: "DP-1",
        orderCode: "ORD-2026-0068",
        customerName: "عميل 1",
        distributorName: null,
        billingPartyName: "عميل 1",
        city: "الرياض",
        siteAddress: "الرياض",
        recipientContactName: "عميل 1",
        recipientMobile: "+966500000001",
        status: "LOADING",
        totalDoors: 4,
        doorCodes: ["D1", "D2", "D3", "D4"],
        scannedDoorCodes: ["D1", "D2"],
        approvedTotalHalala: 800000,
        confirmedPaidHalalaSnapshot: 800000,
        unpaidBalanceHalalaSnapshot: 0,
        issuedBy: "أ. طلال",
        issuedByRole: "مسؤول التسليم",
        issuedAt: "2026-11-24T08:00:00.000Z",
        shipmentCode: null,
        driverId: null,
        driverName: null,
        vehiclePlate: null,
        scheduledDispatchAt: null,
        dispatchedBy: null,
        dispatchedAt: null,
        etaAt: null,
        deliveredAt: null,
        handoverRecipientName: null,
        handoverRecipientIdLast4: null,
        handoverRecipientMobile: null,
        handoverSignatureName: null,
        handoverConditionOk: true,
        handoverNotesAr: null,
        podPhotoMetadata: null,
        warrantyActivatedAt: null,
        exceptionReasonCode: null,
        exceptionNotesAr: null,
        exceptionReportedAt: null,
        source: "SEEDED",
      },
    ];

    const model = computeDeliveryModel({ candidates, permits });
    expect(model.kpis.eligibleAwaitingPermitCount).toBe(1);
    expect(model.kpis.blockedPaymentHoldCount).toBe(1);
    expect(model.kpis.blockedPaymentHoldBalanceMinor).toBe(300000);
    expect(model.kpis.loadingAndReadyDispatchCount).toBe(1);
  });

  it("verifies complete QR door loading manifest before allowing dispatch", () => {
    const partial = {
      doorCodes: ["DR-1", "DR-2", "DR-3"],
      scannedDoorCodes: ["DR-1", "DR-2"],
    } as DeliveryPermitDto;
    const full = {
      doorCodes: ["DR-1", "DR-2", "DR-3"],
      scannedDoorCodes: ["DR-1", "DR-3", "DR-2"],
    } as DeliveryPermitDto;

    expect(isPermitFullyLoaded(partial)).toBe(false);
    expect(isPermitFullyLoaded(full)).toBe(true);
  });

  it("exports UTF-8 BOM formula-safe CSV for delivery permits", () => {
    const csv = buildDeliveryHistoryCsv([
      {
        permitCode: "DP-2026-0039",
        shipmentCode: "SHP-2026-0017",
        orderCode: "ORD-2026-0070",
        customerName: "=SUM(A1:A2)",
        billingPartyName: "معرض الأبواب الحديثة",
        city: "جدة",
        totalDoors: 3,
        status: "DELIVERED",
        driverName: "ف. فهد",
        vehiclePlate: "د هـ و 7190",
        issuedAt: "2026-11-23T09:00:00.000Z",
        dispatchedAt: "2026-11-24T07:00:00.000Z",
        deliveredAt: "2026-11-24T09:00:00.000Z",
        handoverRecipientName: "أ. مازن",
      } as DeliveryPermitDto,
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain("DP-2026-0039");
  });
});
