"use client";

import React from "react";
import { COLOR_SWATCH_META } from "@/domain/production-board/config";
import type {
  DoorColorCode,
  DoorModelCode,
  DoorOpeningDirectionCode,
} from "@/domain/production-board/types";

interface StationDoorDiagramProps {
  modelCode: DoorModelCode;
  colorCode: DoorColorCode;
  openingDirectionCode?: DoorOpeningDirectionCode;
  openingDirectionAr?: string;
  compact?: boolean;
}

/**
 * High-contrast industrial WPC Door SVG + dynamic Opening Direction schematic (Section 13).
 * Visually distinguishes FLAT / LINE-H / GLASS-S, finish swatch, and push/pull left/right swing!
 */
export function StationDoorDiagram({
  modelCode,
  colorCode,
  openingDirectionCode = "right_push",
  openingDirectionAr = "يمين دفع",
  compact = false,
}: StationDoorDiagramProps) {
  const swatch = COLOR_SWATCH_META[colorCode] ?? COLOR_SWATCH_META.light_oak;
  const isRightHinge =
    openingDirectionCode === "right_push" ||
    openingDirectionCode === "right_pull";
  const isPush =
    openingDirectionCode === "right_push" ||
    openingDirectionCode === "left_push";

  // Handle is on the opposite side of the hinges
  const handleX = isRightHinge ? 22 : 78;

  return (
    <div
      className={`flex items-center justify-center gap-3 ${
        compact ? "flex-row" : "flex-col sm:flex-row"
      }`}
    >
      {/* Front Elevation SVG */}
      <svg
        width={compact ? 58 : 96}
        height={compact ? 106 : 176}
        viewBox="0 0 100 184"
        fill="none"
        role="img"
        aria-label={`رسم باب ${modelCode} بلون ${swatch.nameAr}`}
        className="shrink-0 drop-shadow-sm"
      >
        {/* Outer WPC Architrave Frame */}
        <rect
          x="3"
          y="3"
          width="94"
          height="178"
          rx="5"
          fill={swatch.borderHex}
          fillOpacity="0.22"
          stroke={swatch.borderHex}
          strokeWidth="3"
        />
        {/* Inner Frame */}
        <rect
          x="10"
          y="10"
          width="80"
          height="168"
          rx="2.5"
          fill={swatch.baseHex}
          stroke={swatch.borderHex}
          strokeWidth="2"
        />

        {/* Subtle Wood Grain Accent */}
        <line
          x1="28"
          y1="14"
          x2="28"
          y2="174"
          stroke={swatch.grainHex}
          strokeOpacity="0.25"
          strokeWidth="1.2"
        />
        <line
          x1="72"
          y1="14"
          x2="72"
          y2="174"
          stroke={swatch.grainHex}
          strokeOpacity="0.25"
          strokeWidth="1.2"
        />

        {/* Model-specific decorative CNC geometry */}
        {modelCode === "LINE-H" && (
          <g stroke={swatch.grainHex} strokeWidth="2.8" strokeLinecap="round">
            <line x1="16" y1="42" x2="84" y2="42" />
            <line x1="16" y1="70" x2="84" y2="70" />
            <line x1="16" y1="98" x2="84" y2="98" />
            <line x1="16" y1="126" x2="84" y2="126" />
            <line x1="16" y1="152" x2="84" y2="152" />
          </g>
        )}

        {modelCode === "GLASS-S" && (
          <g>
            <rect
              x="38"
              y="24"
              width="24"
              height="136"
              rx="3"
              fill="#E0F2FE"
              fillOpacity="0.88"
              stroke={swatch.borderHex}
              strokeWidth="2.2"
            />
            <line
              x1="43"
              y1="38"
              x2="57"
              y2="52"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="43"
              y1="54"
              x2="53"
              y2="64"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Hinges (3 heavy-duty hinges on hinge side) */}
        <g fill="#221E1B">
          <rect x={isRightHinge ? 87 : 9} y="32" width="4" height="12" rx="1" />
          <rect x={isRightHinge ? 87 : 9} y="88" width="4" height="12" rx="1" />
          <rect x={isRightHinge ? 87 : 9} y="144" width="4" height="12" rx="1" />
        </g>

        {/* Industrial Lever Handle */}
        <circle cx={handleX} cy="96" r="4.5" fill="#171412" />
        <rect
          x={isRightHinge ? handleX - 1 : handleX - 11}
          y="94"
          width="12"
          height="4"
          rx="2"
          fill="#171412"
        />
        <rect
          x={handleX - 2}
          y="104"
          width="4"
          height="9"
          rx="1.5"
          fill="#171412"
        />
      </svg>

      {/* Top-Down Architectural Opening Swing Indicator (changes per direction!) */}
      {!compact && (
        <div
          data-testid="opening-direction-diagram"
          data-direction={openingDirectionCode}
          className="flex flex-col items-center rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 text-center"
        >
          <svg
            width="84"
            height="64"
            viewBox="0 0 84 64"
            fill="none"
            aria-label={`مخطط اتجاه الفتح: ${openingDirectionAr}`}
          >
            {/* Wall jambs */}
            <rect x="4" y="29" width="14" height="6" rx="1" fill="#171412" />
            <rect x="66" y="29" width="14" height="6" rx="1" fill="#171412" />

            {/* Swing arc + leaf depends on right/left + push/pull */}
            {isRightHinge && isPush && (
              <>
                <line x1="66" y1="32" x2="66" y2="6" stroke="#0E6B4E" strokeWidth="4" strokeLinecap="round" />
                <path d="M 18 32 A 48 48 0 0 1 66 6" stroke="#B87A3D" strokeWidth="2.2" strokeDasharray="4 3" fill="none" />
                <path d="M 40 24 L 40 10 M 35 15 L 40 10 L 45 15" stroke="#0E6B4E" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
            {isRightHinge && !isPush && (
              <>
                <line x1="66" y1="32" x2="66" y2="58" stroke="#0E6B4E" strokeWidth="4" strokeLinecap="round" />
                <path d="M 18 32 A 48 48 0 0 0 66 58" stroke="#B87A3D" strokeWidth="2.2" strokeDasharray="4 3" fill="none" />
                <path d="M 40 40 L 40 54 M 35 49 L 40 54 L 45 49" stroke="#0E6B4E" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
            {!isRightHinge && isPush && (
              <>
                <line x1="18" y1="32" x2="18" y2="6" stroke="#0E6B4E" strokeWidth="4" strokeLinecap="round" />
                <path d="M 66 32 A 48 48 0 0 0 18 6" stroke="#B87A3D" strokeWidth="2.2" strokeDasharray="4 3" fill="none" />
                <path d="M 44 24 L 44 10 M 39 15 L 44 10 L 49 15" stroke="#0E6B4E" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
            {!isRightHinge && !isPush && (
              <>
                <line x1="18" y1="32" x2="18" y2="58" stroke="#0E6B4E" strokeWidth="4" strokeLinecap="round" />
                <path d="M 66 32 A 48 48 0 0 1 18 58" stroke="#B87A3D" strokeWidth="2.2" strokeDasharray="4 3" fill="none" />
                <path d="M 44 40 L 44 54 M 39 49 L 44 54 L 49 49" stroke="#0E6B4E" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </>
            )}
          </svg>
          <span className="mt-1 text-sm font-black text-[#171412]">
            {openingDirectionAr}
          </span>
          <span className="text-[11px] font-semibold text-[#5C534B]">
            {isRightHinge ? "مفصلات يمين" : "مفصلات يسار"} ·{" "}
            {isPush ? "دفع للداخل" : "سحب للخارج"}
          </span>
        </div>
      )}
    </div>
  );
}
