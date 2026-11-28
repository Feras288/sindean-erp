"use client";

import React from "react";

const DEFAULT_PALETTE = { fill: "#D9B991", stroke: "#9C7549", grain: "#C49E72" };

const COLOR_HEX: Record<string, { fill: string; stroke: string; grain: string }> = {
  light_oak: DEFAULT_PALETTE,
  dark_walnut: { fill: "#5C4033", stroke: "#38241C", grain: "#483026" },
  natural_teak: { fill: "#B87E4B", stroke: "#7C5029", grain: "#9E6738" },
  charcoal_gray: { fill: "#4B5057", stroke: "#2D3136", grain: "#3B3F45" },
  snow_white: { fill: "#F5F5F2", stroke: "#C4C2BA", grain: "#E5E3DC" },
};

interface DoorMiniPreviewProps {
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
  colorCode: string;
  size?: "sm" | "md";
}

export function DoorMiniPreview({
  modelCode,
  colorCode,
  size = "sm",
}: DoorMiniPreviewProps) {
  const palette = COLOR_HEX[colorCode] ?? DEFAULT_PALETTE;
  const dims = size === "md" ? { w: 46, h: 86 } : { w: 34, h: 64 };

  return (
    <svg
      width={dims.w}
      height={dims.h}
      viewBox="0 0 40 76"
      fill="none"
      aria-label={`رسم باب ${modelCode}`}
      className="shrink-0 rounded-[4px] shadow-xs"
    >
      {/* Outer Frame / Architrave */}
      <rect
        x="1"
        y="1"
        width="38"
        height="74"
        rx="2"
        fill={palette.stroke}
        opacity="0.22"
        stroke={palette.stroke}
        strokeWidth="1.4"
      />
      {/* Door Leaf */}
      <rect
        x="5"
        y="5"
        width="30"
        height="68"
        rx="1"
        fill={palette.fill}
        stroke={palette.stroke}
        strokeWidth="1"
      />
      {/* Model Details */}
      {modelCode === "LINE-H" && (
        <g stroke={palette.grain} strokeWidth="1.2" opacity="0.85">
          <line x1="7" y1="18" x2="33" y2="18" />
          <line x1="7" y1="30" x2="33" y2="30" />
          <line x1="7" y1="42" x2="33" y2="42" />
          <line x1="7" y1="54" x2="33" y2="54" />
        </g>
      )}
      {modelCode === "GLASS-S" && (
        <rect
          x="15"
          y="12"
          width="10"
          height="52"
          rx="1"
          fill="#E0F2FE"
          fillOpacity="0.72"
          stroke={palette.stroke}
          strokeWidth="1"
        />
      )}
      {/* Handle */}
      <circle cx="9.5" cy="40" r="1.8" fill="#171412" />
      <rect x="8.5" y="42.5" width="2" height="4.5" rx="0.8" fill="#171412" />
    </svg>
  );
}
