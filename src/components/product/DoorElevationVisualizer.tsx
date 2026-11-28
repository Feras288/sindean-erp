"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Camera, Layers, Ruler } from "lucide-react";
import type {
  CoreOptionId,
  DimensionOptionId,
  DoorModel,
  FinishSwatch,
  FrameOptionId,
  HandleOption,
  Locale,
  WallThicknessOptionId,
} from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface DoorElevationVisualizerProps {
  door: DoorModel;
  finish: FinishSwatch;
  handle: HandleOption;
  coreId: CoreOptionId;
  dimensionId: DimensionOptionId;
  frameId: FrameOptionId;
  wallThicknessId: WallThicknessOptionId;
  locale: Locale;
}

const DIMENSION_LABELS: Record<
  DimensionOptionId,
  { widthCm: number; heightCm: number }
> = {
  "90x210": { widthCm: 90, heightCm: 210 },
  "100x220": { widthCm: 100, heightCm: 220 },
  "100x240": { widthCm: 100, heightCm: 240 },
};

export function DoorElevationVisualizer({
  door,
  finish,
  handle,
  coreId,
  dimensionId,
  frameId,
  wallThicknessId,
  locale,
}: DoorElevationVisualizerProps) {
  const [stageMode, setStageMode] = useState<"photo" | "elevation" | "section">(
    "photo"
  );

  const dims = DIMENSION_LABELS[dimensionId];
  const isFrameless = frameId === "aluminum-concealed";
  const leafMm = coreId === "project-50" ? 50 : door.specs.thicknessMm;

  return (
    <div className="space-y-4">
      {/* Stage Mode Switcher Tabs */}
      <div
        role="tablist"
        aria-label={locale === "ar" ? "وضع المعاينة البصرية" : "Visual preview mode"}
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-stone-sand bg-white p-1.5 shadow-2xs"
      >
        {[
          {
            id: "photo" as const,
            icon: Camera,
            label: locale === "ar" ? "الصورة" : "Photo",
            fullLabel: locale === "ar" ? "الصورة الواقعية" : "Studio Photo",
          },
          {
            id: "elevation" as const,
            icon: Ruler,
            label: locale === "ar" ? "المُخصّص الحي" : "Elevation",
            fullLabel: locale === "ar" ? "المُخصّص الحي" : "Live Elevation",
          },
          {
            id: "section" as const,
            icon: Layers,
            label: locale === "ar" ? "المقطع" : "Section",
            fullLabel: locale === "ar" ? "مقطع السماكة" : "Wall Section",
          },
        ].map((tab) => {
          const active = stageMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`visualizer-tab-${tab.id}`}
              onClick={() => setStageMode(tab.id)}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                active
                  ? "bg-oak-ink text-white shadow-xs"
                  : "text-oak-muted hover:bg-stone-warm hover:text-oak-ink"
              )}
            >
              <tab.icon className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">{tab.label}</span>
              <span className="hidden sm:inline">{tab.fullLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Main Visual Canvas */}
      <div className="relative overflow-hidden rounded-3xl border border-stone-sand bg-stone-warm shadow-md aspect-[4/4.6]">
        {stageMode === "photo" && (
          <>
            <Image
              src={door.image}
              alt={door.name[locale]}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 45vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-oak-ink/75 via-transparent to-black/15" />

            {/* Top SKU + SASO Badges */}
            <div className="absolute top-4 inset-x-4 flex items-center justify-between gap-2">
              <span className="rounded-full bg-oak-ink/85 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur-md">
                {door.sku}
              </span>
              <span className="rounded-full bg-emerald-industrial/90 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                SASO • 100% WPC
              </span>
            </div>

            {/* Active Material Swatch Dock on Photo */}
            <div className="absolute bottom-4 inset-x-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-oak-ink/85 p-3.5 text-white backdrop-blur-md">
              <div className="flex items-center gap-3">
                <span
                  className="h-9 w-9 rounded-xl border-2 border-white/40 shadow-inner"
                  style={{
                    background: `linear-gradient(135deg, ${finish.hex} 0%, ${finish.grainHex} 100%)`,
                  }}
                />
                <div>
                  <div className="text-[10px] text-stone-sand/75">
                    {locale === "ar" ? "القشرة المختارة" : "Selected Finish"}
                  </div>
                  <div className="text-xs font-bold">
                    {finish.name[locale]}{" "}
                    <span className="font-mono text-bronze-400">
                      ({finish.code})
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className="h-7 w-7 rounded-full border-2 border-white/40"
                  style={{
                    background: `linear-gradient(135deg, ${handle.accentHex} 0%, ${handle.hex} 100%)`,
                  }}
                />
                <div className="text-end">
                  <div className="text-[10px] text-stone-sand/75">
                    {locale === "ar" ? "المقبض" : "Hardware"}
                  </div>
                  <div className="text-[11px] font-semibold">
                    {handle.name[locale]}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {stageMode === "elevation" && (
          <div
            data-testid="live-elevation-svg"
            className="flex h-full w-full flex-col items-center justify-between bg-[#F4F0E9] p-6 architectural-grid"
          >
            <div className="flex w-full items-center justify-between text-[11px] font-mono font-bold text-oak-muted">
              <span>ELEVATION • {door.sku}</span>
              <span dir="ltr">
                {dims.widthCm} × {dims.heightCm} cm | {leafMm}mm
              </span>
            </div>

            {/* Precision Interactive Architectural SVG Door Elevation */}
            <svg
              viewBox="0 0 320 420"
              className="h-[78%] w-auto drop-shadow-xl"
              role="img"
              aria-label={
                locale === "ar"
                  ? "مخطط معماري حي لباب سنديان"
                  : "Live architectural door elevation"
              }
            >
              <defs>
                <linearGradient id="leafGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={finish.hex} />
                  <stop offset="100%" stopColor={finish.grainHex} />
                </linearGradient>
                <linearGradient id="handleGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={handle.accentHex} />
                  <stop offset="100%" stopColor={handle.hex} />
                </linearGradient>
              </defs>

              {/* Top Width Dimension Line */}
              <line x1="68" y1="22" x2="252" y2="22" stroke="#5C534B" strokeWidth="1" />
              <line x1="68" y1="16" x2="68" y2="28" stroke="#5C534B" strokeWidth="1" />
              <line x1="252" y1="16" x2="252" y2="28" stroke="#5C534B" strokeWidth="1" />
              <text
                x="160"
                y="16"
                textAnchor="middle"
                fill="#171412"
                fontSize="11"
                fontFamily="monospace"
                fontWeight="700"
              >
                W: {dims.widthCm} cm
              </text>

              {/* Left Height Dimension Line */}
              <line x1="34" y1="42" x2="34" y2="392" stroke="#5C534B" strokeWidth="1" />
              <line x1="28" y1="42" x2="40" y2="42" stroke="#5C534B" strokeWidth="1" />
              <line x1="28" y1="392" x2="40" y2="392" stroke="#5C534B" strokeWidth="1" />
              <text
                x="24"
                y="218"
                textAnchor="middle"
                fill="#171412"
                fontSize="11"
                fontFamily="monospace"
                fontWeight="700"
                transform="rotate(-90 24 218)"
              >
                H: {dims.heightCm} cm
              </text>

              {/* Outer Frame / Architrave (Standard WPC vs Concealed Frameless Shadow-Gap) */}
              {isFrameless ? (
                <rect
                  x="64"
                  y="38"
                  width="192"
                  height="356"
                  fill="#171412"
                  rx="2"
                />
              ) : (
                <>
                  <rect
                    x="54"
                    y="30"
                    width="212"
                    height="364"
                    fill={finish.grainHex}
                    rx="3"
                  />
                  <rect
                    x="62"
                    y="38"
                    width="196"
                    height="356"
                    fill="#171412"
                    opacity="0.28"
                  />
                </>
              )}

              {/* Door Leaf */}
              <rect
                x="68"
                y="42"
                width="184"
                height="350"
                fill="url(#leafGrad)"
                stroke="#171412"
                strokeOpacity="0.2"
                strokeWidth="1"
              />

              {/* Series-Specific Architectural Relief Geometry */}
              {door.id === "najd-classic" && (
                <>
                  <rect
                    x="92"
                    y="68"
                    width="136"
                    height="128"
                    fill="none"
                    stroke="#000000"
                    strokeOpacity="0.24"
                    strokeWidth="3"
                    rx="2"
                  />
                  <rect
                    x="92"
                    y="222"
                    width="136"
                    height="136"
                    fill="none"
                    stroke="#000000"
                    strokeOpacity="0.24"
                    strokeWidth="3"
                    rx="2"
                  />
                </>
              )}

              {door.id === "alula-modern" && (
                <>
                  <rect x="108" y="42" width="3.5" height="350" fill="#D4AF6A" />
                  <rect x="122" y="42" width="2" height="350" fill="#D4AF6A" opacity="0.85" />
                </>
              )}

              {door.id === "tuwaiq-frameless" && (
                <>
                  {Array.from({ length: 14 }).map((_, idx) => (
                    <line
                      key={idx}
                      x1={80 + idx * 12}
                      y1="42"
                      x2={80 + idx * 12}
                      y2="392"
                      stroke="#000000"
                      strokeOpacity="0.16"
                      strokeWidth="1.4"
                    />
                  ))}
                </>
              )}

              {door.id === "diriyah-cnc" && (
                <>
                  <line x1="94" y1="90" x2="226" y2="90" stroke="#000" strokeOpacity="0.25" strokeWidth="2.5" />
                  <line x1="94" y1="108" x2="180" y2="108" stroke="#000" strokeOpacity="0.22" strokeWidth="2" />
                  <rect x="94" y="132" width="132" height="156" fill="none" stroke="#000" strokeOpacity="0.22" strokeWidth="2" />
                  <line x1="94" y1="312" x2="226" y2="312" stroke="#000" strokeOpacity="0.25" strokeWidth="2.5" />
                </>
              )}

              {door.id === "neom-aquashield" && (
                <>
                  {[115, 175, 235, 295].map((yPos) => (
                    <rect
                      key={yPos}
                      x="68"
                      y={yPos}
                      width="184"
                      height="3"
                      fill="#D2D6DC"
                      opacity="0.9"
                    />
                  ))}
                </>
              )}

              {door.id === "sarawat-acoustic" && (
                <>
                  <rect x="206" y="42" width="5" height="350" fill="#B87A3D" opacity="0.9" />
                  <rect x="198" y="42" width="2" height="350" fill="#000" opacity="0.3" />
                </>
              )}

              {/* Italian Magnetic Lever Handle & Key Escutcheon */}
              <circle cx="228" cy="218" r="6" fill="url(#handleGrad)" />
              <rect
                x="198"
                y="214.5"
                width="34"
                height="7"
                rx="3.5"
                fill="url(#handleGrad)"
              />
              <circle cx="228" cy="242" r="4.5" fill="url(#handleGrad)" opacity="0.9" />

              {/* Floor Baseline */}
              <line x1="40" y1="394" x2="280" y2="394" stroke="#171412" strokeWidth="2" />
            </svg>

            <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3.5 py-2 text-[11px] font-semibold text-oak-ink border border-stone-sand">
              <span>
                {isFrameless
                  ? locale === "ar"
                    ? "حلق ألمنيوم مخفي 3D"
                    : "Concealed Aluminum Frame"
                  : locale === "ar"
                    ? "حلق WPC مع بروازين"
                    : "WPC Waterproof Frame"}
              </span>
              <span dir="ltr" className="font-mono text-bronze-700">
                Wall: {wallThicknessId}
              </span>
            </div>
          </div>
        )}

        {stageMode === "section" && (
          <div
            data-testid="wall-section-svg"
            className="flex h-full w-full flex-col justify-between bg-oak-ink p-6 text-stone-alabaster"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-bronze-400">
                {locale === "ar"
                  ? "مقطع عرضي هندسي (Top-Down Wall & Core)"
                  : "Horizontal Cross-Section (Wall & Core)"}
              </span>
              <span dir="ltr" className="font-mono text-emerald-bright font-bold">
                {leafMm} mm WPC
              </span>
            </div>

            <svg
              viewBox="0 0 380 225"
              direction="ltr"
              className="w-full h-auto my-auto"
            >
              {/* Masonry Wall Section Left */}
              <rect x="18" y="46" width="76" height="130" fill="#3B3530" stroke="#6E6359" strokeWidth="1.5" />
              <text x="56" y="108" textAnchor="middle" fill="#E6DDD1" fontSize="10" fontFamily="monospace">
                WALL
              </text>
              <text x="56" y="124" textAnchor="middle" fill="#D19A5E" fontSize="9.5" fontFamily="monospace">
                {wallThicknessId}
              </text>

              {/* Jamb / Frame Profile */}
              <rect
                x="94"
                y="38"
                width="34"
                height="146"
                fill={isFrameless ? "#9BA3AE" : finish.grainHex}
                stroke="#FAF8F5"
                strokeOpacity="0.4"
                strokeWidth="1.2"
              />
              {/* EPDM Gasket */}
              <circle cx="132" cy="84" r="4" fill="#10B981" />

              {/* WPC Door Leaf Cross Section */}
              <rect x="138" y="76" width="218" height="72" fill={finish.hex} rx="2" />
              {/* WPC Core Inner Chamber */}
              <rect
                x="144"
                y="86"
                width="206"
                height="52"
                fill={
                  coreId === "project-50"
                    ? "#251E19"
                    : coreId === "acoustic-45"
                      ? "#3A2F27"
                      : "#564436"
                }
              />
              {/* Internal Truss Ribs */}
              {[172, 202, 232, 262, 292, 322].map((x) => (
                <line
                  key={x}
                  x1={x}
                  y1="86"
                  x2={x}
                  y2="138"
                  stroke="#D19A5E"
                  strokeOpacity="0.55"
                  strokeWidth="2"
                />
              ))}

              <text x="247" y="116" textAnchor="middle" fill="#FAF8F5" fontSize="10" fontFamily="monospace" fontWeight="700">
                {coreId === "project-50"
                  ? "50mm B1 HEAVY CORE"
                  : coreId === "acoustic-45"
                    ? "45mm ACOUSTIC 38dB"
                    : "45mm WPC TRUSS CORE"}
              </text>

              {/* Clean Non-Overlapping Labels */}
              <text x="111" y="24" textAnchor="middle" fill="#D19A5E" fontSize="9" fontFamily="monospace">
                {isFrameless ? "ALU 3D" : "WPC JAMB"}
              </text>
              <line x1="132" y1="80" x2="152" y2="58" stroke="#10B981" strokeWidth="1" strokeDasharray="2 2" />
              <text x="158" y="61" textAnchor="start" fill="#10B981" fontSize="9" fontFamily="monospace">
                EPDM Acoustic Seal
              </text>
              <text x="247" y="172" textAnchor="middle" fill="#E6DDD1" fontSize="9" fontFamily="monospace">
                100% Waterproof WPC Skin (&lt;{door.specs.waterAbsorptionPct}%)
              </text>
            </svg>

            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-xl bg-white/8 p-2">
                <div dir="ltr" className="font-mono font-bold text-bronze-400">
                  {door.specs.densityKgM3} kg/m³
                </div>
                <div className="text-[10px] text-stone-sand/75">
                  {locale === "ar" ? "الكثافة" : "Density"}
                </div>
              </div>
              <div className="rounded-xl bg-white/8 p-2">
                <div dir="ltr" className="font-mono font-bold text-emerald-bright">
                  {coreId === "acoustic-45"
                    ? "38 dB"
                    : `${door.specs.acousticRatingDb} dB`}
                </div>
                <div className="text-[10px] text-stone-sand/75">
                  {locale === "ar" ? "العزل الصوتي" : "Acoustic"}
                </div>
              </div>
              <div className="rounded-xl bg-white/8 p-2">
                <div dir="ltr" className="font-mono font-bold text-white">
                  Class {door.specs.fireClass}
                </div>
                <div className="text-[10px] text-stone-sand/75">
                  {locale === "ar" ? "مقاومة اللهب" : "Fire Class"}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
