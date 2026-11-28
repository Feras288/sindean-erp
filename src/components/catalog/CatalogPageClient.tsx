"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  BadgePercent,
  Check,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Filter,
  GitCompareArrows,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Volume2,
  X,
} from "lucide-react";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { useOptionalPlatform } from "@/context/PlatformContext";
import { ALL_FINISHES_LIST, DOOR_CATALOG, PRICING_TIERS } from "@/data/catalog";
import { UI_COPY, formatNumber, formatSar } from "@/data/i18n";
import {
  DEFAULT_CATALOG_FILTERS,
  filterAndSortCatalog,
} from "@/domain/wpc/catalog-filters";
import {
  getTierUnitPriceForDoor,
  resolvePricingTier,
} from "@/domain/wpc/pricing-engine";
import type {
  CatalogFilterState,
  CatalogSortOption,
  CustomerMode,
  DoorCategory,
  DoorModel,
  Locale,
} from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

const CATEGORIES: DoorCategory[] = [
  "all",
  "modern",
  "classic",
  "frameless",
  "projects",
  "wet-areas",
];

const QTY_SHORTCUTS = [1, 15, 60, 250];

export function CatalogPageClient() {
  const platform = useOptionalPlatform();
  const [fallbackLocale, setFallbackLocale] = useState<Locale>("ar");
  const [fallbackMode, setFallbackMode] = useState<CustomerMode>("b2c");

  const locale = platform ? platform.locale : fallbackLocale;
  const mode = platform ? platform.mode : fallbackMode;
  const t = UI_COPY[locale];

  const [filters, setFilters] = useState<CatalogFilterState>(() => ({
    ...DEFAULT_CATALOG_FILTERS,
    targetQuantity: mode === "b2b" ? 50 : 1,
  }));
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedFinishes, setSelectedFinishes] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(DOOR_CATALOG.map((d) => [d.id, d.defaultFinishId]))
  );
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  useEffect(() => {
    document.title =
      locale === "ar"
        ? "الكتالوج المتقدم لأبواب WPC | سنديان SINDEAN"
        : "Advanced WPC Doors Catalog | SINDEAN";
  }, [locale]);

  const handleChangeMode = (nextMode: CustomerMode) => {
    if (platform) platform.setMode(nextMode);
    else setFallbackMode(nextMode);

    setFilters((prev) => ({
      ...prev,
      targetQuantity:
        nextMode === "b2b"
          ? Math.max(50, prev.targetQuantity)
          : prev.targetQuantity >= 10
            ? 1
            : prev.targetQuantity,
    }));
  };

  const results = useMemo(() => filterAndSortCatalog(filters), [filters]);
  const activeTier = useMemo(
    () => resolvePricingTier(filters.targetQuantity),
    [filters.targetQuantity]
  );

  const comparedDoors = useMemo(
    () =>
      compareIds
        .map((id) => DOOR_CATALOG.find((d) => d.id === id))
        .filter((d): d is DoorModel => Boolean(d)),
    [compareIds]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.query.trim()) count += 1;
    if (filters.category !== "all") count += 1;
    if (filters.minAcousticDb !== null) count += 1;
    if (filters.minThicknessMm !== null) count += 1;
    if (filters.finishId !== null) count += 1;
    if (filters.maxRetailPriceSar !== null) count += 1;
    return count;
  }, [filters]);

  const resetFilters = () => {
    setFilters({
      ...DEFAULT_CATALOG_FILTERS,
      targetQuantity: mode === "b2b" ? 50 : 1,
    });
  };

  const toggleCompare = (doorId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(doorId)) return prev.filter((id) => id !== doorId);
      if (prev.length >= 3) return prev;
      return [...prev, doorId];
    });
  };

  const handleAddToCart = (door: DoorModel) => {
    const finishId = selectedFinishes[door.id] ?? door.defaultFinishId;
    if (platform) {
      platform.addCartItem({
        doorId: door.id,
        finishId,
        coreId: "standard-45",
        dimensionId: "90x210",
        frameId: "wpc-standard",
        handleId: door.defaultHandleId,
        wallThicknessId: "10-14cm",
        includeInstallation: mode === "b2c",
        quantity: Math.max(1, filters.targetQuantity),
      });
    }
    setJustAddedId(door.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === door.id ? null : curr));
    }, 1500);
  };

  const BreadcrumbSep = locale === "ar" ? ChevronLeft : ChevronRight;

  const filterSidebarContent = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-oak-ink">
          <Filter className="h-4 w-4 text-bronze-600" />
          <span>{locale === "ar" ? "الفلاتر الهندسية" : "Engineering Filters"}</span>
        </div>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetFilters}
            data-testid="reset-catalog-filters"
            className="inline-flex items-center gap-1 text-xs font-semibold text-bronze-600 hover:text-oak-ink cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{locale === "ar" ? "إعادة ضبط" : "Reset"}</span>
          </button>
        )}
      </div>

      {/* Category */}
      <div className="space-y-2.5 border-t border-stone-sand/70 pt-4">
        <span className="block text-xs font-bold text-oak-ink">
          {locale === "ar" ? "الفئة المعمارية" : "Architectural Series"}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((category) => {
            const active = filters.category === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, category }))}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                  active
                    ? "bg-oak-ink text-white"
                    : "border border-stone-sand bg-stone-alabaster text-oak-muted hover:border-bronze-500 hover:text-oak-ink"
                )}
              >
                {t.collections.filters[category]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Acoustic Rating Filter */}
      <div className="space-y-2.5 border-t border-stone-sand/70 pt-4">
        <span className="block text-xs font-bold text-oak-ink">
          {locale === "ar" ? "العزل الصوتي (dB)" : "Minimum Acoustic Rating (dB)"}
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { val: null, label: locale === "ar" ? "الكل" : "Any" },
            { val: 35, label: "35+ dB" },
            { val: 37, label: "37+ dB" },
          ].map((opt) => {
            const active = filters.minAcousticDb === opt.val;
            return (
              <button
                key={String(opt.val)}
                type="button"
                data-testid={`filter-acoustic-${opt.val ?? "any"}`}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, minAcousticDb: opt.val }))
                }
                dir="ltr"
                className={cn(
                  "rounded-xl border px-2 py-2 text-xs font-mono font-semibold transition-colors cursor-pointer",
                  active
                    ? "border-oak-ink bg-oak-ink text-white"
                    : "border-stone-sand bg-white text-oak-ink hover:border-bronze-500"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Leaf Thickness Filter */}
      <div className="space-y-2.5 border-t border-stone-sand/70 pt-4">
        <span className="block text-xs font-bold text-oak-ink">
          {locale === "ar" ? "سماكة درفة الباب (mm)" : "Minimum Leaf Thickness"}
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { val: null, label: locale === "ar" ? "الكل" : "Any" },
            { val: 48, label: "48mm+" },
            { val: 50, label: "50mm" },
          ].map((opt) => {
            const active = filters.minThicknessMm === opt.val;
            return (
              <button
                key={String(opt.val)}
                type="button"
                data-testid={`filter-thickness-${opt.val ?? "any"}`}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, minThicknessMm: opt.val }))
                }
                dir="ltr"
                className={cn(
                  "rounded-xl border px-2 py-2 text-xs font-mono font-semibold transition-colors cursor-pointer",
                  active
                    ? "border-oak-ink bg-oak-ink text-white"
                    : "border-stone-sand bg-white text-oak-ink hover:border-bronze-500"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Finish Swatch Color Filter */}
      <div className="space-y-2.5 border-t border-stone-sand/70 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-oak-ink">
            {locale === "ar" ? "لون وقشرة WPC" : "WPC Surface Finish"}
          </span>
          {filters.finishId && (
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, finishId: null }))}
              className="text-[11px] font-semibold text-bronze-600 cursor-pointer"
            >
              {locale === "ar" ? "الكل" : "All"}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {ALL_FINISHES_LIST.map((swatch) => {
            const active = filters.finishId === swatch.id;
            return (
              <button
                key={swatch.id}
                type="button"
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    finishId: prev.finishId === swatch.id ? null : swatch.id,
                  }))
                }
                className={cn(
                  "flex items-center gap-2 rounded-xl border p-2 text-start text-[11px] transition-all cursor-pointer",
                  active
                    ? "border-oak-ink bg-stone-warm font-bold text-oak-ink"
                    : "border-stone-sand bg-white text-oak-muted hover:border-bronze-400"
                )}
              >
                <span
                  className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                  style={{
                    background: `linear-gradient(135deg, ${swatch.hex} 0%, ${swatch.grainHex} 100%)`,
                  }}
                />
                <span className="truncate">{swatch.name[locale]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Max Base Retail Price */}
      <div className="space-y-2.5 border-t border-stone-sand/70 pt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-oak-ink">
            {locale === "ar" ? "سقف سعر التجزئة" : "Max Retail Price"}
          </span>
          <span className="font-mono font-bold text-bronze-700">
            {filters.maxRetailPriceSar
              ? formatSar(filters.maxRetailPriceSar, locale)
              : locale === "ar"
                ? "مفتوح"
                : "Any"}
          </span>
        </div>
        <input
          type="range"
          min={1100}
          max={1700}
          step={50}
          value={filters.maxRetailPriceSar ?? 1700}
          onChange={(e) => {
            const val = Number(e.target.value);
            setFilters((prev) => ({
              ...prev,
              maxRetailPriceSar: val >= 1700 ? null : val,
            }));
          }}
          aria-label={locale === "ar" ? "سقف السعر" : "Max Price"}
          className="sindean-slider w-full"
        />
        <div className="flex justify-between font-mono text-[10px] text-oak-muted">
          <span>1,100</span>
          <span>1,400</span>
          <span>1,700+</span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="min-h-screen flex flex-col bg-stone-alabaster text-oak-ink"
    >
      <SiteHeader
        locale={locale}
        onToggleLocale={() => {
          if (platform) platform.toggleLocale();
          else setFallbackLocale((p) => (p === "ar" ? "en" : "ar"));
        }}
        mode={mode}
        onChangeMode={handleChangeMode}
        cartDoorCount={platform ? platform.cartSummary.totalDoors : 0}
        cartDiscountPct={
          platform
            ? Math.round(platform.cartSummary.appliedTier.discountRate * 100)
            : 0
        }
        onOpenCart={() => platform?.setCartOpen(true)}
        onJumpToRfq={() => platform?.proceedToRfq()}
      />

      <main className="flex-1">
        {/* Architectural Sub-Hero & Live Volume Simulator */}
        <section className="bg-oak-ink text-stone-alabaster border-b border-white/10">
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
            {/* Breadcrumb */}
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-xs text-stone-sand/75 mb-4"
            >
              <Link href="/" className="hover:text-bronze-400 transition-colors">
                {locale === "ar" ? "الرئيسية" : "Home"}
              </Link>
              <BreadcrumbSep className="h-3.5 w-3.5 opacity-60" />
              <span className="font-semibold text-white">
                {locale === "ar" ? "الكتالوج المتقدم لأبواب WPC" : "Advanced WPC Catalog"}
              </span>
            </nav>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-7 space-y-3">
                <p className="text-xs font-bold tracking-wider uppercase text-bronze-400">
                  {locale === "ar"
                    ? "المواصفات الهندسية والأسعار المتدرجة المباشرة"
                    : "ARCHITECTURAL SPECS & LIVE VOLUME PRICING"}
                </p>
                <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {locale === "ar"
                    ? "كتالوج مصنع سنديان المتقدم لأبواب WPC"
                    : "SINDEAN Advanced WPC Doors Catalog"}
                </h1>
                <p className="text-sm sm:text-base text-stone-sand/85 leading-relaxed max-w-2xl">
                  {locale === "ar"
                    ? "صفِّ حسب العزل الصوتي والسماكة واللون، وأدخل كمية مشروعك لمعاينة الأسعار المتدرجة الفورية ومقارنة حتى 3 موديلات جنباً إلى جنب."
                    : "Filter by acoustic rating, leaf thickness, and wood finish—then simulate your project quantity to unlock live factory tiered prices across all models."}
                </p>
              </div>

              {/* Live Project Quantity Tier Simulator Box */}
              <div className="lg:col-span-5 rounded-3xl border border-white/15 bg-oak-charcoal p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-bronze-400">
                    <BadgePercent className="h-4 w-4" />
                    {locale === "ar"
                      ? "محاكي الكمية والأسعار المتدرجة للكتالوج"
                      : "Live Catalog Tiered Quantity Simulator"}
                  </span>
                  <span
                    data-testid="catalog-active-tier-badge"
                    className="rounded-full bg-emerald-industrial px-2.5 py-0.5 font-mono text-xs font-bold text-white"
                  >
                    {activeTier.discountRate > 0
                      ? `-${Math.round(activeTier.discountRate * 100)}%`
                      : "B2C"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="catalog-target-qty" className="sr-only">
                    {locale === "ar" ? "كمية المشروع" : "Project Quantity"}
                  </label>
                  <input
                    id="catalog-target-qty"
                    data-testid="catalog-target-qty"
                    type="number"
                    min={1}
                    max={5000}
                    value={filters.targetQuantity}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        targetQuantity: Math.min(
                          5000,
                          Math.max(1, Math.floor(Number(e.target.value) || 1))
                        ),
                      }))
                    }
                    className="w-24 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-center font-mono text-sm font-bold text-white focus:border-bronze-400 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QTY_SHORTCUTS.map((qty) => (
                      <button
                        key={qty}
                        type="button"
                        onClick={() =>
                          setFilters((prev) => ({ ...prev, targetQuantity: qty }))
                        }
                        className={cn(
                          "rounded-xl px-3 py-2 font-mono text-xs font-bold transition-colors cursor-pointer",
                          filters.targetQuantity === qty
                            ? "bg-bronze-500 text-white"
                            : "bg-white/8 text-stone-sand hover:bg-white/15"
                        )}
                      >
                        {qty} {locale === "ar" ? "باب" : "qty"}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="mt-2.5 text-[11px] text-stone-sand/80">
                  {activeTier.name[locale]} —{" "}
                  {locale === "ar"
                    ? "تُعرض جميع الأسعار أدناه محدثة تلقائياً لهذه الكمية."
                    : "All catalog cards below dynamically reflect this volume tier."}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Main Catalog Workspace */}
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Desktop Engineering Filter Sidebar (3 cols) */}
            <aside className="hidden lg:block lg:col-span-3 sticky top-28 rounded-3xl border border-stone-sand bg-white p-5 shadow-xs">
              {filterSidebarContent}
            </aside>

            {/* Results Area (9 cols) */}
            <div className="lg:col-span-9 space-y-6">
              {/* Search, Sort & Layout Toolbar */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-stone-sand bg-white p-3.5 shadow-2xs">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-oak-muted" />
                  <input
                    type="search"
                    data-testid="catalog-search-input"
                    value={filters.query}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, query: e.target.value }))
                    }
                    placeholder={
                      locale === "ar"
                        ? "ابحث بالاسم، الكود (SND-NJD-45)، أو اللون..."
                        : "Search by series name, SKU (SND-NJD-45), or finish..."
                    }
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/70 py-2.5 ps-10 pe-4 text-xs sm:text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileFiltersOpen(true)}
                    className="inline-flex lg:hidden items-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-semibold text-oak-ink"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-bronze-600" />
                    <span>
                      {locale === "ar" ? "الفلاتر" : "Filters"}
                      {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                    </span>
                  </button>

                  <select
                    aria-label={locale === "ar" ? "ترتيب النتائج" : "Sort catalog"}
                    data-testid="catalog-sort-select"
                    value={filters.sortBy}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        sortBy: e.target.value as CatalogSortOption,
                      }))
                    }
                    className="rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-semibold text-oak-ink focus:border-bronze-500 focus:outline-none"
                  >
                    <option value="featured">
                      {locale === "ar" ? "الترتيب: الأكثر تميزاً" : "Sort: Featured"}
                    </option>
                    <option value="price-asc">
                      {locale === "ar" ? "السعر: الأقل للأعلى" : "Price: Low to High"}
                    </option>
                    <option value="price-desc">
                      {locale === "ar" ? "السعر: الأعلى للأقل" : "Price: High to Low"}
                    </option>
                    <option value="acoustic-desc">
                      {locale === "ar"
                        ? "العزل الصوتي: الأعلى (dB)"
                        : "Acoustic Rating: Highest (dB)"}
                    </option>
                    <option value="density-desc">
                      {locale === "ar"
                        ? "الكثافة الإنشائية: الأعلى"
                        : "Composite Density: Highest"}
                    </option>
                  </select>

                  <div className="hidden sm:inline-flex rounded-xl border border-stone-sand bg-stone-alabaster p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("grid")}
                      aria-label="Grid view"
                      className={cn(
                        "rounded-lg p-1.5 cursor-pointer",
                        viewMode === "grid"
                          ? "bg-oak-ink text-white"
                          : "text-oak-muted hover:text-oak-ink"
                      )}
                    >
                      <LayoutGrid className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      aria-label="List view"
                      className={cn(
                        "rounded-lg p-1.5 cursor-pointer",
                        viewMode === "list"
                          ? "bg-oak-ink text-white"
                          : "text-oak-muted hover:text-oak-ink"
                      )}
                    >
                      <List className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Results Count Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-oak-muted">
                <span data-testid="catalog-results-count">
                  {locale === "ar"
                    ? `عرض ${results.length} من أصل ${DOOR_CATALOG.length} سلسلة أبواب WPC`
                    : `Showing ${results.length} of ${DOOR_CATALOG.length} WPC door series`}
                </span>
                <span className="font-medium text-oak-ink">
                  {locale === "ar"
                    ? `الكمية المعروضة: ${formatNumber(filters.targetQuantity)} باب (${activeTier.name.ar})`
                    : `Pricing for: ${formatNumber(filters.targetQuantity)} door${filters.targetQuantity === 1 ? "" : "s"} (${activeTier.name.en})`}
                </span>
              </div>

              {/* Empty State */}
              {results.length === 0 ? (
                <div className="rounded-3xl border border-stone-sand bg-white p-12 text-center space-y-4">
                  <h2 className="font-display text-xl font-bold text-oak-ink">
                    {locale === "ar"
                      ? "لا توجد أبواب مطابقة لجميع الفلاتر المختارة"
                      : "No WPC doors match all active filters"}
                  </h2>
                  <p className="text-sm text-oak-muted">
                    {locale === "ar"
                      ? "جرب توسيع نطاق السعر أو تقليل قيود السماكة والعزل الصوتي."
                      : "Try broadening your price ceiling or resetting acoustic/thickness filters."}
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="rounded-xl bg-oak-ink px-5 py-2.5 text-xs font-bold text-white hover:bg-bronze-600 cursor-pointer"
                  >
                    {locale === "ar" ? "إعادة ضبط الفلاتر" : "Reset All Filters"}
                  </button>
                </div>
              ) : (
                <div
                  className={cn(
                    viewMode === "grid"
                      ? "grid grid-cols-1 gap-6 md:grid-cols-2"
                      : "space-y-5"
                  )}
                >
                  {results.map(
                    ({
                      door,
                      unitPriceAtQtySar,
                      totalPriceBeforeVatSar,
                      savingsAtQtySar,
                    }) => {
                      const activeFinishId =
                        selectedFinishes[door.id] ?? door.defaultFinishId;
                      const activeFinish =
                        door.finishes.find((f) => f.id === activeFinishId) ??
                        door.finishes[0]!;
                      const isCompared = compareIds.includes(door.id);
                      const isAdded = justAddedId === door.id;

                      return (
                        <article
                          key={door.id}
                          data-testid={`catalog-card-${door.id}`}
                          className={cn(
                            "group overflow-hidden rounded-3xl border border-stone-sand bg-white shadow-xs hover:shadow-xl hover:border-bronze-400/70 transition-all",
                            viewMode === "list"
                              ? "grid grid-cols-1 sm:grid-cols-12"
                              : "flex flex-col"
                          )}
                        >
                          {/* Image */}
                          <Link
                            href={`/products/${door.slug}`}
                            className={cn(
                              "relative block overflow-hidden bg-stone-warm",
                              viewMode === "list"
                                ? "sm:col-span-4 min-h-64"
                                : "aspect-[4/4.1] w-full"
                            )}
                          >
                            <Image
                              src={door.image}
                              alt={door.name[locale]}
                              fill
                              sizes="(max-width: 768px) 100vw, 45vw"
                              className="object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />

                            <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                              {door.badge ? (
                                <span className="rounded-full bg-oak-ink/85 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                                  {door.badge[locale]}
                                </span>
                              ) : (
                                <span />
                              )}
                              <span className="rounded-lg bg-white/90 px-2 py-1 font-mono text-[10px] font-bold text-oak-ink">
                                {door.sku}
                              </span>
                            </div>

                            {/* Telemetry Pills */}
                            <div
                              dir="ltr"
                              className="absolute bottom-3 inset-x-3 flex flex-wrap items-center gap-1.5"
                            >
                              <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white backdrop-blur-xs">
                                <Droplets className="h-3 w-3 text-emerald-bright" />
                                &lt;{door.specs.waterAbsorptionPct}%
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white backdrop-blur-xs">
                                <Volume2 className="h-3 w-3 text-bronze-400" />
                                {door.specs.acousticRatingDb} dB
                              </span>
                              <span className="rounded-full bg-black/60 px-2.5 py-1 font-mono text-[11px] text-white backdrop-blur-xs">
                                {door.specs.thicknessMm}mm • {door.specs.densityKgM3}
                              </span>
                            </div>
                          </Link>

                          {/* Details */}
                          <div
                            className={cn(
                              "flex flex-1 flex-col p-5",
                              viewMode === "list" && "sm:col-span-8"
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <Link
                                  href={`/products/${door.slug}`}
                                  className="hover:text-bronze-600 transition-colors"
                                >
                                  <h2 className="font-display text-lg font-bold text-oak-ink">
                                    {door.name[locale]}
                                  </h2>
                                </Link>
                                <p className="mt-1 text-xs text-oak-muted leading-relaxed">
                                  {door.subtitle[locale]}
                                </p>
                              </div>

                              <button
                                type="button"
                                data-testid={`compare-toggle-${door.id}`}
                                onClick={() => toggleCompare(door.id)}
                                disabled={!isCompared && compareIds.length >= 3}
                                className={cn(
                                  "shrink-0 inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40",
                                  isCompared
                                    ? "border-emerald-industrial bg-emerald-industrial text-white"
                                    : "border-stone-sand bg-stone-alabaster text-oak-muted hover:border-oak-ink hover:text-oak-ink"
                                )}
                              >
                                <GitCompareArrows className="h-3.5 w-3.5" />
                                <span>
                                  {isCompared
                                    ? locale === "ar"
                                      ? "بالمقارنة"
                                      : "Pinned"
                                    : locale === "ar"
                                      ? "قارن"
                                      : "Compare"}
                                </span>
                              </button>
                            </div>

                            {/* Finish Swatches */}
                            <div className="mt-3.5 flex items-center justify-between gap-3 border-y border-stone-sand/60 py-2.5">
                              <div className="flex items-center gap-1.5">
                                {door.finishes.map((swatch) => (
                                  <button
                                    key={swatch.id}
                                    type="button"
                                    onClick={() =>
                                      setSelectedFinishes((prev) => ({
                                        ...prev,
                                        [door.id]: swatch.id,
                                      }))
                                    }
                                    title={swatch.name[locale]}
                                    aria-label={swatch.name[locale]}
                                    className={cn(
                                      "h-5 w-5 rounded-full border-2 cursor-pointer transition-transform",
                                      swatch.id === activeFinish.id
                                        ? "border-oak-ink scale-110 ring-2 ring-bronze-400/50"
                                        : "border-white shadow-xs"
                                    )}
                                    style={{
                                      background: `linear-gradient(135deg, ${swatch.hex} 0%, ${swatch.grainHex} 100%)`,
                                    }}
                                  />
                                ))}
                              </div>
                              <span className="text-[11px] text-oak-muted truncate">
                                {activeFinish.name[locale]} ({activeFinish.code})
                              </span>
                            </div>

                            {/* Live Simulated Tier Price */}
                            <div className="mt-3.5 rounded-2xl bg-stone-warm/65 p-3.5">
                              <div className="flex items-end justify-between gap-2">
                                <div>
                                  <span className="block text-[10px] font-semibold text-oak-muted">
                                    {locale === "ar"
                                      ? `سعر الباب (${activeTier.shortLabel.ar})`
                                      : `Unit Price (${activeTier.shortLabel.en})`}
                                  </span>
                                  <div className="flex items-baseline gap-2">
                                    <span
                                      data-testid={`catalog-unit-price-${door.id}`}
                                      className="font-mono text-2xl font-bold text-oak-ink"
                                    >
                                      {formatSar(unitPriceAtQtySar, locale)}
                                    </span>
                                    {activeTier.discountRate > 0 && (
                                      <span className="font-mono text-xs text-oak-muted line-through">
                                        {formatSar(door.baseRetailPriceSar, locale)}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {filters.targetQuantity > 1 && (
                                  <div className="text-end">
                                    <span className="block text-[10px] text-oak-muted">
                                      {locale === "ar"
                                        ? `إجمالي ${formatNumber(filters.targetQuantity)} باب`
                                        : `Total (${formatNumber(filters.targetQuantity)})`}
                                    </span>
                                    <span className="font-mono text-sm font-bold text-bronze-700">
                                      {formatSar(totalPriceBeforeVatSar, locale)}
                                    </span>
                                    {savingsAtQtySar > 0 && (
                                      <span className="block font-mono text-[10px] font-bold text-emerald-industrial">
                                        {locale === "ar" ? "توفير " : "Save "}
                                        {formatSar(savingsAtQtySar, locale)}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Compact 4-Tier Bar */}
                              <div className="mt-2.5 grid grid-cols-4 gap-1 text-center">
                                {PRICING_TIERS.map((tier) => {
                                  const unit = getTierUnitPriceForDoor(
                                    door.baseRetailPriceSar,
                                    tier
                                  );
                                  const isMatch = tier.id === activeTier.id;
                                  return (
                                    <div
                                      key={tier.id}
                                      className={cn(
                                        "rounded-lg px-1 py-1",
                                        isMatch
                                          ? "bg-oak-ink text-white"
                                          : "bg-white text-oak-ink"
                                      )}
                                    >
                                      <div className="text-[9px] opacity-80">
                                        {tier.maxQty
                                          ? `${tier.minQty}-${tier.maxQty}`
                                          : `${tier.minQty}+`}
                                      </div>
                                      <div className="font-mono text-[11px] font-bold">
                                        {Math.round(unit)}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="mt-4 grid grid-cols-2 gap-2.5 pt-1">
                              <Link
                                href={`/products/${door.slug}`}
                                data-testid={`catalog-open-product-${door.id}`}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-oak-ink px-3 py-2.5 text-xs font-bold text-white hover:bg-bronze-600 transition-colors"
                              >
                                <span>
                                  {locale === "ar"
                                    ? "تخصيص ومواصفات PDF"
                                    : "Configure & PDF"}
                                </span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </Link>

                              <button
                                type="button"
                                onClick={() => handleAddToCart(door)}
                                className={cn(
                                  "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer",
                                  isAdded
                                    ? "border-emerald-industrial bg-emerald-industrial text-white"
                                    : "border-stone-sand bg-stone-alabaster text-oak-ink hover:border-bronze-500"
                                )}
                              >
                                {isAdded ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Plus className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {isAdded
                                    ? locale === "ar"
                                      ? "تمت الإضافة"
                                      : "Added"
                                    : locale === "ar"
                                      ? `أضف (${filters.targetQuantity})`
                                      : `Add (${filters.targetQuantity})`}
                                </span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Mobile Filter Drawer */}
      {mobileFiltersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex justify-end bg-black/55 lg:hidden"
          onClick={() => setMobileFiltersOpen(false)}
        >
          <div
            className="h-full w-full max-w-sm overflow-y-auto bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <span className="font-display text-base font-bold text-oak-ink">
                {locale === "ar" ? "تصفية الكتالوج" : "Filter Catalog"}
              </span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="rounded-lg p-1.5 text-oak-muted hover:bg-stone-warm"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {filterSidebarContent}
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="mt-6 w-full rounded-xl bg-oak-ink py-3 text-xs font-bold text-white"
            >
              {locale === "ar"
                ? `عرض ${results.length} نتيجة`
                : `Show ${results.length} Results`}
            </button>
          </div>
        </div>
      )}

      {/* Floating Side-by-Side Comparison Tray */}
      {comparedDoors.length > 0 && (
        <div
          data-testid="comparison-tray"
          className="fixed bottom-4 inset-x-4 z-30 mx-auto max-w-3xl rounded-2xl border border-bronze-400/50 bg-oak-ink/95 p-3.5 text-white shadow-2xl backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-bronze-400">
                <GitCompareArrows className="h-4 w-4" />
                {locale === "ar"
                  ? `المقارنة (${comparedDoors.length}/3):`
                  : `Compare (${comparedDoors.length}/3):`}
              </span>
              {comparedDoors.map((d) => (
                <span
                  key={d.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px]"
                >
                  <span>{d.name[locale].split("—")[0]?.trim()}</span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(d.id)}
                    aria-label="Remove from compare"
                    className="hover:text-bronze-400 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-xs text-stone-sand/80 hover:text-white cursor-pointer"
              >
                {locale === "ar" ? "مسح" : "Clear"}
              </button>
              <button
                type="button"
                data-testid="open-comparison-modal"
                disabled={comparedDoors.length < 2}
                onClick={() => setCompareModalOpen(true)}
                className="rounded-xl bg-bronze-500 px-4 py-2 text-xs font-bold text-white hover:bg-bronze-400 disabled:opacity-45 cursor-pointer"
              >
                {locale === "ar" ? "مقارنة المواصفات الآن" : "Compare Specs Now"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareModalOpen && comparedDoors.length >= 2 && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="comparison-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setCompareModalOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-3xl border border-stone-sand bg-white p-6 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-stone-sand pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-oak-ink">
                  {locale === "ar"
                    ? "مقارنة هندسية وسعرية مباشرة بين أبواب سنديان WPC"
                    : "Side-by-Side SINDEAN WPC Engineering & Tier Comparison"}
                </h2>
                <p className="text-xs text-oak-muted mt-1">
                  {locale === "ar"
                    ? "قارن العزل الصوتي، الكثافة، مقاومة الماء، والأسعار المتدرجة قبل اختيار مواصفة المشروع."
                    : "Compare acoustic isolation, density, waterproof rating, and volume tiers."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareModalOpen(false)}
                className="rounded-full bg-stone-warm p-2 text-oak-ink hover:bg-oak-ink hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-sand">
                    <th className="py-3 pe-4 text-start font-bold text-oak-muted w-44">
                      {locale === "ar" ? "المعيار" : "Specification"}
                    </th>
                    {comparedDoors.map((door) => (
                      <th key={door.id} className="p-3 text-start min-w-44">
                        <div className="font-display text-sm font-bold text-oak-ink">
                          {door.name[locale]}
                        </div>
                        <div className="font-mono text-[10px] text-bronze-600 mt-0.5">
                          {door.sku}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-sand/60">
                  {[
                    {
                      label: locale === "ar" ? "سماكة الدرفة" : "Leaf Thickness",
                      render: (d: DoorModel) => `${d.specs.thicknessMm} mm`,
                      ltr: true,
                    },
                    {
                      label: locale === "ar" ? "كثافة مركب WPC" : "Composite Density",
                      render: (d: DoorModel) => `${d.specs.densityKgM3} kg/m³`,
                      ltr: true,
                    },
                    {
                      label: locale === "ar" ? "العزل الصوتي" : "Acoustic Rating",
                      render: (d: DoorModel) => `${d.specs.acousticRatingDb} dB`,
                      ltr: true,
                    },
                    {
                      label: locale === "ar" ? "امتصاص الماء" : "Water Absorption",
                      render: (d: DoorModel) => `< ${d.specs.waterAbsorptionPct}%`,
                      ltr: true,
                    },
                    {
                      label: locale === "ar" ? "تصنيف مقاومة اللهب" : "Fire Class",
                      render: (d: DoorModel) => `Class ${d.specs.fireClass}`,
                      ltr: true,
                    },
                    {
                      label: locale === "ar" ? "اختبار الدورات" : "Cycle Rating",
                      render: (d: DoorModel) => d.specs.cycleTestRating,
                      ltr: true,
                    },
                    {
                      label: locale === "ar" ? "سعر الأفراد (1–9)" : "Retail (1–9)",
                      render: (d: DoorModel) =>
                        formatSar(d.baseRetailPriceSar, locale),
                    },
                    {
                      label:
                        locale === "ar"
                          ? "سعر المقاولين (50–199)"
                          : "Contractors (50–199)",
                      render: (d: DoorModel) =>
                        formatSar(
                          getTierUnitPriceForDoor(
                            d.baseRetailPriceSar,
                            PRICING_TIERS[2]!
                          ),
                          locale
                        ),
                    },
                    {
                      label:
                        locale === "ar"
                          ? "سعر الموزعين (200+)"
                          : "Distributors (200+)",
                      render: (d: DoorModel) =>
                        formatSar(
                          getTierUnitPriceForDoor(
                            d.baseRetailPriceSar,
                            PRICING_TIERS[3]!
                          ),
                          locale
                        ),
                      highlight: true,
                    },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-3 pe-4 font-semibold text-oak-muted">
                        {row.label}
                      </td>
                      {comparedDoors.map((d) => (
                        <td
                          key={d.id}
                          dir={row.ltr ? "ltr" : undefined}
                          className={cn(
                            "p-3 font-mono font-semibold whitespace-nowrap",
                            row.ltr && "text-start",
                            row.highlight
                              ? "text-emerald-industrial font-bold"
                              : "text-oak-ink"
                          )}
                        >
                          {row.render(d)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <td className="py-4 pe-4" />
                    {comparedDoors.map((d) => (
                      <td key={d.id} className="p-3">
                        <Link
                          href={`/products/${d.slug}`}
                          onClick={() => setCompareModalOpen(false)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-oak-ink px-3.5 py-2 text-xs font-bold text-white hover:bg-bronze-600"
                        >
                          <span>
                            {locale === "ar" ? "فتح صفحة الباب" : "Open Configurator"}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <SiteFooter locale={locale} />
    </div>
  );
}
