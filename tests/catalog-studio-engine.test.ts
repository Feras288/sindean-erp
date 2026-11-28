import { describe, expect, it } from "vitest";
import { buildSeededCatalogStudioData } from "../prisma/seed-catalog-studio";
import {
  DEFAULT_SANDBOX_CONFIG,
  SCENARIO_20_DOORS_PRESET,
} from "@/domain/catalog-studio/config";
import {
  buildCatalogExportBundle,
  buildCompatibilityMatrixCells,
  calculateSandboxPricing,
  computeCatalogDiff,
  computeFinishStockAvailability,
  createStandardRouting,
  evaluateBomForConfig,
  reorderRoutingStations,
  validateCatalogForPublish,
  validateCatalogImportJson,
  validateDoorConfiguration,
  validateModelRouting,
} from "@/domain/catalog-studio/engine";
import {
  evaluateBomFormula,
  parseBomFormula,
} from "@/domain/catalog-studio/formula-parser";
import type { LiveInventoryMaterialRef } from "@/domain/catalog-studio/types";

const MOCK_LIVE_INVENTORY: Record<string, LiveInventoryMaterialRef> = {
  "MAT-FILM-SW01": {
    materialId: "MAT-FILM-SW01",
    code: "MAT-FILM-SW01",
    unit: "متر مربع",
    onHand: 165,
    reserved: 15,
    available: 150,
    incomingQty: 0,
    isDecorativeFilm: true,
    finishCode: "snow_white",
    inventoryThreshold: 20,
    stockStatus: "NORMAL",
    lastMovementAt: null,
  },
  "MAT-FILM-LO02": {
    materialId: "MAT-FILM-LO02",
    code: "MAT-FILM-LO02",
    unit: "متر مربع",
    onHand: 144,
    reserved: 19,
    available: 125,
    incomingQty: 0,
    isDecorativeFilm: true,
    finishCode: "light_oak",
    inventoryThreshold: 20,
    stockStatus: "NORMAL",
    lastMovementAt: null,
  },
  "MAT-FILM-NT03": {
    materialId: "MAT-FILM-NT03",
    code: "MAT-FILM-NT03",
    unit: "متر مربع",
    onHand: 58,
    reserved: 42,
    available: 16,
    incomingQty: 50,
    isDecorativeFilm: true,
    finishCode: "natural_teak",
    inventoryThreshold: 10,
    stockStatus: "LOW_STOCK",
    lastMovementAt: null,
  },
  "MAT-FILM-CG04": {
    materialId: "MAT-FILM-CG04",
    code: "MAT-FILM-CG04",
    unit: "متر مربع",
    onHand: 84,
    reserved: 10,
    available: 74,
    incomingQty: 0,
    isDecorativeFilm: true,
    finishCode: "charcoal_gray",
    inventoryThreshold: 15,
    stockStatus: "NORMAL",
    lastMovementAt: null,
  },
  "MAT-FILM-DW05": {
    materialId: "MAT-FILM-DW05",
    code: "MAT-FILM-DW05",
    unit: "متر مربع",
    onHand: 30,
    reserved: 24,
    available: 6, // Below threshold 15 -> unavailable for new orders!
    incomingQty: 60,
    isDecorativeFilm: true,
    finishCode: "dark_walnut",
    inventoryThreshold: 15,
    stockStatus: "LOW_STOCK",
    lastMovementAt: null,
  },
};

