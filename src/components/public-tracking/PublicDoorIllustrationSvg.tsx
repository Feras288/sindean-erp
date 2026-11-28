"use client";

import React from "react";
import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";

interface PublicDoorIllustrationSvgProps {
  modelCode: DoorModelCode;
  finishCode: DoorColorCode;
  baseHex: string;
  grainHex: string;
  modelDisplayName: string;
  finishDisplayName: string;
  className?: string;
}

/**
 * Lightweight, distinct inline SVG illustrations for SINDEAN door models:
 * - FLAT: Clean flush architectural WPC door
 * - LINE-H: Precision horizontal CNC grooves
 * - GLASS-S: Vertical frosted architectural glass strip
 *
 * Zero external image requests; scales sharply on mobile & desktop.
 */
export function PublicDoorIllustrationSvg({
  modelCode,
  finishCode,
  baseHex,
  grainHex,
  modelDisplayName,
  finishDisplayName,
  className = "h-16 w-12",
}: PublicDoorIllustrationSvgProps) {
  const isWood =
    finishCode === "light_oak" ||
    finishCode === "natural_teak" ||
    finishCode === "dark_walnut";
  const isDark = finishCode === "charcoal_gray" || finishCode === "dark_walnut";
  const grooveColor = isDark ? "#B7A694" : "#6D5642";
  const handleColor = isDark ? "#D9B282" : "#2D2723";

  return (
    <svg
      viewBox="0 0 64 96"
      className={`shrink-0 ${className}`}
      role="img"
      aria-label={`رسم توضيحي: ${modelDisplayName} — ${finishDisplayName}`}
      data-testid={`door-svg-${modelCode}`}
      data-model-illustration={modelCode}
    >
      {/* Subtle floor shadow */}
      <ellipse cx="32" cy="91.5" rx="24" ry="2.5" fill="#DFD5C8" />

      {/* Architectural Outer Frame */}
      <rect
        x="8"
        y="5"
        width="48"
        height="85"
        rx="3.5"
        fill={grainHex}
        stroke="#8B7968"
        strokeWidth="1.2"
      />

      {/* Door Leaf */}
      <rect
        x="13"
        y="10"
        width="38"
        height="79"
        rx="1.5"
        fill={baseHex}
        stroke={grainHex}
        strokeWidth="1.1"
      />

      {/* Subtle wood grain lines for timber finishes */}
      {isWood ? (
        <g stroke={grainHex} strokeWidth="0.85" opacity="0.48">
          <line x1="21" y1="12" x2="21" y2="87" />
          <line x1="32" y1="12" x2="32" y2="87" />
          <line x1="43" y1="12" x2="43" y2="87" />
        </g>
      ) : (
        <rect
          x="15"
          y="12"
          width="34"
          height="75"
          rx="1"
          fill="none"
          stroke={isDark ? "#666A70" : "#EAE4DB"}
          strokeWidth="0.7"
          opacity="0.75"
        />
      )}

      {/* FLAT — Refined minimalist flush accent bevel */}
      {modelCode === "FLAT" ? (
        <rect
          x="17"
          y="15"
          width="30"
          height="69"
          rx="1"
          fill="none"
          stroke={grooveColor}
          strokeWidth="0.7"
          opacity="0.24"
          data-svg-variant="FLAT"
        />
      ) : null}

      {/* LINE-H — Crisp horizontal architectural CNC lines */}
      {modelCode === "LINE-H" ? (
        <g
          stroke={grooveColor}
          strokeWidth="1.45"
          strokeLinecap="round"
          opacity="0.82"
          data-svg-variant="LINE-H"
        >
          <line x1="16.5" y1="24" x2="47.5" y2="24" />
          <line x1="16.5" y1="36" x2="47.5" y2="36" />
          <line x1="16.5" y1="48" x2="47.5" y2="48" />
          <line x1="16.5" y1="60" x2="47.5" y2="60" />
          <line x1="16.5" y1="72" x2="47.5" y2="72" />
        </g>
      ) : null}

      {/* GLASS-S — Vertical frosted architectural glass strip */}
      {modelCode === "GLASS-S" ? (
        <g data-svg-variant="GLASS-S">
          <rect
            x="35.5"
            y="18"
            width="10"
            height="62"
            rx="1.6"
            fill="#DCECEF"
            stroke="#7F9BA6"
            strokeWidth="1.2"
          />
          {/* Frosted satin diagonal highlights */}
          <line
            x1="37.5"
            y1="26"
            x2="43.5"
            y2="21"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.9"
          />
          <line
            x1="37.5"
            y1="46"
            x2="43.5"
            y2="41"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.85"
          />
          <line
            x1="37.5"
            y1="66"
            x2="43.5"
            y2="61"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>
      ) : null}

      {/* Modern lever handle */}
      <circle cx="19" cy="51" r="2.2" fill={handleColor} />
      <rect x="19" y="50" width="6.2" height="2" rx="1" fill={handleColor} />
    </svg>
  );
}
