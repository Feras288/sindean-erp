import { DOOR_CATALOG } from "@/data/catalog";
import { getTierUnitPriceForDoor, resolvePricingTier } from "./pricing-engine";
import type {
  CatalogFilterState,
  DoorModel,
  PricingTier,
} from "./types";

export interface CatalogDoorProjection {
  door: DoorModel;
  activeTier: PricingTier;
  unitPriceAtQtySar: number;
  totalPriceBeforeVatSar: number;
  savingsAtQtySar: number;
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilterState = {
  query: "",
  category: "all",
  minAcousticDb: null,
  minThicknessMm: null,
  finishId: null,
  maxRetailPriceSar: null,
  targetQuantity: 1,
  sortBy: "featured",
};

export function filterAndSortCatalog(
  filters: CatalogFilterState,
  sourceDoors: DoorModel[] = DOOR_CATALOG
): CatalogDoorProjection[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const safeQty = Math.min(5000, Math.max(1, Math.floor(filters.targetQuantity || 1)));
  const activeTier = resolvePricingTier(safeQty);

  const filtered = sourceDoors.filter((door) => {
    if (
      filters.category !== "all" &&
      door.category !== filters.category &&
      !door.secondaryTags.includes(filters.category)
    ) {
      return false;
    }

    if (
      filters.minAcousticDb !== null &&
      door.specs.acousticRatingDb < filters.minAcousticDb
    ) {
      return false;
    }

    if (
      filters.minThicknessMm !== null &&
      door.specs.thicknessMm < filters.minThicknessMm
    ) {
      return false;
    }

    if (
      filters.finishId !== null &&
      !door.finishes.some((swatch) => swatch.id === filters.finishId)
    ) {
      return false;
    }

    if (
      filters.maxRetailPriceSar !== null &&
      door.baseRetailPriceSar > filters.maxRetailPriceSar
    ) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = [
        door.name.ar,
        door.name.en,
        door.subtitle.ar,
        door.subtitle.en,
        door.sku,
        door.slug,
        door.idealFor.ar,
        door.idealFor.en,
        ...door.finishes.flatMap((f) => [f.name.ar, f.name.en, f.code]),
      ]
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });

  const projected: CatalogDoorProjection[] = filtered.map((door) => {
    const unitPriceAtQtySar = getTierUnitPriceForDoor(
      door.baseRetailPriceSar,
      activeTier
    );
    const totalPriceBeforeVatSar = Number(
      (unitPriceAtQtySar * safeQty).toFixed(2)
    );
    const retailTotal = Number((door.baseRetailPriceSar * safeQty).toFixed(2));
    const savingsAtQtySar = Number(
      Math.max(0, retailTotal - totalPriceBeforeVatSar).toFixed(2)
    );

    return {
      door,
      activeTier,
      unitPriceAtQtySar,
      totalPriceBeforeVatSar,
      savingsAtQtySar,
    };
  });

  projected.sort((a, b) => {
    switch (filters.sortBy) {
      case "price-asc":
        return a.unitPriceAtQtySar - b.unitPriceAtQtySar;
      case "price-desc":
        return b.unitPriceAtQtySar - a.unitPriceAtQtySar;
      case "acoustic-desc":
        return b.door.specs.acousticRatingDb - a.door.specs.acousticRatingDb;
      case "density-desc":
        return b.door.specs.densityKgM3 - a.door.specs.densityKgM3;
      case "featured":
      default:
        return a.door.featuredRank - b.door.featuredRank;
    }
  });

  return projected;
}
