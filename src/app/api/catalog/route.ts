import { NextResponse } from "next/server";
import {
  DEFAULT_CATALOG_FILTERS,
  filterAndSortCatalog,
} from "@/domain/wpc/catalog-filters";
import type {
  CatalogFilterState,
  CatalogSortOption,
  DoorCategory,
} from "@/domain/wpc/types";
import { getCatalogDoorsFromDb } from "@/lib/db/mes-repository";

const VALID_CATEGORIES = new Set<DoorCategory>([
  "all",
  "modern",
  "classic",
  "frameless",
  "projects",
  "wet-areas",
]);

const VALID_SORTS = new Set<CatalogSortOption>([
  "featured",
  "price-asc",
  "price-desc",
  "acoustic-desc",
  "density-desc",
]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const rawCategory = (searchParams.get("category") ?? "all") as DoorCategory;
  const rawSort = (searchParams.get("sort") ?? "featured") as CatalogSortOption;

  const parseOptionalNum = (key: string): number | null => {
    const val = searchParams.get(key);
    if (!val) return null;
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  const qtyRaw = Number(searchParams.get("qty") ?? "1");
  const targetQuantity = Number.isFinite(qtyRaw)
    ? Math.min(5000, Math.max(1, Math.floor(qtyRaw)))
    : 1;

  const filters: CatalogFilterState = {
    ...DEFAULT_CATALOG_FILTERS,
    query: (searchParams.get("q") ?? "").slice(0, 100),
    category: VALID_CATEGORIES.has(rawCategory) ? rawCategory : "all",
    minAcousticDb: parseOptionalNum("minAcousticDb"),
    minThicknessMm: parseOptionalNum("minThicknessMm"),
    finishId: searchParams.get("finishId") || null,
    maxRetailPriceSar: parseOptionalNum("maxPrice"),
    targetQuantity,
    sortBy: VALID_SORTS.has(rawSort) ? rawSort : "featured",
  };

  const sourceDoors = await getCatalogDoorsFromDb();
  const results = filterAndSortCatalog(filters, sourceDoors);

  return NextResponse.json(
    {
      ok: true,
      count: results.length,
      filters,
      items: results,
    },
    { status: 200 }
  );
}
