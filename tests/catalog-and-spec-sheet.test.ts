import { describe, expect, it } from "vitest";
import { GET as catalogGet } from "@/app/api/catalog/route";
import { GET as specSheetGet } from "@/app/api/products/[slug]/spec-sheet/route";
import { DOOR_CATALOG } from "@/data/catalog";
import {
  DEFAULT_CATALOG_FILTERS,
  filterAndSortCatalog,
} from "@/domain/wpc/catalog-filters";
import { calculateTieredQuote } from "@/domain/wpc/pricing-engine";

describe("SINDEAN Advanced Catalog Filters & API", () => {
  it("filters by acoustic dB, thickness, finish swatch, and search query accurately", () => {
    const highAcoustic = filterAndSortCatalog({
      ...DEFAULT_CATALOG_FILTERS,
      minAcousticDb: 37,
    });
    expect(highAcoustic.map((r) => r.door.id).sort()).toEqual([
      "sarawat-acoustic",
      "tuwaiq-frameless",
    ]);

    const thick50 = filterAndSortCatalog({
      ...DEFAULT_CATALOG_FILTERS,
      minThicknessMm: 50,
    });
    expect(thick50).toHaveLength(1);
    expect(thick50[0]?.door.id).toBe("sarawat-acoustic");

    const bySku = filterAndSortCatalog({
      ...DEFAULT_CATALOG_FILTERS,
      query: "SND-DRY-45",
    });
    expect(bySku).toHaveLength(1);
    expect(bySku[0]?.door.id).toBe("diriyah-cnc");

    const byFinish = filterAndSortCatalog({
      ...DEFAULT_CATALOG_FILTERS,
      finishId: "desert-teak",
    });
    expect(byFinish.length).toBeGreaterThanOrEqual(2);
    expect(
      byFinish.every((r) =>
        r.door.finishes.some((swatch) => swatch.id === "desert-teak")
      )
    ).toBe(true);
  });

  it("projects live tiered prices and sorts cleanly across all sort options", () => {
    const qty60Sorted = filterAndSortCatalog({
      ...DEFAULT_CATALOG_FILTERS,
      targetQuantity: 60,
      sortBy: "price-asc",
    });

    expect(qty60Sorted[0]?.activeTier.id).toBe("contractors");
    for (let i = 1; i < qty60Sorted.length; i += 1) {
      expect(qty60Sorted[i]!.unitPriceAtQtySar).toBeGreaterThanOrEqual(
        qty60Sorted[i - 1]!.unitPriceAtQtySar
      );
    }
    expect(qty60Sorted[0]!.savingsAtQtySar).toBeGreaterThan(0);

    const acousticSorted = filterAndSortCatalog({
      ...DEFAULT_CATALOG_FILTERS,
      sortBy: "acoustic-desc",
    });
    expect(acousticSorted[0]?.door.id).toBe("sarawat-acoustic");
  });

  it("GET /api/catalog responds with filtered items & tiered pricing projection", async () => {
    const req = new Request(
      "http://localhost:3000/api/catalog?minAcousticDb=36&qty=200&sort=density-desc"
    );
    const res = await catalogGet(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.count).toBe(3);
    expect(json.items[0].door.id).toBe("sarawat-acoustic");
    expect(json.items[0].activeTier.id).toBe("distributors");
  });

  it("includes handle & wall thickness add-ons with halala-exact 15% VAT in pricing engine", () => {
    const baseQuote = calculateTieredQuote({
      doorId: "diriyah-cnc",
      quantity: 25,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      handleId: "matte-black-mag",
      wallThicknessId: "10-14cm",
      includeInstallation: false,
      customerTrack: "contractor",
    });

    const upgradedQuote = calculateTieredQuote({
      doorId: "diriyah-cnc",
      quantity: 25,
      coreId: "standard-45",
      dimensionId: "90x210",
      frameId: "wpc-standard",
      handleId: "champagne-gold-mag", // +120 SAR
      wallThicknessId: "21-26cm", // +165 SAR
      includeInstallation: false,
      customerTrack: "contractor",
    });

    expect(upgradedQuote.retailUnitManufacturingSar).toBe(
      baseQuote.retailUnitManufacturingSar + 285
    );
    expect(
      Number(
        (upgradedQuote.subtotalBeforeVatSar + upgradedQuote.vatAmountSar).toFixed(2)
      )
    ).toBe(upgradedQuote.grandTotalSar);
  });

  it("GET /api/products/[slug]/spec-sheet generates valid PDF binaries for every SINDEAN door", async () => {
    for (const door of DOOR_CATALOG) {
      const req = new Request(
        `http://localhost:3000/api/products/${door.slug}/spec-sheet?qty=50&coreId=acoustic-45&dimensionId=100x220&frameId=aluminum-concealed&handleId=brushed-bronze-mag&wallThicknessId=15-20cm&install=1`
      );
      const res = await specSheetGet(req, {
        params: Promise.resolve({ slug: door.slug }),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toContain(
        `SINDEAN-${door.sku}-SpecSheet.pdf`
      );

      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(bytes.byteLength).toBeGreaterThan(1500);
      // PDF magic signature: %PDF-
      const header = new TextDecoder().decode(bytes.slice(0, 5));
      expect(header).toBe("%PDF-");
    }
  });

  it("GET /api/products/[slug]/spec-sheet returns 404 for unknown slug", async () => {
    const req = new Request(
      "http://localhost:3000/api/products/invalid-door-slug/spec-sheet"
    );
    const res = await specSheetGet(req, {
      params: Promise.resolve({ slug: "invalid-door-slug" }),
    });
    expect(res.status).toBe(404);
  });
});
