import { describe, expect, it } from "vitest";
import { DOOR_CATALOG } from "@/data/catalog";
import {
  calculateCartSummary,
  calculateTieredQuote,
  resolvePricingTier,
} from "@/domain/wpc/pricing-engine";

describe("SINDEAN Tiered Pricing Engine", () => {
  it("resolves all 4 official volume tiers at exact boundary quantities", () => {
    expect(resolvePricingTier(1).id).toBe("retail");
    expect(resolvePricingTier(9).id).toBe("retail");
    expect(resolvePricingTier(10).id).toBe("projects");
    expect(resolvePricingTier(49).id).toBe("projects");
    expect(resolvePricingTier(50).id).toBe("contractors");
    expect(resolvePricingTier(199).id).toBe("contractors");
    expect(resolvePricingTier(200).id).toBe("distributors");
    expect(resolvePricingTier(1500).id).toBe("distributors");
  });

  it("maintains exact halala-safe accounting with 15% KSA VAT across all tiers", () => {
    const quantities = [1, 7, 15, 63, 240];

    for (const quantity of quantities) {
      const quote = calculateTieredQuote({
        doorId: "najd-classic",
        quantity,
        coreId: "acoustic-45",
        dimensionId: "100x220",
        frameId: "aluminum-concealed",
        includeInstallation: true,
        customerTrack: quantity >= 50 ? "contractor" : "homeowner",
      });

      expect(
        Number((quote.subtotalBeforeVatSar + quote.vatAmountSar).toFixed(2))
      ).toBe(quote.grandTotalSar);

      expect(
        Number(
          (quote.manufacturingSubtotalSar + quote.installationSubtotalSar).toFixed(2)
        )
      ).toBe(quote.subtotalBeforeVatSar);

      expect(quote.vatRate).toBe(0.15);
    }
  });

  it("applies progressive unit price reduction and scales installation fees down with volume", () => {
    const retail = calculateTieredQuote({
      doorId: "alula-modern",
      quantity: 5,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: true,
      customerTrack: "homeowner",
    });

    const projects = calculateTieredQuote({
      doorId: "alula-modern",
      quantity: 20,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: true,
      customerTrack: "contractor",
    });

    const contractors = calculateTieredQuote({
      doorId: "alula-modern",
      quantity: 75,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: true,
      customerTrack: "developer",
    });

    const distributors = calculateTieredQuote({
      doorId: "alula-modern",
      quantity: 250,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: true,
      customerTrack: "distributor",
    });

    expect(retail.discountPercentage).toBe(0);
    expect(projects.discountPercentage).toBe(12);
    expect(contractors.discountPercentage).toBe(22);
    expect(distributors.discountPercentage).toBe(31);

    expect(retail.effectiveUnitPriceSar).toBeGreaterThan(
      projects.effectiveUnitPriceSar
    );
    expect(projects.effectiveUnitPriceSar).toBeGreaterThan(
      contractors.effectiveUnitPriceSar
    );
    expect(contractors.effectiveUnitPriceSar).toBeGreaterThan(
      distributors.effectiveUnitPriceSar
    );

    expect(retail.installationUnitSar).toBe(180);
    expect(distributors.installationUnitSar).toBe(95);
    expect(distributors.nextTierUpsell).toBeNull();
  });

  it("calculates smart next-tier upsell doorsNeeded accurately", () => {
    const quote = calculateTieredQuote({
      doorId: "neom-aquashield",
      quantity: 8,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: false,
      customerTrack: "homeowner",
    });

    expect(quote.nextTierUpsell).not.toBeNull();
    expect(quote.nextTierUpsell?.nextTier.id).toBe("projects");
    expect(quote.nextTierUpsell?.doorsNeeded).toBe(2);
    expect(quote.nextTierUpsell?.additionalDiscountPct).toBe(12);
  });

  it("enables phased MES delivery for contractor and distributor volumes", () => {
    const small = calculateTieredQuote({
      doorId: "najd-classic",
      quantity: 4,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      includeInstallation: false,
      customerTrack: "homeowner",
    });
    const bulk = calculateTieredQuote({
      doorId: "sarawat-acoustic",
      quantity: 120,
      coreId: "project-50",
      dimensionId: "100x240",
      frameId: "aluminum-concealed",
      includeInstallation: false,
      customerTrack: "developer",
    });

    expect(small.leadTime.phasedDeliveryEligible).toBe(false);
    expect(bulk.leadTime.phasedDeliveryEligible).toBe(true);
    expect(bulk.leadTime.minDays).toBeGreaterThan(small.leadTime.minDays);
  });

  it("aggregates mixed door models in Combined Quote Cart to unlock higher volume tier", () => {
    const summary = calculateCartSummary([
      {
        itemKey: "najd-1",
        doorId: "najd-classic",
        finishId: "natural-oak",
        coreId: "standard-45",
        dimensionId: "90x210",
        frameId: "wpc-standard",
        includeInstallation: false,
        quantity: 30,
      },
      {
        itemKey: "neom-1",
        doorId: "neom-aquashield",
        finishId: "alabaster-white",
        coreId: "standard-45",
        dimensionId: "90x210",
        frameId: "wpc-standard",
        includeInstallation: false,
        quantity: 25,
      },
    ]);

    // 30 + 25 = 55 doors => unlocks Contractors tier (-22%) for BOTH models
    expect(summary.totalDoors).toBe(55);
    expect(summary.appliedTier.id).toBe("contractors");
    expect(summary.totalSavingsSar).toBeGreaterThan(0);
    expect(
      Number((summary.subtotalBeforeVatSar + summary.vatAmountSar).toFixed(2))
    ).toBe(summary.grandTotalSar);
    expect(summary.nextTierUpsell?.nextTier.id).toBe("distributors");
    expect(summary.nextTierUpsell?.doorsNeeded).toBe(145);
  });

  it("throws on unknown door model ID and guarantees catalog integrity", () => {
    expect(DOOR_CATALOG.length).toBe(6);
    expect(() =>
      calculateTieredQuote({
        doorId: "non-existent-door",
        quantity: 5,
        coreId: "standard-45",
        dimensionId: "90x210",
        frameId: "wpc-standard",
        includeInstallation: false,
        customerTrack: "homeowner",
      })
    ).toThrow(/Unknown SINDEAN door model ID/);
  });
});
