import { describe, expect, it } from "vitest";
import { DEFAULT_DOOR_CONFIG } from "@/domain/cpq/config";
import { computeDoorGeometry } from "@/domain/cpq/geometry";
import {
  calculateLineBom,
  evaluateDraft,
  evaluateOrderLine,
} from "@/domain/cpq/pricing-bom";
import {
  evaluateBulkRows,
  parseBulkPasteText,
} from "@/domain/cpq/bulk-parser";
import {
  CPQ_DEMO_SCENARIOS,
  parseImportedDraftJson,
} from "@/domain/cpq/demo-scenarios";
import { validateDraftForReview } from "@/domain/cpq/validator";
import type { CpqOrderLine } from "@/domain/cpq/types";

describe("SINDEAN CPQ Domain Engine — Geometry, Validation, Pricing, BOM & Bulk", () => {
  it("computes distinct aspect ratios and net leaf deductions for 900x2100 vs 1200x2100", () => {
    const g900 = computeDoorGeometry({
      ...DEFAULT_DOOR_CONFIG,
      openingWidthMm: 900,
      openingHeightMm: 2100,
      frameOption: "with_frame",
    });
    const g1200 = computeDoorGeometry({
      ...DEFAULT_DOOR_CONFIG,
      openingWidthMm: 1200,
      openingHeightMm: 2100,
      frameOption: "with_frame",
    });

    expect(g900.aspectRatio).toBeLessThan(g1200.aspectRatio);
    expect(g900.netLeafWidthMm).toBeLessThan(900);
    expect(g900.netLeafHeightMm).toBeLessThan(2100);
    expect(g1200.netLeafWidthMm - g900.netLeafWidthMm).toBe(300);
  });

  it("matches canonical reference BOM for valid 900x2100 FLAT door and adapts dynamically", () => {
    const baseLine: CpqOrderLine = {
      lineId: "LN-01",
      quantity: 3,
      locationNote: "غرفة نوم",
      notes: "",
      configuration: {
        ...DEFAULT_DOOR_CONFIG,
        openingWidthMm: 900,
        openingHeightMm: 2100,
        model: "FLAT",
        color: "light_oak",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    };

    const bom = calculateLineBom(baseLine);
    expect(bom.find((i) => i.code === "BOM-HINGE")?.qtyPerUnit).toBe(4);
    expect(bom.find((i) => i.code === "BOM-ARCHITRAVE")?.qtyPerUnit).toBe(5);
    expect(bom.find((i) => i.code === "BOM-RUBBER")?.qtyPerUnit).toBe(6);
    expect(bom.find((i) => i.code === "BOM-RUBBER")?.qtyForLine).toBe(18);
    expect(bom.find((i) => i.code === "BOM-GLASS-FROSTED")).toBeUndefined();

    // Removing architraves excludes them from BOM; switching to GLASS-S adds frosted glass unit
    const modifiedBom = calculateLineBom({
      ...baseLine,
      configuration: {
        ...baseLine.configuration,
        model: "GLASS-S",
        color: "snow_white",
        architraveOption: "none",
      },
    });
    expect(modifiedBom.find((i) => i.code === "BOM-ARCHITRAVE")).toBeUndefined();
    expect(modifiedBom.find((i) => i.code === "BOM-GLASS-FROSTED")?.qtyPerUnit).toBe(1);
  });

  it("enforces all 5 mandatory Demo Scenarios via real engine evaluation (including Dual Violation)", () => {
    // Scenario 1: Empty Order
    const s1 = CPQ_DEMO_SCENARIOS.find((s) => s.id === "empty_order")!.buildDraft("coordinator");
    const eval1 = evaluateDraft(s1);
    expect(eval1.totalLines).toBe(0);
    expect(eval1.grandTotalHalala).toBe(0);
    expect(validateDraftForReview(s1, {}).canProceedToReview).toBe(false);

    // Scenario 2: Valid Door
    const s2 = CPQ_DEMO_SCENARIOS.find((s) => s.id === "valid_door")!.buildDraft("coordinator");
    const eval2 = evaluateDraft(s2);
    expect(eval2.totalBlockingCount).toBe(0);
    expect(eval2.subtotalHalala).toBeGreaterThan(0);
    expect(eval2.vatHalala).toBe(Math.round(eval2.subtotalHalala * 0.15));
    expect(eval2.grandTotalHalala).toBe(eval2.subtotalHalala + eval2.vatHalala);
    const map2 = Object.fromEntries(
      Object.entries(eval2.lineEvaluations).map(([k, v]) => [k, v.messages])
    );
    expect(validateDraftForReview(s2, map2).canProceedToReview).toBe(true);

    // Scenario 3: Invalid Width (1300mm)
    const s3 = CPQ_DEMO_SCENARIOS.find((s) => s.id === "invalid_width")!.buildDraft("coordinator");
    const eval3 = evaluateDraft(s3);
    expect(eval3.totalBlockingCount).toBe(1);
    expect(eval3.lineEvaluations["LN-01"]!.messages.some((m) => m.code === "WIDTH_ABOVE_MAX")).toBe(true);

    // Scenario 4: GLASS-S + dark_walnut conflict preserved without auto-swap
    const s4 = CPQ_DEMO_SCENARIOS.find((s) => s.id === "model_color_conflict")!.buildDraft("coordinator");
    const eval4 = evaluateDraft(s4);
    expect(s4.lines[0]!.configuration.color).toBe("dark_walnut");
    expect(eval4.totalBlockingCount).toBe(1);
    expect(
      eval4.lineEvaluations["LN-01"]!.messages.some((m) => m.code === "MODEL_COLOR_INCOMPATIBLE")
    ).toBe(true);

    // Scenario 5: Dual Violation (1300mm + GLASS-S + dark_walnut)
    const s5 = CPQ_DEMO_SCENARIOS.find((s) => s.id === "dual_violation")!.buildDraft("coordinator");
    const eval5 = evaluateDraft(s5);
    expect(eval5.totalBlockingCount).toBe(2);

    // Fixing only width leaves color conflict active!
    const fixedWidthOnly: CpqOrderLine = {
      ...s5.lines[0]!,
      configuration: { ...s5.lines[0]!.configuration, openingWidthMm: 900 },
    };
    const evalAfterOneFix = evaluateOrderLine(fixedWidthOnly);
    expect(evalAfterOneFix.blockingCount).toBe(1);
    expect(
      evalAfterOneFix.messages.some((m) => m.code === "MODEL_COLOR_INCOMPATIBLE")
    ).toBe(true);
  });

  it("parses bulk pasted TSV/CSV rows and preserves invalid rows with unified engine errors", () => {
    const pasted = [
      "العرض\tالارتفاع\tالجدار\tالموديل\tاللون\tالاتجاه\tالكمية\tالموقع",
      "900\t2100\t150\tFLAT\tبلوط فاتح\tيمين دفع\t4\tغرف النوم",
      "1300\t2100\t150\tGLASS-S\tجوز داكن\tيسار سحب\t2\tالقاعة الكبرى",
    ].join("\n");

    const rows = parseBulkPasteText(pasted);
    expect(rows).toHaveLength(2);
    const evaluated = evaluateBulkRows(rows);
    expect(evaluated[0]!.evaluation.blockingCount).toBe(0);
    expect(evaluated[1]!.evaluation.blockingCount).toBe(2);
  });

  it("rejects malformed imported draft JSON safely without throwing", () => {
    const bad1 = parseImportedDraftJson("{not valid json");
    expect(bad1.ok).toBe(false);

    const bad2 = parseImportedDraftJson(JSON.stringify({ draftId: "X" }));
    expect(bad2.ok).toBe(false);

    const validDraft = CPQ_DEMO_SCENARIOS.find((s) => s.id === "reference_ord_0042")!.buildDraft("sales_rep");
    const good = parseImportedDraftJson(JSON.stringify(validDraft));
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.draft.lines).toHaveLength(3);
      expect(good.draft.lines.reduce((acc, l) => acc + l.quantity, 0)).toBe(12);
    }
  });

  it("supports Double Leaf (1200–1800mm) geometry, BOM, pricing, and opt-in quick fix from 1300mm single width", () => {
    // 1300mm single door stays blocking and proposes opt-in Double Leaf conversion
    const single1300: CpqOrderLine = {
      lineId: "LN-01",
      quantity: 1,
      locationNote: "مدخل المجلس",
      notes: "",
      configuration: {
        ...DEFAULT_DOOR_CONFIG,
        leafType: "single",
        openingWidthMm: 1300,
        openingHeightMm: 2200,
      },
    };
    const evalSingle = evaluateOrderLine(single1300);
    const widthErr = evalSingle.messages.find((m) => m.code === "WIDTH_ABOVE_MAX");
    expect(widthErr).toBeDefined();
    expect(widthErr?.quickFixPatch).toEqual({ leafType: "double" });

    // Converting explicitly to Double Leaf validates cleanly, doubles hinges, adds flush bolts & astragal, and doubles GLASS-S inserts
    const double1600: CpqOrderLine = {
      ...single1300,
      configuration: {
        ...single1300.configuration,
        leafType: "double",
        openingWidthMm: 1600,
        model: "GLASS-S",
        color: "snow_white",
      },
    };
    const evalDouble = evaluateOrderLine(double1600);
    expect(evalDouble.blockingCount).toBe(0);
    expect(evalDouble.geometry.leafCount).toBe(2);
    expect(evalDouble.geometry.singleLeafWidthMm).toBeLessThan(800);
    expect(evalDouble.pricing.doubleLeafHalala).toBe(78000);
    expect(evalDouble.bom.find((i) => i.code === "BOM-HINGE")?.qtyPerUnit).toBe(8);
    expect(evalDouble.bom.find((i) => i.code === "BOM-FLUSH-BOLT")?.qtyPerUnit).toBe(1);
    expect(evalDouble.bom.find((i) => i.code === "BOM-ASTRAGAL")?.qtyPerUnit).toBe(1);
    expect(evalDouble.bom.find((i) => i.code === "BOM-GLASS-FROSTED")?.qtyPerUnit).toBe(2);
  });
});
