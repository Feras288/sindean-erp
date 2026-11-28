"use client";

import React, { useId } from "react";
import type {
  CatalogFinishItem,
  CatalogFrameTrimItem,
  CatalogLockItem,
  CatalogModelItem,
  SandboxDoorConfig,
} from "@/domain/catalog-studio/types";

interface CatalogDoorPreviewSvgProps {
  model: CatalogModelItem | undefined;
  finish: CatalogFinishItem | undefined;
  lock?: CatalogLockItem | undefined;
  frame?: CatalogFrameTrimItem | undefined;
  architrave?: CatalogFrameTrimItem | undefined;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  openingDirection: SandboxDoorConfig["openingDirection"];
  hasBlockingError?: boolean;
  blockingLabelAr?: string | null;
  compact?: boolean;
  darkMode?: boolean;
  className?: string;
}

/**
 * Live interactive inline SVG architectural door preview for SINDEAN Catalog Studio.
 * Reproduces Screen 03 visual logic (FLAT, LINE-H, GLASS-S, ARCH-CLASSIC) with proportional
 * geometry, woodgrain/matte textures, swing indicators, lock hardware, frame & architraves.
 */
export function CatalogDoorPreviewSvg({
  model,
  finish,
  lock,
  frame,
  architrave,
  widthMm,
  heightMm,
  wallThicknessMm,
  openingDirection,
  hasBlockingError = false,
  blockingLabelAr = null,
  compact = false,
  darkMode = false,
  className = "",
}: CatalogDoorPreviewSvgProps) {
  const uid = useId().replace(/:/g, "");

  const safeW = Math.max(600, Math.min(1250, Number.isFinite(widthMm) ? widthMm : 900));
  const safeH = Math.max(1850, Math.min(2650, Number.isFinite(heightMm) ? heightMm : 2100));
  const safeWall = Math.max(60, Math.min(250, Number.isFinite(wallThicknessMm) ? wallThicknessMm : 150));

  const baseHex = finish?.baseHex ?? "#D4B185";
  const grainHex = finish?.grainHex ?? "#B8905E";
  const highlightHex = finish?.highlightHex ?? "#E6C9A2";
  const frameHex = finish?.frameHex ?? "#C6A072";
  const isWood =
    finish?.visualPattern === "wood_light_oak" ||
    finish?.visualPattern === "wood_natural_teak" ||
    finish?.visualPattern === "wood_dark_walnut";

  const hasFrame = frame ? frame.code !== "FRM-NONE" : true;
  const isWideFrame = frame?.code === "FRM-WIDE";
  const hasArch = architrave ? architrave.code !== "TRM-NONE" && hasFrame : true;
  const isDoubleArch = architrave?.code === "TRM-BOTH";

  const isRightHinge = openingDirection.startsWith("right");
  const isPull = openingDirection.endsWith("pull");
  const svgStyle = model?.svgStyle ?? "flat";

  // Proportional door scaling inside 320x420 viewBox
  const scale = Math.min(168 / safeW, 290 / safeH);
  const openW = safeW * scale;
  const openH = safeH * scale;
  const floorY = 358;
  const centerX = 158;
  const openX = centerX - openW / 2;
  const openY = floorY - openH;

  const jambPx = hasFrame ? (isWideFrame ? 11 : 8) : 0;
  const archPx = hasArch ? (isDoubleArch ? 11 : 7) : 0;

  const leafX = openX + jambPx;
  const leafY = openY + jambPx;
  const leafW = Math.max(36, openW - jambPx * 2);
  const leafH = Math.max(80, openH - jambPx - 3);

  const hingeEdgeX = isRightHinge ? leafX + leafW : leafX;
  const handleX = isRightHinge ? leafX + 14 : leafX + leafW - 14;
  const handleY = leafY + leafH * 0.52;
  const hingeYs = [
    leafY + leafH * 0.14,
    leafY + leafH * 0.38,
    leafY + leafH * 0.62,
    leafY + leafH * 0.86,
  ];

  const bgStroke = darkMode ? "#3A332D" : "#DDD3C5";
  const dimText = darkMode ? "#EAE2D7" : "#171412";
  const dimLine = darkMode ? "#B9AC9C" : "#5C534B";
  const wallFill = darkMode ? "#26211E" : "#EFE9DF";

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border ${
        hasBlockingError
          ? "border-rose-400 bg-rose-50/40 dark:bg-rose-950/20"
          : darkMode
            ? "border-[#3A332C] bg-[#1A1715]"
            : "border-[#E3D9CB] bg-gradient-to-b from-[#FFFFFF] via-[#FAF7F2] to-[#F2ECE2]"
      } ${className}`}
    >
      <svg
        viewBox={compact ? "30 22 260 368" : "0 0 320 416"}
        className="h-full w-full select-none"
        role="img"
        aria-label={`معاينة رسم الباب ${model?.nameAr ?? ""} ${safeW}×${safeH} مم`}
      >
        <defs>
          <linearGradient id={`${uid}-leaf`} x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0%" stopColor={highlightHex} />
            <stop offset="48%" stopColor={baseHex} />
            <stop offset="100%" stopColor={frameHex} />
          </linearGradient>
          <pattern
            id={`${uid}-wood`}
            width="24"
            height="120"
            patternUnits="userSpaceOnUse"
          >
            <rect width="24" height="120" fill={`url(#${uid}-leaf)`} />
            {isWood && (
              <g fill="none" stroke={grainHex} strokeOpacity="0.42">
                <path d="M4 0 C6 30, 2 60, 5 120" strokeWidth="1.2" />
                <path d="M12 0 C10 40, 15 80, 11 120" strokeWidth="1.6" />
                <path d="M20 0 C22 35, 18 75, 20 120" strokeWidth="1.1" />
              </g>
            )}
          </pattern>
          <linearGradient id={`${uid}-glass`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E6F2F5" stopOpacity="0.92" />
            <stop offset="45%" stopColor="#CFE3E8" stopOpacity="0.84" />
            <stop offset="100%" stopColor="#AFC8D0" stopOpacity="0.9" />
          </linearGradient>
          <filter id={`${uid}-shadow`} x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#171412" floodOpacity="0.14" />
          </filter>
        </defs>

        {/* Subtle Architectural Grid */}
        {!compact && (
          <g stroke={bgStroke} strokeOpacity="0.45" strokeWidth="0.6">
            {[40, 80, 120, 160, 200, 240, 280].map((x) => (
              <line key={`gx-${x}`} x1={x} y1={16} x2={x} y2={380} />
            ))}
            {[60, 120, 180, 240, 300, 360].map((y) => (
              <line key={`gy-${y}`} x1={16} y1={y} x2={304} y2={y} />
            ))}
          </g>
        )}

        {/* Floor Datum Line */}
        <line
          x1={26}
          y1={floorY}
          x2={294}
          y2={floorY}
          stroke={dimLine}
          strokeWidth="1.5"
        />

        {/* Wall Elevation Backdrop */}
        <rect
          x={openX - archPx - 14}
          y={openY - archPx - 10}
          width={openW + (archPx + 14) * 2}
          height={openH + archPx + 10}
          rx="4"
          fill={wallFill}
          stroke={bgStroke}
          strokeWidth="1"
        />

        {/* Architraves (Baraweez) */}
        {hasArch && (
          <rect
            x={openX - archPx}
            y={openY - archPx}
            width={openW + archPx * 2}
            height={openH + archPx}
            rx="2"
            fill={frameHex}
            stroke={grainHex}
            strokeWidth="1.2"
            filter={`url(#${uid}-shadow)`}
          />
        )}

        {/* Door Frame / Jamb */}
        {hasFrame && (
          <rect
            x={openX}
            y={openY}
            width={openW}
            height={openH}
            rx="1.5"
            fill={baseHex}
            stroke={grainHex}
            strokeWidth={isWideFrame ? "2" : "1.2"}
          />
        )}

        {/* Inner Leaf Shadow Cavity */}
        <rect
          x={leafX - 1.5}
          y={leafY - 1.5}
          width={leafW + 3}
          height={leafH + 3}
          fill="#171412"
          fillOpacity="0.18"
        />

        {/* Main Door Leaf */}
        <rect
          x={leafX}
          y={leafY}
          width={leafW}
          height={leafH}
          rx="1.5"
          fill={`url(#${uid}-wood)`}
          stroke={grainHex}
          strokeWidth="1.2"
        />

        {/* Optional Custom Uploaded Local Image Overlay on Leaf */}
        {model?.customImageDataUrl && (
          <image
            href={model.customImageDataUrl}
            x={leafX + 2}
            y={leafY + 2}
            width={Math.max(10, leafW - 4)}
            height={Math.max(10, leafH - 4)}
            preserveAspectRatio="xMidYMid slice"
            opacity="0.88"
          />
        )}

        {/* Model-Specific Architectural Details (FLAT / LINE-H / GLASS-S / ARCH) */}
        {svgStyle === "line_h" && (
          <g stroke={grainHex} strokeOpacity="0.85">
            {[0.2, 0.35, 0.5, 0.65, 0.8].map((ratio, idx) => (
              <g key={idx}>
                <line
                  x1={leafX + 8}
                  y1={leafY + leafH * ratio}
                  x2={leafX + leafW - 8}
                  y2={leafY + leafH * ratio}
                  strokeWidth="2.1"
                />
                <line
                  x1={leafX + 8}
                  y1={leafY + leafH * ratio + 1.5}
                  x2={leafX + leafW - 8}
                  y2={leafY + leafH * ratio + 1.5}
                  stroke={highlightHex}
                  strokeOpacity="0.55"
                  strokeWidth="0.9"
                />
              </g>
            ))}
          </g>
        )}

        {(svgStyle === "glass_s" || model?.hasGlassInsert) && (
          <g>
            {/* Vertical Frosted Safety Glass Strip */}
            <rect
              x={isRightHinge ? leafX + leafW * 0.56 : leafX + leafW * 0.24}
              y={leafY + leafH * 0.11}
              width={leafW * 0.2}
              height={leafH * 0.78}
              rx="2"
              fill={`url(#${uid}-glass)`}
              stroke="#6B7C85"
              strokeWidth="1.5"
            />
            {/* Frosted Diagonal Reflection Sheen */}
            <line
              x1={(isRightHinge ? leafX + leafW * 0.56 : leafX + leafW * 0.24) + 3}
              y1={leafY + leafH * 0.24}
              x2={(isRightHinge ? leafX + leafW * 0.76 : leafX + leafW * 0.44) - 3}
              y2={leafY + leafH * 0.18}
              stroke="#FFFFFF"
              strokeOpacity="0.7"
              strokeWidth="2"
            />
            <line
              x1={(isRightHinge ? leafX + leafW * 0.56 : leafX + leafW * 0.24) + 3}
              y1={leafY + leafH * 0.66}
              x2={(isRightHinge ? leafX + leafW * 0.76 : leafX + leafW * 0.44) - 3}
              y2={leafY + leafH * 0.6}
              stroke="#FFFFFF"
              strokeOpacity="0.55"
              strokeWidth="1.6"
            />
          </g>
        )}

        {svgStyle === "panel_arch" && (
          <g fill="none" stroke={grainHex} strokeWidth="1.8" strokeOpacity="0.75">
            <path
              d={`M ${leafX + 14} ${leafY + leafH * 0.46} L ${leafX + 14} ${leafY + leafH * 0.18} Q ${leafX + leafW / 2} ${leafY + leafH * 0.08} ${leafX + leafW - 14} ${leafY + leafH * 0.18} L ${leafX + leafW - 14} ${leafY + leafH * 0.46} Z`}
            />
            <rect
              x={leafX + 14}
              y={leafY + leafH * 0.54}
              width={leafW - 28}
              height={leafH * 0.34}
              rx="2"
            />
          </g>
        )}

        {/* Stainless Hinges (4 pcs) */}
        {hingeYs.map((hy, idx) => (
          <rect
            key={`h-${idx}`}
            x={isRightHinge ? hingeEdgeX - 2.5 : hingeEdgeX - 1.5}
            y={hy - 4.5}
            width="4"
            height="9"
            rx="1"
            fill="#94A3B8"
            stroke="#334155"
            strokeWidth="0.7"
          />
        ))}

        {/* Lock & Lever Handle */}
        <g>
          {lock?.iconStyle === "heavy_magnetic" ? (
            <>
              <rect
                x={handleX - 3.5}
                y={handleY - 14}
                width="7"
                height="28"
                rx="2"
                fill="#1E293B"
                stroke="#94A3B8"
                strokeWidth="0.8"
              />
              <rect
                x={isRightHinge ? handleX - 1 : handleX - 12}
                y={handleY - 2.5}
                width="13"
                height="4.2"
                rx="2"
                fill="#CBD5E1"
                stroke="#1E293B"
                strokeWidth="0.8"
              />
            </>
          ) : lock?.iconStyle === "privacy" ? (
            <>
              <circle cx={handleX} cy={handleY} r="4.5" fill="#CBD5E1" stroke="#334155" strokeWidth="0.9" />
              <circle cx={handleX} cy={handleY + 11} r="3.4" fill="#94A3B8" stroke="#334155" strokeWidth="0.8" />
              <line
                x1={handleX - 2}
                y1={handleY + 11}
                x2={handleX + 2}
                y2={handleY + 11}
                stroke="#1E293B"
                strokeWidth="1.2"
              />
              <rect
                x={isRightHinge ? handleX : handleX - 11}
                y={handleY - 2}
                width="11"
                height="3.5"
                rx="1.5"
                fill="#E2E8F0"
                stroke="#334155"
                strokeWidth="0.8"
              />
            </>
          ) : (
            <>
              <circle cx={handleX} cy={handleY} r="4.2" fill="#CBD5E1" stroke="#334155" strokeWidth="0.9" />
              <circle cx={handleX} cy={handleY + 11} r="3" fill="#CBD5E1" stroke="#334155" strokeWidth="0.7" />
              <rect
                x={isRightHinge ? handleX : handleX - 11}
                y={handleY - 1.8}
                width="11"
                height="3.5"
                rx="1.5"
                fill="#E2E8F0"
                stroke="#334155"
                strokeWidth="0.8"
              />
            </>
          )}
        </g>

        {/* Swing Direction Technical Triangle Dashed Overlay */}
        <path
          d={`M ${hingeEdgeX} ${leafY} L ${isRightHinge ? leafX : leafX + leafW} ${leafY + leafH * 0.5} L ${hingeEdgeX} ${leafY + leafH}`}
          fill="none"
          stroke={isPull ? "#0E6B4E" : "#B87A3D"}
          strokeWidth="1.1"
          strokeDasharray="4 3"
          strokeOpacity="0.65"
        />

        {/* Engineering Dimension Lines (Width & Height) */}
        {!compact && (
          <g>
            {/* Top Width Dimension */}
            <line x1={openX} y1={openY - archPx - 20} x2={openX + openW} y2={openY - archPx - 20} stroke={dimLine} strokeWidth="1" />
            <line x1={openX} y1={openY - archPx - 25} x2={openX} y2={openY - archPx - 14} stroke={dimLine} strokeWidth="1" />
            <line x1={openX + openW} y1={openY - archPx - 25} x2={openX + openW} y2={openY - archPx - 14} stroke={dimLine} strokeWidth="1" />
            <rect
              x={centerX - 38}
              y={openY - archPx - 31}
              width="76"
              height="18"
              rx="6"
              fill={darkMode ? "#26211D" : "#FFFFFF"}
              stroke={bgStroke}
            />
            <text
              x={centerX}
              y={openY - archPx - 18.5}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              fill={dimText}
            >
              {safeW} mm
            </text>

            {/* Side Height Dimension */}
            <line
              x1={openX + openW + archPx + 22}
              y1={openY}
              x2={openX + openW + archPx + 22}
              y2={floorY}
              stroke={dimLine}
              strokeWidth="1"
            />
            <line
              x1={openX + openW + archPx + 17}
              y1={openY}
              x2={openX + openW + archPx + 27}
              y2={openY}
              stroke={dimLine}
              strokeWidth="1"
            />
            <line
              x1={openX + openW + archPx + 17}
              y1={floorY}
              x2={openX + openW + archPx + 27}
              y2={floorY}
              stroke={dimLine}
              strokeWidth="1"
            />
            <rect
              x={openX + openW + archPx + 8}
              y={openY + openH / 2 - 10}
              width="58"
              height="18"
              rx="6"
              fill={darkMode ? "#26211D" : "#FFFFFF"}
              stroke={bgStroke}
            />
            <text
              x={openX + openW + archPx + 37}
              y={openY + openH / 2 + 2.5}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              fill={dimText}
            >
              {safeH} mm
            </text>

            {/* Bottom Technical Summary Strip */}
            <rect
              x={22}
              y={374}
              width="276"
              height="28"
              rx="8"
              fill={darkMode ? "#241F1B" : "#FFFFFF"}
              stroke={bgStroke}
            />
            <text
              x={160}
              y={392}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              fill={dimText}
            >
              {model?.code ?? "FLAT"} · {safeW}x{safeH} · W:{safeWall}mm ·{" "}
              {isRightHinge ? "R" : "L"}-{isPull ? "PULL" : "PUSH"}
            </text>
          </g>
        )}
      </svg>

      {/* Blocking Error Overlay Badge */}
      {hasBlockingError && (
        <div className="absolute inset-x-3 top-3 rounded-xl border border-rose-400 bg-rose-600/95 px-3 py-2 text-xs font-bold text-white shadow-md">
          {blockingLabelAr ?? "يوجد مانع فني في هذا التكوين"}
        </div>
      )}

      {!compact && (
        <div
          className={`border-t px-3 py-1.5 text-center text-[11px] ${
            darkMode
              ? "border-[#3A332C] bg-[#161311] text-[#A89C8E]"
              : "border-[#E7DFD3] bg-[#FBF9F5] text-[#6B6157]"
          }`}
        >
          معاينة هندسية توضيحية للتكوين — وليست مخطط CAD معتمداً للتصنيع
        </div>
      )}
    </div>
  );
}

/**
 * Technical schematic SVG for Locks & Frames/Architraves cards (zero external images).
 */
export function FrameTrimSchematicSvg({
  itemKind,
  isWide,
}: {
  itemKind: "FRAME" | "ARCHITRAVE";
  isWide?: boolean;
}) {
  if (itemKind === "FRAME") {
    return (
      <svg viewBox="0 0 120 72" className="h-14 w-24 shrink-0" aria-hidden="true">
        <rect x="6" y="10" width="108" height="52" rx="6" fill="#F6F2EA" stroke="#DCD1C2" />
        <rect x="20" y="24" width={isWide ? 80 : 54} height="24" rx="2" fill="#D5C8B8" stroke="#8F7A65" strokeWidth="1.2" />
        <path
          d={
            isWide
              ? "M16 18 H104 V54 H96 V26 H24 V54 H16 Z"
              : "M28 18 H92 V54 H84 V26 H36 V54 H28 Z"
          }
          fill="#B87A3D"
          fillOpacity="0.85"
          stroke="#7A4C1E"
          strokeWidth="1"
        />
        <circle cx={isWide ? 24 : 36} cy="36" r="2.5" fill="#171412" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 72" className="h-14 w-24 shrink-0" aria-hidden="true">
      <rect x="6" y="10" width="108" height="52" rx="6" fill="#F6F2EA" stroke="#DCD1C2" />
      <rect x="24" y="18" width="12" height="36" rx="2" fill="#0E6B4E" fillOpacity="0.8" />
      <rect x="84" y="18" width="12" height="36" rx="2" fill="#0E6B4E" fillOpacity="0.8" />
      <rect x="24" y="18" width="72" height="10" rx="2" fill="#0E6B4E" />
      <rect x="38" y="30" width="44" height="24" rx="1" fill="#E6DDD1" stroke="#B4A491" />
    </svg>
  );
}
