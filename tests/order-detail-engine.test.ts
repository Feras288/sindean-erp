import { describe, expect, it } from "vitest";
import { buildSeededOrder360Records } from "../prisma/seed-order-detail";
import {
  computeDoorOperationMetrics,
  computeOrder360Metrics,
  getContextualOrderActions,
  parseImportedOrder360Json,
  sanitizeOrder360ForRole,
} from "@/domain/order-detail/engine";

describe("SINDEAN Order 360° Domain Engine & Invariants", () => {
  const [ord42, ord46, ord53] = buildSeededOrder360Records(
    new Date("2026-11-22T15:00:00Z")
  );

  it("computes exact ORD-2026-0042 door distribution (7/12 = 58.3%) and confirmed unpaid balance ignoring pending cash", () => {
    const m = computeOrder360Metrics(ord42!);
    expect(m.totalLines).toBe(3);
    expect(m.totalDoors).toBe(12);
    expect(m.readyDoors).toBe(7);
    expect(m.inStationDoors).toBe(2);
    expect(m.waitingDoors).toBe(1);
    expect(m.heldDoors).toBe(1);
    expect(m.reworkDoors).toBe(1);
    expect(m.readinessPct).toBe(58.3);

    // Exact financial arithmetic (integer halala)
    expect(m.subtotalHalala).toBe(2263000);
    expect(m.vatHalala).toBe(339450);
    expect(m.totalHalala).toBe(2602450); // 26,024.50 SAR
    expect(m.confirmedPaidHalala).toBe(1000000); // 10,000.00 SAR confirmed
    expect(m.pendingPaymentsHalala).toBe(500000); // 5,000.00 SAR pending cash with rep
    // STRICT INVARIANT: Pending cash is NOT subtracted from confirmed unpaid balance!
    expect(m.outstandingBalanceHalala).toBe(1602450); // 16,024.50 SAR
    expect(m.openStockShortagesCount).toBe(1);
  });

  it("computes DR-000488 AUTO_LINE exact +6 min variance (24 vs 18 min) and preserves ongoing op without fabricated completion time", () => {
    const dr488 = ord42!.doorUnits.find((d) => d.doorCode === "DR-000488")!;
    expect(dr488).toBeDefined();

    const autoLineOp = dr488.operations.find((o) => o.stationCode === "AUTO_LINE")!;
    const autoTiming = computeDoorOperationMetrics(autoLineOp);
    expect(autoTiming.isOngoing).toBe(false);
    expect(autoTiming.actualMinutes).toBe(24);
    expect(autoTiming.varianceMinutes).toBe(6);
    expect(autoTiming.varianceLabelAr).toContain("+6");

    const framesOp = dr488.operations.find((o) => o.stationCode === "FRAMES")!;
    expect(framesOp.completedAt).toBeNull();
    const framesTiming = computeDoorOperationMetrics(
      framesOp,
      new Date("2026-11-22T15:00:00Z")
    );
    expect(framesTiming.isOngoing).toBe(true);
    expect(framesTiming.varianceLabelAr).toContain("جارية الآن");
  });

  it("enforces contextual role+status actions: never approves IN_PRODUCTION ORD-2026-0042, allows Approve ONLY on AWAITING_APPROVAL ORD-2026-0046 for factory_manager", () => {
    // ORD-2026-0042 is IN_PRODUCTION -> Approve MUST be false even for factory_manager!
    const fm42 = getContextualOrderActions(ord42!, "factory_manager");
    expect(fm42.canApproveNow).toBe(false);
    expect(fm42.canConfirmPendingPaymentsNow).toBe(true);

    // ORD-2026-0046 is AWAITING_APPROVAL -> Approve true ONLY for factory_manager!
    expect(getContextualOrderActions(ord46!, "factory_manager").canApproveNow).toBe(true);
    expect(getContextualOrderActions(ord46!, "sales_rep").canApproveNow).toBe(false);
    expect(getContextualOrderActions(ord46!, "coordinator").canApproveNow).toBe(false);
    expect(getContextualOrderActions(ord46!, "distributor").canApproveNow).toBe(false);

    // ORD-2026-0053 is IN_REVIEW -> Coordinator & Factory Manager can request correction!
    expect(getContextualOrderActions(ord53!, "coordinator").canRequestCorrectionNow).toBe(true);
    expect(getContextualOrderActions(ord53!, "sales_rep").canRequestCorrectionNow).toBe(false);
  });

  it("strictly strips internalComments, comment audit events, and internal operator names for distributor & customer", () => {
    expect(ord42!.internalComments.length).toBeGreaterThan(0);

    const forDist = sanitizeOrder360ForRole(ord42!, "distributor");
    expect(forDist.internalComments).toEqual([]);
    expect(forDist.auditEvents.some((e) => e.category === "comment")).toBe(false);
    expect(
      forDist.doorUnits[0]!.operations.every(
        (op) => op.operatorName === "فريق التصنيع المعتمد"
      )
    ).toBe(true);

    const forCust = sanitizeOrder360ForRole(ord42!, "customer");
    expect(forCust.internalComments).toEqual([]);
  });

  it("validates imported Screen 04 JSON safely without fabricating fake production history", () => {
    expect(parseImportedOrder360Json("invalid{").ok).toBe(false);
    expect(parseImportedOrder360Json(JSON.stringify({ orderId: "ORD-X" })).ok).toBe(false);

    const validJson = JSON.stringify({
      orderId: "ORD-2026-9901",
      customer: { name: "شركة الأفق التجريبية", city: "الرياض", mobile: "0551122334" },
      lines: [
        {
          lineId: "LN-01",
          quantity: 2,
          configuration: { model: "FLAT", openingWidthMm: 900, openingHeightMm: 2100 },
          pricingSnapshot: { unitTotalHalala: 180000, lineTotalHalala: 360000 },
        },
      ],
      advancePayment: { amountHalala: 100000, method: "bank_transfer" },
    });

    const parsed = parseImportedOrder360Json(validJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.order.orderCode).toBe("ORD-2026-9901");
      expect(parsed.order.doorUnits).toHaveLength(2);
      // MUST NOT fabricate fake production operations!
      expect(parsed.order.doorUnits.every((d) => d.operations.length === 0)).toBe(true);
      expect(parsed.order.payments[0]!.status).toBe("PENDING_VERIFICATION");
    }
  });

  it("reports ordered door quantity accurately from lines before approval generates individual doorUnits", () => {
    const preApprovalOrder = {
      ...ord53!,
      status: "SUBMITTED" as const,
      doorUnits: [],
      lines: [
        {
          ...ord53!.lines[0]!,
          lineId: "LN-01",
          quantity: 2,
        },
      ],
    };
    const m = computeOrder360Metrics(preApprovalOrder);
    expect(m.totalLines).toBe(1);
    expect(m.totalDoors).toBe(2);
    expect(m.readyDoors).toBe(0);
    expect(m.readinessPct).toBe(0);
  });
});
