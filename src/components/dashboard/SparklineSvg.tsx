"use client";

import React, { useId, useState } from "react";

interface SparklineSvgProps {
  points: Array<{ label: string; value: number }>;
  sentiment: "good" | "warn" | "bad" | "neutral";
  dark: boolean;
}

const STROKE_COLORS: Record<SparklineSvgProps["sentiment"], string> = {
  good: "#10B981",
  warn: "#D97706",
  bad: "#EF4444",
  neutral: "#B87A3D",
};

export function SparklineSvg({ points, sentiment, dark }: SparklineSvgProps) {
  const gradId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length < 2) return null;

  const width = 128;
  const height = 40;
  const padX = 6;
  const padY = 6;

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;

  const coords = points.map((p, idx) => {
    const x =
      padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((p.value - minVal) / range) * (height - padY * 2);
    return { x, y, ...p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L${coords[coords.length - 1]!.x.toFixed(1)},${height - 2} L${coords[0]!.x.toFixed(1)},${height - 2} Z`;
  const stroke = STROKE_COLORS[sentiment];
  const lastPoint = coords[coords.length - 1]!;
  const activePoint = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        direction="ltr"
        className="h-9 w-full block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((pt, idx) => (
          <circle
            key={pt.label}
            cx={pt.x}
            cy={pt.y}
            r={hoveredIdx === idx ? 4 : idx === coords.length - 1 ? 3 : 2}
            fill={
              hoveredIdx === idx || idx === coords.length - 1
                ? stroke
                : "transparent"
            }
            stroke={hoveredIdx === idx ? (dark ? "#171412" : "#FFFFFF") : "none"}
            strokeWidth="1.5"
            className="cursor-pointer transition-all"
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          />
        ))}
        <circle
          cx={lastPoint.x}
          cy={lastPoint.y}
          r="5"
          fill={stroke}
          fillOpacity="0.18"
          className="pointer-events-none"
        />
      </svg>

      {activePoint && (
        <div
          className={
            dark
              ? "pointer-events-none absolute -top-8 end-0 z-20 whitespace-nowrap rounded-lg border border-white/15 bg-[#120F0D] px-2 py-1 font-mono text-[10px] text-white shadow-lg"
              : "pointer-events-none absolute -top-8 end-0 z-20 whitespace-nowrap rounded-lg border border-stone-sand bg-oak-ink px-2 py-1 font-mono text-[10px] text-white shadow-lg"
          }
        >
          {activePoint.label}: <strong>{activePoint.value}</strong>
        </div>
      )}
    </div>
  );
}