describe("SINDEAN Catalog Studio — Safe Formula Parser, BOM, Routing, Pricing & Compatibility Engine", () => {
  it("evaluates valid arithmetic BOM formulas and strictly rejects unknown vars, JS injection, div-by-zero, and negative outputs (Scenarios 7 & 8)", () => {
    const vars = {
      door_count: 20,
      width_mm: 900,
      height_mm: 2100,
      wall_thickness_mm: 150,
      waste_rate: 0.08,
      leaf_area_sqm: 1.89,
    };

    expect(evaluateBomFormula("door_count * 4", vars).value).toBe(80);
    expect(
      evaluateBomFormula("door_count * (2 * width_mm + 2 * height_mm) / 1000", vars)
        .value
    ).toBeCloseTo(120, 4);
    expect(evaluateBomFormula("ceil(door_count * 1.2)", vars).value).toBe(24);
    expect(evaluateBomFormula("min(10, max(3, door_count))", vars).value).toBe(10);

    // Scenario 7: unknown variable rejected with clear Arabic error
    const unknownVar = parseBomFormula("door_count * secret_multiplier");
    expect(unknownVar.valid).toBe(false);
    expect(unknownVar.errorCode).toBe("UNKNOWN_VARIABLE");

    // Scenario 8: JavaScript code injection payloads strictly rejected without execution
    const payloads = [
      "alert(1)",
      "window.location='https://evil.test'",
      "eval('2+2')",
      "(() => { return 10; })()",
      "door_count; process.exit(1)",
      "constructor.constructor('return 1')()",
    ];
    for (const p of payloads) {
      const res = evaluateBomFormula(p, vars);
      expect(res.valid).toBe(false);
      expect(res.value).toBeNull();
    }

    // Division by zero & negative results rejected
    expect(evaluateBomFormula("door_count / 0", vars).errorCode).toBe("DIV_BY_ZERO");
    expect(evaluateBomFormula("door_count * -2", vars).errorCode).toBe(
      "NEGATIVE_RESULT"
    );
  });

  it("matches exact 20-door BOM benchmark (20 locks, 80 hinges, 108 architraves with 8% waste, 126m rubber with 5% waste) and NEVER double-applies waste (Scenarios 2, 3, 4, 5, 6, 14, 15)", () => {
    const seeded = buildSeededCatalogStudioData();
    const bom20 = evaluateBomForConfig(seeded.v2Snapshot, SCENARIO_20_DOORS_PRESET);
    expect(bom20.hasBlockingErrors).toBe(false);

    const byMat = new Map(bom20.aggregated.map((a) => [a.materialCode, a]));
    expect(byMat.get("MAT-LOCK-001")).toMatchObject({
      baseQty: 20,
      wasteQty: 0,
      totalQty: 20,
    });
    expect(byMat.get("MAT-HINGE-001")).toMatchObject({
      baseQty: 80,
      wasteQty: 0,
      totalQty: 80,
    });
    expect(byMat.get("MAT-ARCH-001")).toMatchObject({
      baseQty: 100,
      wasteQty: 8,
      totalQty: 108,
    });
    expect(byMat.get("MAT-RUBBER-001")).toMatchObject({
      baseQty: 120,
      wasteQty: 6,
      totalQty: 126,
    });

    // Scenario 2: Changing width 900 -> 1000 updates dimension-based decorative film BOM dynamically
    const film900 = byMat.get("MAT-FILM-LO02")!.baseQty;
    const bomWide = evaluateBomForConfig(seeded.v2Snapshot, {
      ...SCENARIO_20_DOORS_PRESET,
      widthMm: 1000,
    });
    const film1000 = bomWide.aggregated.find(
      (a) => a.materialCode === "MAT-FILM-LO02"
    )!.baseQty;
    expect(film1000).toBeGreaterThan(film900);

    // Scenario 3 & 14 & 15: Switching finish, lock, or frame switches the linked material without accumulating the old one!
    const switched = evaluateBomForConfig(seeded.v2Snapshot, {
      ...DEFAULT_SANDBOX_CONFIG,
      finishCode: "natural_teak",
      lockCode: "LOCK-SPEC",
      frameCode: "FRM-WIDE",
      doorCount: 5,
    });
    const switchedCodes = new Set(switched.aggregated.map((a) => a.materialCode));
    expect(switchedCodes.has("MAT-FILM-NT03")).toBe(true);
    expect(switchedCodes.has("MAT-FILM-LO02")).toBe(false);
    expect(switchedCodes.has("MAT-LOCK-SPEC")).toBe(true);
    expect(switchedCodes.has("MAT-LOCK-001")).toBe(false);
    expect(switchedCodes.has("MAT-FRAME-WIDE")).toBe(true);
    expect(switchedCodes.has("MAT-FRAME-001")).toBe(false);

    // Anti-double-waste guard: if formula references `waste_rate`, external waste MUST be 0!
    const customSnap = structuredClone(seeded.v2Snapshot);
    const archRule = customSnap.bomRules.find((r) => r.id === "RULE-ARCH-BOTH")!;
    archRule.formula = "door_count * 5 * (1 + waste_rate)";
    const antiDoubleBom = evaluateBomForConfig(customSnap, SCENARIO_20_DOORS_PRESET);
    const archLine = antiDoubleBom.aggregated.find((a) => a.materialCode === "MAT-ARCH-001")!;
    expect(archLine.wasteQty).toBe(0);
    expect(archLine.totalQty).toBe(108);
  });

  it("calculates exact reference pricing 850 + 80 + 45 + 120 = 1,095 SAR before VAT + single 15% VAT", () => {
    const seeded = buildSeededCatalogStudioData();
    const pricing = calculateSandboxPricing(seeded.v2Snapshot, {
      ...DEFAULT_SANDBOX_CONFIG,
      modelCode: "FLAT", // 850.00
      finishCode: "light_oak", // +80.00
      lockCode: "LOCK-SPEC", // +45.00
      frameCode: "FRM-WIDE", // +120.00
      architraveCode: "TRM-BOTH", // +0.00
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 200,
      doorCount: 1,
    });
    expect(pricing.subtotalBeforeVatHalala).toBe(109500); // 1,095.00 SAR
    expect(pricing.vatHalala).toBe(16425); // 15% applied ONCE = 164.25 SAR
    expect(pricing.grandTotalHalala).toBe(125925); // 1,259.25 SAR
    expect(pricing.hasNegativePriceError).toBe(false);
  });

  it("validates canonical 5-station routing, rejects invalid station order / packaging not last, and keeps QC independent (Scenario 9)", () => {
    const std = createStandardRouting("FLAT");
    expect(validateModelRouting(std).isValid).toBe(true);
    expect(std.independentQcRequired).toBe(true);

    // Drag CUTTING before CLADDING -> invalid dependency!
    const swapped = reorderRoutingStations(std, 1, 0, "مدير", new Date().toISOString());
    const swappedRes = validateModelRouting(swapped);
    expect(swappedRes.isValid).toBe(false);
    expect(swappedRes.violatingStations).toContain("CLADDING");

    // Drag PACKAGING to index 0 -> strictly blocked!
    const packFirst = reorderRoutingStations(std, 4, 0, "مدير", new Date().toISOString());
    const packRes = validateModelRouting(packFirst);
    expect(packRes.isValid).toBe(false);
    expect(packRes.violatingStations).toContain("PACKAGING");
  });

  it("strictly separates Technical Compatibility (GLASS-S x dark_walnut) from Warehouse Availability (FLAT x dark_walnut) (Scenarios 11, 12, 13)", () => {
    const seeded = buildSeededCatalogStudioData();
    const cells = buildCompatibilityMatrixCells(
      seeded.v2Snapshot,
      seeded.v2Snapshot,
      MOCK_LIVE_INVENTORY
    );

    // GLASS-S x dark_walnut -> INCOMPATIBLE_TECHNICAL
    const glassWalnut = cells.find(
      (c) => c.modelCode === "GLASS-S" && c.finishCode === "dark_walnut"
    )!;
    expect(glassWalnut.visualState).toBe("INCOMPATIBLE_TECHNICAL");
    expect(glassWalnut.technicalCompatible).toBe(false);

    const glassWalnutVal = validateDoorConfiguration(
      seeded.v2Snapshot,
      { ...DEFAULT_SANDBOX_CONFIG, modelCode: "GLASS-S", finishCode: "dark_walnut" },
      MOCK_LIVE_INVENTORY
    );
    expect(glassWalnutVal.isValid).toBe(false);
    expect(glassWalnutVal.blockingCount).toBeGreaterThan(0);

    // FLAT x dark_walnut -> Technically compatible, but low stock (6 < 15)!
    const flatWalnut = cells.find(
      (c) => c.modelCode === "FLAT" && c.finishCode === "dark_walnut"
    )!;
    expect(flatWalnut.visualState).toBe("COMPATIBLE_UNAVAILABLE_STOCK");
    expect(flatWalnut.technicalCompatible).toBe(true);
    expect(flatWalnut.stockAvailable).toBe(false);

    // Scenario 13: Changing threshold from 15 -> 5 makes dark_walnut available WITHOUT changing physical On-Hand (30)!
    const walnutFinish = structuredClone(
      seeded.v2Snapshot.finishes.find((f) => f.code === "dark_walnut")!
    );
    walnutFinish.customerAvailabilityThreshold = 5;
    const availAfterThreshold = computeFinishStockAvailability(
      walnutFinish,
      MOCK_LIVE_INVENTORY
    );
    expect(availAfterThreshold.availableForNewOrders).toBe(true);
    expect(availAfterThreshold.onHand).toBe(30); // Unchanged!
  });

  it("blocks publishing when a material used by an active BOM rule is archived (Scenario 17) and validates export/import roundtrip (Scenario 21)", () => {
    const seeded = buildSeededCatalogStudioData();
    const draft = structuredClone(seeded.draftV3Snapshot);

    // Archive MAT-HINGE-001 while RULE-HINGES is still ACTIVE -> MUST block publish!
    const hingeMat = draft.materials.find((m) => m.id === "MAT-HINGE-001")!;
    hingeMat.status = "ARCHIVED";
    const errs = validateCatalogForPublish(draft, seeded.v2Snapshot);
    expect(
      errs.some((e) => e.severity === "blocking" && e.entityType === "BOM_RULE")
    ).toBe(true);

    // Diff & Export/Import roundtrip check (Scenario 21)
    const diff = computeCatalogDiff(seeded.v2Snapshot, seeded.draftV3Snapshot);
    expect(diff.totalChanges).toBeGreaterThanOrEqual(2);

    const bundle = buildCatalogExportBundle({
      exportedAt: new Date().toISOString(),
      currentPublishedVersion: "CAT-V2",
      includesDraft: true,
      publishedSnapshot: seeded.v2Snapshot,
      draftSnapshot: seeded.draftV3Snapshot,
      versions: [],
      auditEvents: [],
    });
    const preview = validateCatalogImportJson(
      JSON.stringify(bundle),
      seeded.v2Snapshot,
      seeded.draftV3Snapshot
    );
    expect(preview.valid).toBe(true);
    expect(preview.counts.models).toBe(seeded.draftV3Snapshot.models.length);
    expect(preview.conflicts).toHaveLength(0);
  });
});
