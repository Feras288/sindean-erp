"use client";

import React, { useState } from "react";
import {
  Eye,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { CPQ_COLORS, CPQ_MODELS } from "@/domain/cpq/config";
import type { DoorConfiguration } from "@/domain/cpq/types";
import type { SpecFieldDiff } from "@/domain/revisions/types";

interface Props {
  doorId: string;
  beforeConfig: DoorConfiguration;
  afterConfig: DoorConfiguration;
  beforeLabelAr: string;
  afterLabelAr: string;
  diffs: SpecFieldDiff[];
  highlightedZone: SpecFieldDiff["svgZone"] | null;
  darkMode: boolean;
}

function EngineeringDoorSvg({
  config,
  maxWidthMm,
  maxHeightMm,
  viewMode,
  showDimensions,
  highlightZones,
  isAfter,
}: {
  config: DoorConfiguration;
  maxWidthMm: number;
  maxHeightMm: number;
  viewMode: "elevation" | "plan";
  showDimensions: boolean;
  highlightZones: Set<string>;
  isAfter: boolean;
}) {
  const color = CPQ_COLORS[config.color] ?? CPQ_COLORS.light_oak;
  const hasFrame = config.frameOption === "with_frame";
  const hasArch = hasFrame && config.architraveOption !== "none";
  const isRightHinge = config.hingeSide === "right";
  const isPush = config.swingDirection === "push";

  const accentStroke = isAfter ? "#0E6B4E" : "#B87A3D";

  if (viewMode === "plan") {
    // Architectural Top Plan View (Wall thickness + Jamb + Leaf + 90° Swing Arc!)
    const scale = 140 / Math.max(1200, maxWidthMm);
    const doorW = Math.min(155, Math.max(70, config.openingWidthMm * scale));
    const wallT = Math.min(44, Math.max(14, (config.wallThicknessMm / 250) * 40));
    const xStart = (240 - doorW) / 2;
    const wallY = 128;
    const hingeX = isRightHinge ? xStart + doorW : xStart;
    const swingDirY = isPush ? -1 : 1;
    const swingEndY = wallY + swingDirY * (doorW * 0.86);
    const sweepFlag =
      (isRightHinge && isPush) || (!isRightHinge && !isPush) ? 1 : 0;

    return (
      <svg
        viewBox="0 0 240 245"
        direction="ltr"
        className="mx-auto h-64 w-full max-w-[260px]"
        role="img"
        aria-label={`مسقط علوي ${config.openingWidthMm}×${config.wallThicknessMm} مم`}
      >
        {/* Subtle blueprint grid */}
        <rect x="6" y="6" width="228" height="233" rx="14" fill="#FAF8F5" stroke="#E6DDD1" />

        {/* Left & Right Wall Segments */}
        <rect
          x="16"
          y={wallY - wallT / 2}
          width={xStart - 16}
          height={wallT}
          fill="#D6CEC2"
          stroke={highlightZones.has("wall") ? accentStroke : "#78716C"}
          strokeWidth={highlightZones.has("wall") ? 2 : 1}
        />
        <rect
          x={xStart + doorW}
          y={wallY - wallT / 2}
          width={224 - (xStart + doorW)}
          height={wallT}
          fill="#D6CEC2"
          stroke={highlightZones.has("wall") ? accentStroke : "#78716C"}
          strokeWidth={highlightZones.has("wall") ? 2 : 1}
        />

        {/* Frame Jambs */}
        {hasFrame && (
          <>
            <rect x={xStart - 4} y={wallY - wallT / 2 - 2} width="6" height={wallT + 4} fill={color.frameHex} stroke="#44403C" strokeWidth="0.8" />
            <rect x={xStart + doorW - 2} y={wallY - wallT / 2 - 2} width="6" height={wallT + 4} fill={color.frameHex} stroke="#44403C" strokeWidth="0.8" />
          </>
        )}

        {/* 90-degree Swing Arc */}
        <path
          d={`M ${isRightHinge ? xStart : xStart + doorW} ${wallY} A ${doorW * 0.86} ${doorW * 0.86} 0 0 ${sweepFlag} ${hingeX} ${swingEndY}`}
          fill="none"
          stroke={highlightZones.has("swing") ? accentStroke : "#B87A3D"}
          strokeWidth={highlightZones.has("swing") ? 2.2 : 1.4}
          strokeDasharray="4 3"
        />

        {/* Open Door Leaf */}
        <rect
          x={hingeX - 3}
          y={isPush ? swingEndY : wallY}
          width="6"
          height={doorW * 0.86}
          rx="1.5"
          fill={color.baseHex}
          stroke="#171412"
          strokeWidth="1"
        />

        {/* Hinge pivot dot */}
        <circle cx={hingeX} cy={wallY} r="3.5" fill={accentStroke} />

        {/* Labels */}
        {showDimensions && (
          <g fill="#44403C" fontSize="9.5" fontWeight="700" textAnchor="middle">
            <text x="120" y="24">
              {isPush ? "دفع للداخل (Push)" : "سحب للخارج (Pull)"} · مفصلات{" "}
              {isRightHinge ? "يمين" : "يسار"}
            </text>
            <text x="120" y="230" fontFamily="monospace">
              W: {config.openingWidthMm} mm | Wall: {config.wallThicknessMm} mm
            </text>
          </g>
        )}
      </svg>
    );
  }

  // Front Elevation View with UNIFIED PHYSICAL SCALE across Before & After!
  const drawScale = Math.min(124 / Math.max(1200, maxWidthMm), 178 / Math.max(2400, maxHeightMm));
  const doorW = Math.max(54, Math.min(138, config.openingWidthMm * drawScale));
  const doorH = Math.max(118, Math.min(182, config.openingHeightMm * drawScale));
  const floorY = 216;
  const x0 = (240 - doorW) / 2;
  const y0 = floorY - doorH;

  const frameInset = hasFrame ? 7 : 0;
  const leafX = x0 + frameInset;
  const leafY = y0 + frameInset;
  const leafW = doorW - frameInset * 2;
  const leafH = doorH - frameInset;
  const handleX = isRightHinge ? leafX + 10 : leafX + leafW - 10;
  const handleY = leafY + leafH * 0.52;
  const hingeX = isRightHinge ? leafX + leafW - 2 : leafX + 2;

  const widthHighlighted = highlightZones.has("width");
  const heightHighlighted = highlightZones.has("height");
  const frameHighlighted = highlightZones.has("frame");
  const finishHighlighted = highlightZones.has("finish") || highlightZones.has("leaf");
  const lockHighlighted = highlightZones.has("lock") || highlightZones.has("swing");

  return (
    <svg
      viewBox="0 0 240 245"
      direction="ltr"
      className="mx-auto h-64 w-full max-w-[260px]"
      role="img"
      aria-label={`رسم هندسي ${config.model} ${config.openingWidthMm}×${config.openingHeightMm} مم`}
    >
      {/* Background Blueprint Panel */}
      <rect x="6" y="6" width="228" height="233" rx="14" fill="#FAF8F5" stroke="#E6DDD1" />

      {/* Floor Datum Line */}
      <line x1="22" y1={floorY} x2="218" y2={floorY} stroke="#94A3B8" strokeWidth="1.5" />

      {/* Architrave Outer Halo */}
      {hasArch && (
        <rect
          x={x0 - 6}
          y={y0 - 6}
          width={doorW + 12}
          height={doorH + 6}
          rx="2.5"
          fill={color.frameHex}
          stroke={frameHighlighted ? accentStroke : "#57534E"}
          strokeWidth={frameHighlighted ? 2.2 : 0.9}
        />
      )}

      {/* Frame Jamb */}
      {hasFrame && (
        <rect
          x={x0}
          y={y0}
          width={doorW}
          height={doorH}
          rx="1.5"
          fill={color.frameHex}
          stroke={frameHighlighted ? accentStroke : "#44403C"}
          strokeWidth={frameHighlighted ? 2 : 1}
        />
      )}

      {/* Door Leaf Body */}
      <rect
        x={leafX}
        y={leafY}
        width={leafW}
        height={leafH}
        rx="1.2"
        fill={color.baseHex}
        stroke={finishHighlighted ? accentStroke : "#292524"}
        strokeWidth={finishHighlighted ? 2.4 : 1.1}
      />

      {/* Subtle WPC Vertical Woodgrain Lines */}
      <g stroke={color.grainHex} strokeWidth="0.6" strokeOpacity="0.45">
        <line x1={leafX + leafW * 0.25} y1={leafY + 4} x2={leafX + leafW * 0.25} y2={leafY + leafH - 4} />
        <line x1={leafX + leafW * 0.5} y1={leafY + 4} x2={leafX + leafW * 0.5} y2={leafY + leafH - 4} />
        <line x1={leafX + leafW * 0.75} y1={leafY + 4} x2={leafX + leafW * 0.75} y2={leafY + leafH - 4} />
      </g>

      {/* Model Details: LINE-H Horizontal Grooves */}
      {config.model === "LINE-H" && (
        <g stroke={color.grainHex} strokeWidth="1.6" strokeOpacity="0.9">
          {[0.2, 0.34, 0.66, 0.8].map((pct) => (
            <line
              key={pct}
              x1={leafX + 4}
              y1={leafY + leafH * pct}
              x2={leafX + leafW - 4}
              y2={leafY + leafH * pct}
            />
          ))}
        </g>
      )}

      {/* Model Details: GLASS-S Frosted Safety Glass Strip */}
      {config.model === "GLASS-S" && (
        <g>
          <rect
            x={leafX + leafW * 0.3}
            y={leafY + leafH * 0.12}
            width={leafW * 0.4}
            height={leafH * 0.76}
            rx="2"
            fill="#DCEEF7"
            fillOpacity="0.92"
            stroke="#475569"
            strokeWidth="1.2"
          />
          <line
            x1={leafX + leafW * 0.35}
            y1={leafY + leafH * 0.22}
            x2={leafX + leafW * 0.64}
            y2={leafY + leafH * 0.16}
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeOpacity="0.8"
          />
        </g>
      )}

      {/* Hinges Indicator */}
      {[0.14, 0.4, 0.64, 0.86].map((pct) => (
        <rect
          key={pct}
          x={hingeX - 1.5}
          y={leafY + leafH * pct - 3}
          width="3"
          height="6"
          rx="0.8"
          fill={lockHighlighted ? accentStroke : "#334155"}
        />
      ))}

      {/* Handle & Lock Hardware */}
      <g>
        <rect
          x={handleX - 2}
          y={handleY - 7}
          width="4"
          height="14"
          rx="1.5"
          fill={lockHighlighted ? accentStroke : "#1E293B"}
        />
        <line
          x1={handleX}
          y1={handleY - 2}
          x2={isRightHinge ? handleX + 9 : handleX - 9}
          y2={handleY - 2}
          stroke={lockHighlighted ? accentStroke : "#0F172A"}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>

      {/* Dimension Lines */}
      {showDimensions && (
        <g fontFamily="monospace" fontSize="9.5" fontWeight="800">
          {/* Top Width Dimension */}
          <line
            x1={x0}
            y1={y0 - 15}
            x2={x0 + doorW}
            y2={y0 - 15}
            stroke={widthHighlighted ? accentStroke : "#64748B"}
            strokeWidth={widthHighlighted ? 1.8 : 1}
          />
          <text
            x="120"
            y={y0 - 20}
            textAnchor="middle"
            fill={widthHighlighted ? accentStroke : "#334155"}
          >
            {config.openingWidthMm} mm
          </text>

          {/* Side Height Dimension */}
          <line
            x1={x0 + doorW + 14}
            y1={y0}
            x2={x0 + doorW + 14}
            y2={floorY}
            stroke={heightHighlighted ? accentStroke : "#64748B"}
            strokeWidth={heightHighlighted ? 1.8 : 1}
          />
          <text
            x={Math.min(226, x0 + doorW + 25)}
            y={y0 + doorH / 2}
            textAnchor="middle"
            fill={heightHighlighted ? accentStroke : "#334155"}
            transform={`rotate(-90 ${Math.min(226, x0 + doorW + 25)} ${y0 + doorH / 2})`}
          >
            {config.openingHeightMm} mm
          </text>

          {/* Bottom Model + Color Caption */}
          <text x="120" y="232" textAnchor="middle" fill="#57534E" fontSize="9">
            {CPQ_MODELS[config.model].code} · {color.nameAr} · {config.wallThicknessMm}mm
          </text>
        </g>
      )}
    </svg>
  );
}

export function BeforeAfterDoorSvgCompare({
  doorId,
  beforeConfig,
  afterConfig,
  beforeLabelAr,
  afterLabelAr,
  diffs,
  highlightedZone,
  darkMode,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [showDimensions, setShowDimensions] = useState(true);
  const [highlightChanges, setHighlightChanges] = useState(true);
  const [viewMode, setViewMode] = useState<"elevation" | "plan">("elevation");
  const [mobilePanel, setMobilePanel] = useState<"after" | "before">("after");

  const maxWidthMm = Math.max(beforeConfig.openingWidthMm, afterConfig.openingWidthMm, 1000);
  const maxHeightMm = Math.max(beforeConfig.openingHeightMm, afterConfig.openingHeightMm, 2200);

  const highlightZones = new Set<string>();
  if (highlightChanges) {
    for (const d of diffs) highlightZones.add(d.svgZone);
  }
  if (highlightedZone) highlightZones.add(highlightedZone);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const toolBtnCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-200 hover:border-[#B87A3D]"
    : "border-[#D8CEC0] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D]";

  return (
    <section
      data-testid="before-after-svg-compare"
      className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-stone-800">
        <div>
          <h3 className="text-sm font-black">
            المقارنة الهندسية البصرية (قبل / بعد) —{" "}
            <span dir="ltr" className="font-mono text-[#0E6B4E]">
              {doorId}
            </span>
          </h3>
          <p className="text-[11px] text-stone-500">
            مقياس رسم موحّد لإبراز فروقات الأبعاد والموديل واللون ({diffs.length} خاصية متغيرة)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            data-testid="svg-view-elevation"
            onClick={() => setViewMode("elevation")}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 font-bold ${
              viewMode === "elevation" ? "border-[#0E6B4E] bg-[#0E6B4E] text-white" : toolBtnCls
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>منظر أمامي</span>
          </button>
          <button
            type="button"
            data-testid="svg-view-plan"
            onClick={() => setViewMode("plan")}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 font-bold ${
              viewMode === "plan" ? "border-[#0E6B4E] bg-[#0E6B4E] text-white" : toolBtnCls
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>مسقط علوي</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDimensions((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 font-bold ${
              showDimensions ? "border-[#B87A3D] bg-[#B87A3D]/15 text-[#9A6027] dark:text-[#E5B176]" : toolBtnCls
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            <span>الأبعاد</span>
          </button>
          <button
            type="button"
            onClick={() => setHighlightChanges((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 font-bold ${
              highlightChanges ? "border-[#0E6B4E] bg-emerald-50 text-emerald-900" : toolBtnCls
            }`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>إبراز التغييرات</span>
          </button>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="تصغير"
              onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
              className={`rounded-lg border p-1 ${toolBtnCls}`}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="إعادة الضبط"
              onClick={() => setZoom(1)}
              className={`rounded-lg border p-1 ${toolBtnCls}`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="تكبير"
              onClick={() => setZoom((z) => Math.min(1.3, Number((z + 0.15).toFixed(2))))}
              className={`rounded-lg border p-1 ${toolBtnCls}`}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Before / After Switcher (< md) */}
      <div className="mt-3 flex gap-2 md:hidden">
        <button
          type="button"
          onClick={() => setMobilePanel("before")}
          className={`flex-1 rounded-xl border py-2 text-xs font-extrabold ${
            mobilePanel === "before"
              ? "border-[#B87A3D] bg-[#B87A3D] text-white"
              : toolBtnCls
          }`}
        >
          قبل ({beforeLabelAr})
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel("after")}
          className={`flex-1 rounded-xl border py-2 text-xs font-extrabold ${
            mobilePanel === "after"
              ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
              : toolBtnCls
          }`}
        >
          بعد ({afterLabelAr})
        </button>
      </div>

      {/* Side-by-Side SVG Canvases (Desktop & Tablet >= md; single toggled on mobile) */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {/* BEFORE (Frozen Approved Spec) */}
        <div
          data-testid="svg-panel-before"
          className={`${mobilePanel === "before" ? "block" : "hidden"} md:block`}
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-stone-100 px-3 py-0.5 font-extrabold text-stone-800">
              <span>BEFORE · {beforeLabelAr}</span>
            </span>
            <span className="text-[10.5px] font-bold text-stone-500">
              للقراءة فقط (معتمدة)
            </span>
          </div>
          <div
            className="overflow-hidden rounded-2xl border border-stone-200 bg-[#FBF9F6] p-3 dark:border-stone-700"
            style={{ transform: `scale(${zoom})`, transformOrigin: "center top" }}
          >
            <EngineeringDoorSvg
              config={beforeConfig}
              maxWidthMm={maxWidthMm}
              maxHeightMm={maxHeightMm}
              viewMode={viewMode}
              showDimensions={showDimensions}
              highlightZones={highlightZones}
              isAfter={false}
            />
          </div>
        </div>

        {/* AFTER (Proposed Revision) */}
        <div
          data-testid="svg-panel-after"
          className={`${mobilePanel === "after" ? "block" : "hidden"} md:block`}
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400 bg-emerald-100 px-3 py-0.5 font-extrabold text-emerald-950">
              <span>AFTER · {afterLabelAr}</span>
            </span>
            <span className="text-[10.5px] font-bold text-[#0E6B4E]">
              يتحدث فورياً مع التعديل
            </span>
          </div>
          <div
            className="overflow-hidden rounded-2xl border-2 border-[#0E6B4E]/45 bg-[#FBF9F6] p-3"
            style={{ transform: `scale(${zoom})`, transformOrigin: "center top" }}
          >
            <EngineeringDoorSvg
              config={afterConfig}
              maxWidthMm={maxWidthMm}
              maxHeightMm={maxHeightMm}
              viewMode={viewMode}
              showDimensions={showDimensions}
              highlightZones={highlightZones}
              isAfter={true}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
