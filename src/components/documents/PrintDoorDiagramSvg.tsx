"use client";

import { CPQ_COLORS } from "@/domain/cpq/config";
import type { DoorConfiguration } from "@/domain/cpq/types";

interface PrintDoorDiagramSvgProps {
  configuration: DoorConfiguration;
  compact?: boolean;
}

/**
 * Print-safe architectural door SVG (strictly legible in B&W monochrome laser printing).
 * Reflects actual proportions, model pattern (FLAT / LINE-H / GLASS-S), frame/architrave,
 * hinge side, swing direction, and clear mm dimensions.
 */
export function PrintDoorDiagramSvg({
  configuration,
  compact = false,
}: PrintDoorDiagramSvgProps) {
  const colorMeta = CPQ_COLORS[configuration.color];
  const widthRatio = Math.min(1.18, Math.max(0.75, configuration.openingWidthMm / 900));
  const heightRatio = Math.min(1.12, Math.max(0.88, configuration.openingHeightMm / 2100));

  const leafW = Math.round(52 * widthRatio);
  const leafH = Math.round(98 * heightRatio);
  const framePad = configuration.frameOption === "with_frame" ? 5 : 0;
  const archPad =
    configuration.architraveOption === "both_sides"
      ? 4
      : configuration.architraveOption === "one_side"
        ? 2.5
        : 0;

  const totalW = leafW + (framePad + archPad) * 2;
  const totalH = leafH + framePad + archPad;
  const originX = Math.round((120 - totalW) / 2);
  const originY = Math.round((136 - totalH) / 2);
  const leafX = originX + framePad + archPad;
  const leafY = originY + framePad + archPad;

  const isRightHinge = configuration.hingeSide === "right";
  const hingeX = isRightHinge ? leafX + leafW - 2 : leafX + 2;
  const handleX = isRightHinge ? leafX + 7 : leafX + leafW - 7;
  const handleY = leafY + Math.round(leafH * 0.52);

  return (
    <svg
      viewBox="0 0 120 156"
      width={compact ? 78 : 96}
      height={compact ? 102 : 124}
      className="mx-auto block shrink-0"
      role="img"
      aria-label={`رسم هندسي ${configuration.model} ${configuration.openingWidthMm}×${configuration.openingHeightMm} مم`}
    >
      <defs>
        <pattern
          id={`glass-hatch-${configuration.model}-${configuration.openingWidthMm}`}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="#374151" strokeWidth="0.9" />
        </pattern>
      </defs>

      {/* Top Width Dimension Line */}
      <line x1={originX} y1={originY - 9} x2={originX + totalW} y2={originY - 9} stroke="#111827" strokeWidth="0.8" />
      <line x1={originX} y1={originY - 12} x2={originX} y2={originY - 6} stroke="#111827" strokeWidth="0.8" />
      <line x1={originX + totalW} y1={originY - 12} x2={originX + totalW} y2={originY - 6} stroke="#111827" strokeWidth="0.8" />
      <text
        x={60}
        y={originY - 12}
        textAnchor="middle"
        fontSize="8.5"
        fontWeight="700"
        fill="#111827"
        fontFamily="monospace"
      >
        {configuration.openingWidthMm}mm
      </text>

      {/* Left Height Dimension Line */}
      <line x1={originX - 8} y1={originY} x2={originX - 8} y2={originY + totalH} stroke="#111827" strokeWidth="0.8" />
      <line x1={originX - 11} y1={originY} x2={originX - 5} y2={originY} stroke="#111827" strokeWidth="0.8" />
      <line x1={originX - 11} y1={originY + totalH} x2={originX - 5} y2={originY + totalH} stroke="#111827" strokeWidth="0.8" />
      <text
        x={originX - 12}
        y={originY + totalH / 2}
        textAnchor="middle"
        fontSize="8"
        fontWeight="700"
        fill="#111827"
        fontFamily="monospace"
        transform={`rotate(-90 ${originX - 12} ${originY + totalH / 2})`}
      >
        {configuration.openingHeightMm}
      </text>

      {/* Architrave outer casing */}
      {archPad > 0 ? (
        <rect
          x={originX}
          y={originY}
          width={totalW}
          height={totalH}
          fill="#f3f4f6"
          stroke="#111827"
          strokeWidth={configuration.architraveOption === "both_sides" ? "1.3" : "0.9"}
          strokeDasharray={configuration.architraveOption === "one_side" ? "3 1.5" : undefined}
        />
      ) : null}

      {/* Frame */}
      {framePad > 0 ? (
        <rect
          x={originX + archPad}
          y={originY + archPad}
          width={totalW - archPad * 2}
          height={totalH - archPad}
          fill="#e5e7eb"
          stroke="#111827"
          strokeWidth="1.1"
        />
      ) : null}

      {/* Door Leaf with light print-safe fill tint */}
      <rect
        x={leafX}
        y={leafY}
        width={leafW}
        height={leafH}
        fill={colorMeta.baseHex}
        fillOpacity="0.22"
        stroke="#000000"
        strokeWidth="1.4"
      />

      {/* Model Detail: LINE-H horizontal CNC grooves */}
      {configuration.model === "LINE-H" ? (
        <g stroke="#111827" strokeWidth="1.1">
          {[0.2, 0.35, 0.5, 0.65, 0.8].map((pct) => (
            <line
              key={pct}
              x1={leafX + 4}
              y1={leafY + Math.round(leafH * pct)}
              x2={leafX + leafW - 4}
              y2={leafY + Math.round(leafH * pct)}
            />
          ))}
        </g>
      ) : null}

      {/* Model Detail: GLASS-S frosted vertical glass insert (B&W crosshatch!) */}
      {configuration.model === "GLASS-S" ? (
        <rect
          x={leafX + Math.round(leafW * 0.28)}
          y={leafY + Math.round(leafH * 0.12)}
          width={Math.round(leafW * 0.44)}
          height={Math.round(leafH * 0.72)}
          fill={`url(#glass-hatch-${configuration.model}-${configuration.openingWidthMm})`}
          stroke="#111827"
          strokeWidth="1.2"
        />
      ) : null}

      {/* Swing triangle dashed line (architectural standard) */}
      <path
        d={`M ${hingeX} ${leafY + 4} L ${handleX} ${handleY} L ${hingeX} ${leafY + leafH - 4}`}
        fill="none"
        stroke="#374151"
        strokeWidth="0.75"
        strokeDasharray="2.5 2"
      />

      {/* Hinges (4 reference hinges) */}
      {[0.14, 0.38, 0.62, 0.86].map((pct) => (
        <rect
          key={pct}
          x={hingeX - 1.5}
          y={leafY + Math.round(leafH * pct) - 2}
          width="3"
          height="4.5"
          fill="#111827"
        />
      ))}

      {/* Handle & Lock indicator */}
      <circle cx={handleX} cy={handleY} r="2.6" fill="#111827" />
      <line
        x1={handleX}
        y1={handleY}
        x2={isRightHinge ? handleX + 6 : handleX - 6}
        y2={handleY}
        stroke="#111827"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Floor line */}
      <line
        x1={originX - 6}
        y1={originY + totalH + 1}
        x2={originX + totalW + 6}
        y2={originY + totalH + 1}
        stroke="#000000"
        strokeWidth="1.4"
      />

      {/* Bottom Print Legend (legible in pure B&W) */}
      <text
        x="60"
        y={originY + totalH + 12}
        textAnchor="middle"
        fontSize="7.6"
        fontWeight="700"
        fill="#111827"
      >
        {configuration.model} • {configuration.hingeSide === "right" ? "يمين" : "يسار"} /{" "}
        {configuration.swingDirection === "push" ? "دفع" : "سحب"}
      </text>
      <text
        x="60"
        y={originY + totalH + 22}
        textAnchor="middle"
        fontSize="7"
        fill="#374151"
      >
        {colorMeta.nameAr} • جدار {configuration.wallThicknessMm}مم
      </text>
    </svg>
  );
}
