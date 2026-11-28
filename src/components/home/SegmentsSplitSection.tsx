"use client";

import React from "react";
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Home,
  Layers3,
  Truck,
} from "lucide-react";
import { UI_COPY } from "@/data/i18n";
import type { CustomerMode, Locale } from "@/domain/wpc/types";

interface SegmentsSplitSectionProps {
  locale: Locale;
  onActivateTrack: (mode: CustomerMode) => void;
}

export function SegmentsSplitSection({
  locale,
  onActivateTrack,
}: SegmentsSplitSectionProps) {
  const t = UI_COPY[locale];

  return (
    <section
      id="segments"
      className="py-16 sm:py-24 bg-stone-alabaster border-b border-stone-sand/80"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-bold tracking-wider uppercase text-bronze-600">
            {t.segments.eyebrow}
          </p>
          <h2 className="font-display text-3xl font-bold text-oak-ink sm:text-4xl">
            {t.segments.title}
          </h2>
          <p className="text-base leading-relaxed text-oak-muted">
            {t.segments.subtitle}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-7 lg:grid-cols-2">
          {/* B2C Track Card */}
          <div className="flex flex-col justify-between rounded-3xl border border-stone-sand bg-white p-7 sm:p-8 shadow-xs hover:shadow-lg transition-shadow">
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 rounded-full bg-bronze-500/12 px-3.5 py-1.5 text-xs font-bold text-bronze-700">
                  <Home className="h-4 w-4" />
                  {t.segments.b2cBadge}
                </span>
                <span className="font-mono text-xs font-bold text-oak-muted">
                  1 – 9 {locale === "ar" ? "أبواب" : "Doors"}
                </span>
              </div>

              <h3 className="mt-5 font-display text-2xl font-bold text-oak-ink">
                {t.segments.b2cTitle}
              </h3>

              <ul className="mt-6 space-y-3.5">
                {t.segments.b2cPoints.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-3 text-sm leading-relaxed text-oak-muted"
                  >
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-bronze-600" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-6 border-t border-stone-sand/70 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-medium text-oak-muted">
                <Truck className="h-4 w-4 text-bronze-600" />
                <span>
                  {locale === "ar"
                    ? "تسليم سريع 3–5 أيام عمل"
                    : "Fast 3–5 business day dispatch"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onActivateTrack("b2c")}
                className="inline-flex items-center gap-2 rounded-2xl bg-oak-ink px-5 py-3 text-xs font-bold text-white hover:bg-bronze-600 transition-colors cursor-pointer"
              >
                <span>{t.segments.b2cCta}</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* B2B Track Card */}
          <div className="flex flex-col justify-between rounded-3xl border border-oak-ink bg-oak-ink p-7 sm:p-8 text-stone-alabaster shadow-xl">
            <div>
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-industrial/25 border border-emerald-bright/30 px-3.5 py-1.5 text-xs font-bold text-emerald-100">
                  <Building2 className="h-4 w-4 text-emerald-bright" />
                  {t.segments.b2bBadge}
                </span>
                <span className="font-mono text-xs font-bold text-emerald-bright">
                  10 – 5,000+ {locale === "ar" ? "باب" : "Doors"}
                </span>
              </div>

              <h3 className="mt-5 font-display text-2xl font-bold text-white">
                {t.segments.b2bTitle}
              </h3>

              <ul className="mt-6 space-y-3.5">
                {t.segments.b2bPoints.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-3 text-sm leading-relaxed text-stone-sand/90"
                  >
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-bright" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 pt-6 border-t border-white/12 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-medium text-stone-sand/85">
                <Layers3 className="h-4 w-4 text-bronze-400" />
                <span>
                  {locale === "ar"
                    ? "خصومات حتى 31% + جدولة MES"
                    : "Up to 31% Off + MES Scheduling"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onActivateTrack("b2b")}
                className="inline-flex items-center gap-2 rounded-2xl bg-emerald-industrial px-5 py-3 text-xs font-bold text-white hover:bg-emerald-bright hover:text-oak-ink transition-colors cursor-pointer"
              >
                <span>{t.segments.b2bCta}</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
