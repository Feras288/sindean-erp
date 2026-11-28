"use client";

import React from "react";
import Image from "next/image";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Calculator,
  CheckCircle2,
  Droplets,
  Home,
  Shield,
  Sparkles,
} from "lucide-react";
import { DOOR_CATALOG, PRICING_TIERS } from "@/data/catalog";
import { FACTORY_KPIS } from "@/data/engineering";
import { UI_COPY, formatSar } from "@/data/i18n";
import { getTierUnitPriceForDoor } from "@/domain/wpc/pricing-engine";
import type { CustomerMode, Locale } from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface HeroSectionProps {
  locale: Locale;
  mode: CustomerMode;
  onChangeMode: (mode: CustomerMode) => void;
  onJumpToStudio: () => void;
  onJumpToRfq: () => void;
}

export function HeroSection({
  locale,
  mode,
  onChangeMode,
  onJumpToStudio,
  onJumpToRfq,
}: HeroSectionProps) {
  const t = UI_COPY[locale];
  const isB2b = mode === "b2b";

  const lowestRetailPrice = Math.min(
    ...DOOR_CATALOG.map((d) => d.baseRetailPriceSar)
  );
  const distributorTier = PRICING_TIERS[PRICING_TIERS.length - 1]!;
  const lowestDistributorPrice = getTierUnitPriceForDoor(
    lowestRetailPrice,
    distributorTier
  );

  const displayAnchorPrice = isB2b ? lowestDistributorPrice : lowestRetailPrice;

  return (
    <section
      id="top"
      className="relative overflow-hidden bg-oak-ink text-stone-alabaster"
    >
      {/* Full-bleed Luxury WPC Architectural Photography */}
      <div className="absolute inset-0">
        <Image
          src="/images/hero-door.jpg"
          alt={
            locale === "ar"
              ? "باب WPC معماري فاخر من مصنع سنديان داخل فيلا سعودية حديثة"
              : "SINDEAN architectural WPC door installed inside a contemporary Riyadh villa"
          }
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-75"
        />
        {/* Directional Contrast Scrim adapting to RTL / LTR */}
        <div
          className={cn(
            "absolute inset-0",
            locale === "ar"
              ? "bg-gradient-to-l from-oak-ink via-oak-ink/88 to-oak-ink/35"
              : "bg-gradient-to-r from-oak-ink via-oak-ink/88 to-oak-ink/35"
          )}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-oak-ink via-transparent to-oak-ink/40" />
      </div>

      {/* Hero Main Container */}
      <div className="relative mx-auto max-w-7xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16 lg:px-8 lg:pt-20 lg:pb-14">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
          {/* Primary Copy Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* Live Factory Status + Mode Selector */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-bright/30 bg-emerald-industrial/25 px-3.5 py-1.5 text-xs font-medium text-emerald-100 backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-emerald-bright animate-pulse" />
                {t.hero.liveFactoryStatus}
              </span>
            </div>

            {/* Prominent Audience Switcher */}
            <div className="inline-flex flex-wrap items-center gap-2 rounded-2xl border border-white/15 bg-white/8 p-1.5 backdrop-blur-md">
              <button
                type="button"
                onClick={() => onChangeMode("b2c")}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer",
                  !isB2b
                    ? "bg-bronze-500 text-white shadow-md"
                    : "text-stone-sand/85 hover:text-white hover:bg-white/5"
                )}
              >
                <Home className="h-3.5 w-3.5" />
                <span>{t.modeB2c}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode("b2b")}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all cursor-pointer",
                  isB2b
                    ? "bg-emerald-industrial text-white shadow-md"
                    : "text-stone-sand/85 hover:text-white hover:bg-white/5"
                )}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{t.modeB2b}</span>
              </button>
            </div>

            <p className="text-xs font-semibold tracking-wider uppercase text-bronze-400">
              {isB2b ? t.hero.eyebrowB2b : t.hero.eyebrowB2c}
            </p>

            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-stone-alabaster sm:text-5xl lg:text-[3.25rem] lg:leading-[1.15]">
              {isB2b ? t.hero.headlineB2b : t.hero.headlineB2c}
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-stone-sand/90 sm:text-lg">
              {isB2b ? t.hero.subtitleB2b : t.hero.subtitleB2c}
            </p>

            {/* Quick Engineering Trust Chips */}
            <div className="flex flex-wrap gap-2.5 pt-1">
              {[
                {
                  icon: Droplets,
                  text:
                    locale === "ar"
                      ? "100% مقاوم للماء والرطوبة"
                      : "100% Waterproof & Moisture-Proof",
                },
                {
                  icon: Shield,
                  text:
                    locale === "ar"
                      ? "ضمان 15 سنة ضد النمل الأبيض"
                      : "15-Year Termite-Proof Warranty",
                },
                {
                  icon: Sparkles,
                  text:
                    locale === "ar"
                      ? "تسعير متدرج 4 شرائح حتى -31%"
                      : "4-Tier Volume Discounts up to -31%",
                },
              ].map((badge) => (
                <span
                  key={badge.text}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3.5 py-1.5 text-xs font-medium text-stone-alabaster/95 backdrop-blur-sm"
                >
                  <badge.icon className="h-3.5 w-3.5 text-bronze-400" />
                  {badge.text}
                </span>
              ))}
            </div>

            {/* Hero Primary & Secondary CTAs */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={onJumpToStudio}
                className="inline-flex items-center gap-2.5 rounded-2xl bg-bronze-500 px-6 py-4 text-sm font-bold text-white shadow-lg shadow-bronze-500/25 hover:bg-bronze-400 transition-all cursor-pointer"
              >
                <Calculator className="h-4 w-4" />
                <span>
                  {isB2b ? t.hero.ctaPrimaryB2b : t.hero.ctaPrimaryB2c}
                </span>
              </button>

              {isB2b ? (
                <button
                  type="button"
                  onClick={onJumpToRfq}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-6 py-4 text-sm font-semibold text-white backdrop-blur-md hover:bg-white/20 transition-all cursor-pointer"
                >
                  <span>{t.hero.ctaSecondaryB2b}</span>
                  {locale === "ar" ? (
                    <ArrowDownLeft className="h-4 w-4" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4" />
                  )}
                </button>
              ) : (
                <a
                  href="#collections"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-6 py-4 text-sm font-semibold text-white backdrop-blur-md hover:bg-white/20 transition-all"
                >
                  <span>{t.hero.ctaSecondaryB2c}</span>
                  {locale === "ar" ? (
                    <ArrowDownLeft className="h-4 w-4" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4" />
                  )}
                </a>
              )}
            </div>
          </div>

          {/* Right/End Floating Architectural Tiered Pricing Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-white/15 bg-oak-charcoal/85 p-6 backdrop-blur-xl shadow-2xl">
              <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <span className="text-xs font-medium text-stone-sand/80">
                    {isB2b
                      ? t.hero.priceAnchorLabelB2b
                      : t.hero.priceAnchorLabelB2c}
                  </span>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span
                      data-testid="hero-anchor-price"
                      className="font-mono text-3xl font-bold text-white sm:text-4xl"
                    >
                      {formatSar(displayAnchorPrice, locale)}
                    </span>
                    {isB2b && (
                      <span className="rounded-full bg-emerald-industrial px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                        -31% B2B
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-stone-sand/75">
                    {t.hero.perDoor}
                  </p>
                </div>
                <span className="rounded-xl border border-bronze-400/35 bg-bronze-500/15 px-3 py-1.5 font-mono text-xs font-semibold text-bronze-400">
                  SASO • KSA
                </span>
              </div>

              {/* Compact 4-Tier Visual Snapshot */}
              <div className="mt-4 space-y-2.5">
                <p className="text-xs font-semibold text-bronze-400">
                  {locale === "ar"
                    ? "هيكل الأسعار المتدرجة المباشر من المصنع:"
                    : "Direct Factory Volume Tier Matrix:"}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {PRICING_TIERS.map((tier) => {
                    const discountPct = Math.round(tier.discountRate * 100);
                    const highlighted =
                      (isB2b && tier.id === "distributors") ||
                      (!isB2b && tier.id === "retail");
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={onJumpToStudio}
                        className={cn(
                          "rounded-2xl border p-3 text-start transition-all cursor-pointer",
                          highlighted
                            ? "border-bronze-400 bg-bronze-500/20"
                            : "border-white/10 bg-white/5 hover:border-white/25"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            {tier.shortLabel[locale]}
                          </span>
                          <span
                            className={cn(
                              "font-mono text-xs font-bold",
                              discountPct > 0
                                ? "text-emerald-bright"
                                : "text-stone-sand/75"
                            )}
                          >
                            {discountPct > 0
                              ? `-${discountPct}%`
                              : locale === "ar"
                                ? "تجزئة"
                                : "Base"}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-stone-sand/75">
                          {tier.audience[locale]}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/5 px-3.5 py-2.5 text-xs text-stone-sand/85">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-bright" />
                <span>
                  {locale === "ar"
                    ? "يتم دمج كميات الموديلات المختلفة تلقائياً في سلة التسعير لرفع شريحة الخصم."
                    : "Mixed door models automatically combine in your Quote List to unlock higher volume discounts."}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Factory KPI Strip */}
        <div className="mt-12 grid grid-cols-2 gap-4 border-t border-white/12 pt-8 lg:grid-cols-4">
          {FACTORY_KPIS.map((kpi) => (
            <div
              key={kpi.value}
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4 backdrop-blur-sm"
            >
              <div className="font-mono text-2xl font-bold text-bronze-400 sm:text-3xl">
                {kpi.value}
              </div>
              <div className="mt-1 text-sm font-semibold text-white">
                {kpi.label[locale]}
              </div>
              <div className="mt-0.5 text-xs text-stone-sand/75">
                {kpi.sublabel[locale]}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
