"use client";

import React from "react";
import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";
import { PORTAL_FINISH_VISUAL_PRESETS } from "@/domain/portal/config";
import type {
  PortalFinishAvailabilityDto,
  PortalOrderProgressDto,
} from "@/domain/portal/types";

/**
 * Rich inline SVG + CSS textured finish swatch (zero external images).
 * Distinct visual textures for solid matte finishes vs oak, teak, and dark walnut wood grains.
 */
export function FinishTextureSwatch({
  finish,
  size = "md",
  selected = false,
}: {
  finish: Pick<
    PortalFinishAvailabilityDto,
    "finishId" | "nameAr" | "baseHex" | "grainHex" | "highlightHex" | "patternKind"
  >;
  size?: "sm" | "md" | "lg";
  selected?: boolean;
}) {
  const sizeClass =
    size === "sm"
      ? "h-10 w-10 rounded-xl"
      : size === "lg"
        ? "h-24 w-24 rounded-2xl"
        : "h-16 w-16 rounded-2xl";

  const isWood =
    finish.patternKind === "wood_light_oak" ||
    finish.patternKind === "wood_natural_teak" ||
    finish.patternKind === "wood_dark_walnut";

  const isLight = finish.patternKind === "solid_white";

  return (
    <div
      className={`relative shrink-0 overflow-hidden border transition-transform duration-200 ${sizeClass} ${
        selected
          ? "scale-[1.04] border-emerald-700 ring-2 ring-emerald-600/30 shadow-md"
          : isLight
            ? "border-stone-300 shadow-xs"
            : "border-black/15 shadow-xs"
      }`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient
            id={`grad-${finish.finishId}-${size}`}
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor={finish.highlightHex} />
            <stop offset="52%" stopColor={finish.baseHex} />
            <stop offset="100%" stopColor={finish.grainHex} />
          </linearGradient>
        </defs>
        <rect
          width="100"
          height="100"
          fill={`url(#grad-${finish.finishId}-${size})`}
        />
        {isWood ? (
          <g
            fill="none"
            stroke={finish.grainHex}
            strokeLinecap="round"
            opacity={finish.patternKind === "wood_dark_walnut" ? 0.65 : 0.48}
          >
            <path d="M12,0 C18,28 8,56 15,100" strokeWidth="2.4" />
            <path d="M28,0 C22,35 34,62 27,100" strokeWidth="1.6" />
            <path d="M46,0 C53,30 40,66 49,100" strokeWidth="2.8" />
            <path d="M64,0 C58,24 70,58 62,100" strokeWidth="1.8" />
            <path d="M81,0 C88,36 74,70 84,100" strokeWidth="2.2" />
            {finish.patternKind === "wood_natural_teak" && (
              <ellipse
                cx="48"
                cy="48"
                rx="7"
                ry="16"
                strokeWidth="1.4"
                opacity="0.55"
              />
            )}
            {finish.patternKind === "wood_dark_walnut" && (
              <>
                <path
                  d="M36,0 C42,40 31,72 39,100"
                  stroke="#1E120B"
                  strokeWidth="1.2"
                />
                <path
                  d="M72,0 C66,35 79,68 71,100"
                  stroke="#1E120B"
                  strokeWidth="1.3"
                />
              </>
            )}
          </g>
        ) : (
          <g opacity={isLight ? 0.45 : 0.2}>
            <rect
              x="0"
              y="0"
              width="100"
              height="100"
              fill={finish.highlightHex}
              opacity="0.16"
            />
            <line
              x1="0"
              y1="25"
              x2="100"
              y2="0"
              stroke={finish.highlightHex}
              strokeWidth="12"
              opacity="0.18"
            />
            <line
              x1="0"
              y1="85"
              x2="100"
              y2="60"
              stroke={finish.grainHex}
              strokeWidth="6"
              opacity="0.16"
            />
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * Clean inline SVG door drawing for Saved Door Templates & Draft cards.
 */
export function DoorTemplatePreviewSvg({
  modelCode,
  finishCode,
  lockType = "standard",
  hasFrame = true,
  className = "h-24 w-16",
}: {
  modelCode: DoorModelCode;
  finishCode: DoorColorCode;
  lockType?: string;
  hasFrame?: boolean;
  className?: string;
}) {
  const preset =
    PORTAL_FINISH_VISUAL_PRESETS[finishCode] ??
    PORTAL_FINISH_VISUAL_PRESETS.snow_white;
  const isDarkSurface =
    finishCode === "charcoal_gray" || finishCode === "dark_walnut";
  const lineStroke = isDarkSurface ? "#B9A898" : "#6E5A47";

  return (
    <svg
      viewBox="0 0 80 124"
      className={`shrink-0 ${className}`}
      role="img"
      aria-label={`رسم توضيحي لباب ${modelCode} بلون ${preset.nameAr}`}
    >
      {/* Wall floor shadow */}
      <rect x="6" y="116" width="68" height="4" rx="2" fill="#D8CEC2" />
      {/* Outer frame / architrave */}
      {hasFrame ? (
        <rect
          x="10"
          y="6"
          width="60"
          height="112"
          rx="3"
          fill={preset.grainHex}
          stroke="#8A7968"
          strokeWidth="1.2"
        />
      ) : null}
      {/* Door Leaf */}
      <rect
        x={hasFrame ? 16 : 12}
        y={hasFrame ? 12 : 8}
        width={hasFrame ? 48 : 56}
        height={hasFrame ? 105 : 109}
        rx="1.5"
        fill={preset.baseHex}
        stroke={preset.grainHex}
        strokeWidth="1.3"
      />
      {/* Subtle wood grain lines for timber finishes */}
      {preset.patternKind.startsWith("wood_") ? (
        <g stroke={preset.grainHex} strokeWidth="0.9" opacity="0.45">
          <line x1="26" y1="14" x2="26" y2="115" />
          <line x1="40" y1="14" x2="40" y2="115" />
          <line x1="54" y1="14" x2="54" y2="115" />
        </g>
      ) : null}

      {/* Model specific details */}
      {modelCode === "LINE-H" ? (
        <g stroke={lineStroke} strokeWidth="1.4" opacity="0.78">
          <line x1="20" y1="32" x2="60" y2="32" />
          <line x1="20" y1="50" x2="60" y2="50" />
          <line x1="20" y1="68" x2="60" y2="68" />
          <line x1="20" y1="86" x2="60" y2="86" />
        </g>
      ) : null}

      {modelCode === "GLASS-S" ? (
        <g>
          <rect
            x="45"
            y="22"
            width="11"
            height="80"
            rx="1.5"
            fill="#E2EEF2"
            stroke="#8BA5B0"
            strokeWidth="1.2"
          />
          <line
            x1="47"
            y1="30"
            x2="54"
            y2="24"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            opacity="0.85"
          />
          <line
            x1="47"
            y1="56"
            x2="54"
            y2="50"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            opacity="0.85"
          />
        </g>
      ) : null}

      {/* Handle & Lock */}
      <circle
        cx="23"
        cy="66"
        r="2.6"
        fill={lockType === "special_heavy" ? "#B87A3D" : "#2D2926"}
      />
      <rect
        x="23"
        y="65"
        width="7"
        height="2.2"
        rx="1"
        fill={lockType === "special_heavy" ? "#D19A5E" : "#3E3834"}
      />
    </svg>
  );
}

/**
 * Honest visual door readiness progress bar (ready/total strictly from QC-passed doors).
 */
export function PortalOrderProgressBar({
  progress,
  compact = false,
}: {
  progress: PortalOrderProgressDto;
  compact?: boolean;
}) {
  const clampedPct = Math.max(0, Math.min(100, progress.readinessPct));

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-oak-ink dark:text-stone-100">
          {progress.deliveredDoors === progress.totalDoors && progress.totalDoors > 0
            ? `تم تسليم ${progress.totalDoors} من ${progress.totalDoors}`
            : `${progress.readyDoors} من ${progress.totalDoors} جاهزة`}
        </span>
        <span
          dir="ltr"
          className="font-mono text-xs font-bold text-emerald-industrial dark:text-emerald-400"
        >
          {progress.readinessPct.toFixed(1)}%
        </span>
      </div>

      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200/90 dark:bg-stone-800"
        role="progressbar"
        aria-valuenow={Math.round(clampedPct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`نسبة الأبواب الجاهزة ${progress.readinessPct}%`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-l from-emerald-600 to-emerald-500 transition-all duration-500"
          style={{ width: `${clampedPct}%` }}
        />
      </div>

      {!compact && progress.totalDoors > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-oak-muted dark:text-stone-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            جاهز: <strong className="font-mono">{progress.readyDoors}</strong>
          </span>
          {progress.inProductionDoors > 0 ? (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              قيد التصنيع:{" "}
              <strong className="font-mono">{progress.inProductionDoors}</strong>
            </span>
          ) : null}
          {progress.stoppedOrReworkDoors > 0 ? (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              متوقف / إعادة عمل:{" "}
              <strong className="font-mono">
                {progress.stoppedOrReworkDoors}
              </strong>
            </span>
          ) : null}
          {progress.notStartedDoors > 0 ? (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-stone-400" />
              بانتظار البدء:{" "}
              <strong className="font-mono">{progress.notStartedDoors}</strong>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
