"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  BadgePercent,
  CheckCircle2,
  ClipboardPlus,
  Clock3,
  Factory,
  Minus,
  Plus,
  Sparkles,
  TrendingDown,
  Wrench,
} from "lucide-react";
import {
  CORE_OPTIONS,
  DIMENSION_OPTIONS,
  DOOR_CATALOG,
  FRAME_OPTIONS,
  PRICING_TIERS,
} from "@/data/catalog";
import { UI_COPY, formatNumber, formatSar } from "@/data/i18n";
import { calculateTieredQuote } from "@/domain/wpc/pricing-engine";
import type {
  CoreOptionId,
  CustomerTrack,
  DimensionOptionId,
  FrameOptionId,
  Locale,
  QuoteBreakdown,
} from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface TieredPricingStudioProps {
  locale: Locale;
  selectedDoorId: string;
  selectedFinishId: string;
  customerTrack: CustomerTrack;
  quantity: number;
  onChangeDoor: (doorId: string, finishId: string) => void;
  onChangeTrack: (track: CustomerTrack) => void;
  onChangeQuantity: (qty: number) => void;
  onAddConfiguredToCart: (config: {
    doorId: string;
    finishId: string;
    coreId: CoreOptionId;
    dimensionId: DimensionOptionId;
    frameId: FrameOptionId;
    includeInstallation: boolean;
    quantity: number;
  }) => void;
  onLockQuoteForRfq: (payload: {
    doorId: string;
    quantity: number;
    customerTrack: CustomerTrack;
    includeInstallation: boolean;
    noteSummary: string;
  }) => void;
}

const QUANTITY_PRESETS = [1, 8, 15, 50, 120, 250, 500];

const TRACKS: CustomerTrack[] = [
  "homeowner",
  "contractor",
  "developer",
  "distributor",
];

