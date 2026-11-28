"use client";

import React, { useState } from "react";
import { CheckCircle2, Layers, ShieldAlert, XCircle } from "lucide-react";
import { WPC_COMPARISON, WPC_LAYERS } from "@/data/engineering";
import { UI_COPY } from "@/data/i18n";
import type { Locale } from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface WpcEngineeringSectionProps {
  locale: Locale;
}

export function WpcEngineeringSection({ locale }: WpcEngineeringSectionProps) {
  const t = UI_COPY[locale];
  const [activeLayerId, setActiveLayerId] = useState<string>(WPC_LAYERS[1]!.id);

  const activeLayer =
    WPC_LAYERS.find((layer) => layer.id === activeLayerId) ?? WPC_LAYERS[0]!;

  return (
    <section
      id="wpc-engineering"
      className="py-16 sm:py-24 bg-oak-ink text-stone-alabaster border-b border-white/10"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Heading */}
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-bronze-400/30 bg-bronze-500/15 px-3.5 py-1.5 text-xs font-bold text-bronze-400">
            <Layers className="h-4 w-4" />
            <span>{t.engineering.eyebrow}</span>
          </div>
          <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
            {t.engineering.title}
          </h2>
          <p className="text-base leading-relaxed text-stone-sand/85">
            {t.engineering.subtitle}
          </p>
        </div>

        {/* Interactive 5-Layer Cross-Section Anatomy */}
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
          {/* Interactive Exploded Architectural Cross-Section Visual (5 cols) */}
          <div className="lg:col-span-5 rounded-3xl border border-white/12 bg-oak-charcoal p-6">
            <div className="flex items-center justify-between text-xs text-stone-sand/80 mb-5">
              <span className="font-semibold text-bronze-400">
                {t.engineering.layersTitle}
              </span>
              <span dir="ltr" className="font-mono text-[11px] text-stone-sand/70">
                45–50 mm WPC
              </span>
            </div>

            {/* Interactive Schematic Stack */}
            <div className="space-y-2.5">
              {WPC_LAYERS.map((layer) => {
                const isActive = layer.id === activeLayer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setActiveLayerId(layer.id)}
                    aria-pressed={isActive}
                    className={cn(
                      "group flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-start transition-all cursor-pointer",
                      isActive
                        ? "border-bronze-400 bg-white/10 shadow-lg scale-[1.01]"
                        : "border-white/10 bg-white/4 hover:border-white/25 hover:bg-white/6"
                    )}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold text-white shadow-inner"
                      style={{ backgroundColor: layer.color }}
                    >
                      {layer.step}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white leading-snug">
                        {layer.title[locale]}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-bronze-400">
                        {layer.metric[locale]}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Layer Detail Spotlight */}
            <div className="mt-5 rounded-2xl border border-bronze-400/30 bg-black/35 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-bronze-400">
                  LAYER {activeLayer.step}
                </span>
                <span className="rounded-full bg-emerald-industrial/25 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100">
                  {activeLayer.metric[locale]}
                </span>
              </div>
              <h3 className="mt-2 font-display text-base font-bold text-white">
                {activeLayer.title[locale]}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-sand/85">
                {activeLayer.description[locale]}
              </p>
            </div>
          </div>

          {/* Direct Comparison Matrix Table (7 cols) */}
          <div className="lg:col-span-7 rounded-3xl border border-white/12 bg-oak-charcoal p-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <h3 className="font-display text-lg font-bold text-white">
                {t.engineering.comparisonTitle}
              </h3>
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-industrial/20 border border-emerald-bright/25 px-3 py-1 text-[11px] font-semibold text-emerald-100">
                <ShieldAlert className="h-3.5 w-3.5 text-emerald-bright" />
                {locale === "ar" ? "اختبارات مختبر SASO" : "SASO Lab Verified"}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-white/12 text-xs text-stone-sand/75">
                    <th className="py-3 pe-4 text-start font-semibold">
                      {t.engineering.colFeature}
                    </th>
                    <th className="py-3 px-4 text-start font-bold text-emerald-bright">
                      {t.engineering.colSindean}
                    </th>
                    <th className="py-3 ps-4 text-start font-semibold text-stone-sand/65">
                      {t.engineering.colWood}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 text-xs">
                  {WPC_COMPARISON.map((row) => (
                    <tr
                      key={row.feature.en}
                      className="hover:bg-white/4 transition-colors"
                    >
                      <td className="py-3.5 pe-4 font-semibold text-white">
                        {row.feature[locale]}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-start gap-2 text-emerald-100 font-medium">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-bright" />
                          <span>{row.sindeanWpc[locale]}</span>
                        </div>
                      </td>
                      <td className="py-3.5 ps-4">
                        <div className="inline-flex items-start gap-2 text-stone-sand/65">
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400/80" />
                          <span>{row.naturalWoodMdf[locale]}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
