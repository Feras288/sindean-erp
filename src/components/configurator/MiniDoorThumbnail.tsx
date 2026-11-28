"use client";

import React from "react";
import { CPQ_COLORS, getEffectiveLeafType } from "@/domain/cpq/config";
import type { DoorConfiguration } from "@/domain/cpq/types";

interface MiniDoorThumbnailProps {
  config: DoorConfiguration;
  className?: string;
}

export function MiniDoorThumbnail({ config, className = "h-14 w-10" }: MiniDoorThumbnailProps) {
  const colorDef = CPQ_COLORS[config.color];
  const isDouble = getEffectiveLeafType(config) === "double";
  const hasFrame = config.frameOption === "with_frame";
  const hasArch = config.architraveOption !== "none" && hasFrame;
  const isRightHinge = config.hingeSide === "right";

  // Proportional width mapping inside 56x64 viewBox (extra room for double leaf)
  const ratio = Math.min(
    isDouble ? 0.92 : 0.7,
    Math.max(0.32, (config.openingWidthMm || 900) / Math.max(1500, config.openingHeightMm || 2100))
  );
  const totalH = 54;
  const totalW = Math.min(46, Math.max(20, Math.round(totalH * ratio)));
  const x0 = Math.round((56 - totalW) / 2);
  const y0 = 6;

  const frameInset = hasFrame ? 3 : 0;
  const leafX = x0 + frameInset;
  const leafY = y0 + frameInset;
  const leafW = totalW - frameInset * 2;
  const leafH = totalH - frameInset;
  const midX = leafX + leafW / 2;
  const handleY = leafY + leafH * 0.52;

  const renderLeafDetails = (lx: number, lw: number) => (
    <>
      {config.model === "LINE-H" && (
        <g stroke={colorDef.grainHex} strokeWidth="0.9" strokeOpacity="0.85">
          <line x1={lx + 1.5} y1={leafY + leafH * 0.22} x2={lx + lw - 1.5} y2={leafY + leafH * 0.22} />
          <line x1={lx + 1.5} y1={leafY + leafH * 0.36} x2={lx + lw - 1.5} y2={leafY + leafH * 0.36} />
          <line x1={lx + 1.5} y1={leafY + leafH * 0.68} x2={lx + lw - 1.5} y2={leafY + leafH * 0.68} />
          <line x1={lx + 1.5} y1={leafY + leafH * 0.82} x2={lx + lw - 1.5} y2={leafY + leafH * 0.82} />
        </g>
      )}
      {config.model === "GLASS-S" && (
        <rect
          x={lx + lw * 0.28}
          y={leafY + leafH * 0.14}
          width={lw * 0.44}
          height={leafH * 0.72}
          rx="1"
          fill="#E2EEF5"
          fillOpacity="0.85"
          stroke="#64748B"
          strokeWidth="0.7"
        />
      )}
    </>
  );

  return (
    <svg
      viewBox="0 0 56 64"
      direction="ltr"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Floor line */}
      <line x1="4" y1="60" x2="52" y2="60" stroke="#CBD5E1" strokeWidth="1.5" />

      {/* Architrave outer halo */}
      {hasArch && (
        <rect
          x={x0 - 2.5}
          y={y0 - 2.5}
          width={totalW + 5}
          height={totalH + 2.5}
          rx="1.5"
          fill={colorDef.frameHex}
          stroke="#1C1917"
          strokeOpacity="0.25"
          strokeWidth="0.7"
        />
      )}

      {/* Frame jamb */}
      {hasFrame && (
        <rect
          x={x0}
          y={y0}
          width={totalW}
          height={totalH}
          rx="1"
          fill={colorDef.frameHex}
          stroke="#1C1917"
          strokeOpacity="0.35"
          strokeWidth="0.8"
        />
      )}

      {/* Door leaf(s) */}
      <rect
        x={leafX}
        y={leafY}
        width={leafW}
        height={leafH}
        rx="0.8"
        fill={colorDef.baseHex}
        stroke="#1C1917"
        strokeOpacity="0.45"
        strokeWidth="0.8"
      />

      {isDouble ? (
        <>
          {renderLeafDetails(leafX, leafW / 2 - 0.5)}
          {renderLeafDetails(midX + 0.5, leafW / 2 - 0.5)}
          {/* Center meeting astragal seam */}
          <line
            x1={midX}
            y1={leafY}
            x2={midX}
            y2={leafY + leafH}
            stroke="#1C1917"
            strokeOpacity="0.6"
            strokeWidth="1.1"
          />
          {/* Twin handles flanking the center meeting seam */}
          <circle
            cx={midX - 2.8}
            cy={handleY}
            r="1.4"
            fill={colorDef.isLightSurface ? "#334155" : "#E5C07B"}
          />
          <circle
            cx={midX + 2.8}
            cy={handleY}
            r="1.4"
            fill={colorDef.isLightSurface ? "#334155" : "#E5C07B"}
          />
        </>
      ) : (
        <>
          {renderLeafDetails(leafX, leafW)}
          <circle
            cx={isRightHinge ? leafX + 4 : leafX + leafW - 4}
            cy={handleY}
            r="1.7"
            fill={colorDef.isLightSurface ? "#334155" : "#E5C07B"}
          />
        </>
      )}
    </svg>
  );
}