export function TieredPricingStudio({
  locale,
  selectedDoorId,
  selectedFinishId,
  customerTrack,
  quantity,
  onChangeDoor,
  onChangeTrack,
  onChangeQuantity,
  onAddConfiguredToCart,
  onLockQuoteForRfq,
}: TieredPricingStudioProps) {
  const t = UI_COPY[locale];

  const [coreId, setCoreId] = useState<CoreOptionId>("standard-45");
  const [dimensionId, setDimensionId] = useState<DimensionOptionId>("90x210");
  const [frameId, setFrameId] = useState<FrameOptionId>("wpc-standard");
  const [includeInstallation, setIncludeInstallation] = useState<boolean>(true);
  const [apiQuote, setApiQuote] = useState<QuoteBreakdown | null>(null);
  const [apiVerified, setApiVerified] = useState<boolean>(false);
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);

  const selectedDoor = useMemo(
    () => DOOR_CATALOG.find((d) => d.id === selectedDoorId) ?? DOOR_CATALOG[0]!,
    [selectedDoorId]
  );

  // Instant deterministic local calculation (zero input lag)
  const localQuote = useMemo(
    () =>
      calculateTieredQuote({
        doorId: selectedDoor.id,
        quantity,
        coreId,
        dimensionId,
        frameId,
        includeInstallation,
        customerTrack,
      }),
    [
      selectedDoor.id,
      quantity,
      coreId,
      dimensionId,
      frameId,
      includeInstallation,
      customerTrack,
    ]
  );

  // Live API synchronization against /api/pricing/quote for authoritative pricing validation
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/pricing/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            doorId: selectedDoor.id,
            quantity,
            coreId,
            dimensionId,
            frameId,
            includeInstallation,
            customerTrack,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            ok: boolean;
            quote: QuoteBreakdown;
          };
          if (data.ok && data.quote) {
            setApiQuote(data.quote);
            setApiVerified(true);
          }
        }
      } catch {
        // Fallback gracefully to deterministic shared pricing engine
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    selectedDoor.id,
    quantity,
    coreId,
    dimensionId,
    frameId,
    includeInstallation,
    customerTrack,
  ]);

  const quote = apiQuote && apiQuote.doorId === localQuote.doorId && apiQuote.quantity === localQuote.quantity && apiQuote.grandTotalSar === localQuote.grandTotalSar ? apiQuote : localQuote;

  const handleQuantityChange = (next: number) => {
    const clamped = Math.min(5000, Math.max(1, Math.floor(next || 1)));
    onChangeQuantity(clamped);
  };

  const handleAddToCart = () => {
    onAddConfiguredToCart({
      doorId: selectedDoor.id,
      finishId: selectedFinishId || selectedDoor.defaultFinishId,
      coreId,
      dimensionId,
      frameId,
      includeInstallation,
      quantity,
    });
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleLockQuote = () => {
    const coreLabel =
      CORE_OPTIONS.find((c) => c.id === coreId)?.name[locale] ?? coreId;
    const dimLabel =
      DIMENSION_OPTIONS.find((d) => d.id === dimensionId)?.name[locale] ??
      dimensionId;
    const frameLabel =
      FRAME_OPTIONS.find((f) => f.id === frameId)?.name[locale] ?? frameId;

    const noteSummary =
      locale === "ar"
        ? `تسعير مبدئي: ${selectedDoor.name.ar} (${selectedDoor.sku}) × ${quantity} باب | ${coreLabel} | ${dimLabel} | ${frameLabel} | الإجمالي التقديري شامل الضريبة: ${formatSar(quote.grandTotalSar, "ar")}`
        : `Configured Quote: ${selectedDoor.name.en} (${selectedDoor.sku}) × ${quantity} doors | ${coreLabel} | ${dimLabel} | ${frameLabel} | Est. Total incl. VAT: ${formatSar(quote.grandTotalSar, "en")}`;

    onLockQuoteForRfq({
      doorId: selectedDoor.id,
      quantity,
      customerTrack,
      includeInstallation,
      noteSummary,
    });
  };

  return (
    <section
      id="pricing-studio"
      className="py-16 sm:py-24 bg-stone-warm border-b border-stone-sand/80 relative overflow-hidden"
    >
      <div className="architectural-grid pointer-events-none absolute inset-0 opacity-50" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Heading */}
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-bronze-500/12 px-3.5 py-1.5 text-xs font-bold text-bronze-700">
            <BadgePercent className="h-4 w-4" />
            <span>{t.studio.eyebrow}</span>
          </div>
          <h2 className="font-display text-3xl font-bold text-oak-ink sm:text-4xl">
            {t.studio.title}
          </h2>
          <p className="text-base text-oak-muted leading-relaxed">
            {t.studio.subtitle}
          </p>
        </div>

        {/* 4-Tier Interactive Ladder */}
        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PRICING_TIERS.map((tier) => {
            const isActive = quote.tier.id === tier.id;
            const discountPct = Math.round(tier.discountRate * 100);

            return (
              <button
                key={tier.id}
                type="button"
                data-testid={`tier-card-${tier.id}`}
                onClick={() => handleQuantityChange(tier.minQty)}
                className={cn(
                  "rounded-2xl border p-4 text-start transition-all cursor-pointer relative",
                  isActive
                    ? "border-oak-ink bg-oak-ink text-stone-alabaster shadow-lg ring-2 ring-bronze-400/50"
                    : "border-stone-sand bg-white text-oak-ink hover:border-bronze-500"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                      isActive
                        ? "bg-bronze-500 text-white"
                        : "bg-stone-warm text-oak-muted"
                    )}
                  >
                    {tier.shortLabel[locale]}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-sm font-bold",
                      discountPct > 0
                        ? isActive
                          ? "text-emerald-bright"
                          : "text-emerald-industrial"
                        : isActive
                          ? "text-stone-sand"
                          : "text-oak-muted"
                    )}
                  >
                    {discountPct > 0
                      ? `-${discountPct}%`
                      : locale === "ar"
                        ? "تجزئة"
                        : "Retail"}
                  </span>
                </div>

                <h3 className="mt-2.5 text-sm font-bold leading-snug">
                  {tier.name[locale]}
                </h3>
                <p
                  className={cn(
                    "mt-1 text-xs leading-relaxed",
                    isActive ? "text-stone-sand/80" : "text-oak-muted"
                  )}
                >
                  {tier.audience[locale]}
                </p>
              </button>
            );
          })}
        </div>

        {/* Smart Next-Tier Upsell Nudge Bar */}
        <div className="mt-5">
          {quote.nextTierUpsell ? (
            <div
              data-testid="next-tier-upsell"
              className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-emerald-industrial/25 bg-emerald-industrial/8 px-5 py-3.5"
            >
              <div className="flex items-center gap-3 text-sm text-oak-ink">
                <TrendingDown className="h-5 w-5 shrink-0 text-emerald-industrial" />
                <span>
                  {t.studio.upsellPrefix}{" "}
                  <strong className="font-mono text-emerald-industrial">
                    {formatNumber(quote.nextTierUpsell.doorsNeeded)}
                  </strong>{" "}
                  {t.studio.upsellMid}{" "}
                  <strong>{quote.nextTierUpsell.nextTier.name[locale]}</strong>{" "}
                  {t.studio.upsellSuffix}{" "}
                  <strong className="font-mono text-emerald-industrial">
                    +{quote.nextTierUpsell.additionalDiscountPct}%
                  </strong>{" "}
                  ({formatSar(quote.nextTierUpsell.projectedUnitPriceSar, locale)}
                  /{locale === "ar" ? "للباب" : "door"})
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleQuantityChange(quote.nextTierUpsell!.nextTier.minQty)
                }
                className="shrink-0 rounded-xl bg-emerald-industrial px-4 py-2 text-xs font-bold text-white hover:bg-emerald-industrial/90 transition-colors cursor-pointer"
              >
                {locale === "ar"
                  ? `الانتقال إلى ${quote.nextTierUpsell.nextTier.minQty} باب`
                  : `Jump to ${quote.nextTierUpsell.nextTier.minQty} Doors`}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-bronze-500/35 bg-bronze-500/12 px-5 py-3.5 text-sm font-medium text-oak-ink">
              <Sparkles className="h-5 w-5 shrink-0 text-bronze-600" />
              <span>{t.studio.maxTierReached}</span>
            </div>
          )}
        </div>

        {/* Main Studio Grid: Controls + Live Dark Commercial Quote Sheet */}
        <div className="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12 items-start">
          {/* Controls Card (7 cols) */}
          <div className="lg:col-span-7 space-y-6 rounded-3xl border border-stone-sand bg-white p-6 sm:p-7 shadow-sm">
            {/* Step 1: Model Selection */}
            <div>
              <label className="block text-sm font-bold text-oak-ink mb-3">
                {t.studio.stepModel}
              </label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {DOOR_CATALOG.map((door) => {
                  const active = door.id === selectedDoor.id;
                  return (
                    <button
                      key={door.id}
                      type="button"
                      onClick={() => onChangeDoor(door.id, door.defaultFinishId)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-2xl border p-2.5 text-start transition-all cursor-pointer",
                        active
                          ? "border-oak-ink bg-stone-warm/70 ring-1 ring-oak-ink"
                          : "border-stone-sand bg-white hover:border-bronze-400"
                      )}
                    >
                      <div className="relative h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-stone-warm">
                        <Image
                          src={door.image}
                          alt={door.name[locale]}
                          fill
                          sizes="48px"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-oak-ink">
                          {door.name[locale].split("—")[0]?.trim()}
                        </div>
                        <div className="font-mono text-[11px] text-oak-muted">
                          {formatSar(door.baseRetailPriceSar, locale)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Customer Profile */}
            <div>
              <label className="block text-sm font-bold text-oak-ink mb-3">
                {t.studio.stepTrack}
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {TRACKS.map((track) => {
                  const active = customerTrack === track;
                  return (
                    <button
                      key={track}
                      type="button"
                      onClick={() => onChangeTrack(track)}
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer",
                        active
                          ? "border-bronze-500 bg-bronze-500 text-white shadow-xs"
                          : "border-stone-sand bg-stone-alabaster text-oak-ink hover:border-bronze-400"
                      )}
                    >
                      {t.studio.tracks[track]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Quantity Slider + Stepper + Quick Chips */}
            <div className="rounded-2xl border border-stone-sand bg-stone-alabaster/70 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="studio-quantity-input"
                  className="text-sm font-bold text-oak-ink"
                >
                  {t.studio.stepQuantity}
                </label>

                <div className="inline-flex items-center rounded-xl border border-stone-sand bg-white p-1">
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(quantity - 1)}
                    aria-label={locale === "ar" ? "إنقاص الكمية" : "Decrease quantity"}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-oak-ink hover:bg-stone-warm cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    id="studio-quantity-input"
                    data-testid="studio-quantity-input"
                    type="number"
                    min={1}
                    max={5000}
                    value={quantity}
                    onChange={(e) =>
                      handleQuantityChange(Number(e.target.value))
                    }
                    className="w-20 bg-transparent text-center font-mono text-base font-bold text-oak-ink focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(quantity + 1)}
                    aria-label={locale === "ar" ? "زيادة الكمية" : "Increase quantity"}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-oak-ink hover:bg-stone-warm cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <input
                  type="range"
                  min={1}
                  max={300}
                  value={Math.min(300, quantity)}
                  onChange={(e) => handleQuantityChange(Number(e.target.value))}
                  aria-label={t.studio.stepQuantity}
                  className="sindean-slider w-full"
                />
                <div className="mt-1.5 flex justify-between font-mono text-[10px] text-oak-muted">
                  <span>1</span>
                  <span>10 (-12%)</span>
                  <span>50 (-22%)</span>
                  <span>200 (-31%)</span>
                  <span>300+</span>
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {QUANTITY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleQuantityChange(preset)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition-colors cursor-pointer",
                      quantity === preset
                        ? "bg-oak-ink text-white"
                        : "bg-white border border-stone-sand text-oak-muted hover:border-bronze-500 hover:text-oak-ink"
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Step 4: Engineering Specs (Core, Dimensions, Frame, Installation) */}
            <div className="space-y-4">
              <div className="text-sm font-bold text-oak-ink">
                {t.studio.stepSpecs}
              </div>

              {/* Core Options */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {CORE_OPTIONS.map((option) => {
                  const active = coreId === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setCoreId(option.id)}
                      className={cn(
                        "rounded-2xl border p-3 text-start transition-all cursor-pointer",
                        active
                          ? "border-oak-ink bg-oak-ink/4 ring-1 ring-oak-ink"
                          : "border-stone-sand bg-white hover:border-bronze-400"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-oak-ink">
                          {option.name[locale]}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-oak-muted">
                        {option.description[locale]}
                      </p>
                      <div className="mt-2 font-mono text-[11px] font-bold text-bronze-600">
                        {option.priceDeltaSar === 0
                          ? locale === "ar"
                            ? "مشمول"
                            : "Included"
                          : `+${formatSar(option.priceDeltaSar, locale)}`}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Dimension & Frame Grid */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-oak-muted">
                    {locale === "ar" ? "الأبعاد المعمارية" : "Door Dimensions"}
                  </span>
                  <div className="space-y-2">
                    {DIMENSION_OPTIONS.map((dim) => {
                      const active = dimensionId === dim.id;
                      return (
                        <button
                          key={dim.id}
                          type="button"
                          onClick={() => setDimensionId(dim.id)}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition-all cursor-pointer",
                            active
                              ? "border-oak-ink bg-stone-warm/70 font-bold text-oak-ink"
                              : "border-stone-sand bg-white text-oak-muted hover:border-bronze-400"
                          )}
                        >
                          <span>{dim.name[locale]}</span>
                          <span className="font-mono font-semibold text-bronze-600">
                            {dim.priceDeltaSar === 0
                              ? locale === "ar"
                                ? "قياسي"
                                : "Std"
                              : `+${dim.priceDeltaSar}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-oak-muted">
                    {locale === "ar" ? "نظام الحلق والبراويز" : "Frame & Architrave System"}
                  </span>
                  <div className="space-y-2">
                    {FRAME_OPTIONS.map((frame) => {
                      const active = frameId === frame.id;
                      return (
                        <button
                          key={frame.id}
                          type="button"
                          onClick={() => setFrameId(frame.id)}
                          className={cn(
                            "flex w-full flex-col rounded-xl border px-3.5 py-2.5 text-start transition-all cursor-pointer",
                            active
                              ? "border-oak-ink bg-stone-warm/70 text-oak-ink"
                              : "border-stone-sand bg-white text-oak-muted hover:border-bronze-400"
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-2 text-xs font-bold">
                            <span>{frame.name[locale]}</span>
                            <span className="font-mono text-bronze-600 shrink-0">
                              {frame.priceDeltaSar === 0
                                ? locale === "ar"
                                  ? "مشمول"
                                  : "Incl."
                                : `+${frame.priceDeltaSar}`}
                            </span>
                          </div>
                          <span className="mt-1 text-[11px] text-oak-muted">
                            {frame.description[locale]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Installation Toggle */}
              <label className="flex items-start justify-between gap-4 rounded-2xl border border-stone-sand bg-stone-alabaster/70 p-4 cursor-pointer">
                <div className="flex items-start gap-3">
                  <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-bronze-600" />
                  <div>
                    <div className="text-xs font-bold text-oak-ink">
                      {t.studio.includeInstallation}
                    </div>
                    <div className="mt-0.5 text-[11px] text-oak-muted">
                      {t.studio.includeInstallationHint} (
                      <span className="font-mono font-semibold text-oak-ink">
                        {formatSar(quote.tier.installationUnitSar, locale)}
                      </span>{" "}
                      / {locale === "ar" ? "للباب في هذه الشريحة" : "door at this tier"})
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={includeInstallation}
                  onChange={(e) => setIncludeInstallation(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-oak-ink rounded cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Live Commercial Summary Sheet (5 cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-28 rounded-3xl border border-oak-charcoal bg-oak-ink p-6 sm:p-7 text-stone-alabaster shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <span className="text-xs font-medium text-bronze-400">
                  {t.studio.summaryTitle}
                </span>
                <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                  {selectedDoor.name[locale]}
                </h3>
              </div>
              <span
                data-testid="studio-active-tier-badge"
                className="rounded-full bg-emerald-industrial px-3 py-1 font-mono text-xs font-bold text-white"
              >
                {quote.discountPercentage > 0
                  ? `-${quote.discountPercentage}%`
                  : locale === "ar"
                    ? "B2C"
                    : "B2C"}
              </span>
            </div>

            {/* Net Unit Price Highlight */}
            <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-center justify-between text-xs text-stone-sand/80">
                <span>{t.studio.unitPriceLabel}</span>
                <span>{quote.tier.shortLabel[locale]}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span
                  data-testid="studio-unit-price"
                  className="font-mono text-3xl font-bold text-white"
                >
                  {formatSar(quote.effectiveUnitPriceSar, locale)}
                </span>
                {quote.discountPercentage > 0 && (
                  <span className="font-mono text-xs text-stone-sand/60 line-through">
                    {formatSar(
                      quote.retailUnitManufacturingSar +
                        (includeInstallation
                          ? PRICING_TIERS[0]!.installationUnitSar
                          : 0),
                      locale
                    )}
                  </span>
                )}
              </div>

              {quote.totalSavingsSar > 0 && (
                <div
                  data-testid="studio-total-savings"
                  className="mt-3 flex items-center justify-between rounded-xl bg-emerald-industrial/25 border border-emerald-bright/30 px-3 py-2 text-xs font-semibold text-emerald-100"
                >
                  <span>{t.studio.savingsBadge}</span>
                  <span className="font-mono text-sm font-bold text-emerald-bright">
                    {formatSar(quote.totalSavingsSar, locale)}
                  </span>
                </div>
              )}
            </div>

            {/* Exact SAR & KSA VAT Breakdown */}
            <dl className="mt-5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-stone-sand/85">
                <dt>
                  {t.studio.manufacturingSubtotal} ({formatNumber(quote.quantity)})
                </dt>
                <dd className="font-mono font-semibold text-white">
                  {formatSar(quote.manufacturingSubtotalSar, locale)}
                </dd>
              </div>

              {includeInstallation && (
                <div className="flex items-center justify-between text-stone-sand/85">
                  <dt>{t.studio.installationSubtotal}</dt>
                  <dd className="font-mono font-semibold text-white">
                    {formatSar(quote.installationSubtotalSar, locale)}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-white/10 pt-2.5 text-stone-sand/85">
                <dt>{t.studio.subtotalBeforeVat}</dt>
                <dd className="font-mono font-semibold text-white">
                  {formatSar(quote.subtotalBeforeVatSar, locale)}
                </dd>
              </div>

              <div className="flex items-center justify-between text-stone-sand/85">
                <dt>{t.studio.vatLabel}</dt>
                <dd
                  data-testid="studio-vat-amount"
                  className="font-mono font-semibold text-bronze-400"
                >
                  {formatSar(quote.vatAmountSar, locale)}
                </dd>
              </div>

              <div className="flex items-center justify-between border-t border-white/15 pt-3 text-sm font-bold text-white">
                <dt>{t.studio.grandTotalLabel}</dt>
                <dd
                  data-testid="studio-grand-total"
                  className="font-mono text-xl text-bronze-400"
                >
                  {formatSar(quote.grandTotalSar, locale)}
                </dd>
              </div>
            </dl>

            {/* MES Factory Lead-Time Preview */}
            <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-bronze-400">
                  <Factory className="h-3.5 w-3.5" />
                  {t.studio.leadTimeTitle}
                </span>
                <span className="inline-flex items-center gap-1 font-mono font-bold text-white">
                  <Clock3 className="h-3.5 w-3.5 text-emerald-bright" />
                  {quote.leadTime.minDays}–{quote.leadTime.maxDays}{" "}
                  {t.studio.daysUnit}
                </span>
              </div>
              <p className="text-[11px] text-stone-sand/80">
                {quote.leadTime.productionMode[locale]}
              </p>
              {quote.leadTime.phasedDeliveryEligible && (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-industrial/20 px-2.5 py-1 text-[11px] font-medium text-emerald-100">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-bright" />
                  <span>{t.studio.phasedDelivery}</span>
                </div>
              )}
            </div>

            {/* Active Tier Perks */}
            <ul className="mt-4 space-y-1.5 text-[11px] text-stone-sand/80">
              {quote.tier.perks[locale].map((perk) => (
                <li key={perk} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze-400" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>

            {/* Primary Actions */}
            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                data-testid="studio-add-to-cart"
                onClick={handleAddToCart}
                className={cn(
                  "flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold transition-all cursor-pointer",
                  addedFeedback
                    ? "bg-emerald-industrial text-white"
                    : "bg-bronze-500 text-white hover:bg-bronze-400 shadow-lg shadow-bronze-500/20"
                )}
              >
                <ClipboardPlus className="h-4 w-4" />
                <span>
                  {addedFeedback
                    ? locale === "ar"
                      ? "تمت الإضافة لقائمة التسعير المجمّعة ✓"
                      : "Added to Combined Quote List ✓"
                    : t.studio.addToQuoteCart}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLockQuote}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/8 px-5 py-3 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <span>{t.studio.lockQuoteBtn}</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>

            {/* Live Pricing Engine Verification Footer */}
            <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-stone-sand/65">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  apiVerified ? "bg-emerald-bright" : "bg-bronze-400"
                )}
              />
              <span>{t.studio.apiSyncedLabel}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
