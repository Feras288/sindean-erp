import { describe, expect, it } from "vitest";
import { buildSeededRevisionContexts } from "../prisma/seed-revisions";
import {
  buildRevisionExportJson,
  calculateRevisionBomAndInventoryImpact,
  calculateRevisionPriceImpact,
  detectConfigurationDiffs,
  evaluateProductionImpactPerDoor,
  parseImportedOrderForRevisionJson,
  validateRevisionComprehensive,
} from "@/domain/revisions/engine";
import type { EngineeringRevisionDto } from "@/domain/revisions/types";

describe("SINDEAN Screen 08 Engineering Change Management Engine", () => {
  const { orders } = buildSeededRevisionContexts(new Date("2026-11-22T20:00:00Z"));
  const ord42 = orders.find((o) => o.orderCode === "ORD-2026-0042")!;

  it("detects live field diffs, reverts to 0 diffs cleanly, and calculates Price Impact ONLY on affected doors", () => {
    const dr488 = ord42.doors.find((d) => d.doorId === "DR-000488")!;
    const before = dr488.configuration;
    const after = {
      ...before,
      openingWidthMm: 1050, // Triggers >1000mm size surcharge (+120 SAR)
      lockType: "special_heavy" as const, // +110 SAR over privacy (+165 vs +55)
    };

    const diffs = detectConfigurationDiffs(before, after);
    expect(diffs).toHaveLength(2);
    expect(diffs.map((d) => d.fieldKey)).toEqual(["openingWidthMm", "lockType"]);

    // Reverting back to original values -> 0 diffs!
    expect(detectConfigurationDiffs(before, { ...before })).toHaveLength(0);

    const price = calculateRevisionPriceImpact(
      ord42,
      ["DR-000488"],
      { "DR-000488": before },
      { "DR-000488": after }
    );
    expect(price.affectedDoorsCount).toBe(1);
    expect(price.subtotalDeltaHalala).toBe(23000); // +230.00 SAR
    expect(price.vatDeltaHalala).toBe(3450); // +34.50 SAR
    expect(price.totalDeltaInclVatHalala).toBe(26450); // +264.50 SAR
    expect(price.requiresCustomerConfirmation).toBe(true);
    expect(price.orderTotalAfterHalala).toBe(ord42.approvedTotalHalala + 26450);
  });

  it("preserves consumed PVC film (never auto-returns) and detects Scenario 8 GLASS-S stock shortage blocking resumption", () => {
    const dr488 = ord42.doors.find((d) => d.doorId === "DR-000488")!;
    const dr489 = ord42.doors.find((d) => d.doorId === "DR-000489")!;

    // Change color on DR-000488 (already consumed 4.16 m2 PVC) AND upgrade BOTH DR-000488 & DR-000489 to GLASS-S (only 1 glass available!)
    const bom = calculateRevisionBomAndInventoryImpact(
      ord42,
      ["DR-000488", "DR-000489"],
      { "DR-000488": dr488.configuration, "DR-000489": dr489.configuration },
      {
        "DR-000488": { ...dr488.configuration, color: "snow_white", model: "GLASS-S" },
        "DR-000489": { ...dr489.configuration, model: "GLASS-S" },
      }
    );

    const pvcRow = bom.rows.find((r) => r.materialCode === "MAT-PVC-FILM")!;
    expect(pvcRow.consumedQuantity).toBeGreaterThan(0);
    // Consumed PVC film on DR-000488 forces new film to be additionally required (NOT zero!)
    expect(pvcRow.additionalRequired).toBeGreaterThan(4);

    const glassRow = bom.rows.find((r) => r.materialCode === "MAT-GLASS-S")!;
    expect(glassRow.additionalRequired).toBe(2);
    expect(glassRow.availableStock).toBe(1);
    expect(glassRow.shortageQuantity).toBe(1);
    expect(bom.hasShortage).toBe(true);
  });

  it("evaluates Scenario 4 (GLASS-S + dark_walnut blocking), Scenario 5 (READY door warning), and Scenario 7 (rework station timing)", () => {
    const dr481 = ord42.doors.find((d) => d.doorId === "DR-000481")!; // READY
    const dr488 = ord42.doors.find((d) => d.doorId === "DR-000488")!; // IN_STATION

    const rev: EngineeringRevisionDto = {
      revisionKey: "ORD-2026-0042::R03",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      status: "TECH_EVALUATION",
      changeCategoryAr: "تغيير الموديل واللون",
      reasonAr: "اختبار تعارض الجوز الداكن مع الزجاج وباب جاهز",
      createdBy: "أ. ريم الشهري",
      createdByRole: "منسق الطلبات",
      createdAt: new Date().toISOString(),
      submittedAt: new Date().toISOString(),
      evaluatedBy: null,
      evaluatedAt: null,
      decidedBy: null,
      decidedAt: null,
      baseSpecVersion: "SPEC-V2",
      resultingSpecVersion: null,
      affectedDoorIds: ["DR-000481", "DR-000488"],
      beforeConfigs: {
        "DR-000481": dr481.configuration,
        "DR-000488": dr488.configuration,
      },
      proposedConfigs: {
        "DR-000481": { ...dr481.configuration, color: "natural_teak" },
        "DR-000488": {
          ...dr488.configuration,
          model: "GLASS-S",
          color: "dark_walnut", // BLOCKING incompatibility!
        },
      },
      doorTreatments: {
        "DR-000488": {
          doorId: "DR-000488",
          decision: "REWORK_FROM_STATION",
          restartStation: "CUTTING",
          decisionReasonAr: "إعادة القص والتشغيل للتكوين الجديد",
          specialActionAr: null,
        },
      },
      customerAck: { required: false, confirmed: false, confirmedBy: null, confirmedAt: null, noteAr: null },
      historicalSummary: null,
      returnOrRejectReasonAr: null,
      auditEvents: [],
    };

    const price = calculateRevisionPriceImpact(ord42, rev.affectedDoorIds, rev.beforeConfigs, rev.proposedConfigs);
    const bom = calculateRevisionBomAndInventoryImpact(ord42, rev.affectedDoorIds, rev.beforeConfigs, rev.proposedConfigs);
    const prod = evaluateProductionImpactPerDoor(ord42, rev.affectedDoorIds, rev.beforeConfigs, rev.proposedConfigs, rev.doorTreatments, bom);

    // DR-000488 rework from CUTTING repeats CUTTING(12) + AUTO_LINE(18) + FRAMES(15) + PACKAGING(10) + QC(10) = 65 min!
    const eval488 = prod.perDoor.find((d) => d.doorId === "DR-000488")!;
    expect(eval488.repeatedStations).toEqual(["CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"]);
    expect(eval488.estimatedAdditionalMinutes).toBe(65);

    const checks = validateRevisionComprehensive({
      order: ord42,
      revision: rev,
      priceImpact: price,
      materialImpact: bom,
      productionImpact: prod,
      checkProductionPlans: true,
    });

    // Multi-message validator returns ALL issues simultaneously!
    expect(checks.some((c) => c.id.includes("MODEL_COLOR_INCOMPATIBLE"))).toBe(true);
    expect(checks.some((c) => c.id === "ready-warn-DR-000481")).toBe(true);
    expect(checks.some((c) => c.id === "missing-plan-DR-000481")).toBe(true);

    // Export consistency check
    const exported = buildRevisionExportJson({
      order: ord42,
      revision: rev,
      priceImpact: price,
      materialImpact: bom,
      productionImpact: prod,
    });
    expect(exported.revisionCode).toBe("R03");
    expect(exported.affectedDoorIds).toEqual(["DR-000481", "DR-000488"]);
  });

  it("imports valid Screen 07 JSON cleanly without fabricating fake production history", () => {
    expect(parseImportedOrderForRevisionJson("bad{").ok).toBe(false);
    const ok = parseImportedOrderForRevisionJson(
      JSON.stringify({
        orderCode: "ORD-2026-8801",
        customer: { name: "شركة البنيان الحديث", mobile: "0551122334", city: "الرياض" },
        generatedDoorUnits: [
          {
            doorId: "DR-000901",
            lineId: "LN-01",
            approvedConfiguration: { model: "FLAT", color: "light_oak", openingWidthMm: 900, openingHeightMm: 2100 },
          },
        ],
      })
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.order.orderCode).toBe("ORD-2026-8801");
      expect(ok.order.doors[0]?.status).toBe("WAITING_PRODUCTION");
      expect(ok.order.doors[0]?.completedStations).toEqual([]);
    }
  });
});
