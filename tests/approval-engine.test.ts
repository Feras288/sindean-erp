import { describe, expect, it } from "vitest";
import {
  buildSeededApprovalOrders,
  SEEDED_APPROVAL_MATERIALS,
} from "../prisma/seed-approval";
import {
  buildApprovalExportPayload,
  calculateOrderBomAndAvailability,
  evaluateApprovalReadiness,
  evaluateOrderTechnicalRules,
  evaluatePaymentStatus,
  parseImportedApprovalOrderJson,
  roundMaterialQuantity,
} from "@/domain/approval/engine";

describe("SINDEAN Order Review & Approval Domain Engine (Screen 07)", () => {
  const orders = buildSeededApprovalOrders(new Date("2026-11-22T18:00:00Z"));
  const byCode = (code: string) => orders.find((o) => o.orderCode === code)!;

  it("matches exact Section 13 reference BOM for 20-door ORD-2026-0051 (108 architraves vs 90 avail = 18 shortage, 126m rubber)", () => {
    const ord51 = byCode("ORD-2026-0051");
    const bom = calculateOrderBomAndAvailability(ord51.lines, SEEDED_APPROVAL_MATERIALS);

    const locks = bom.requirements.find((r) => r.materialCode === "MAT-LOCK-STD")!;
    const hinges = bom.requirements.find((r) => r.materialCode === "MAT-HINGE-HD")!;
    const arch = bom.requirements.find((r) => r.materialCode === "MAT-ARCH-WPC")!;
    const rubber = bom.requirements.find((r) => r.materialCode === "MAT-RUBBER-SEAL")!;

    expect(locks.baseQuantity).toBe(20);
    expect(locks.wasteQuantity).toBe(0);
    expect(locks.totalRequired).toBe(20);
    expect(locks.shortageQuantity).toBe(0);

    expect(hinges.baseQuantity).toBe(80);
    expect(hinges.wasteQuantity).toBe(0);
    expect(hinges.totalRequired).toBe(80);
    expect(hinges.shortageQuantity).toBe(0);

    expect(arch.baseQuantity).toBe(100);
    expect(arch.wasteQuantity).toBe(8);
    expect(arch.totalRequired).toBe(108);
    expect(arch.availableForAllocation).toBe(90);
    expect(arch.shortageQuantity).toBe(18);
    expect(arch.status).toBe("SHORTAGE");

    expect(rubber.baseQuantity).toBe(120);
    expect(rubber.wasteQuantity).toBe(6);
    expect(rubber.totalRequired).toBe(126);
    expect(rubber.shortageQuantity).toBe(0);

    expect(bom.shortageMaterialsCount).toBe(1);
    expect(bom.overallStatus).toBe("PARTIAL_SHORTAGE");

    // Verify Math.ceil piece rounding never under-allocates
    expect(roundMaterialQuantity(4.01, true)).toBe(5);
    expect(roundMaterialQuantity(1.24, false)).toBe(1.3);

    // Verify dynamic recalculation when custom waste rate changes to 10%
    const bom10 = calculateOrderBomAndAvailability(ord51.lines, SEEDED_APPROVAL_MATERIALS, {
      "MAT-ARCH-WPC": 0.1,
    });
    expect(bom10.requirements.find((r) => r.materialCode === "MAT-ARCH-WPC")!.totalRequired).toBe(110);
  });

  it("evaluates Scenario 3 (ORD-2026-0054) as AVAILABLE stock with near-max 1150mm unusual-dimension warning", () => {
    const ord54 = byCode("ORD-2026-0054");
    const tech = evaluateOrderTechnicalRules(ord54.lines);
    const bom = calculateOrderBomAndAvailability(ord54.lines, SEEDED_APPROVAL_MATERIALS);
    const pay = evaluatePaymentStatus(ord54.paymentSummary, false);
    const readiness = evaluateApprovalReadiness(ord54, tech, bom, pay, "factory_manager");

    expect(tech.totalBlockingErrors).toBe(0);
    expect(tech.totalWarnings).toBe(1);
    expect(tech.unusualDimensions).toHaveLength(1);
    expect(tech.unusualDimensions[0]?.enteredValueAr).toBe("1150 مم");
    expect(bom.overallStatus).toBe("AVAILABLE");
    expect(readiness.canManagerApproveClean).toBe(true);
    expect(readiness.canManagerApproveWithShortage).toBe(false);
  });

  it("enforces Scenario 7 blocking technical rules (1300mm + dark_walnut GLASS-S) and prevents shortage-override", () => {
    const ord56 = byCode("ORD-2026-0056");
    const tech = evaluateOrderTechnicalRules(ord56.lines);
    const bom = calculateOrderBomAndAvailability(ord56.lines, SEEDED_APPROVAL_MATERIALS);
    const pay = evaluatePaymentStatus(ord56.paymentSummary, false);

    expect(tech.totalBlockingErrors).toBe(2);
    const fmReadiness = evaluateApprovalReadiness(ord56, tech, bom, pay, "factory_manager");
    const coordReadiness = evaluateApprovalReadiness(ord56, tech, bom, pay, "coordinator");

    expect(fmReadiness.canManagerApproveClean).toBe(false);
    expect(fmReadiness.canManagerApproveWithShortage).toBe(false);
    expect(coordReadiness.canCoordinatorForward).toBe(false);
    expect(coordReadiness.canCoordinatorRequestCorrection).toBe(true);
  });

  it("enforces Scenario 6 payment invariant: unconfirmed cash_with_rep never reduces unpaid balance and holds production under deposit policy", () => {
    const ord57 = byCode("ORD-2026-0057");
    const payNoPolicy = evaluatePaymentStatus(ord57.paymentSummary, false);
    expect(payNoPolicy.confirmedPaidHalala).toBe(0);
    expect(payNoPolicy.pendingPaymentsHalala).toBe(500000);
    expect(payNoPolicy.unpaidBalanceHalala).toBe(ord57.paymentSummary.totalHalala);
    expect(payNoPolicy.hasUnconfirmedCashWithRep).toBe(true);
    expect(payNoPolicy.depositSatisfiedForProduction).toBe(true);

    const payWithPolicy = evaluatePaymentStatus(ord57.paymentSummary, true);
    expect(payWithPolicy.depositSatisfiedForProduction).toBe(false);
    expect(payWithPolicy.productionPaymentHoldNoteAr).toContain("النقد المسجل مع المندوب");
  });

  it("validates imported Screen 04 JSON cleanly and builds consistent export payload (Scenario 10)", () => {
    expect(parseImportedApprovalOrderJson("{broken").ok).toBe(false);
    const valid = parseImportedApprovalOrderJson(
      JSON.stringify({
        orderId: "ORD-2026-9950",
        status: "AWAITING_APPROVAL",
        customer: { name: "شركة النور الهندسية", mobile: "0551122334", city: "الرياض" },
        lines: [
          {
            lineId: "LN-01",
            quantity: 3,
            configuration: { model: "FLAT", openingWidthMm: 900, openingHeightMm: 2100 },
            pricingSnapshot: { unitTotalHalala: 175000, lineTotalHalala: 525000 },
          },
        ],
      })
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      const bom = calculateOrderBomAndAvailability(valid.order.lines, SEEDED_APPROVAL_MATERIALS);
      const exported = buildApprovalExportPayload(valid.order, bom);
      expect(exported.orderId).toBe("ORD-2026-9950");
      expect(exported.inventoryCheckSummary.totalMaterials).toBe(4);
    }
  });
});
