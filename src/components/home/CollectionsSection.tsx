"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Calculator,
  Check,
  Droplets,
  Eye,
  Plus,
  SlidersHorizontal,
  Volume2,
} from "lucide-react";
import { DOOR_CATALOG, PRICING_TIERS } from "@/data/catalog";
import { UI_COPY, formatSar } from "@/data/i18n";
import { getTierUnitPriceForDoor } from "@/domain/wpc/pricing-engine";
import type {
  CustomerMode,
  DoorCategory,
  DoorModel,
  Locale,
} from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface CollectionsSectionProps {
  locale: Locale;
  mode: CustomerMode;
  onConfigureInStudio: (doorId: string, finishId: string) => void;
  onQuickAddToCart: (doorId: string, finishId: string, defaultQty: number) => void;
  onOpenQuickView: (door: DoorModel) => void;
}

const CATEGORIES: DoorCategory[] = [
  "all",
  "modern",
  "classic",
  "frameless",
  "projects",
  "wet-areas",
];

export function CollectionsSection({
  locale,
  mode,
  onConfigureInStudio,
  onQuickAddToCart,
  onOpenQuickView,
}: CollectionsSectionProps) {
  const t = UI_COPY[locale];
  const [activeCategory, setActiveCategory] = useState<DoorCategory>("all");
  const [selectedFinishes, setSelectedFinishes] = useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        DOOR_CATALOG.map((door) => [door.id, door.defaultFinishId])
      )
  );
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const filteredDoors = useMemo(() => {
    if (activeCategory === "all") return DOOR_CATALOG;
    return DOOR_CATALOG.filter(
      (door) =>
        door.category === activeCategory ||
        door.secondaryTags.includes(activeCategory)
    );
  }, [activeCategory]);

  const activeModeTier =
    mode === "b2b" ? PRICING_TIERS[2]! : PRICING_TIERS[0]!; // B2B displays Contractors tier highlight, B2C displays Retail
  const distributorTier = PRICING_TIERS[3]!;

  const handleQuickAdd = (door: DoorModel) => {
    const finishId = selectedFinishes[door.id] ?? door.defaultFinishId;
    const defaultQty = mode === "b2b" ? 25 : 1;
    onQuickAddToCart(door.id, finishId, defaultQty);
    setJustAddedId(door.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === door.id ? null : curr));
    }, 1500);
  };

  return (
    <section
      id="collections"
      className="py-16 sm:py-24 bg-stone-alabaster border-b border-stone-sand/70"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Heading */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-bold tracking-wider uppercase text-bronze-600">
              {t.collections.eyebrow}
            </p>
            <h2 className="font-display text-3xl font-bold text-oak-ink sm:text-4xl">
              {t.collections.title}
            </h2>
            <p className="text-base text-oak-muted leading-relaxed">
              {t.collections.subtitle}
            </p>
          </div>

          {/* Interactive Category Filter Pills */}
          <div
            role="tablist"
            aria-label={locale === "ar" ? "تصفية مجموعات الأبواب" : "Filter door series"}
            className="flex flex-wrap gap-2"
          >
            {CATEGORIES.map((category) => {
              const isActive = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCategory(category)}
                  className={cn(
                    "rounded-full px-4 py-2 text-xs font-semibold transition-all cursor-pointer",
                    isActive
                      ? "bg-oak-ink text-stone-alabaster shadow-sm"
                      : "border border-stone-sand bg-white text-oak-muted hover:border-bronze-500 hover:text-oak-ink"
                  )}
                >
                  {t.collections.filters[category]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Door Cards Grid */}
        <div className="mt-10 grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
          {filteredDoors.map((door) => {
            const activeFinishId =
              selectedFinishes[door.id] ?? door.defaultFinishId;
            const activeFinish =
              door.finishes.find((f) => f.id === activeFinishId) ??
              door.finishes[0]!;
            const displayPrice = getTierUnitPriceForDoor(
              door.baseRetailPriceSar,
              activeModeTier
            );
            const bestBulkPrice = getTierUnitPriceForDoor(
              door.baseRetailPriceSar,
              distributorTier
            );
            const isAdded = justAddedId === door.id;

            return (
              <article
                key={door.id}
                data-testid={`door-card-${door.id}`}
                className="group flex flex-col overflow-hidden rounded-3xl border border-stone-sand bg-white shadow-xs hover:shadow-xl hover:border-bronze-400/70 transition-all duration-300"
              >
                {/* Visual Stage */}
                <div className="relative aspect-[4/4.4] w-full overflow-hidden bg-stone-warm">
                  <Image
                    src={door.image}
                    alt={door.name[locale]}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    className="object-cover object-center transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />

                  {/* Top Badges */}
                  <div className="absolute top-3.5 inset-x-3.5 flex items-center justify-between gap-2">
                    {door.badge ? (
                      <span className="rounded-full bg-oak-ink/85 px-3 py-1 text-[11px] font-semibold text-stone-alabaster backdrop-blur-md">
                        {door.badge[locale]}
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="rounded-lg bg-white/90 px-2 py-1 font-mono text-[10px] font-bold text-oak-ink backdrop-blur-sm">
                      {door.sku}
                    </span>
                  </div>

                  {/* Quick Spec Chips on Bottom of Image */}
                  <div className="absolute bottom-3.5 inset-x-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                        <Droplets className="h-3 w-3 text-emerald-bright" />
                        100%
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                        <Volume2 className="h-3 w-3 text-bronze-400" />
                        {door.specs.acousticRatingDb} dB
                      </span>
                      <span className="rounded-full bg-black/55 px-2.5 py-1 font-mono text-[11px] text-white backdrop-blur-sm">
                        {door.specs.thicknessMm}mm
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenQuickView(door)}
                      className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-oak-ink hover:bg-bronze-500 hover:text-white transition-colors cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{t.collections.detailsBtn}</span>
                    </button>
                  </div>
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col p-5">
                  <div>
                    <Link
                      href={`/products/${door.slug}`}
                      className="group/title inline-flex items-center gap-1.5"
                    >
                      <h3 className="font-display text-lg font-bold text-oak-ink group-hover/title:text-bronze-600 transition-colors">
                        {door.name[locale]}
                      </h3>
                      <ArrowUpRight className="h-4 w-4 text-bronze-500 opacity-70 group-hover/title:opacity-100 shrink-0" />
                    </Link>
                    <p className="mt-1 text-xs leading-relaxed text-oak-muted">
                      {door.subtitle[locale]}
                    </p>
                  </div>

                  {/* Interactive Finish Swatch Picker */}
                  <div className="mt-4 flex items-center justify-between gap-3 border-y border-stone-sand/60 py-3">
                    <div className="flex items-center gap-1.5">
                      {door.finishes.map((swatch) => {
                        const selected = swatch.id === activeFinish.id;
                        return (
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
                              "h-6 w-6 rounded-full border-2 transition-transform cursor-pointer",
                              selected
                                ? "border-oak-ink scale-110 ring-2 ring-bronze-400/50"
                                : "border-white shadow-xs hover:scale-105"
                            )}
                            style={{
                              background: `linear-gradient(135deg, ${swatch.hex} 0%, ${swatch.grainHex} 100%)`,
                            }}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[11px] font-medium text-oak-muted truncate">
                      {activeFinish.name[locale]} ({activeFinish.code})
                    </span>
                  </div>

                  {/* Active Mode Price + Distributor Anchor */}
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div>
                      <span className="block text-[11px] font-medium text-oak-muted">
                        {mode === "b2b"
                          ? locale === "ar"
                            ? "سعر المقاولين (50–199 باب)"
                            : "Contractors Tier (50–199)"
                          : t.collections.startingAt}
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-bold text-oak-ink">
                          {formatSar(displayPrice, locale)}
                        </span>
                        {mode === "b2b" && (
                          <span className="font-mono text-xs text-oak-muted line-through">
                            {formatSar(door.baseRetailPriceSar, locale)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-end">
                      <span className="block text-[10px] font-medium text-emerald-industrial">
                        {t.collections.distributorPrice}
                      </span>
                      <span className="font-mono text-sm font-bold text-emerald-industrial">
                        {formatSar(bestBulkPrice, locale)}
                      </span>
                    </div>
                  </div>

                  {/* Mini 4-Tier Price Bar */}
                  <div className="mt-3.5 rounded-2xl bg-stone-warm/70 p-2.5">
                    <p className="mb-1.5 text-[10px] font-semibold text-oak-muted">
                      {t.collections.tieredPreviewTitle}
                    </p>
                    <div className="grid grid-cols-4 gap-1 text-center">
                      {PRICING_TIERS.map((tier) => {
                        const unitSar = getTierUnitPriceForDoor(
                          door.baseRetailPriceSar,
                          tier
                        );
                        const isHighlighted = tier.id === activeModeTier.id;
                        return (
                          <div
                            key={tier.id}
                            className={cn(
                              "rounded-lg px-1 py-1.5",
                              isHighlighted
                                ? "bg-oak-ink text-stone-alabaster"
                                : "bg-white text-oak-ink"
                            )}
                          >
                            <div className="text-[9px] opacity-80 leading-tight">
                              {tier.maxQty
                                ? `${tier.minQty}-${tier.maxQty}`
                                : `${tier.minQty}+`}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] font-bold">
                              {Math.round(unitSar)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Card CTAs */}
                  <div className="mt-4 grid grid-cols-2 gap-2 pt-1">
                    <Link
                      href={`/products/${door.slug}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-oak-ink px-3 py-2.5 text-xs font-semibold text-stone-alabaster hover:bg-bronze-600 transition-colors"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>
                        {locale === "ar" ? "تخصيص ومواصفات" : "Configure Door"}
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleQuickAdd(door)}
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
                          : t.collections.addToQuoteBtn}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onConfigureInStudio(door.id, activeFinish.id)
                      }
                      className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-sand/80 bg-white px-3 py-2 text-[11px] font-semibold text-oak-muted hover:border-bronze-500 hover:text-oak-ink transition-colors cursor-pointer"
                    >
                      <Calculator className="h-3.5 w-3.5 text-bronze-600" />
                      <span>{t.collections.configureBtn}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Link to Full Advanced Catalog */}
        <div className="mt-10 flex justify-center">
          <Link
            href="/catalog"
            data-testid="browse-full-catalog-link"
            className="inline-flex items-center gap-2.5 rounded-2xl border border-oak-ink bg-white px-6 py-3.5 text-sm font-bold text-oak-ink hover:bg-oak-ink hover:text-white transition-all shadow-xs"
          >
            <SlidersHorizontal className="h-4 w-4 text-bronze-600" />
            <span>
              {locale === "ar"
                ? "استعراض الكتالوج المتقدم، الفلاتر الهندسية، والمقارنة المباشرة"
                : "Open Advanced Catalog, Engineering Filters & Side-by-Side Comparison"}
            </span>
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
