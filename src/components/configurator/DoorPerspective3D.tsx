"use client";

import React, { useRef, useState } from "react";
import {
  Camera,
  DoorClosed,
  DoorOpen,
  Eye,
  RotateCcw,
  RotateCw,
  Sparkles,
} from "lucide-react";
import {
  CPQ_COLORS,
  CPQ_MODELS,
  getEffectiveLeafType,
} from "@/domain/cpq/config";
import type {
  CanvasHighlightPart,
  DoorConfiguration,
  GeometryDerived,
} from "@/domain/cpq/types";

interface DoorPerspective3DProps {
  config: DoorConfiguration;
  geometry: GeometryDerived;
  isDarkCad: boolean;
  highlightedPart: CanvasHighlightPart;
  hasFinishError: boolean;
}

type CameraPreset = "hero" | "hinge_detail" | "isometric" | "front";

export function DoorPerspective3D({
  config,
  geometry,
  isDarkCad,
  highlightedPart,
  hasFinishError,
}: DoorPerspective3DProps) {
  const isDouble = getEffectiveLeafType(config) === "double";

  const [rotY, setRotY] = useState(-24);
  const [rotX, setRotX] = useState(8);
  // Primary leaf opening angle (used for single leaf OR active leaf of double door)
  const [primaryOpenDeg, setPrimaryOpenDeg] = useState(28);
  // Secondary leaf opening angle (used independently in Double Leaf mode!)
  const [secondaryOpenDeg, setSecondaryOpenDeg] = useState(28);
  const [isDragging, setIsDragging] = useState(false);
  const [showFloorArc, setShowFloorArc] = useState(true);
  const [activePreset, setActivePreset] = useState<CameraPreset>("hero");

  const dragRef = useRef<{
    x: number;
    y: number;
    startRotY: number;
    startRotX: number;
    moved: boolean;
  } | null>(null);

  const colorDef = CPQ_COLORS[config.color];
  const modelDef = CPQ_MODELS[config.model];

  const isRightHinge = config.hingeSide === "right";
  const isPull = config.swingDirection === "pull";
  const hasFrame = config.frameOption === "with_frame";
  const hasArchExterior = hasFrame && config.architraveOption !== "none";
  const hasArchInterior = hasFrame && config.architraveOption === "both_sides";
  const hingesPerLeaf =
    config.openingHeightMm > 2300 || config.lockType === "special_heavy" ? 5 : 4;

  // True proportional 3D scene dimensions (gracefully scales wide double openings 1200–1800mm!)
  const maxOpeningVisualW = isDouble ? 248 : 178;
  const scaleFactor = Math.min(
    274 / geometry.visualHeightMm,
    maxOpeningVisualW / geometry.visualWidthMm
  );
  const openW = Math.round(geometry.visualWidthMm * scaleFactor);
  const openH = Math.round(geometry.visualHeightMm * scaleFactor);
  const wallDepth = Math.round(Math.max(26, Math.min(74, geometry.visualWallMm * 0.27)));
  const leafDepth = 12; // 45mm scaled volumetric slab thickness
  const jambThick = hasFrame ? 10 : 0;
  const archW = hasArchExterior ? 13 : 0;

  const totalInnerW = Math.max(52, openW - jambThick * 2);
  const meetingGapPx = isDouble ? 2 : 0;
  const singleLeafW = isDouble
    ? Math.max(36, Math.floor((totalInnerW - meetingGapPx) / 2))
    : totalInnerW;
  const leafH = Math.max(120, openH - jambThick - 2);
  const wallSideW = isDouble ? 40 : 54;
  const wallTopH = 36;
  const wallTotalW = openW + wallSideW * 2;
  const wallTotalH = openH + wallTopH;
  const floorW = wallTotalW + 170;
  const floorH = Math.max(230, Math.round(singleLeafW * (isDouble ? 2.6 : 2.15)));

  // For Double Leaf: `hingeSide` marks the primary active leaf (right or left); the other leaf is secondary.
  const rightLeafOpenDeg = isDouble
    ? isRightHinge
      ? primaryOpenDeg
      : secondaryOpenDeg
    : primaryOpenDeg;
  const leftLeafOpenDeg = isDouble
    ? isRightHinge
      ? secondaryOpenDeg
      : primaryOpenDeg
    : primaryOpenDeg;

  const anyOpen = isDouble
    ? primaryOpenDeg > 6 || secondaryOpenDeg > 6
    : primaryOpenDeg > 6;

  // Dynamic specular lighting response
  const lightShiftPct = Math.max(10, Math.min(90, 48 + (rotY + primaryOpenDeg * 0.4) * 0.65));

  // Accurate CSS 3D rotation helper (right-handed X-right, Y-down, Z-out):
  // - Right-hinged leaf: PULL (+Z) => +deg; PUSH (-Z) => -deg
  // - Left-hinged leaf:  PULL (+Z) => -deg; PUSH (-Z) => +deg
  const getSignedSwingDeg = (side: "right" | "left", deg: number) =>
    (side === "right" ? 1 : -1) * (isPull ? 1 : -1) * deg;

  // On floor plane rotated by rotateX(+90deg): +Y maps to +Z (PULL outward), -Y maps to -Z (PUSH inward)
  const getFloorShadowDeg = (side: "right" | "left", deg: number) =>
    (side === "right" ? -1 : 1) * (isPull ? 1 : -1) * deg;

  const woodSurfaceBg = `
    linear-gradient(${115 + rotY * 0.35}deg,
      rgba(255,255,255,0.22) 0%,
      rgba(255,255,255,0.03) ${lightShiftPct}%,
      rgba(0,0,0,0.22) 100%),
    repeating-linear-gradient(90deg,
      ${colorDef.baseHex} 0px,
      ${colorDef.baseHex} 7px,
      ${colorDef.grainHex} 8.5px,
      ${colorDef.baseHex} 11px,
      ${colorDef.highlightHex} 12px,
      ${colorDef.baseHex} 16px)
  `;

  const woodEdgeBg = `linear-gradient(180deg, ${colorDef.highlightHex} 0%, ${colorDef.grainHex} 50%, ${colorDef.frameHex} 100%)`;

  const wallFrontBg = isDarkCad
    ? "linear-gradient(180deg, #2B2621 0%, #1F1B18 100%)"
    : "linear-gradient(180deg, #F3EEE6 0%, #E7DFD3 75%, #DDD3C4 100%)";
  const wallSideBg = isDarkCad ? "#1A1714" : "#D4C9B8";

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      startRotY: rotY,
      startRotX: rotX,
      moved: false,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    setRotY(Math.max(-68, Math.min(68, dragRef.current.startRotY + dx * 0.45)));
    setRotX(Math.max(-16, Math.min(34, dragRef.current.startRotX - dy * 0.28)));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  function toggleMainOpenClose() {
    if (isDouble) {
      if (anyOpen) {
        setPrimaryOpenDeg(0);
        setSecondaryOpenDeg(0);
      } else {
        setPrimaryOpenDeg(68);
        setSecondaryOpenDeg(68);
      }
    } else {
      setPrimaryOpenDeg((prev) => (prev > 12 ? 0 : 68));
    }
  }

  function openPrimaryOnly() {
    setPrimaryOpenDeg(72);
    setSecondaryOpenDeg(0);
  }

  function applyCameraPreset(preset: CameraPreset) {
    setActivePreset(preset);
    if (preset === "hero") {
      setRotY(isRightHinge ? -24 : 24);
      setRotX(8);
    } else if (preset === "hinge_detail") {
      setRotY(isRightHinge ? -48 : 48);
      setRotX(10);
      if (primaryOpenDeg < 35) {
        setPrimaryOpenDeg(58);
        if (isDouble) setSecondaryOpenDeg(40);
      }
    } else if (preset === "isometric") {
      setRotY(isRightHinge ? -30 : 30);
      setRotX(25);
    } else {
      setRotY(0);
      setRotX(3);
    }
  }

  const isHighlighted = (part: CanvasHighlightPart) => highlightedPart === part;
  const leafMountZ = isPull ? wallDepth / 2 - leafDepth / 2 - 2 : 0;

  /** Reusable 6-face volumetric 3D leaf renderer (for Single OR either side of Double Leaf!) */
  const renderVolumetricLeaf = ({
    side,
    isPrimary,
    leftPosPx,
    openDeg,
    onToggleSelf,
  }: {
    side: "right" | "left";
    isPrimary: boolean;
    leftPosPx: number;
    openDeg: number;
    onToggleSelf: () => void;
  }) => {
    const swingDeg = getSignedSwingDeg(side, openDeg);
    const isRightLeaf = side === "right";
    const leafOpen = openDeg > 6;

    return (
      <div
        key={`leaf-${side}`}
        role="button"
        tabIndex={0}
        data-testid={isPrimary ? "leaf-3d-primary" : "leaf-3d-secondary"}
        aria-label={
          isDouble
            ? `${isPrimary ? "الضلفة الرئيسية" : "الضلفة الثانوية"} — ${leafOpen ? "إغلاق" : "فتح"}`
            : leafOpen
              ? "إغلاق الباب ثلاثي الأبعاد"
              : "فتح الباب ثلاثي الأبعاد"
        }
        onClick={(e) => {
          e.stopPropagation();
          if (!dragRef.current?.moved) onToggleSelf();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggleSelf();
          }
        }}
        style={{
          position: "absolute",
          left: `${leftPosPx}px`,
          top: `${wallTopH + jambThick}px`,
          width: `${singleLeafW}px`,
          height: `${leafH}px`,
          transformStyle: "preserve-3d",
          transformOrigin: isRightLeaf
            ? `100% 50% ${isPull ? leafDepth / 2 : -leafDepth / 2}px`
            : `0% 50% ${isPull ? leafDepth / 2 : -leafDepth / 2}px`,
          transform: `translateZ(${leafMountZ}px) rotateY(${swingDeg}deg)`,
          transition: "transform 0.72s cubic-bezier(0.22, 1, 0.36, 1)",
          cursor: "pointer",
        }}
      >
        {/* FRONT EXTERIOR FACE (+leafDepth/2) */}
        <div
          className="absolute inset-0 overflow-hidden rounded-[2px]"
          style={{
            background: woodSurfaceBg,
            transform: `translateZ(${leafDepth / 2}px)`,
            border: hasFinishError
              ? "2px solid #DC2626"
              : isHighlighted("leaf")
                ? "2px solid #10B981"
                : "1px solid rgba(20,16,12,0.35)",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.18)",
          }}
        >
          {/* Model: LINE-H Recessed 3D Grooves */}
          {config.model === "LINE-H" && (
            <div className="flex h-full flex-col justify-evenly px-1.5 py-5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-[3px] w-full rounded-full"
                  style={{
                    backgroundColor: colorDef.grainHex,
                    boxShadow: `0 1px 0 ${colorDef.highlightHex}`,
                    opacity: 0.72,
                  }}
                />
              ))}
            </div>
          )}

          {/* Model: GLASS-S Semi-Translucent Frosted Glass Window */}
          {config.model === "GLASS-S" && (
            <div
              className="absolute inset-y-[11%] inset-x-[25%] rounded-[3px] p-[3px]"
              style={{
                backgroundColor: colorDef.grainHex,
                boxShadow: hasFinishError
                  ? "0 0 0 2px #DC2626"
                  : isHighlighted("glass")
                    ? "0 0 0 2px #10B981"
                    : "inset 0 2px 5px rgba(0,0,0,0.35)",
              }}
            >
              <div
                className="relative h-full w-full overflow-hidden rounded-[2px]"
                style={{
                  background:
                    "linear-gradient(135deg, rgba(242,249,253,0.92) 0%, rgba(208,227,238,0.82) 50%, rgba(186,212,226,0.9) 100%)",
                  boxShadow: "inset 0 0 12px rgba(255,255,255,0.65)",
                }}
              >
                <div className="absolute -top-6 -left-6 h-24 w-40 -rotate-25 bg-white/45 blur-[2px]" />
                <div className="absolute top-20 -left-4 h-14 w-36 -rotate-25 bg-white/25 blur-[2px]" />
              </div>
            </div>
          )}

          {/* Center Meeting T-Astragal Lip on Primary Double Leaf */}
          {isDouble && isPrimary && (
            <div
              className={`absolute inset-y-0 w-[4px] ${isRightLeaf ? "left-0" : "right-0"}`}
              style={{
                backgroundColor: colorDef.frameHex,
                boxShadow: "0 0 3px rgba(0,0,0,0.35)",
              }}
            />
          )}

          {/* Hinges Edge Plates on Outer Jamb Side */}
          {Array.from({ length: hingesPerLeaf }).map((_, idx) => {
            const topPct = 9 + (idx * 82) / Math.max(1, hingesPerLeaf - 1);
            return (
              <div
                key={idx}
                className={`absolute h-4 w-[5px] rounded-xs ${
                  isRightLeaf ? "right-0" : "left-0"
                }`}
                style={{
                  top: `${topPct}%`,
                  background: isHighlighted("hinges")
                    ? "#10B981"
                    : "linear-gradient(90deg, #94A3B8, #E2E8F0, #64748B)",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.35)",
                }}
              />
            );
          })}
        </div>

        {/* 3D PROTRUDING EXTERIOR LEVER HANDLE (Primary gets full lever; Secondary gets subtle matching dummy pull) */}
        <div
          className="pointer-events-none absolute"
          style={{
            top: "50%",
            left: isRightLeaf ? "10px" : `${singleLeafW - 18}px`,
            width: "8px",
            height: isPrimary && config.lockType === "special_heavy" ? "38px" : "24px",
            transformStyle: "preserve-3d",
            transform: `translateY(-50%) translateZ(${leafDepth / 2 + 2}px)`,
          }}
        >
          <div
            className="h-full w-full rounded-[3px]"
            style={{
              background: isHighlighted("lock")
                ? "#10B981"
                : colorDef.isLightSurface
                  ? "linear-gradient(180deg, #3F3F46, #18181B)"
                  : "linear-gradient(180deg, #F3D18E, #B88136)",
              boxShadow: "1px 3px 5px rgba(0,0,0,0.35)",
            }}
          />
          <div
            className="absolute top-[7px] left-[2px] h-[5px] w-[10px] origin-left rounded-full"
            style={{
              background: colorDef.isLightSurface ? "#27272A" : "#C99645",
              transform: "rotateY(-90deg)",
            }}
          />
          <div
            className="absolute top-[6px] h-[5.5px] rounded-full"
            style={{
              width: isPrimary ? "22px" : "15px",
              left: isRightLeaf ? "2px" : isPrimary ? "-16px" : "-9px",
              background: isHighlighted("lock")
                ? "#10B981"
                : colorDef.isLightSurface
                  ? "linear-gradient(180deg, #52525B, #18181B)"
                  : "linear-gradient(180deg, #F9DFA7, #B88136)",
              transform: "translateZ(8px)",
              boxShadow: "0 4px 6px rgba(0,0,0,0.32)",
            }}
          />
        </div>

        {/* BACK INTERIOR FACE (-leafDepth/2) */}
        <div
          className="absolute inset-0 overflow-hidden rounded-[2px]"
          style={{
            background: woodSurfaceBg,
            transform: `translateZ(${-leafDepth / 2}px) rotateY(180deg)`,
            border: "1px solid rgba(20,16,12,0.35)",
          }}
        >
          {config.model === "LINE-H" && (
            <div className="flex h-full flex-col justify-evenly px-1.5 py-5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-[3px] w-full rounded-full"
                  style={{ backgroundColor: colorDef.grainHex, opacity: 0.7 }}
                />
              ))}
            </div>
          )}
          {config.model === "GLASS-S" && (
            <div
              className="absolute inset-y-[11%] inset-x-[25%] rounded-[3px] border-2"
              style={{
                borderColor: colorDef.grainHex,
                background:
                  "linear-gradient(135deg, rgba(242,249,253,0.9) 0%, rgba(196,218,230,0.86) 100%)",
              }}
            />
          )}
          <div
            className="absolute top-1/2 h-2 w-5 -translate-y-1/2 rounded-full shadow-md"
            style={{
              left: isRightLeaf ? `${singleLeafW - 28}px` : "10px",
              backgroundColor: colorDef.isLightSurface ? "#27272A" : "#E5C07B",
            }}
          />
        </div>

        {/* LEFT SOLID 45mm EDGE */}
        <div
          className="absolute top-0 left-0 h-full origin-left"
          style={{
            width: `${leafDepth}px`,
            background: woodEdgeBg,
            transform: `translateZ(${-leafDepth / 2}px) rotateY(-90deg)`,
          }}
        >
          {isRightLeaf && (
            <div
              className="absolute top-1/2 left-1/2 h-11 w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-xs"
              style={{
                background: "linear-gradient(180deg, #E2E8F0, #94A3B8, #CBD5E1)",
                border: "1px solid #475569",
              }}
            >
              <div className="mx-auto mt-2.5 h-2.5 w-1 rounded-xs bg-slate-700" />
            </div>
          )}
          {/* Concealed Flush Bolts on Secondary Leaf Top & Bottom Edge */}
          {isDouble && !isPrimary && isRightLeaf && (
            <>
              <div className="absolute top-2 left-1/2 h-5 w-[5px] -translate-x-1/2 rounded-xs bg-slate-300 border border-slate-600" />
              <div className="absolute bottom-2 left-1/2 h-5 w-[5px] -translate-x-1/2 rounded-xs bg-slate-300 border border-slate-600" />
            </>
          )}
        </div>

        {/* RIGHT SOLID 45mm EDGE */}
        <div
          className="absolute top-0 right-0 h-full origin-right"
          style={{
            width: `${leafDepth}px`,
            background: woodEdgeBg,
            transform: `translateZ(${-leafDepth / 2}px) rotateY(90deg)`,
          }}
        >
          {!isRightLeaf && (
            <div
              className="absolute top-1/2 left-1/2 h-11 w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-xs"
              style={{
                background: "linear-gradient(180deg, #E2E8F0, #94A3B8, #CBD5E1)",
                border: "1px solid #475569",
              }}
            >
              <div className="mx-auto mt-2.5 h-2.5 w-1 rounded-xs bg-slate-700" />
            </div>
          )}
          {isDouble && !isPrimary && !isRightLeaf && (
            <>
              <div className="absolute top-2 left-1/2 h-5 w-[5px] -translate-x-1/2 rounded-xs bg-slate-300 border border-slate-600" />
              <div className="absolute bottom-2 left-1/2 h-5 w-[5px] -translate-x-1/2 rounded-xs bg-slate-300 border border-slate-600" />
            </>
          )}
        </div>

        {/* TOP SOLID 45mm EDGE */}
        <div
          className="absolute top-0 left-0 w-full origin-top"
          style={{
            height: `${leafDepth}px`,
            background: colorDef.frameHex,
            transform: `translateZ(${-leafDepth / 2}px) rotateX(90deg)`,
          }}
        />
      </div>
    );
  };

  return (
    <div
      data-testid="door-3d-stage"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="relative flex h-full w-full select-none flex-col items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing"
      style={{
        perspective: "1180px",
        background: isDarkCad
          ? "radial-gradient(ellipse at 50% 25%, #27221D 0%, #161311 60%, #0E0C0A 100%)"
          : "radial-gradient(ellipse at 50% 18%, #FFFFFF 0%, #F4EFE6 52%, #E5DCCD 100%)",
      }}
    >
      {/* Top Unified Non-Overlapping Studio HUD */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute inset-x-2.5 top-2.5 z-20 flex flex-wrap items-center justify-between gap-1.5"
      >
        <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-white/92 px-2.5 py-1 text-[10.5px] font-bold text-[#3B332C] shadow-xs backdrop-blur-xs">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#B87A3D]" />
          <span>
            <strong className={anyOpen ? "text-[#0E6B4E]" : "text-[#161311]"}>
              {isDouble
                ? anyOpen
                  ? `ضلفتان (${primaryOpenDeg}° / ${secondaryOpenDeg}°)`
                  : "الضلفتان مغلقتان"
                : anyOpen
                  ? `مفتوح (${primaryOpenDeg}°)`
                  : "مغلق"}
            </strong>
          </span>
          <span className="text-[#C7B9A7]">•</span>
          <span className="hidden sm:inline">
            {isDouble
              ? `${isPull ? "سحب للخارج" : "دفع للداخل"}`
              : `${isRightHinge ? "مفصلات يمين" : "مفصلات يسار"} / ${isPull ? "سحب للخارج" : "دفع للداخل"}`}
          </span>
        </div>

        <div className="hidden items-center gap-0.5 rounded-xl border border-[#E2D9CC] bg-white/92 p-0.5 shadow-xs backdrop-blur-xs sm:inline-flex">
          <Camera className="mx-1 h-3.5 w-3.5 text-[#B87A3D]" />
          {(
            [
              { id: "hero", label: "3/4" },
              { id: "hinge_detail", label: "الحلق" },
              { id: "isometric", label: "علوي مائل" },
              { id: "front", label: "أمامي" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyCameraPreset(p.id)}
              className={`rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                activePreset === p.id
                  ? "bg-[#161311] text-white"
                  : "text-[#574D43] hover:bg-[#F2EDE5]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* =====================================================================
          TRUE VOLUMETRIC 3D ARCHITECTURAL SCENE (Single & Double Leaf)
         ===================================================================== */}
      <div
        className="relative flex items-center justify-center"
        style={{
          width: `${wallTotalW}px`,
          height: `${wallTotalH}px`,
          marginBottom: isDouble ? "48px" : "28px",
          transformStyle: "preserve-3d",
          transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)`,
          transition: isDragging ? "none" : "transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* 1. ARCHITECTURAL 3D FLOOR PLANE LOCKED EXACTLY AT BOTTOM THRESHOLD (y = wallTotalH) */}
        <div
          className="pointer-events-none absolute left-1/2"
          style={{
            width: `${floorW}px`,
            height: `${floorH}px`,
            top: `${wallTotalH - floorH / 2}px`,
            transformOrigin: "50% 50%",
            transform: "translateX(-50%) rotateX(90deg)",
            background: isDarkCad
              ? "radial-gradient(ellipse at 50% 50%, #2C2621 0%, #191613 62%, transparent 85%)"
              : "radial-gradient(ellipse at 50% 50%, #E7DED0 0%, #DFD4C3 56%, rgba(229,220,205,0) 85%)",
            backgroundSize: "100% 100%",
          }}
        >
          {/* Architectural Floor Tile Grid */}
          <div
            className="h-full w-full opacity-35"
            style={{
              backgroundImage: isDarkCad
                ? "linear-gradient(to right, rgba(209,154,94,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(209,154,94,0.18) 1px, transparent 1px)"
                : "linear-gradient(to right, rgba(130,112,92,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(130,112,92,0.22) 1px, transparent 1px)",
              backgroundSize: "34px 34px",
            }}
          />

          {/* Base Wall Floor Contact Shadow */}
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-md"
            style={{
              width: `${wallTotalW + 16}px`,
              height: `${wallDepth + 14}px`,
              backgroundColor: "rgba(20, 16, 12, 0.34)",
            }}
          />

          {/* Dynamic Cast Shadow(s) of Swinging Door Leaf(s) on Floor */}
          {(isDouble || isRightHinge) && (
            <div
              className="absolute rounded-full blur-md transition-all duration-700"
              style={{
                left: `calc(50% + ${openW / 2 - jambThick}px)`,
                top: "50%",
                width: `${singleLeafW}px`,
                height: `${Math.max(14, 18 + (rightLeafOpenDeg / 90) * 22)}px`,
                transformOrigin: "100% 50%",
                transform: `translate(-100%, -50%) rotate(${getFloorShadowDeg("right", rightLeafOpenDeg)}deg)`,
                backgroundColor: `rgba(18, 14, 10, ${0.14 + (rightLeafOpenDeg / 90) * 0.22})`,
              }}
            />
          )}
          {(isDouble || !isRightHinge) && (
            <div
              className="absolute rounded-full blur-md transition-all duration-700"
              style={{
                left: `calc(50% - ${openW / 2 - jambThick}px)`,
                top: "50%",
                width: `${singleLeafW}px`,
                height: `${Math.max(14, 18 + (leftLeafOpenDeg / 90) * 22)}px`,
                transformOrigin: "0% 50%",
                transform: `translate(0%, -50%) rotate(${getFloorShadowDeg("left", leftLeafOpenDeg)}deg)`,
                backgroundColor: `rgba(18, 14, 10, ${0.14 + (leftLeafOpenDeg / 90) * 0.22})`,
              }}
            />
          )}

          {/* Architectural Floor Swing Arc Guide(s) SVG */}
          {showFloorArc && (
            <svg
              viewBox={`0 0 ${floorW} ${floorH}`}
              direction="ltr"
              className="absolute inset-0 h-full w-full"
            >
              {(() => {
                const cx = floorW / 2;
                const cy = floorH / 2;
                const renderArc = (side: "right" | "left") => {
                  const isR = side === "right";
                  const hingeX = isR ? cx + totalInnerW / 2 : cx - totalInnerW / 2;
                  const closedX = isR ? hingeX - singleLeafW : hingeX + singleLeafW;
                  const openY = isPull ? cy + singleLeafW : cy - singleLeafW;
                  const sweep =
                    isR && !isPull
                      ? 1
                      : isR && isPull
                        ? 0
                        : !isR && !isPull
                          ? 0
                          : 1;
                  return (
                    <g key={side}>
                      <path
                        d={`M ${closedX} ${cy} A ${singleLeafW} ${singleLeafW} 0 0 ${sweep} ${hingeX} ${openY}`}
                        fill="none"
                        stroke="#B87A3D"
                        strokeOpacity="0.72"
                        strokeWidth="2"
                        strokeDasharray="6 5"
                      />
                      <circle cx={hingeX} cy={cy} r="4" fill="#0E6B4E" />
                    </g>
                  );
                };

                return isDouble ? (
                  <>
                    {renderArc("right")}
                    {renderArc("left")}
                  </>
                ) : (
                  renderArc(isRightHinge ? "right" : "left")
                );
              })()}
            </svg>
          )}
        </div>

        {/* 2. INTERIOR HALLWAY DEPTH BACKDROP */}
        <div
          className="pointer-events-none absolute overflow-hidden"
          style={{
            left: `${wallSideW}px`,
            top: `${wallTopH}px`,
            width: `${openW}px`,
            height: `${openH}px`,
            transform: `translateZ(${-wallDepth / 2 - 2}px)`,
            background: isDarkCad
              ? "linear-gradient(180deg, #1E1915 0%, #2C251F 55%, #161310 100%)"
              : "linear-gradient(180deg, #EDE4D7 0%, #DFD3C2 55%, #C6B7A2 100%)",
            boxShadow: "inset 0 18px 34px rgba(18,14,10,0.28)",
          }}
        >
          <div
            className="absolute inset-x-0 bottom-0 h-[28%]"
            style={{
              background: isDarkCad
                ? "linear-gradient(180deg, #25201B 0%, #15120F 100%)"
                : "linear-gradient(180deg, #D8CBB8 0%, #C2B29C 100%)",
              borderTop: isDarkCad
                ? "1px solid rgba(209,154,94,0.2)"
                : "1px solid rgba(90,75,60,0.2)",
            }}
          />
          <div
            className="absolute inset-x-0 bottom-[28%] h-[10px]"
            style={{ backgroundColor: isDarkCad ? "#332C26" : "#CFC2AF" }}
          />
        </div>

        {/* 3. RECESSED ARCHITECTURAL WALL SURROUND */}
        {/* Left Wall Pillar */}
        <div
          className="pointer-events-none absolute"
          style={{
            left: "0px",
            top: "0px",
            width: `${wallSideW}px`,
            height: `${wallTotalH}px`,
            transformStyle: "preserve-3d",
          }}
        >
          <div
            className="absolute inset-0 border-l border-black/10"
            style={{ background: wallFrontBg, transform: `translateZ(${wallDepth / 2}px)` }}
          >
            <div
              className="absolute inset-x-0 bottom-0 h-[16px] border-t"
              style={{
                backgroundColor: isDarkCad ? "#362F28" : "#DFD5C7",
                borderColor: isDarkCad ? "#4C4238" : "#C9BCAA",
              }}
            />
          </div>
          <div
            className="absolute inset-0"
            style={{
              background: wallSideBg,
              transform: `translateZ(${-wallDepth / 2}px) rotateY(180deg)`,
            }}
          />
          <div
            className="absolute top-0 left-0 h-full origin-left"
            style={{
              width: `${wallDepth}px`,
              background: wallSideBg,
              transform: `translateZ(${-wallDepth / 2}px) rotateY(-90deg)`,
            }}
          />
          <div
            className="absolute top-0 right-0 h-full origin-right"
            style={{
              width: `${wallDepth}px`,
              background: isDarkCad ? "#231E1A" : "#CBC0AE",
              transform: `translateZ(${-wallDepth / 2}px) rotateY(90deg)`,
            }}
          />
        </div>

        {/* Right Wall Pillar */}
        <div
          className="pointer-events-none absolute"
          style={{
            right: "0px",
            top: "0px",
            width: `${wallSideW}px`,
            height: `${wallTotalH}px`,
            transformStyle: "preserve-3d",
          }}
        >
          <div
            className="absolute inset-0 border-r border-black/10"
            style={{ background: wallFrontBg, transform: `translateZ(${wallDepth / 2}px)` }}
          >
            <div
              className="absolute inset-x-0 bottom-0 h-[16px] border-t"
              style={{
                backgroundColor: isDarkCad ? "#362F28" : "#DFD5C7",
                borderColor: isDarkCad ? "#4C4238" : "#C9BCAA",
              }}
            />
          </div>
          <div
            className="absolute inset-0"
            style={{
              background: wallSideBg,
              transform: `translateZ(${-wallDepth / 2}px) rotateY(180deg)`,
            }}
          />
          <div
            className="absolute top-0 right-0 h-full origin-right"
            style={{
              width: `${wallDepth}px`,
              background: wallSideBg,
              transform: `translateZ(${-wallDepth / 2}px) rotateY(90deg)`,
            }}
          />
          <div
            className="absolute top-0 left-0 h-full origin-left"
            style={{
              width: `${wallDepth}px`,
              background: isDarkCad ? "#231E1A" : "#CBC0AE",
              transform: `translateZ(${-wallDepth / 2}px) rotateY(-90deg)`,
            }}
          />
        </div>

        {/* Top Lintel Header */}
        <div
          className="pointer-events-none absolute"
          style={{
            left: `${wallSideW}px`,
            top: "0px",
            width: `${openW}px`,
            height: `${wallTopH}px`,
            transformStyle: "preserve-3d",
          }}
        >
          <div
            className="absolute inset-0"
            style={{ background: wallFrontBg, transform: `translateZ(${wallDepth / 2}px)` }}
          />
          <div
            className="absolute inset-0"
            style={{
              background: wallSideBg,
              transform: `translateZ(${-wallDepth / 2}px) rotateY(180deg)`,
            }}
          />
          <div
            className="absolute top-0 left-1/2 origin-top"
            style={{
              width: `${wallTotalW}px`,
              height: `${wallDepth}px`,
              background: isDarkCad ? "#2A241F" : "#DCD2C3",
              transform: `translateX(-50%) translateZ(${-wallDepth / 2}px) rotateX(90deg)`,
            }}
          />
          <div
            className="absolute bottom-0 left-0 w-full origin-bottom"
            style={{
              height: `${wallDepth}px`,
              background: isDarkCad ? "#1E1A17" : "#C5B9A7",
              transform: `translateZ(${-wallDepth / 2}px) rotateX(-90deg)`,
            }}
          />
        </div>

        {/* 4. VOLUMETRIC WPC FRAME JAMB & ARCHITRAVES */}
        {hasFrame && (
          <div
            className="pointer-events-none absolute"
            style={{
              left: `${wallSideW}px`,
              top: `${wallTopH}px`,
              width: `${openW}px`,
              height: `${openH}px`,
              transformStyle: "preserve-3d",
            }}
          >
            <div
              className="absolute top-0 left-0 h-full origin-left"
              style={{
                width: `${wallDepth + 4}px`,
                background: colorDef.frameHex,
                borderRight: isHighlighted("rubber")
                  ? "3px solid #10B981"
                  : "2px solid rgba(22,19,17,0.55)",
                boxShadow: isHighlighted("frame")
                  ? "inset 0 0 0 2px #10B981"
                  : "inset 0 0 12px rgba(0,0,0,0.22)",
                transform: `translateX(${jambThick}px) translateZ(${-wallDepth / 2 - 2}px) rotateY(-90deg)`,
              }}
            />
            <div
              className="absolute top-0 right-0 h-full origin-right"
              style={{
                width: `${wallDepth + 4}px`,
                background: colorDef.frameHex,
                borderLeft: isHighlighted("rubber")
                  ? "3px solid #10B981"
                  : "2px solid rgba(22,19,17,0.55)",
                boxShadow: isHighlighted("frame")
                  ? "inset 0 0 0 2px #10B981"
                  : "inset 0 0 12px rgba(0,0,0,0.22)",
                transform: `translateX(${-jambThick}px) translateZ(${-wallDepth / 2 - 2}px) rotateY(90deg)`,
              }}
            />
            <div
              className="absolute top-0 left-0 w-full origin-top"
              style={{
                height: `${wallDepth + 4}px`,
                background: colorDef.frameHex,
                boxShadow: "inset 0 0 10px rgba(0,0,0,0.25)",
                transform: `translateY(${jambThick}px) translateZ(${-wallDepth / 2 - 2}px) rotateX(90deg)`,
              }}
            />
            <div
              className="absolute top-0 left-0 h-full"
              style={{
                width: `${jambThick}px`,
                background: colorDef.frameHex,
                transform: `translateZ(${wallDepth / 2 + 1}px)`,
              }}
            />
            <div
              className="absolute top-0 right-0 h-full"
              style={{
                width: `${jambThick}px`,
                background: colorDef.frameHex,
                transform: `translateZ(${wallDepth / 2 + 1}px)`,
              }}
            />
            <div
              className="absolute top-0 left-0 w-full"
              style={{
                height: `${jambThick}px`,
                background: colorDef.frameHex,
                transform: `translateZ(${wallDepth / 2 + 1}px)`,
              }}
            />

            {hasArchExterior && (
              <div
                style={{
                  position: "absolute",
                  inset: `${-archW}px ${-archW}px 0 ${-archW}px`,
                  transform: `translateZ(${wallDepth / 2 + 4}px)`,
                  pointerEvents: "none",
                }}
              >
                <div
                  className="absolute top-0 left-0 h-full"
                  style={{
                    width: `${archW}px`,
                    background: `linear-gradient(90deg, ${colorDef.grainHex} 0%, ${colorDef.baseHex} 45%, ${colorDef.frameHex} 100%)`,
                    boxShadow: isHighlighted("architraves")
                      ? "0 0 0 2px #10B981"
                      : "-2px 0 6px rgba(0,0,0,0.16)",
                  }}
                />
                <div
                  className="absolute top-0 right-0 h-full"
                  style={{
                    width: `${archW}px`,
                    background: `linear-gradient(270deg, ${colorDef.grainHex} 0%, ${colorDef.baseHex} 45%, ${colorDef.frameHex} 100%)`,
                    boxShadow: isHighlighted("architraves")
                      ? "0 0 0 2px #10B981"
                      : "2px 0 6px rgba(0,0,0,0.16)",
                  }}
                />
                <div
                  className="absolute top-0 left-0 w-full"
                  style={{
                    height: `${archW}px`,
                    background: `linear-gradient(180deg, ${colorDef.highlightHex} 0%, ${colorDef.baseHex} 60%, ${colorDef.grainHex} 100%)`,
                    boxShadow: isHighlighted("architraves")
                      ? "0 0 0 2px #10B981"
                      : "0 -2px 6px rgba(0,0,0,0.14)",
                  }}
                />
              </div>
            )}

            {hasArchInterior && (
              <div
                style={{
                  position: "absolute",
                  inset: `${-archW}px ${-archW}px 0 ${-archW}px`,
                  transform: `translateZ(${-wallDepth / 2 - 4}px)`,
                  pointerEvents: "none",
                }}
              >
                <div
                  className="absolute top-0 left-0 h-full"
                  style={{ width: `${archW}px`, background: colorDef.frameHex }}
                />
                <div
                  className="absolute top-0 right-0 h-full"
                  style={{ width: `${archW}px`, background: colorDef.frameHex }}
                />
                <div
                  className="absolute top-0 left-0 w-full"
                  style={{ height: `${archW}px`, background: colorDef.frameHex }}
                />
              </div>
            )}
          </div>
        )}

        {/* 5. VOLUMETRIC SWINGING LEAF(S) — Single OR Independent Twin Double Leaves! */}
        {isDouble ? (
          <>
            {/* Left Leaf */}
            {renderVolumetricLeaf({
              side: "left",
              isPrimary: !isRightHinge,
              leftPosPx: wallSideW + jambThick,
              openDeg: leftLeafOpenDeg,
              onToggleSelf: () => {
                if (!isRightHinge) {
                  setPrimaryOpenDeg((p) => (p > 12 ? 0 : 68));
                } else {
                  setSecondaryOpenDeg((s) => (s > 12 ? 0 : 68));
                }
              },
            })}
            {/* Right Leaf */}
            {renderVolumetricLeaf({
              side: "right",
              isPrimary: isRightHinge,
              leftPosPx: wallSideW + jambThick + singleLeafW + meetingGapPx,
              openDeg: rightLeafOpenDeg,
              onToggleSelf: () => {
                if (isRightHinge) {
                  setPrimaryOpenDeg((p) => (p > 12 ? 0 : 68));
                } else {
                  setSecondaryOpenDeg((s) => (s > 12 ? 0 : 68));
                }
              },
            })}
          </>
        ) : (
          renderVolumetricLeaf({
            side: isRightHinge ? "right" : "left",
            isPrimary: true,
            leftPosPx: wallSideW + jambThick,
            openDeg: primaryOpenDeg,
            onToggleSelf: toggleMainOpenClose,
          })
        )}
      </div>

      {/* =====================================================================
          BOTTOM INTERACTIVE 3D STUDIO CONTROLS BAR (Single & Independent Double!)
         ===================================================================== */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-2.5 bottom-2.5 left-2.5 z-20 mx-auto flex max-w-xl flex-col gap-1.5 rounded-2xl border border-[#DFD5C6] bg-white/95 px-3 py-2 shadow-lg backdrop-blur-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="toggle-3d-door-open"
              onClick={toggleMainOpenClose}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-xs ${
                anyOpen
                  ? "bg-[#161311] text-white hover:bg-[#2C2621]"
                  : "bg-[#0E6B4E] text-white hover:bg-[#0A553E]"
              }`}
            >
              {anyOpen ? (
                <>
                  <DoorClosed className="h-3.5 w-3.5 text-[#D19A5E]" />
                  <span>{isDouble ? "إغلاق الضلفتين" : "إغلاق الباب"}</span>
                </>
              ) : (
                <>
                  <DoorOpen className="h-3.5 w-3.5" />
                  <span>{isDouble ? "فتح الضلفتين" : "فتح الباب"}</span>
                </>
              )}
            </button>

            {isDouble && (
              <button
                type="button"
                data-testid="open-primary-leaf-only"
                onClick={openPrimaryOnly}
                className="rounded-xl border border-[#D4B38A] bg-[#FBF5EC] px-2.5 py-1.5 text-[11px] font-extrabold text-[#8F5924] transition hover:bg-[#F4E6D1]"
              >
                الرئيسية فقط
              </button>
            )}
          </div>

          {/* Primary Angle Slider (when single) OR Quick Orbit Controls */}
          {!isDouble && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-[#574D43]">الزاوية:</span>
              <input
                type="range"
                aria-label="زاوية فتح الباب في المنظور ثلاثي الأبعاد"
                min={0}
                max={92}
                value={primaryOpenDeg}
                onChange={(e) => setPrimaryOpenDeg(Number(e.target.value))}
                className="sindean-slider w-24 cursor-pointer"
              />
              <span dir="ltr" className="w-8 text-center font-mono text-[11px] font-extrabold text-[#161311]">
                {primaryOpenDeg}°
              </span>
            </div>
          )}

          {/* Camera Orbit & Floor Arc Controls */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowFloorArc((v) => !v)}
              title={showFloorArc ? "إخفاء قوس الحركة الأرضي" : "إظهار قوس الحركة الأرضي"}
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-bold transition ${
                showFloorArc
                  ? "border-[#B87A3D]/50 bg-[#FBF5EC] text-[#8F5924]"
                  : "border-[#E2D9CC] bg-white text-[#6E6256]"
              }`}
            >
              <Eye className="h-3 w-3" />
              <span className="hidden sm:inline">قوس الفتح</span>
            </button>

            <button
              type="button"
              onClick={() => setRotY((r) => Math.max(-68, r - 16))}
              aria-label="تدوير لليسار"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2D9CC] bg-white text-[#161311] hover:bg-[#F3EFE8]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setRotY(-24);
                setRotX(8);
                setPrimaryOpenDeg(28);
                setSecondaryOpenDeg(28);
                setActivePreset("hero");
              }}
              className="h-7 rounded-lg bg-[#F3EFE8] px-2 text-[10.5px] font-extrabold text-[#161311] hover:bg-[#E7DFD3]"
            >
              إعادة ضبط الزاوية
            </button>

            <button
              type="button"
              onClick={() => setRotY((r) => Math.min(68, r + 16))}
              aria-label="تدوير لليمين"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2D9CC] bg-white text-[#161311] hover:bg-[#F3EFE8]"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Independent Dual-Leaf Angle Sliders when Double Leaf is active! */}
        {isDouble && (
          <div
            data-testid="double-leaf-3d-sliders"
            className="grid grid-cols-2 gap-3 border-t border-[#EFE9DF] pt-1.5"
          >
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[10.5px] font-extrabold text-[#0E6B4E]">
                الرئيسية:
              </span>
              <input
                type="range"
                aria-label="زاوية فتح الضلفة الرئيسية"
                min={0}
                max={92}
                value={primaryOpenDeg}
                onChange={(e) => setPrimaryOpenDeg(Number(e.target.value))}
                className="sindean-slider w-full cursor-pointer"
              />
              <span dir="ltr" className="w-7 text-center font-mono text-[10.5px] font-bold">
                {primaryOpenDeg}°
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-[10.5px] font-extrabold text-[#8F5924]">
                الثانوية:
              </span>
              <input
                type="range"
                aria-label="زاوية فتح الضلفة الثانوية"
                min={0}
                max={92}
                value={secondaryOpenDeg}
                onChange={(e) => setSecondaryOpenDeg(Number(e.target.value))}
                className="sindean-slider w-full cursor-pointer"
              />
              <span dir="ltr" className="w-7 text-center font-mono text-[10.5px] font-bold">
                {secondaryOpenDeg}°
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Interaction Hint */}
      <div className="pointer-events-none absolute right-3 bottom-[84px] hidden rounded-md bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-xs md:block">
        {isDouble
          ? `انقر على أي ضلفة لفتحها مستقلة • اسحب للتدوير (${modelDef.code})`
          : `اسحب للتدوير • انقر على الباب للفتح أو الإغلاق (${modelDef.code})`}
      </div>
    </div>
  );
}
