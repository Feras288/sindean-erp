"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardPlus,
  Clock3,
  Download,
  Droplets,
  Factory,
  Flame,
  Minus,
  Plus,
  QrCode,
  ShieldCheck,
  TrendingDown,
  Volume2,
  Wrench,
} from "lucide-react";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { DoorElevationVisualizer } from "@/components/product/DoorElevationVisualizer";
import { useOptionalPlatform } from "@/context/PlatformContext";
import {
  CORE_OPTIONS,
  DIMENSION_OPTIONS,
  DOOR_CATALOG,
  FRAME_OPTIONS,
  HANDLE_OPTIONS,
  PRICING_TIERS,
  WALL_THICKNESS_OPTIONS,
} from "@/data/catalog";
import { formatNumber, formatSar } from "@/data/i18n";
import {
  calculateTieredQuote,
  getTierUnitPriceForDoor,
} from "@/domain/wpc/pricing-engine";
import type {
  CoreOptionId,
  CustomerMode,
  DimensionOptionId,
  DoorModel,
  FrameOptionId,
  HandleOptionId,
  Locale,
  WallThicknessOptionId,
} from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface ProductDetailClientProps {
  door: DoorModel;
}

const QTY_PRESETS = [1, 10, 50, 200];

export function ProductDetailClient({ door }: ProductDetailClientProps) {
  const platform = useOptionalPlatform();
  const [fallbackLocale, setFallbackLocale] = useState<Locale>("ar");
  const [fallbackMode, setFallbackMode] = useState<CustomerMode>("b2c");

  const locale = platform ? platform.locale : fallbackLocale;
  const mode = platform ? platform.mode : fallbackMode;

  const [finishId, setFinishId] = useState<string>(door.defaultFinishId);
  const [handleId, setHandleId] = useState<HandleOptionId>(door.defaultHandleId);
  const [coreId, setCoreId] = useState<CoreOptionId>("standard-45");
  const [dimensionId, setDimensionId] = useState<DimensionOptionId>("90x210");
  const [wallThicknessId, setWallThicknessId] =
    useState<WallThicknessOptionId>("10-14cm");
  const [frameId, setFrameId] = useState<FrameOptionId>(
    door.category === "frameless" ? "aluminum-concealed" : "wpc-standard"
  );
  const [includeInstallation, setIncludeInstallation] = useState<boolean>(true);
  const [quantity, setQuantity] = useState<number>(mode === "b2b" ? 50 : 1);
  const [activeTab, setActiveTab] = useState<"specs" | "tiers" | "warranty">(
    "specs"
  );
  const [addedToCart, setAddedToCart] = useState<boolean>(false);

  useEffect(() => {
    document.title =
      locale === "ar"
        ? `${door.name.ar} (${door.sku}) | سنديان SINDEAN`
        : `${door.name.en} (${door.sku}) | SINDEAN`;
  }, [locale, door.name.ar, door.name.en, door.sku]);

  const activeFinish = useMemo(
    () => door.finishes.find((f) => f.id === finishId) ?? door.finishes[0]!,
    [door.finishes, finishId]
  );

  const activeHandle = useMemo(
    () => HANDLE_OPTIONS.find((h) => h.id === handleId) ?? HANDLE_OPTIONS[0]!,
    [handleId]
  );

  const quote = useMemo(
    () =>
      calculateTieredQuote({
        doorId: door.id,
        quantity,
        coreId,
        dimensionId,
        frameId,
        handleId,
        wallThicknessId,
        includeInstallation,
        customerTrack:
          quantity >= 200
            ? "distributor"
            : quantity >= 50
              ? "contractor"
              : "homeowner",
      }),
    [
      door.id,
      quantity,
      coreId,
      dimensionId,
      frameId,
      handleId,
      wallThicknessId,
      includeInstallation,
    ]
  );

  const specSheetPdfUrl = useMemo(() => {
    const params = new URLSearchParams({
      finishId: activeFinish.id,
      coreId,
      dimensionId,
      frameId,
      handleId,
      wallThicknessId,
      qty: String(quantity),
      install: includeInstallation ? "1" : "0",
    });
    return `/api/products/${door.slug}/spec-sheet?${params.toString()}`;
  }, [
    door.slug,
    activeFinish.id,
    coreId,
    dimensionId,
    frameId,
    handleId,
    wallThicknessId,
    quantity,
    includeInstallation,
  ]);

  const relatedDoors = useMemo(
    () => DOOR_CATALOG.filter((d) => d.id !== door.id).slice(0, 3),
    [door.id]
  );

  const handleQty = (next: number) => {
    setQuantity(Math.min(5000, Math.max(1, Math.floor(next || 1))));
  };

  const handleChangeMode = (nextMode: CustomerMode) => {
    if (platform) platform.setMode(nextMode);
    else setFallbackMode(nextMode);
    if (nextMode === "b2b" && quantity < 10) setQuantity(50);
    if (nextMode === "b2c" && quantity >= 10) setQuantity(1);
  };

  const handleAddConfiguredToCart = () => {
    if (platform) {
      platform.addCartItem({
        doorId: door.id,
        finishId: activeFinish.id,
        coreId,
        dimensionId,
        frameId,
        handleId,
        wallThicknessId,
        includeInstallation,
        quantity,
      });
    }
    setAddedToCart(true);
    window.setTimeout(() => setAddedToCart(false), 1800);
  };

  const handleRequestOfficialProposal = () => {
    const coreLabel =
      CORE_OPTIONS.find((c) => c.id === coreId)?.name[locale] ?? coreId;
    const dimLabel =
      DIMENSION_OPTIONS.find((d) => d.id === dimensionId)?.name[locale] ??
      dimensionId;
    const frameLabel =
      FRAME_OPTIONS.find((f) => f.id === frameId)?.name[locale] ?? frameId;
    const wallLabel =
      WALL_THICKNESS_OPTIONS.find((w) => w.id === wallThicknessId)?.name[
        locale
      ] ?? wallThicknessId;

    const noteSummary =
      locale === "ar"
        ? `تكوين باب ${door.name.ar} (${door.sku}) × ${quantity} | القشرة: ${activeFinish.name.ar} (${activeFinish.code}) | المقبض: ${activeHandle.name.ar} | ${coreLabel} | ${dimLabel} | سماكة الجدار: ${wallLabel} | ${frameLabel} | الإجمالي التقديري شامل الضريبة: ${formatSar(quote.grandTotalSar, "ar")}`
        : `Door Config: ${door.name.en} (${door.sku}) × ${quantity} | Finish: ${activeFinish.name.en} (${activeFinish.code}) | Handle: ${activeHandle.name.en} | ${coreLabel} | ${dimLabel} | Wall: ${wallLabel} | ${frameLabel} | Est. Total incl. VAT: ${formatSar(quote.grandTotalSar, "en")}`;

    if (platform) {
      platform.proceedToRfq({
        doorId: door.id,
        quantity,
        customerTrack:
          quantity >= 200
            ? "distributor"
            : quantity >= 10
              ? "contractor"
              : "homeowner",
        includeInstallation,
        notes: noteSummary,
      });
    }
  };

  const BreadcrumbSep = locale === "ar" ? ChevronLeft : ChevronRight;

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
        onJumpToRfq={handleRequestOfficialProposal}
      />

      <main className="flex-1">
        {/* Top Breadcrumb Bar */}
        <div className="border-b border-stone-sand/80 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-xs sm:px-6 lg:px-8">
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-2 text-oak-muted"
            >
              <Link href="/" className="hover:text-oak-ink transition-colors">
                {locale === "ar" ? "الرئيسية" : "Home"}
              </Link>
              <BreadcrumbSep className="h-3.5 w-3.5 opacity-60" />
              <Link
                href="/catalog"
                className="hover:text-oak-ink transition-colors"
              >
                {locale === "ar" ? "الكتالوج المتقدم" : "Catalog"}
              </Link>
              <BreadcrumbSep className="h-3.5 w-3.5 opacity-60" />
              <span className="font-bold text-oak-ink">{door.name[locale]}</span>
            </nav>

            <a
              href={specSheetPdfUrl}
              download
              data-testid="top-download-pdf-link"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-1.5 text-xs font-bold text-oak-ink hover:border-bronze-500 hover:bg-white transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-bronze-600" />
              <span>
                {locale === "ar"
                  ? "تنزيل ورقة المواصفات (PDF)"
                  : "Download Spec Sheet (PDF)"}
              </span>
            </a>
          </div>
        </div>

        {/* Main 2-Column Visual Configurator Studio */}
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-start">
            {/* Sticky Visual Stage (5 cols) */}
            <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-5">
              <DoorElevationVisualizer
                door={door}
                finish={activeFinish}
                handle={activeHandle}
                coreId={coreId}
                dimensionId={dimensionId}
                frameId={frameId}
                wallThicknessId={wallThicknessId}
                locale={locale}
              />

              {/* Compact Engineering Telemetry Strip */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  {
                    icon: Droplets,
                    val: `<${door.specs.waterAbsorptionPct}%`,
                    label: locale === "ar" ? "امتصاص الماء" : "Water",
                    accent: "text-emerald-industrial",
                  },
                  {
                    icon: Volume2,
                    val: `${door.specs.acousticRatingDb} dB`,
                    label: locale === "ar" ? "عزل صوتي" : "Acoustic",
                    accent: "text-bronze-600",
                  },
                  {
                    icon: Flame,
                    val: `Class ${door.specs.fireClass}`,
                    label: locale === "ar" ? "مقاوم للهب" : "Fire",
                    accent: "text-bronze-600",
                  },
                  {
                    icon: ShieldCheck,
                    val: `${door.specs.warrantyYears}Y`,
                    label: locale === "ar" ? "ضمان مصنعي" : "Warranty",
                    accent: "text-emerald-industrial",
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-2xl border border-stone-sand bg-white p-3 text-center"
                  >
                    <metric.icon className={cn("mx-auto h-4 w-4", metric.accent)} />
                    <div
                      dir="ltr"
                      className="mt-1 font-mono text-xs font-bold text-oak-ink"
                    >
                      {metric.val}
                    </div>
                    <div className="text-[10px] text-oak-muted">
                      {metric.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Configuration & Live Tiered Pricing Column (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Header */}
              <div className="space-y-3 border-b border-stone-sand/80 pb-6">
                <div className="flex flex-wrap items-center gap-2">
                  {door.badge && (
                    <span className="rounded-full bg-bronze-500/15 px-3 py-1 text-xs font-bold text-bronze-700">
                      {door.badge[locale]}
                    </span>
                  )}
                  <span className="rounded-lg bg-stone-warm px-2.5 py-1 font-mono text-xs font-bold text-oak-ink">
                    {door.sku}
                  </span>
                  <span className="rounded-full bg-emerald-industrial/12 px-3 py-1 text-xs font-semibold text-emerald-industrial">
                    {locale === "ar" ? "صُنع في السعودية • SASO" : "Made in KSA • SASO"}
                  </span>
                </div>

                <h1 className="font-display text-3xl font-bold text-oak-ink sm:text-4xl">
                  {door.name[locale]}
                </h1>
                <p className="text-sm sm:text-base text-oak-muted leading-relaxed">
                  {door.description[locale]}
                </p>
              </div>

              {/* Configurator Controls Card */}
              <div className="rounded-3xl border border-stone-sand bg-white p-6 space-y-6 shadow-xs">
                {/* 1. Finish Swatches */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-oak-ink">
                      {locale === "ar"
                        ? "1. لون وقشرة WPC المقاومة للخدش"
                        : "1. Scratch-Resistant WPC Surface Finish"}
                    </span>
                    <span className="font-semibold text-bronze-700">
                      {activeFinish.name[locale]} ({activeFinish.code})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {door.finishes.map((swatch) => {
                      const active = swatch.id === activeFinish.id;
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          data-testid={`product-finish-${swatch.id}`}
                          onClick={() => setFinishId(swatch.id)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-2xl border p-3 text-start transition-all cursor-pointer",
                            active
                              ? "border-oak-ink bg-stone-warm/70 ring-1 ring-oak-ink"
                              : "border-stone-sand bg-white hover:border-bronze-400"
                          )}
                        >
                          <span
                            className="h-7 w-7 shrink-0 rounded-full border border-black/15"
                            style={{
                              background: `linear-gradient(135deg, ${swatch.hex} 0%, ${swatch.grainHex} 100%)`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-oak-ink leading-snug">
                              {swatch.name[locale]}
                            </div>
                            <div className="font-mono text-[10px] text-oak-muted">
                              {swatch.code}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Handle & Magnetic Hardware */}
                <div className="space-y-3 border-t border-stone-sand/60 pt-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-oak-ink">
                      {locale === "ar"
                        ? "2. المقبض والقفل المغناطيسي الإيطالي"
                        : "2. Italian Magnetic Lever & Lock Finish"}
                    </span>
                    <span className="font-mono text-[11px] text-oak-muted">
                      {activeHandle.materialCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {HANDLE_OPTIONS.map((option) => {
                      const active = option.id === handleId;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          data-testid={`product-handle-${option.id}`}
                          onClick={() => setHandleId(option.id)}
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-2xl border p-3 text-start transition-all cursor-pointer",
                            active
                              ? "border-oak-ink bg-stone-warm/70 ring-1 ring-oak-ink"
                              : "border-stone-sand bg-white hover:border-bronze-400"
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="h-7 w-7 shrink-0 rounded-full border border-black/15"
                              style={{
                                background: `linear-gradient(135deg, ${option.accentHex} 0%, ${option.hex} 100%)`,
                              }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-oak-ink leading-snug">
                                {option.name[locale]}
                              </div>
                              <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-oak-muted">
                                {option.description[locale]}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-bold text-bronze-700">
                            {option.priceDeltaSar === 0
                              ? locale === "ar"
                                ? "مشمول"
                                : "Incl."
                              : `+${option.priceDeltaSar}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Core Engineering */}
                <div className="space-y-3 border-t border-stone-sand/60 pt-5">
                  <span className="block text-xs font-bold text-oak-ink">
                    {locale === "ar"
                      ? "3. بنية قلب الباب والعزل الصوتي"
                      : "3. WPC Core Structure & Acoustic Rating"}
                  </span>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {CORE_OPTIONS.map((core) => {
                      const active = core.id === coreId;
                      return (
                        <button
                          key={core.id}
                          type="button"
                          onClick={() => setCoreId(core.id)}
                          className={cn(
                            "rounded-2xl border p-3 text-start transition-all cursor-pointer",
                            active
                              ? "border-oak-ink bg-stone-warm/70 ring-1 ring-oak-ink"
                              : "border-stone-sand bg-white hover:border-bronze-400"
                          )}
                        >
                          <div className="text-xs font-bold text-oak-ink">
                            {core.name[locale]}
                          </div>
                          <p className="mt-1 text-[11px] text-oak-muted leading-snug">
                            {core.description[locale]}
                          </p>
                          <div className="mt-2 font-mono text-[11px] font-bold text-bronze-700">
                            {core.priceDeltaSar === 0
                              ? locale === "ar"
                                ? "مشمول"
                                : "Included"
                              : `+${formatSar(core.priceDeltaSar, locale)}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Dimensions, Wall Thickness & Frame */}
                <div className="grid grid-cols-1 gap-4 border-t border-stone-sand/60 pt-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <span className="block text-xs font-bold text-oak-ink">
                      {locale === "ar" ? "4. مقاس الفتحة" : "4. Door Dimensions"}
                    </span>
                    {DIMENSION_OPTIONS.map((dim) => (
                      <button
                        key={dim.id}
                        type="button"
                        onClick={() => setDimensionId(dim.id)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs transition-all cursor-pointer",
                          dimensionId === dim.id
                            ? "border-oak-ink bg-stone-warm/70 font-bold text-oak-ink"
                            : "border-stone-sand bg-white text-oak-muted hover:border-bronze-400"
                        )}
                      >
                        <span>{dim.name[locale]}</span>
                        <span className="font-mono font-semibold text-bronze-700">
                          {dim.priceDeltaSar === 0
                            ? locale === "ar"
                              ? "قياسي"
                              : "Std"
                            : `+${dim.priceDeltaSar}`}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-bold text-oak-ink">
                      {locale === "ar" ? "5. سماكة الجدار (عمق الحلق)" : "5. Wall Thickness (Jamb Depth)"}
                    </span>
                    {WALL_THICKNESS_OPTIONS.map((wall) => (
                      <button
                        key={wall.id}
                        type="button"
                        onClick={() => setWallThicknessId(wall.id)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs transition-all cursor-pointer",
                          wallThicknessId === wall.id
                            ? "border-oak-ink bg-stone-warm/70 font-bold text-oak-ink"
                            : "border-stone-sand bg-white text-oak-muted hover:border-bronze-400"
                        )}
                      >
                        <span>{wall.name[locale]}</span>
                        <span className="font-mono font-semibold text-bronze-700">
                          {wall.priceDeltaSar === 0
                            ? locale === "ar"
                              ? "قياسي"
                              : "Std"
                            : `+${wall.priceDeltaSar}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Frame System + Installation */}
                <div className="space-y-3 border-t border-stone-sand/60 pt-5">
                  <span className="block text-xs font-bold text-oak-ink">
                    {locale === "ar" ? "6. نظام الحلق والتركيب" : "6. Frame System & Installation"}
                  </span>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {FRAME_OPTIONS.map((frame) => (
                      <button
                        key={frame.id}
                        type="button"
                        onClick={() => setFrameId(frame.id)}
                        className={cn(
                          "rounded-2xl border p-3 text-start transition-all cursor-pointer",
                          frameId === frame.id
                            ? "border-oak-ink bg-stone-warm/70 ring-1 ring-oak-ink"
                            : "border-stone-sand bg-white hover:border-bronze-400"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-oak-ink">
                          <span>{frame.name[locale]}</span>
                          <span className="font-mono text-bronze-700 shrink-0">
                            {frame.priceDeltaSar === 0
                              ? locale === "ar"
                                ? "مشمول"
                                : "Incl."
                              : `+${frame.priceDeltaSar}`}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-oak-muted">
                          {frame.description[locale]}
                        </p>
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center justify-between gap-4 rounded-2xl border border-stone-sand bg-stone-alabaster/70 p-3.5 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <Wrench className="h-4 w-4 text-bronze-600 shrink-0" />
                      <div className="text-xs">
                        <div className="font-bold text-oak-ink">
                          {locale === "ar"
                            ? "تضمين خدمة التركيب المعتمد داخل المملكة"
                            : "Include Certified KSA Site Installation"}
                        </div>
                        <div className="text-[11px] text-oak-muted">
                          {formatSar(quote.tier.installationUnitSar, locale)} /{" "}
                          {locale === "ar" ? "للباب في هذه الشريحة" : "door at this tier"}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={includeInstallation}
                      onChange={(e) => setIncludeInstallation(e.target.checked)}
                      className="h-4 w-4 accent-oak-ink rounded cursor-pointer"
                    />
                  </label>
                </div>

                {/* Quantity & Volume Tier Selector */}
                <div className="rounded-2xl border border-stone-sand bg-stone-alabaster/80 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label
                      htmlFor="product-qty-input"
                      className="text-xs font-bold text-oak-ink"
                    >
                      {locale === "ar"
                        ? "7. الكمية المطلوبة (لفتح السعر المتدرج)"
                        : "7. Order Quantity (Unlocks Tiered Factory Pricing)"}
                    </label>
                    <div className="inline-flex items-center rounded-xl border border-stone-sand bg-white p-1">
                      <button
                        type="button"
                        onClick={() => handleQty(quantity - 1)}
                        aria-label="Decrease"
                        className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-stone-warm cursor-pointer"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <input
                        id="product-qty-input"
                        data-testid="product-qty-input"
                        type="number"
                        min={1}
                        max={5000}
                        value={quantity}
                        onChange={(e) => handleQty(Number(e.target.value))}
                        className="w-20 bg-transparent text-center font-mono text-sm font-bold text-oak-ink focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleQty(quantity + 1)}
                        aria-label="Increase"
                        className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-stone-warm cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {QTY_PRESETS.map((preset) => {
                      const active = quantity === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          data-testid={`product-qty-preset-${preset}`}
                          onClick={() => handleQty(preset)}
                          className={cn(
                            "rounded-xl py-2 font-mono text-xs font-bold transition-colors cursor-pointer",
                            active
                              ? "bg-oak-ink text-white"
                              : "border border-stone-sand bg-white text-oak-ink hover:border-bronze-500"
                          )}
                        >
                          {preset} {locale === "ar" ? "باب" : "qty"}
                        </button>
                      );
                    })}
                  </div>

                  {quote.nextTierUpsell && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-industrial/10 border border-emerald-industrial/20 px-3.5 py-2.5 text-xs">
                      <span className="inline-flex items-center gap-2 text-oak-ink">
                        <TrendingDown className="h-4 w-4 text-emerald-industrial shrink-0" />
                        <span>
                          {locale === "ar"
                            ? `أضف ${formatNumber(quote.nextTierUpsell.doorsNeeded)} باب لتفعيل خصم إضافي +${quote.nextTierUpsell.additionalDiscountPct}%`
                            : `Add ${formatNumber(quote.nextTierUpsell.doorsNeeded)} doors to unlock +${quote.nextTierUpsell.additionalDiscountPct}% extra off`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleQty(quote.nextTierUpsell!.nextTier.minQty)
                        }
                        className="font-bold text-emerald-industrial hover:underline cursor-pointer"
                      >
                        {locale === "ar"
                          ? `رفع إلى ${quote.nextTierUpsell.nextTier.minQty}`
                          : `Set to ${quote.nextTierUpsell.nextTier.minQty}`}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Obsidian Commercial Quote Sheet */}
              <div className="rounded-3xl bg-oak-ink p-6 text-stone-alabaster shadow-xl space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/12 pb-4">
                  <div>
                    <span className="text-xs text-bronze-400 font-semibold">
                      {quote.tier.name[locale]}
                    </span>
                    <div className="mt-1 flex items-baseline gap-2.5">
                      <span
                        data-testid="product-configured-unit-price"
                        className="font-mono text-3xl font-bold text-white"
                      >
                        {formatSar(quote.effectiveUnitPriceSar, locale)}
                      </span>
                      <span className="text-xs text-stone-sand/75">
                        / {locale === "ar" ? "للباب" : "door"}
                      </span>
                    </div>
                  </div>
                  <span
                    data-testid="product-active-discount-badge"
                    className="rounded-full bg-emerald-industrial px-3 py-1 font-mono text-xs font-bold text-white"
                  >
                    {quote.discountPercentage > 0
                      ? `-${quote.discountPercentage}%`
                      : "B2C"}
                  </span>
                </div>

                <dl className="space-y-2 text-xs">
                  {quote.totalSavingsSar > 0 && (
                    <div className="flex justify-between rounded-xl bg-emerald-industrial/20 border border-emerald-bright/25 px-3 py-2 font-semibold text-emerald-100">
                      <dt>
                        {locale === "ar"
                          ? "إجمالي التوفير المتدرج"
                          : "Total Volume Savings"}
                      </dt>
                      <dd className="font-mono font-bold text-emerald-bright">
                        {formatSar(quote.totalSavingsSar, locale)}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between text-stone-sand/85">
                    <dt>
                      {locale === "ar"
                        ? `المجموع قبل الضريبة (${formatNumber(quote.quantity)} باب)`
                        : `Subtotal Excl. VAT (${formatNumber(quote.quantity)})`}
                    </dt>
                    <dd className="font-mono font-semibold text-white">
                      {formatSar(quote.subtotalBeforeVatSar, locale)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-stone-sand/85">
                    <dt>
                      {locale === "ar"
                        ? "ضريبة القيمة المضافة (15% ZATCA)"
                        : "KSA VAT (15% ZATCA)"}
                    </dt>
                    <dd className="font-mono font-semibold text-bronze-400">
                      {formatSar(quote.vatAmountSar, locale)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-white/15 pt-2.5 text-sm font-bold text-white">
                    <dt>
                      {locale === "ar"
                        ? "الإجمالي النهائي شامل الضريبة"
                        : "Grand Total (Incl. VAT)"}
                    </dt>
                    <dd
                      data-testid="product-grand-total"
                      className="font-mono text-xl text-bronze-400"
                    >
                      {formatSar(quote.grandTotalSar, locale)}
                    </dd>
                  </div>
                </dl>

                {/* MES Lead Time */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-stone-sand/85">
                    <Factory className="h-4 w-4 text-bronze-400" />
                    {quote.leadTime.productionMode[locale]}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-bright">
                    <Clock3 className="h-3.5 w-3.5" />
                    {quote.leadTime.minDays}–{quote.leadTime.maxDays}{" "}
                    {locale === "ar" ? "أيام عمل" : "days"}
                  </span>
                </div>

                {/* Actions */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    data-testid="product-add-to-cart"
                    onClick={handleAddConfiguredToCart}
                    className={cn(
                      "inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-xs font-bold transition-all cursor-pointer",
                      addedToCart
                        ? "bg-emerald-industrial text-white"
                        : "bg-bronze-500 text-white hover:bg-bronze-400"
                    )}
                  >
                    {addedToCart ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <ClipboardPlus className="h-4 w-4" />
                    )}
                    <span>
                      {addedToCart
                        ? locale === "ar"
                          ? "تمت الإضافة لقائمة التسعير ✓"
                          : "Added to Quote List ✓"
                        : locale === "ar"
                          ? "إضافة لقائمة التسعير المجمّعة"
                          : "Add to Combined Quote List"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="product-request-rfq"
                    onClick={handleRequestOfficialProposal}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/8 px-5 py-3.5 text-xs font-bold text-white hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <span>
                      {locale === "ar"
                        ? "اطلب عرض سعر رسمي"
                        : "Request Formal Quote"}
                    </span>
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>

                <a
                  href={specSheetPdfUrl}
                  download
                  data-testid="download-spec-sheet-pdf"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-bronze-400/35 bg-bronze-500/12 px-4 py-3 text-xs font-bold text-bronze-400 hover:bg-bronze-500/20 transition-colors"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {locale === "ar"
                      ? `تحميل ملف المواصفات والتسعير المخصص (PDF Spec Sheet — ${door.sku})`
                      : `Download Configured Engineering Spec Sheet PDF (${door.sku})`}
                  </span>
                </a>
              </div>
            </div>
          </div>

          {/* Lower Technical Data Tabs */}
          <div className="mt-14 rounded-3xl border border-stone-sand bg-white p-6 sm:p-8 shadow-xs">
            <div
              role="tablist"
              className="flex flex-wrap gap-2 border-b border-stone-sand pb-4"
            >
              {[
                {
                  id: "specs" as const,
                  label:
                    locale === "ar"
                      ? "المواصفات الهندسية الكاملة"
                      : "Full Engineering Datasheet",
                },
                {
                  id: "tiers" as const,
                  label:
                    locale === "ar"
                      ? "جدول الأسعار المتدرجة لهذا التكوين"
                      : "Configured 4-Tier Price Matrix",
                },
                {
                  id: "warranty" as const,
                  label:
                    locale === "ar"
                      ? "التركيب والضمان وتتبع MES QR"
                      : "Installation, Warranty & MES QR",
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "rounded-xl px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer",
                    activeTab === tab.id
                      ? "bg-oak-ink text-white"
                      : "bg-stone-alabaster text-oak-muted hover:text-oak-ink"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === "specs" && (
              <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-stone-sand">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-stone-sand/60">
                      {[
                        [
                          locale === "ar" ? "رمز الصنف (SKU)" : "Model SKU",
                          door.sku,
                        ],
                        [
                          locale === "ar" ? "سماكة الدرفة القياسية" : "Standard Leaf Thickness",
                          `${door.specs.thicknessMm} mm`,
                        ],
                        [
                          locale === "ar" ? "كثافة مركب WPC" : "Composite Density",
                          `${door.specs.densityKgM3} kg/m³`,
                        ],
                        [
                          locale === "ar" ? "نسبة امتصاص الماء (72 ساعة)" : "Water Absorption (72h)",
                          `< ${door.specs.waterAbsorptionPct}%`,
                        ],
                        [
                          locale === "ar" ? "العزل الصوتي المختبري" : "Acoustic Attenuation",
                          `${door.specs.acousticRatingDb} dB`,
                        ],
                        [
                          locale === "ar" ? "معامل العزل الحراري" : "Thermal Conductivity",
                          door.specs.thermalConductivity,
                        ],
                        [
                          locale === "ar" ? "تصنيف مقاومة اللهب" : "Flame Retardancy",
                          `Class ${door.specs.fireClass}`,
                        ],
                        [
                          locale === "ar" ? "مرونة سماكة الجدار" : "Wall Thickness Range",
                          door.specs.wallThicknessRangeCm,
                        ],
                        [
                          locale === "ar" ? "اختبار تحمل التشغيل" : "Cycle Endurance",
                          door.specs.cycleTestRating,
                        ],
                      ].map(([k, v]) => (
                        <tr key={k} className="even:bg-stone-alabaster/60">
                          <td className="px-4 py-3 font-semibold text-oak-muted">
                            {k}
                          </td>
                          <td
                            dir="ltr"
                            className="px-4 py-3 text-end font-mono font-bold text-oak-ink"
                          >
                            {v}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="lg:col-span-5 space-y-5">
                  <div>
                    <h3 className="font-display text-base font-bold text-oak-ink mb-3">
                      {locale === "ar"
                        ? "أبرز المزايا التصنيعية"
                        : "Key Manufacturing Highlights"}
                    </h3>
                    <ul className="space-y-2.5 text-xs text-oak-muted leading-relaxed">
                      {door.engineeringHighlights[locale].map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-industrial" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-display text-base font-bold text-oak-ink mb-2.5">
                      {locale === "ar" ? "الفراغات الموصى بها" : "Recommended Spaces"}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {door.recommendedSpaces[locale].map((space) => (
                        <span
                          key={space}
                          className="rounded-full border border-stone-sand bg-stone-warm/70 px-3 py-1 text-xs font-semibold text-oak-ink"
                        >
                          {space}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "tiers" && (
              <div className="mt-6 overflow-x-auto">
                <p className="text-xs text-oak-muted mb-3">
                  {locale === "ar"
                    ? "الأسعار التالية محسوبة مباشرة للتكوين الذي اخترته أعلاه (شاملة القشرة والمقبض والحلق وسماكة الجدار) — اضغط على أي شريحة لتطبيقها فوراً:"
                    : "Prices below reflect your exact active configuration (finish, handle, core, dimensions & wall jamb) — click any tier row to apply it:"}
                </p>
                <table className="w-full text-xs border-collapse overflow-hidden rounded-2xl border border-stone-sand">
                  <thead className="bg-stone-warm text-oak-muted">
                    <tr>
                      <th className="px-4 py-3 text-start font-bold">
                        {locale === "ar" ? "الشريحة" : "Tier"}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {locale === "ar" ? "نطاق الكمية" : "Quantity"}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {locale === "ar" ? "الخصم" : "Discount"}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {locale === "ar" ? "سعر الباب المصنع" : "Configured Door"}
                      </th>
                      <th className="px-4 py-3 text-start font-bold">
                        {locale === "ar" ? "سعر التركيب / باب" : "Install / Door"}
                      </th>
                      <th className="px-4 py-3 text-end font-bold">
                        {locale === "ar" ? "الإجراء" : "Action"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-sand/60">
                    {PRICING_TIERS.map((tier) => {
                      const unitMfg = getTierUnitPriceForDoor(
                        quote.retailUnitManufacturingSar,
                        tier
                      );
                      const isMatched = tier.id === quote.tier.id;
                      return (
                        <tr
                          key={tier.id}
                          className={cn(
                            isMatched ? "bg-emerald-industrial/8" : "hover:bg-stone-alabaster"
                          )}
                        >
                          <td className="px-4 py-3.5 font-bold text-oak-ink">
                            {tier.name[locale]}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-oak-muted">
                            {tier.shortLabel[locale]}
                          </td>
                          <td className="px-4 py-3.5 font-mono font-bold text-emerald-industrial">
                            {tier.discountRate > 0
                              ? `-${Math.round(tier.discountRate * 100)}%`
                              : "—"}
                          </td>
                          <td className="px-4 py-3.5 font-mono font-bold text-oak-ink">
                            {formatSar(unitMfg, locale)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-oak-muted">
                            {formatSar(tier.installationUnitSar, locale)}
                          </td>
                          <td className="px-4 py-3.5 text-end">
                            <button
                              type="button"
                              onClick={() => handleQty(tier.minQty)}
                              className={cn(
                                "rounded-lg px-3 py-1.5 text-[11px] font-bold cursor-pointer",
                                isMatched
                                  ? "bg-emerald-industrial text-white"
                                  : "bg-oak-ink text-white hover:bg-bronze-600"
                              )}
                            >
                              {isMatched
                                ? locale === "ar"
                                  ? "مفعلة الآن"
                                  : "Active"
                                : locale === "ar"
                                  ? `تطبيق (${tier.minQty})`
                                  : `Apply (${tier.minQty})`}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === "warranty" && (
              <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
                {[
                  {
                    icon: ShieldCheck,
                    title:
                      locale === "ar"
                        ? "ضمان مصنعي 15 سنة شامل"
                        : "15-Year Factory Warranty",
                    body:
                      locale === "ar"
                        ? "يغطي الضمان الرسمي من مصنع سنديان بالرياض الانتفاخ، التقشر، النمل الأبيض، وثبات الأبعاد تحت ظروف المناخ السعودي."
                        : "Official Riyadh factory guarantee covering swelling, delamination, termites, and dimensional stability across Saudi climates.",
                  },
                  {
                    icon: QrCode,
                    title:
                      locale === "ar"
                        ? "هوية رقمية محفورة (MES QR)"
                        : "Laser-Etched MES QR Traceability",
                    body:
                      locale === "ar"
                        ? "يحمل كل باب وحلق رمز QR مرتبط بدفعة البثق وتقرير الفحص الليزري ورقم الغرفة لتسهيل الاستلام في المشاريع الكبرى."
                        : "Every door leaf and jamb carries a unique QR code linked to its extrusion batch, laser QC report, and project room tag.",
                  },
                  {
                    icon: Wrench,
                    title:
                      locale === "ar"
                        ? "رفع مقاسات بالليزر وتركيب معتمد"
                        : "Laser Survey & Certified Installation",
                    body:
                      locale === "ar"
                        ? "فرق فنية تابعة لمصنع سنديان تغطي 13 منطقة بالمملكة مع تثبيت فوم ألماني عازل للصوت ومعايرة دقيقة للمفصلات."
                        : "Factory-trained installation crews serving all 13 KSA regions with acoustic PU foam sealing and precision 3D hinge calibration.",
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="rounded-2xl border border-stone-sand bg-stone-alabaster/70 p-5 space-y-2.5"
                  >
                    <card.icon className="h-6 w-6 text-bronze-600" />
                    <h3 className="font-display text-sm font-bold text-oak-ink">
                      {card.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-oak-muted">
                      {card.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Related WPC Series */}
          <div className="mt-14">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-2xl font-bold text-oak-ink">
                {locale === "ar"
                  ? "سلاسل أبواب WPC أخرى من مصنع سنديان"
                  : "Explore Other SINDEAN WPC Series"}
              </h2>
              <Link
                href="/catalog"
                className="text-xs font-bold text-bronze-700 hover:text-oak-ink inline-flex items-center gap-1"
              >
                <span>{locale === "ar" ? "عرض الكل" : "View All"}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {relatedDoors.map((rel) => (
                <Link
                  key={rel.id}
                  href={`/products/${rel.slug}`}
                  className="group overflow-hidden rounded-3xl border border-stone-sand bg-white shadow-xs hover:shadow-lg transition-all"
                >
                  <div className="relative aspect-[4/3.6] bg-stone-warm overflow-hidden">
                    <Image
                      src={rel.image}
                      alt={rel.name[locale]}
                      fill
                      sizes="(max-width: 768px) 100vw, 33vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-4 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-oak-ink group-hover:text-bronze-600">
                        {rel.name[locale]}
                      </h3>
                      <p className="font-mono text-xs text-oak-muted mt-0.5">
                        {formatSar(rel.baseRetailPriceSar, locale)}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-emerald-industrial">
                      -31% B2B
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter locale={locale} />
    </div>
  );
}
