"use client";

import React, { useId, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Compass,
  Eye,
  EyeOff,
  Grid2x2,
  Maximize2,
  Minimize2,
  Moon,
  RotateCcw,
  Ruler,
  Sun,
  UserRound,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  CPQ_COLORS,
  CPQ_MODELS,
  getEffectiveLeafType,
  VIEWING_REFERENCE_CONVENTION,
} from "@/domain/cpq/config";
import type {
  CanvasHighlightPart,
  CanvasViewMode,
  DoorConfiguration,
  LineEvaluation,
} from "@/domain/cpq/types";
import { DoorPerspective3D } from "./DoorPerspective3D";

interface LiveDoorCanvasProps {
  config: DoorConfiguration;
  evaluation: LineEvaluation;
  viewMode: CanvasViewMode;
  onViewModeChange: (mode: CanvasViewMode) => void;
  highlightedPart: CanvasHighlightPart;
  onUpdateDimension: (
    field: "openingWidthMm" | "openingHeightMm" | "wallThicknessMm",
    value: number
  ) => void;
  onOpenPhotoModal: () => void;
  photoCount: number;
  compactMobile?: boolean;
  onToggleCompactMobile?: () => void;
}

type EditingDim = "openingWidthMm" | "openingHeightMm" | "wallThicknessMm" | null;
type StudioBackdrop = "blueprint" | "architectural" | "dark_cad";

const PART_CALLOUT_LABELS: Record<CanvasHighlightPart, string | null> = {
  none: null,
  width: "عرض فتحة الجدار",
  height: "ارتفاع فتحة الجدار",
  wall: "سماكة الجدار",
  finish: "تشطيب سطح WPC",
  leaf: "درفة الباب الصافية (45 مم)",
  frame: "حلق WPC مقاوم للرطوبة",
  architraves: "براويز التغطية الجانبية والعلوية",
  hinges: "مفصلات ستانلس ستيل موزعة هندسياً",
  lock: "طقم القفل والمقبض",
  rubber: "ربر EPDM مانع للاهتزاز وعازل للصوت",
  glass: "شريحة زجاج الأمان المصنفر (6 مم)",
};

export function LiveDoorCanvas({
  config,
  evaluation,
  viewMode,
  onViewModeChange,
  highlightedPart,
  onUpdateDimension,
  onOpenPhotoModal,
  photoCount,
  compactMobile = false,
  onToggleCompactMobile,
}: LiveDoorCanvasProps) {
  const uid = useId().replace(/:/g, "");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [showDimensions, setShowDimensions] = useState(true);
  const [dimensionMode, setDimensionMode] = useState<"opening" | "leaf">("opening");
  const [backdrop, setBackdrop] = useState<StudioBackdrop>("architectural");
  const [showHumanScale, setShowHumanScale] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Inline dimension editing state
  const [editingDim, setEditingDim] = useState<EditingDim>(null);
  const [inlineValue, setInlineValue] = useState("");

  const colorDef = CPQ_COLORS[config.color];
  const modelDef = CPQ_MODELS[config.model];
  const { geometry, messages } = evaluation;

  const isDarkCad = backdrop === "dark_cad";
  const isArchitectural = backdrop === "architectural";

  // Targeted visual error signals from unified validation engine
  const widthError = messages.find(
    (m) => m.severity === "blocking" && m.canvasZone === "width"
  );
  const heightError = messages.find(
    (m) => m.severity === "blocking" && m.canvasZone === "height"
  );
  const wallError = messages.find(
    (m) => m.severity === "blocking" && m.canvasZone === "wall"
  );
  const finishError = messages.find(
    (m) => m.severity === "blocking" && m.canvasZone === "finish"
  );
  const frameError = messages.find(
    (m) => m.severity === "blocking" && m.canvasZone === "frame"
  );

  const hingeCount =
    config.openingHeightMm > 2300 || config.lockType === "special_heavy" ? 5 : 4;

  function startInlineEdit(field: NonNullable<EditingDim>, currentVal: number) {
    setEditingDim(field);
    setInlineValue(String(currentVal));
  }

  function commitInlineEdit() {
    if (!editingDim) return;
    const parsed = Number(inlineValue.trim());
    if (Number.isFinite(parsed)) {
      onUpdateDimension(editingDim, parsed);
    }
    setEditingDim(null);
  }

  async function toggleFullscreen() {
    if (!containerRef.current || typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fail gracefully when browser restricts fullscreen
    }
  }

  // --- FRONT VIEW TRUE PROPORTIONAL COORDINATE MODEL ---
  const scaleFront = Math.min(290 / geometry.visualWidthMm, 378 / geometry.visualHeightMm);
  const openingWpx = geometry.visualWidthMm * scaleFront;
  const openingHpx = geometry.visualHeightMm * scaleFront;
  const centerX = showHumanScale ? 230 : 252;
  const floorY = 472;
  const openingX = centerX - openingWpx / 2;
  const openingY = floorY - openingHpx;

  const hasFrame = config.frameOption === "with_frame";
  const hasArch = config.architraveOption !== "none" && hasFrame;
  const jambPx = hasFrame ? Math.max(8, 35 * scaleFront) : 0;
  const archPx = hasArch ? Math.max(10, 62 * scaleFront) : 0;

  const leafX = openingX + jambPx;
  const leafY = openingY + jambPx;
  const leafW = Math.max(24, openingWpx - jambPx * 2);
  const leafH = Math.max(40, openingHpx - jambPx - 3);

  const isDouble = getEffectiveLeafType(config) === "double";
  const isRightHinge = config.hingeSide === "right";
  const isPull = config.swingDirection === "pull";
  const hingeEdgeX = isRightHinge ? leafX + leafW : leafX;
  const handleEdgeX = isRightHinge ? leafX + 18 : leafX + leafW - 18;
  const handleY = leafY + leafH * 0.51;
  const midLeafX = leafX + leafW / 2;
  const halfLeafW = leafW / 2;

  // Human reference height (1750mm) scaled proportionally to the exact door scale!
  const humanHpx = 1750 * scaleFront;
  const humanX = Math.max(38, openingX - archPx - 48);

  const widthLabelValue =
    dimensionMode === "opening" ? config.openingWidthMm : geometry.netLeafWidthMm;
  const heightLabelValue =
    dimensionMode === "opening" ? config.openingHeightMm : geometry.netLeafHeightMm;

  // --- TOP VIEW COORDINATE MODEL ---
  const topScale = Math.min(260 / geometry.visualWidthMm, 0.24);
  const topOpenW = Math.max(115, Math.min(255, geometry.visualWidthMm * topScale));
  const topWallT = Math.max(24, Math.min(82, geometry.visualWallMm * 0.28));
  const topWallY = 235 - topWallT / 2;
  const topOpenX1 = 260 - topOpenW / 2;
  const topOpenX2 = 260 + topOpenW / 2;
  const topLeafLen = topOpenW - (hasFrame ? 18 : 4);
  const topHingeX = isRightHinge ? topOpenX2 - (hasFrame ? 9 : 2) : topOpenX1 + (hasFrame ? 9 : 2);
  const topHingeY = isPull ? topWallY + topWallT - 4 : topWallY + 4;
  const topOpenTipY = isPull ? topHingeY + topLeafLen : topHingeY - topLeafLen;
  const topClosedTipX = isRightHinge ? topHingeX - topLeafLen : topHingeX + topLeafLen;
  const topArcSweep =
    isRightHinge && !isPull
      ? 1
      : isRightHinge && isPull
        ? 0
        : !isRightHinge && !isPull
          ? 0
          : 1;

  // --- WALL SECTION COORDINATE MODEL ---
  const secWallW = Math.max(58, Math.min(185, geometry.visualWallMm * 0.72));
  const secCenterX = 260;
  const secWallX = secCenterX - secWallW / 2;

  const viewTabs: Array<{ id: CanvasViewMode; labelAr: string }> = [
    { id: "front", labelAr: "أمامي" },
    { id: "top", labelAr: "علوي" },
    { id: "section", labelAr: "مقطع الجدار" },
    { id: "perspective3d", labelAr: "منظور 3D مبسط" },
  ];

  const isPartHighlighted = (part: CanvasHighlightPart) => highlightedPart === part;
  const activePartLabel = PART_CALLOUT_LABELS[highlightedPart];

  // Viewport surface styles per studio backdrop
  const viewportStyle: React.CSSProperties =
    backdrop === "dark_cad"
      ? {
          backgroundColor: "#141210",
          backgroundImage:
            "linear-gradient(to right, rgba(209, 154, 94, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(209, 154, 94, 0.08) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }
      : backdrop === "architectural"
        ? {
            background:
              "radial-gradient(ellipse at 50% 18%, #FFFFFF 0%, #F6F1E9 55%, #ECE4D7 100%)",
          }
        : {
            backgroundColor: "#FAF8F4",
            backgroundImage:
              "linear-gradient(to right, rgba(140, 122, 102, 0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(140, 122, 102, 0.09) 1px, transparent 1px)",
            backgroundSize: "20px 20px",
          };

  const dimStrokeColor = isDarkCad ? "#E5D8C5" : "#161311";
  const dimHelperColor = isDarkCad ? "#8C7F70" : "#64748B";
  const dimPillFill = isDarkCad ? "#1F1B18" : "#FFFFFF";
  const dimTextColor = isDarkCad ? "#F6EFE5" : "#161311";

  return (
    <div
      ref={containerRef}
      className="flex flex-col overflow-hidden rounded-2xl border border-[#DFD5C6] bg-white shadow-[0_10px_32px_rgba(22,19,17,0.06)]"
    >
      {/* Top Studio Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBE3D6] bg-[#FCFBF8] px-3 py-2">
        {/* 4 Engineering View Tabs */}
        <div
          role="tablist"
          aria-label="مناظر الرسم الهندسي للباب"
          className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F2EDE5] p-1"
        >
          {viewTabs.map((tab) => {
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onViewModeChange(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all ${
                  active
                    ? "bg-[#161311] text-white shadow-xs"
                    : "text-[#574D43] hover:bg-white/75 hover:text-[#161311]"
                }`}
              >
                {tab.labelAr}
              </button>
            );
          })}
        </div>

        {/* Studio Environment & CAD Toolbar */}
        <div className="flex flex-wrap items-center gap-1">
          {/* Backdrop Mode Toggle */}
          <div
            role="group"
            aria-label="نمط خلفية الاستوديو"
            className="hidden items-center rounded-lg border border-[#E2D9CC] bg-white p-0.5 sm:inline-flex"
          >
            <button
              type="button"
              onClick={() => setBackdrop("architectural")}
              title="بيئة معمارية واقعية"
              className={`rounded-md p-1.5 transition ${
                backdrop === "architectural"
                  ? "bg-[#B87A3D]/15 text-[#8F5924]"
                  : "text-[#7A6E62] hover:text-[#161311]"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBackdrop("blueprint")}
              title="مخطط هندسي فاتح"
              className={`rounded-md p-1.5 transition ${
                backdrop === "blueprint"
                  ? "bg-[#B87A3D]/15 text-[#8F5924]"
                  : "text-[#7A6E62] hover:text-[#161311]"
              }`}
            >
              <Grid2x2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBackdrop("dark_cad")}
              title="مخطط هندسي ليلي (CAD)"
              className={`rounded-md p-1.5 transition ${
                backdrop === "dark_cad"
                  ? "bg-[#161311] text-[#D19A5E]"
                  : "text-[#7A6E62] hover:text-[#161311]"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
            </button>
          </div>

          {viewMode === "front" && (
            <button
              type="button"
              onClick={() => setShowHumanScale((s) => !s)}
              title="إظهار/إخفاء مقياس بشري مرجعي (175 سم)"
              className={`hidden h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition md:inline-flex ${
                showHumanScale
                  ? "border-[#0E6B4E] bg-[#0E6B4E]/10 text-[#0E6B4E]"
                  : "border-[#E2D9CC] bg-white text-[#4A4138] hover:bg-[#F7F3EC]"
              }`}
            >
              <UserRound className="h-3.5 w-3.5" />
              <span>مقياس</span>
            </button>
          )}

          {viewMode !== "perspective3d" && (
            <>
              <button
                type="button"
                onClick={() =>
                  setDimensionMode((m) => (m === "opening" ? "leaf" : "opening"))
                }
                title="التبديل بين مقاس الفتحة ومقاس الدرفة الصافي"
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
                  dimensionMode === "leaf"
                    ? "border-[#B87A3D] bg-[#B87A3D]/10 text-[#8F5924]"
                    : "border-[#E2D9CC] bg-white text-[#4A4138] hover:bg-[#F7F3EC]"
                }`}
              >
                <Ruler className="h-3.5 w-3.5" />
                <span>{dimensionMode === "opening" ? "مقاس الفتحة" : "صافي الدرفة"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDimensions((s) => !s)}
                title={showDimensions ? "إخفاء خطوط القياس" : "إظهار خطوط القياس"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D9CC] bg-white text-[#4A4138] hover:bg-[#F7F3EC]"
              >
                {showDimensions ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>

              <div className="hidden items-center rounded-lg border border-[#E2D9CC] bg-white sm:inline-flex">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.12).toFixed(2))))}
                  title="تصغير"
                  aria-label="تصغير الرسم"
                  className="inline-flex h-8 w-7 items-center justify-center text-[#4A4138] hover:bg-[#F7F3EC]"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[38px] text-center font-mono text-[11px] font-bold text-[#161311]">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.12).toFixed(2))))}
                  title="تكبير"
                  aria-label="تكبير الرسم"
                  className="inline-flex h-8 w-7 items-center justify-center text-[#4A4138] hover:bg-[#F7F3EC]"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setZoom(1)}
                title="ملاءمة وإعادة ضبط العرض"
                aria-label="ملاءمة الرسم"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2D9CC] bg-white text-[#4A4138] hover:bg-[#F7F3EC]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenPhotoModal}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2D9CC] bg-white px-2 text-[11px] font-bold text-[#161311] hover:border-[#B87A3D] hover:bg-[#FBF7F1]"
          >
            <Camera className="h-3.5 w-3.5 text-[#B87A3D]" />
            <span className="hidden sm:inline">صورة الفتحة</span>
            {photoCount > 0 && (
              <span className="rounded-full bg-[#0E6B4E] px-1.5 text-[10px] font-bold text-white">
                {photoCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="ملء الشاشة"
            aria-label="ملء الشاشة"
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[#E2D9CC] bg-white text-[#4A4138] hover:bg-[#F7F3EC] sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          {onToggleCompactMobile && (
            <button
              type="button"
              onClick={onToggleCompactMobile}
              className="inline-flex h-8 items-center rounded-lg border border-[#E2D9CC] bg-white px-2 text-[11px] font-bold text-[#574D43] lg:hidden"
            >
              {compactMobile ? "توسيع المعاينة" : "تقليص"}
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Non-Overlapping Engineering Telemetry & Conflict Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE9DF] bg-white px-3.5 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 text-[#4A4138]">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#161311] px-2.5 py-0.5 text-[11px] font-bold text-white">
            <span
              className="h-2.5 w-2.5 rounded-full border border-white/40"
              style={{ backgroundColor: colorDef.baseHex }}
            />
            <span>{modelDef.nameAr}</span>
            <span dir="ltr" className="font-mono text-[10px] text-[#D19A5E]">
              {modelDef.code}
            </span>
            {isDouble && (
              <span className="rounded bg-[#0E6B4E] px-1.5 py-0.2 text-[9.5px] font-extrabold text-white">
                ضلفتان
              </span>
            )}
          </span>

          <span className="font-semibold text-[#574D43]">{colorDef.nameAr}</span>

          <span className="hidden items-center gap-1.5 rounded-lg bg-[#FAF8F4] px-2.5 py-0.5 sm:inline-flex">
            <span className="text-[#7A6E62]">الفتحة:</span>
            <strong dir="ltr" className="font-mono text-[#161311]">
              {config.openingWidthMm}×{config.openingHeightMm} mm
            </strong>
            <span className="text-[#D4C7B5]">•</span>
            <span className="text-[#7A6E62]">
              {isDouble ? "صافي كل ضلفة:" : "صافي الدرفة:"}
            </span>
            <strong dir="ltr" className="font-mono text-[#0E6B4E]">
              {isDouble ? geometry.singleLeafWidthMm : geometry.netLeafWidthMm}×
              {geometry.netLeafHeightMm} mm
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activePartLabel && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
              <span>مكون مُبرز: {activePartLabel}</span>
            </span>
          )}

          {finishError && (
            <div
              data-testid="canvas-finish-conflict-badge"
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-800"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
              <span>
                تعارض تشطيب: {colorDef.nameAr} غير متوافق مع {modelDef.code}
              </span>
            </div>
          )}

          {frameError && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
              <span>البراويز تتطلب وجود حلق</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Drafting & Architectural Studio Viewport */}
      <div
        className={`relative flex min-h-0 shrink-0 items-center justify-center overflow-hidden transition-all duration-200 ${
          compactMobile
            ? "h-[124px] max-h-[124px] lg:h-[520px] lg:max-h-none"
            : "h-[31vh] min-h-[210px] max-h-[275px] lg:h-[520px] lg:max-h-none"
        }`}
        style={viewportStyle}
      >
        {/* Subtle Architectural CAD Title Block Stamp (Desktop top-left open margin — zero overlap) */}
        {!compactMobile && viewMode !== "perspective3d" && (
          <div
            className={`pointer-events-none absolute top-2.5 left-2.5 z-10 hidden rounded-lg border px-2.5 py-1 font-mono text-[9.5px] leading-tight sm:block ${
              isDarkCad
                ? "border-[#D19A5E]/30 bg-[#1B1714]/90 text-[#D9CBB8]"
                : "border-[#DFD5C6] bg-white/90 text-[#6E6256] backdrop-blur-xs"
            }`}
          >
            <div className="font-bold tracking-wider text-[#B87A3D]">SINDEAN WPC STUDIO</div>
            <div dir="ltr">
              MM • THK {geometry.leafThicknessMm} • WALL {config.wallThicknessMm}
            </div>
          </div>
        )}

        {/* Inline Dimension Editor Popover */}
        {editingDim && (
          <div
            data-testid="inline-dim-editor"
            className="absolute inset-x-0 bottom-3 z-30 mx-auto flex w-fit items-center gap-2 rounded-xl border border-[#B87A3D] bg-white px-3 py-2 shadow-xl"
          >
            <label htmlFor="canvas-inline-dim-input" className="text-xs font-bold text-[#161311]">
              {editingDim === "openingWidthMm"
                ? "عرض الفتحة (مم):"
                : editingDim === "openingHeightMm"
                  ? "ارتفاع الفتحة (مم):"
                  : "سماكة الجدار (مم):"}
            </label>
            <input
              id="canvas-inline-dim-input"
              type="number"
              inputMode="numeric"
              autoFocus
              dir="ltr"
              value={inlineValue}
              onChange={(e) => setInlineValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitInlineEdit();
                if (e.key === "Escape") setEditingDim(null);
              }}
              className="w-24 rounded-lg border border-[#D4C8B8] px-2 py-1 text-center font-mono text-sm font-bold text-[#161311] focus:border-[#B87A3D] focus:outline-none"
            />
            <button
              type="button"
              onClick={commitInlineEdit}
              className="rounded-lg bg-[#161311] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#2A2521]"
            >
              تطبيق
            </button>
            <button
              type="button"
              onClick={() => setEditingDim(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-[#6E6256] hover:bg-[#F3EFE8]"
            >
              إلغاء
            </button>
          </div>
        )}

        {/* VIEW 1: ARCHITECTURAL FRONT ELEVATION SVG */}
        {viewMode === "front" && (
          <div
            className="flex h-full w-full items-center justify-center p-2 transition-transform duration-200"
            style={{ transform: `scale(${zoom})` }}
          >
            <svg
              viewBox="0 0 520 550"
              direction="ltr"
              className="h-full max-h-full w-auto max-w-full select-none"
              role="img"
              aria-label={`رسم هندسي أمامي لباب ${modelDef.nameAr} بمقاس ${config.openingWidthMm} في ${config.openingHeightMm} ملم`}
            >
              <defs>
                {/* Realistic Directional Woodgrain Pattern */}
                <pattern
                  id={`grain-${uid}`}
                  width="32"
                  height="96"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="32" height="96" fill={colorDef.baseHex} />
                  <path
                    d="M4 0 C7 30, 2 62, 5 96 M14 0 C11 32, 17 60, 14 96 M24 0 C27 28, 21 66, 25 96"
                    stroke={colorDef.grainHex}
                    strokeWidth="1"
                    strokeOpacity="0.34"
                    fill="none"
                  />
                  <path
                    d="M9 0 C10 38, 8 68, 9 96 M20 0 C19 42, 22 72, 20 96"
                    stroke={colorDef.highlightHex}
                    strokeWidth="0.65"
                    strokeOpacity="0.22"
                    fill="none"
                  />
                </pattern>

                {/* Directional Studio Lighting Overlay across Leaf */}
                <linearGradient id={`studio-light-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
                  <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
                </linearGradient>

                {/* Metallic Hardware Sheen */}
                <linearGradient id={`metal-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop
                    offset="0%"
                    stopColor={colorDef.isLightSurface ? "#52525B" : "#F5D799"}
                  />
                  <stop
                    offset="55%"
                    stopColor={colorDef.isLightSurface ? "#18181B" : "#C99645"}
                  />
                  <stop
                    offset="100%"
                    stopColor={colorDef.isLightSurface ? "#3F3F46" : "#9E6D28"}
                  />
                </linearGradient>

                {/* Frosted Architectural Glass */}
                <linearGradient id={`glass-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#F5FAFC" stopOpacity="0.96" />
                  <stop offset="48%" stopColor="#D8E8F0" stopOpacity="0.90" />
                  <stop offset="100%" stopColor="#B8D1DF" stopOpacity="0.94" />
                </linearGradient>

                {/* Floor Shadow Gradient */}
                <linearGradient id={`floor-wash-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop
                    offset="0%"
                    stopColor={isDarkCad ? "#0B0908" : "#C8BCAA"}
                    stopOpacity="0.45"
                  />
                  <stop
                    offset="100%"
                    stopColor={isDarkCad ? "#141210" : "#F4EFE6"}
                    stopOpacity="0"
                  />
                </linearGradient>

                {/* Conflict Hatch Pattern */}
                <pattern
                  id={`conflict-${uid}`}
                  width="12"
                  height="12"
                  patternTransform="rotate(45)"
                  patternUnits="userSpaceOnUse"
                >
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="12"
                    stroke="#DC2626"
                    strokeWidth="2.4"
                    strokeOpacity="0.34"
                  />
                </pattern>

                <filter id={`shadow-${uid}`} x="-18%" y="-10%" width="136%" height="128%">
                  <feDropShadow
                    dx="0"
                    dy="10"
                    stdDeviation="10"
                    floodColor="#14110F"
                    floodOpacity={isDarkCad ? "0.48" : "0.18"}
                  />
                </filter>
              </defs>

              {/* Architectural Room Wall Skirting & Soft Floor Reflection (in Architectural mode) */}
              {isArchitectural && (
                <g pointerEvents="none">
                  {/* Subtle wall skirting baseboard */}
                  <rect x="28" y={floorY - 14} width="464" height="14" fill="#E6DDD0" />
                  <line x1="28" y1={floorY - 14} x2="492" y2={floorY - 14} stroke="#D5C8B7" strokeWidth="1" />
                  {/* Floor surface wash */}
                  <rect x="28" y={floorY} width="464" height="44" fill={`url(#floor-wash-${uid})`} />
                  {/* Contact shadow right under the door */}
                  <ellipse
                    cx={centerX}
                    cy={floorY + 3}
                    rx={openingWpx * 0.58 + archPx}
                    ry="5.5"
                    fill="#1C1917"
                    fillOpacity="0.18"
                  />
                </g>
              )}

              {/* Optional Human Reference Silhouette (175 cm) */}
              {showHumanScale && (
                <g opacity={isDarkCad ? "0.45" : "0.26"} pointerEvents="none">
                  <circle
                    cx={humanX}
                    cy={floorY - humanHpx + humanHpx * 0.08}
                    r={humanHpx * 0.068}
                    fill={isDarkCad ? "#D19A5E" : "#443B32"}
                  />
                  <path
                    d={`M ${humanX - humanHpx * 0.1} ${floorY - humanHpx * 0.8}
                        Q ${humanX} ${floorY - humanHpx * 0.85} ${humanX + humanHpx * 0.1} ${floorY - humanHpx * 0.8}
                        L ${humanX + humanHpx * 0.085} ${floorY - humanHpx * 0.42}
                        L ${humanX + humanHpx * 0.06} ${floorY}
                        L ${humanX + humanHpx * 0.01} ${floorY}
                        L ${humanX} ${floorY - humanHpx * 0.36}
                        L ${humanX - humanHpx * 0.01} ${floorY}
                        L ${humanX - humanHpx * 0.06} ${floorY}
                        L ${humanX - humanHpx * 0.085} ${floorY - humanHpx * 0.42} Z`}
                    fill={isDarkCad ? "#D19A5E" : "#443B32"}
                  />
                  <text
                    x={humanX}
                    y={floorY - humanHpx - 6}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontFamily="monospace"
                    fontWeight="700"
                    fill={isDarkCad ? "#D19A5E" : "#574D43"}
                  >
                    175cm
                  </text>
                </g>
              )}

              {/* Floor Architectural Baseline */}
              <line
                x1="28"
                y1={floorY}
                x2="492"
                y2={floorY}
                stroke={isDarkCad ? "#6B5E50" : "#9E9284"}
                strokeWidth="2"
              />

              {/* Wall Opening Structural Rough-In */}
              <rect
                x={openingX}
                y={openingY}
                width={openingWpx}
                height={openingHpx}
                fill={isDarkCad ? "#211D19" : "#EAE4DA"}
                stroke={isDarkCad ? "#594E43" : "#A89C8E"}
                strokeDasharray="4 3"
                strokeWidth="1"
              />

              {/* MAIN DOOR ASSEMBLY */}
              <g filter={`url(#shadow-${uid})`}>
                {/* Architraves (Casing) with 45° Mitred Architectural Bevels */}
                {hasArch && (
                  <g>
                    <path
                      d={`M ${openingX - archPx} ${floorY}
                          L ${openingX - archPx} ${openingY - archPx}
                          L ${openingX + openingWpx + archPx} ${openingY - archPx}
                          L ${openingX + openingWpx + archPx} ${floorY}
                          L ${openingX + openingWpx} ${floorY}
                          L ${openingX + openingWpx} ${openingY}
                          L ${openingX} ${openingY}
                          L ${openingX} ${floorY} Z`}
                      fill={colorDef.frameHex}
                      stroke={
                        isPartHighlighted("architraves")
                          ? "#10B981"
                          : frameError
                            ? "#DC2626"
                            : "#1C1917"
                      }
                      strokeOpacity={isPartHighlighted("architraves") || frameError ? 1 : 0.42}
                      strokeWidth={isPartHighlighted("architraves") || frameError ? 2.8 : 1.1}
                    />
                    {/* Inner moulding shadow groove */}
                    <path
                      d={`M ${openingX - archPx * 0.45} ${floorY}
                          L ${openingX - archPx * 0.45} ${openingY - archPx * 0.45}
                          L ${openingX + openingWpx + archPx * 0.45} ${openingY - archPx * 0.45}
                          L ${openingX + openingWpx + archPx * 0.45} ${floorY}`}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeOpacity="0.28"
                      strokeWidth="1"
                    />
                    {/* 45° Mitre Corner Joints */}
                    <line
                      x1={openingX - archPx}
                      y1={openingY - archPx}
                      x2={openingX}
                      y2={openingY}
                      stroke="#1C1917"
                      strokeOpacity="0.28"
                      strokeWidth="1"
                    />
                    <line
                      x1={openingX + openingWpx + archPx}
                      y1={openingY - archPx}
                      x2={openingX + openingWpx}
                      y2={openingY}
                      stroke="#1C1917"
                      strokeOpacity="0.28"
                      strokeWidth="1"
                    />
                  </g>
                )}

                {/* WPC Frame Jamb */}
                {hasFrame && (
                  <path
                    d={`M ${openingX} ${floorY}
                        L ${openingX} ${openingY}
                        L ${openingX + openingWpx} ${openingY}
                        L ${openingX + openingWpx} ${floorY}
                        L ${leafX + leafW} ${floorY}
                        L ${leafX + leafW} ${leafY}
                        L ${leafX} ${leafY}
                        L ${leafX} ${floorY} Z`}
                    fill={colorDef.frameHex}
                    stroke={isPartHighlighted("frame") ? "#10B981" : "#1C1917"}
                    strokeOpacity={isPartHighlighted("frame") ? 1 : 0.5}
                    strokeWidth={isPartHighlighted("frame") ? 2.8 : 1.1}
                  />
                )}

                {/* Acoustic EPDM Seal Reveal Line */}
                {hasFrame && (
                  <path
                    d={`M ${leafX - 1.5} ${floorY - 2} L ${leafX - 1.5} ${leafY - 1.5} L ${leafX + leafW + 1.5} ${leafY - 1.5} L ${leafX + leafW + 1.5} ${floorY - 2}`}
                    fill="none"
                    stroke={isPartHighlighted("rubber") ? "#10B981" : "#1C1917"}
                    strokeWidth={isPartHighlighted("rubber") ? 3.8 : 1.6}
                    strokeDasharray={isPartHighlighted("rubber") ? "6 3" : undefined}
                  />
                )}

                {/* Main WPC Door Leaf */}
                <rect
                  x={leafX}
                  y={leafY}
                  width={leafW}
                  height={leafH}
                  fill={`url(#grain-${uid})`}
                  stroke={
                    finishError
                      ? "#DC2626"
                      : isPartHighlighted("leaf")
                        ? "#10B981"
                        : "#1C1917"
                  }
                  strokeOpacity={finishError || isPartHighlighted("leaf") ? 1 : 0.6}
                  strokeWidth={finishError ? 2.5 : isPartHighlighted("leaf") ? 2.8 : 1.3}
                />

                {/* Soft Architectural Directional Light + Inner Chamfer */}
                <rect
                  x={leafX}
                  y={leafY}
                  width={leafW}
                  height={leafH}
                  fill={`url(#studio-light-${uid})`}
                  pointerEvents="none"
                />
                <rect
                  x={leafX + 2.5}
                  y={leafY + 2.5}
                  width={leafW - 5}
                  height={leafH - 5}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                  pointerEvents="none"
                />

                {/* Targeted Conflict Hatch when Finish Incompatible */}
                {finishError && (
                  <rect
                    x={leafX + 2}
                    y={leafY + 2}
                    width={leafW - 4}
                    height={leafH - 4}
                    fill={`url(#conflict-${uid})`}
                    pointerEvents="none"
                  />
                )}

                {/* Model: LINE-H Precision Horizontal CNC Grooves (Single or Twin Leaves) */}
                {config.model === "LINE-H" && (
                  <g>
                    {(isDouble
                      ? [
                          { x: leafX + 5, w: halfLeafW - 9 },
                          { x: midLeafX + 4, w: halfLeafW - 9 },
                        ]
                      : [{ x: leafX + 5, w: leafW - 10 }]
                    ).map((seg, sIdx) => (
                      <g key={sIdx}>
                        {[0.17, 0.3, 0.43, 0.56, 0.69, 0.82].map((pct) => (
                          <g key={pct}>
                            <line
                              x1={seg.x}
                              y1={leafY + leafH * pct}
                              x2={seg.x + seg.w}
                              y2={leafY + leafH * pct}
                              stroke={colorDef.grainHex}
                              strokeWidth="2.8"
                            />
                            <line
                              x1={seg.x}
                              y1={leafY + leafH * pct + 1.8}
                              x2={seg.x + seg.w}
                              y2={leafY + leafH * pct + 1.8}
                              stroke={colorDef.highlightHex}
                              strokeOpacity="0.55"
                              strokeWidth="1"
                            />
                          </g>
                        ))}
                      </g>
                    ))}
                  </g>
                )}

                {/* Model: GLASS-S Frosted Architectural Glass Strip(s) */}
                {config.model === "GLASS-S" && (
                  <g>
                    {(isDouble
                      ? [
                          { x: leafX, w: halfLeafW - 1.5 },
                          { x: midLeafX + 1.5, w: halfLeafW - 1.5 },
                        ]
                      : [{ x: leafX, w: leafW }]
                    ).map((seg, sIdx) => (
                      <g key={sIdx}>
                        <rect
                          x={seg.x + seg.w * 0.25}
                          y={leafY + leafH * 0.1}
                          width={seg.w * 0.5}
                          height={leafH * 0.8}
                          rx="4"
                          fill={colorDef.grainHex}
                          fillOpacity="0.45"
                        />
                        <rect
                          x={seg.x + seg.w * 0.275}
                          y={leafY + leafH * 0.115}
                          width={seg.w * 0.45}
                          height={leafH * 0.77}
                          rx="2.5"
                          fill={`url(#glass-${uid})`}
                          stroke={
                            finishError
                              ? "#DC2626"
                              : isPartHighlighted("glass")
                                ? "#10B981"
                                : "#475569"
                          }
                          strokeWidth={finishError || isPartHighlighted("glass") ? 2.8 : 1.5}
                        />
                        <line
                          x1={seg.x + seg.w * 0.33}
                          y1={leafY + leafH * 0.28}
                          x2={seg.x + seg.w * 0.64}
                          y2={leafY + leafH * 0.15}
                          stroke="#FFFFFF"
                          strokeOpacity="0.7"
                          strokeWidth="3"
                        />
                        <line
                          x1={seg.x + seg.w * 0.35}
                          y1={leafY + leafH * 0.6}
                          x2={seg.x + seg.w * 0.66}
                          y2={leafY + leafH * 0.45}
                          stroke="#FFFFFF"
                          strokeOpacity="0.48"
                          strokeWidth="2.2"
                        />
                      </g>
                    ))}
                  </g>
                )}

                {/* Center Astragal Meeting Stile Seam for Double Leaf */}
                {isDouble && (
                  <g>
                    <rect
                      x={midLeafX - 2.5}
                      y={leafY}
                      width="5"
                      height={leafH}
                      fill={colorDef.frameHex}
                      stroke="#1C1917"
                      strokeOpacity="0.5"
                      strokeWidth="0.8"
                    />
                    <line
                      x1={midLeafX}
                      y1={leafY}
                      x2={midLeafX}
                      y2={leafY + leafH}
                      stroke="#1C1917"
                      strokeOpacity="0.7"
                      strokeWidth="1.2"
                    />
                  </g>
                )}

                {/* Architectural Dashed Swing Direction Triangle(s) */}
                {isDouble ? (
                  <g
                    fill="none"
                    stroke={colorDef.isLightSurface ? "#64748B" : "#EFE2CE"}
                    strokeOpacity="0.42"
                    strokeWidth="1.2"
                    strokeDasharray={isPull ? "5 4" : "2 3"}
                  >
                    <path d={`M ${leafX} ${leafY + 4} L ${midLeafX - 10} ${handleY} L ${leafX} ${leafY + leafH - 4}`} />
                    <path d={`M ${leafX + leafW} ${leafY + 4} L ${midLeafX + 10} ${handleY} L ${leafX + leafW} ${leafY + leafH - 4}`} />
                  </g>
                ) : (
                  <path
                    d={`M ${hingeEdgeX} ${leafY + 4} L ${handleEdgeX} ${handleY} L ${hingeEdgeX} ${leafY + leafH - 4}`}
                    fill="none"
                    stroke={colorDef.isLightSurface ? "#64748B" : "#EFE2CE"}
                    strokeOpacity="0.42"
                    strokeWidth="1.2"
                    strokeDasharray={isPull ? "5 4" : "2 3"}
                  />
                )}

                {/* Hinges with Metallic Pin Detail (One outer edge for single; BOTH outer edges for double!) */}
                <g>
                  {(isDouble ? [leafX, leafX + leafW] : [hingeEdgeX]).map((edgeX, eIdx) =>
                    Array.from({ length: hingeCount }).map((_, idx) => {
                      const t = 0.09 + (idx * 0.82) / Math.max(1, hingeCount - 1);
                      const hy = leafY + leafH * t;
                      return (
                        <g key={`${eIdx}-${idx}`}>
                          <rect
                            x={edgeX - 3.5}
                            y={hy - 8}
                            width="7"
                            height="16"
                            rx="2"
                            fill={isPartHighlighted("hinges") ? "#10B981" : "#CBD5E1"}
                            stroke={isPartHighlighted("hinges") ? "#065F46" : "#334155"}
                            strokeWidth={isPartHighlighted("hinges") ? 1.8 : 0.9}
                          />
                          <line
                            x1={edgeX - 3.5}
                            y1={hy}
                            x2={edgeX + 3.5}
                            y2={hy}
                            stroke="#475569"
                            strokeWidth="0.8"
                          />
                        </g>
                      );
                    })
                  )}
                </g>

                {/* Sculptural Architectural Handle(s) & Lock Escutcheon */}
                {isDouble ? (
                  <g>
                    {[
                      {
                        hx: midLeafX + 13,
                        dir: 1,
                        primary: isRightHinge,
                      },
                      {
                        hx: midLeafX - 13,
                        dir: -1,
                        primary: !isRightHinge,
                      },
                    ].map((h, hIdx) => (
                      <g key={hIdx}>
                        <rect
                          x={h.hx - 4.5}
                          y={handleY - (h.primary && config.lockType === "special_heavy" ? 20 : 12)}
                          width="9"
                          height={h.primary && config.lockType === "special_heavy" ? 42 : 26}
                          rx="3"
                          fill={isPartHighlighted("lock") ? "#10B981" : `url(#metal-${uid})`}
                          stroke="#FFFFFF"
                          strokeOpacity="0.35"
                          strokeWidth="0.8"
                        />
                        <line
                          x1={h.hx}
                          y1={handleY - 2}
                          x2={h.hx + h.dir * (h.primary ? 17 : 12)}
                          y2={handleY - 2}
                          stroke={isPartHighlighted("lock") ? "#059669" : `url(#metal-${uid})`}
                          strokeWidth="4.2"
                          strokeLinecap="round"
                        />
                        {h.primary && (
                          <circle cx={h.hx} cy={handleY + 8} r="2.1" fill="#F8FAFC" fillOpacity="0.9" />
                        )}
                      </g>
                    ))}
                  </g>
                ) : (
                  <g>
                    <rect
                      x={handleEdgeX - 4}
                      y={handleY - (config.lockType === "special_heavy" ? 19 : 11)}
                      width="10"
                      height={config.lockType === "special_heavy" ? 45 : 30}
                      rx="4"
                      fill="#000000"
                      fillOpacity="0.16"
                    />
                    <rect
                      x={handleEdgeX - 5}
                      y={handleY - (config.lockType === "special_heavy" ? 21 : 13)}
                      width="10"
                      height={config.lockType === "special_heavy" ? 44 : 29}
                      rx="3.5"
                      fill={isPartHighlighted("lock") ? "#10B981" : `url(#metal-${uid})`}
                      stroke="#FFFFFF"
                      strokeOpacity="0.35"
                      strokeWidth="0.8"
                    />
                    <line
                      x1={handleEdgeX}
                      y1={handleY - 2}
                      x2={isRightHinge ? handleEdgeX + 20 : handleEdgeX - 20}
                      y2={handleY - 2}
                      stroke={isPartHighlighted("lock") ? "#059669" : `url(#metal-${uid})`}
                      strokeWidth="4.6"
                      strokeLinecap="round"
                    />
                    {config.lockType === "privacy" ? (
                      <rect
                        x={handleEdgeX - 2.6}
                        y={handleY + 6.5}
                        width="5.2"
                        height="6"
                        rx="1.2"
                        fill="#F8FAFC"
                      />
                    ) : (
                      <circle
                        cx={handleEdgeX}
                        cy={handleY + 9}
                        r="2.3"
                        fill="#F8FAFC"
                        fillOpacity="0.9"
                      />
                    )}
                  </g>
                )}
              </g>

              {/* INTERACTIVE DIMENSION LINES */}
              {showDimensions && (
                <g>
                  {/* Top Width Dimension Line (Clickable!) */}
                  <g
                    role="button"
                    tabIndex={0}
                    data-testid="canvas-dim-width"
                    onClick={() => startInlineEdit("openingWidthMm", config.openingWidthMm)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        startInlineEdit("openingWidthMm", config.openingWidthMm);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    <line
                      x1={dimensionMode === "opening" ? openingX : leafX}
                      y1={openingY - archPx - 12}
                      x2={dimensionMode === "opening" ? openingX : leafX}
                      y2={openingY - archPx - 38}
                      stroke={widthError ? "#DC2626" : dimHelperColor}
                      strokeWidth="1.1"
                    />
                    <line
                      x1={dimensionMode === "opening" ? openingX + openingWpx : leafX + leafW}
                      y1={openingY - archPx - 12}
                      x2={dimensionMode === "opening" ? openingX + openingWpx : leafX + leafW}
                      y2={openingY - archPx - 38}
                      stroke={widthError ? "#DC2626" : dimHelperColor}
                      strokeWidth="1.1"
                    />
                    <line
                      x1={dimensionMode === "opening" ? openingX : leafX}
                      y1={openingY - archPx - 26}
                      x2={dimensionMode === "opening" ? openingX + openingWpx : leafX + leafW}
                      y2={openingY - archPx - 26}
                      stroke={widthError ? "#DC2626" : dimStrokeColor}
                      strokeWidth={widthError ? 2.4 : 1.5}
                    />
                    <rect
                      x={centerX - 50}
                      y={openingY - archPx - 40}
                      width="100"
                      height="26"
                      rx="8"
                      fill={widthError ? "#FEE2E2" : dimPillFill}
                      stroke={widthError ? "#DC2626" : "#B87A3D"}
                      strokeWidth={widthError ? 2 : 1.3}
                    />
                    <text
                      x={centerX}
                      y={openingY - archPx - 23}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill={widthError ? "#B91C1C" : dimTextColor}
                    >
                      {widthLabelValue} mm ✎
                    </text>
                  </g>

                  {/* Right Height Dimension Line (Clickable!) */}
                  <g
                    role="button"
                    tabIndex={0}
                    data-testid="canvas-dim-height"
                    onClick={() => startInlineEdit("openingHeightMm", config.openingHeightMm)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        startInlineEdit("openingHeightMm", config.openingHeightMm);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    <line
                      x1={openingX + openingWpx + archPx + 10}
                      y1={dimensionMode === "opening" ? openingY : leafY}
                      x2={openingX + openingWpx + archPx + 38}
                      y2={dimensionMode === "opening" ? openingY : leafY}
                      stroke={heightError ? "#DC2626" : dimHelperColor}
                      strokeWidth="1.1"
                    />
                    <line
                      x1={openingX + openingWpx + archPx + 10}
                      y1={floorY}
                      x2={openingX + openingWpx + archPx + 38}
                      y2={floorY}
                      stroke={heightError ? "#DC2626" : dimHelperColor}
                      strokeWidth="1.1"
                    />
                    <line
                      x1={openingX + openingWpx + archPx + 26}
                      y1={dimensionMode === "opening" ? openingY : leafY}
                      x2={openingX + openingWpx + archPx + 26}
                      y2={floorY}
                      stroke={heightError ? "#DC2626" : dimStrokeColor}
                      strokeWidth={heightError ? 2.4 : 1.5}
                    />
                    <rect
                      x={openingX + openingWpx + archPx + 8}
                      y={openingY + openingHpx / 2 - 13}
                      width="84"
                      height="26"
                      rx="8"
                      fill={heightError ? "#FEE2E2" : dimPillFill}
                      stroke={heightError ? "#DC2626" : "#B87A3D"}
                      strokeWidth={heightError ? 2 : 1.3}
                    />
                    <text
                      x={openingX + openingWpx + archPx + 50}
                      y={openingY + openingHpx / 2 + 4}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill={heightError ? "#B91C1C" : dimTextColor}
                    >
                      {heightLabelValue} mm
                    </text>
                  </g>
                </g>
              )}

              {/* Bottom Engineering Caption */}
              <text
                x="260"
                y="514"
                textAnchor="middle"
                fontSize="11.5"
                fill={isDarkCad ? "#E7DAC8" : "#4A4138"}
                fontWeight="700"
              >
                {config.hingeSide === "right" ? "مفصلات يمين" : "مفصلات يسار"} •{" "}
                {config.swingDirection === "push" ? "فتح دفع (للداخل)" : "فتح سحب (للخارج)"}
              </text>
              <text
                x="260"
                y="533"
                textAnchor="middle"
                fontSize="10"
                fill={isDarkCad ? "#D4C6B4" : "#7A6E62"}
              >
                انقر على أي رقم بُعد لتعديله مباشرة — الحسابات الهندسية تقديرية للمعاينة
              </text>
            </svg>
          </div>
        )}

        {/* VIEW 2: TOP VIEW (HORIZONTAL FLOORPLAN SWING) */}
        {viewMode === "top" && (
          <div
            className="flex h-full w-full items-center justify-center p-3 transition-transform duration-200"
            style={{ transform: `scale(${zoom})` }}
          >
            <svg
              viewBox="0 0 520 470"
              direction="ltr"
              className="h-full max-h-full w-auto max-w-full select-none"
              role="img"
              aria-label="مسقط أفقي علوي لاتجاه فتح الباب وسماكة الجدار"
            >
              <rect
                x="170"
                y="18"
                width="180"
                height="28"
                rx="14"
                fill={isDarkCad ? "#24201C" : "#F1ECE3"}
                stroke={isDarkCad ? "#4C4238" : "#DED5C7"}
              />
              <text
                x="260"
                y="36"
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill={isDarkCad ? "#E6D8C5" : "#4A4138"}
              >
                داخل الغرفة (اتجاه الدفع)
              </text>

              <rect x="130" y="424" width="260" height="28" rx="14" fill="#161311" stroke="#B87A3D" strokeOpacity="0.4" />
              <text x="260" y="442" textAnchor="middle" fontSize="11" fontWeight="700" fill="#FFFFFF">
                خارج الغرفة — جهة النظر المرجعية (اتجاه السحب)
              </text>

              {/* Left Wall Segment */}
              <rect
                x="35"
                y={topWallY}
                width={topOpenX1 - 35}
                height={topWallT}
                fill={isDarkCad ? "#342E28" : "#D6CEC2"}
                stroke={wallError ? "#DC2626" : isDarkCad ? "#9C8E7E" : "#574D43"}
                strokeWidth={wallError ? 2.2 : 1.4}
              />
              {/* Right Wall Segment */}
              <rect
                x={topOpenX2}
                y={topWallY}
                width={485 - topOpenX2}
                height={topWallT}
                fill={isDarkCad ? "#342E28" : "#D6CEC2"}
                stroke={wallError ? "#DC2626" : isDarkCad ? "#9C8E7E" : "#574D43"}
                strokeWidth={wallError ? 2.2 : 1.4}
              />

              {/* Frame Jambs */}
              {hasFrame && (
                <g fill={colorDef.frameHex} stroke="#1C1917" strokeWidth="1.2">
                  <rect x={topOpenX1} y={topWallY - 3} width="10" height={topWallT + 6} rx="1" />
                  <rect x={topOpenX2 - 10} y={topWallY - 3} width="10" height={topWallT + 6} rx="1" />
                </g>
              )}

              {/* Closed Position Dashed Leaf + Dual/Single 90-Degree Swing Arc(s) */}
              {isDouble ? (
                (() => {
                  const leftH = topOpenX1 + (hasFrame ? 9 : 2);
                  const rightH = topOpenX2 - (hasFrame ? 9 : 2);
                  const halfLen = (rightH - leftH) / 2;
                  const midX = (leftH + rightH) / 2;
                  const openY = isPull ? topHingeY + halfLen : topHingeY - halfLen;
                  const sweepL = isPull ? 1 : 0;
                  const sweepR = isPull ? 0 : 1;
                  return (
                    <g>
                      <line x1={leftH} y1={topHingeY} x2={rightH} y2={topHingeY} stroke="#94A3B8" strokeWidth="3" strokeDasharray="6 4" />
                      {/* Left leaf arc + slab */}
                      <path
                        d={`M ${midX} ${topHingeY} A ${halfLen} ${halfLen} 0 0 ${sweepL} ${leftH} ${openY}`}
                        fill={colorDef.baseHex}
                        fillOpacity="0.16"
                        stroke="#B87A3D"
                        strokeWidth="2.2"
                        strokeDasharray="6 4"
                      />
                      <line x1={leftH} y1={topHingeY} x2={leftH} y2={openY} stroke={colorDef.baseHex} strokeWidth="11" strokeLinecap="round" />
                      <line x1={leftH} y1={topHingeY} x2={leftH} y2={openY} stroke="#1C1917" strokeWidth="1.4" />
                      {/* Right leaf arc + slab */}
                      <path
                        d={`M ${midX} ${topHingeY} A ${halfLen} ${halfLen} 0 0 ${sweepR} ${rightH} ${openY}`}
                        fill={colorDef.baseHex}
                        fillOpacity="0.16"
                        stroke="#B87A3D"
                        strokeWidth="2.2"
                        strokeDasharray="6 4"
                      />
                      <line x1={rightH} y1={topHingeY} x2={rightH} y2={openY} stroke={colorDef.baseHex} strokeWidth="11" strokeLinecap="round" />
                      <line x1={rightH} y1={topHingeY} x2={rightH} y2={openY} stroke="#1C1917" strokeWidth="1.4" />
                      {/* Dual Hinge Pivots */}
                      <circle cx={leftH} cy={topHingeY} r="6" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
                      <circle cx={rightH} cy={topHingeY} r="6" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
                      <text x="260" y={isPull ? topWallY - 16 : topWallY + topWallT + 22} textAnchor="middle" fontSize="11" fontWeight="700" fill="#10B981">
                        باب ضلفتين • فتح متناظر ({isPull ? "سحب للخارج" : "دفع للداخل"})
                      </text>
                    </g>
                  );
                })()
              ) : (
                <>
                  <line
                    x1={topHingeX}
                    y1={topHingeY}
                    x2={topClosedTipX}
                    y2={topHingeY}
                    stroke="#94A3B8"
                    strokeWidth="3"
                    strokeDasharray="6 4"
                  />
                  <path
                    d={`M ${topClosedTipX} ${topHingeY} A ${topLeafLen} ${topLeafLen} 0 0 ${topArcSweep} ${topHingeX} ${topOpenTipY}`}
                    fill={colorDef.baseHex}
                    fillOpacity="0.16"
                    stroke="#B87A3D"
                    strokeWidth="2.2"
                    strokeDasharray="6 4"
                  />
                  <line
                    x1={topHingeX}
                    y1={topHingeY}
                    x2={topHingeX}
                    y2={topOpenTipY}
                    stroke={colorDef.baseHex}
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <line
                    x1={topHingeX}
                    y1={topHingeY}
                    x2={topHingeX}
                    y2={topOpenTipY}
                    stroke="#1C1917"
                    strokeWidth="1.4"
                  />
                  <circle cx={topHingeX} cy={topHingeY} r="6.5" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
                  <text
                    x={isRightHinge ? topHingeX + 18 : topHingeX - 18}
                    y={topHingeY - 10}
                    textAnchor={isRightHinge ? "start" : "end"}
                    fontSize="11"
                    fontWeight="700"
                    fill="#10B981"
                  >
                    المفصلات ({isRightHinge ? "يمين" : "يسار"})
                  </text>
                </>
              )}

              {showDimensions && (
                <g
                  role="button"
                  tabIndex={0}
                  onClick={() => startInlineEdit("wallThicknessMm", config.wallThicknessMm)}
                  className="cursor-pointer"
                >
                  <line x1="56" y1={topWallY} x2="56" y2={topWallY + topWallT} stroke={wallError ? "#DC2626" : dimStrokeColor} strokeWidth="2" />
                  <rect
                    x="18"
                    y={topWallY + topWallT / 2 - 12}
                    width="76"
                    height="24"
                    rx="7"
                    fill={wallError ? "#FEE2E2" : dimPillFill}
                    stroke={wallError ? "#DC2626" : "#B87A3D"}
                    strokeWidth="1.3"
                  />
                  <text
                    x="56"
                    y={topWallY + topWallT / 2 + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="monospace"
                    fill={wallError ? "#B91C1C" : dimTextColor}
                  >
                    {config.wallThicknessMm} mm
                  </text>
                </g>
              )}

              {showDimensions && (
                <g
                  role="button"
                  tabIndex={0}
                  onClick={() => startInlineEdit("openingWidthMm", config.openingWidthMm)}
                  className="cursor-pointer"
                >
                  <rect
                    x="212"
                    y={topWallY + topWallT / 2 - 12}
                    width="96"
                    height="24"
                    rx="7"
                    fill={widthError ? "#FEE2E2" : dimPillFill}
                    stroke={widthError ? "#DC2626" : "#B87A3D"}
                    strokeWidth="1.3"
                  />
                  <text
                    x="260"
                    y={topWallY + topWallT / 2 + 4}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="monospace"
                    fill={widthError ? "#B91C1C" : dimTextColor}
                  >
                    {config.openingWidthMm} mm
                  </text>
                </g>
              )}
            </svg>
          </div>
        )}

        {/* VIEW 3: WALL SECTION VIEW */}
        {viewMode === "section" && (
          <div
            className="flex h-full w-full items-center justify-center p-3 transition-transform duration-200"
            style={{ transform: `scale(${zoom})` }}
          >
            <svg
              viewBox="0 0 520 460"
              direction="ltr"
              className="h-full max-h-full w-auto max-w-full select-none"
              role="img"
              aria-label="مقطع هندسي للجدار والحلق والبراويز واتصال الدرفة"
            >
              <defs>
                <pattern
                  id={`masonry-${uid}`}
                  width="16"
                  height="16"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line x1="0" y1="0" x2="0" y2="16" stroke="#9C9182" strokeWidth="1.2" strokeOpacity="0.45" />
                </pattern>
              </defs>

              <rect
                x={secWallX}
                y="65"
                width={secWallW}
                height="165"
                fill={isDarkCad ? "#2C2722" : "#E5DEC9"}
                stroke={wallError ? "#DC2626" : isDarkCad ? "#9C8E7E" : "#574D43"}
                strokeWidth={wallError ? 2.5 : 1.6}
              />
              <rect x={secWallX} y="65" width={secWallW} height="165" fill={`url(#masonry-${uid})`} />
              <text
                x={secCenterX}
                y="148"
                textAnchor="middle"
                fontSize="13"
                fontWeight="700"
                fill={isDarkCad ? "#F3E9DC" : "#443B32"}
              >
                الجدار الخرساني / البلوك
              </text>
              <text
                x={secCenterX}
                y="168"
                textAnchor="middle"
                fontSize="11"
                fontFamily="monospace"
                fill={isDarkCad ? "#C4B5A3" : "#6E6256"}
              >
                {config.wallThicknessMm} mm
              </text>

              {hasFrame ? (
                <g>
                  <rect
                    x={secWallX - 6}
                    y="230"
                    width={secWallW + 12}
                    height="36"
                    rx="3"
                    fill={colorDef.frameHex}
                    stroke="#1C1917"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={secWallX + 8}
                    y="266"
                    width="32"
                    height="14"
                    rx="2"
                    fill={colorDef.frameHex}
                    stroke="#1C1917"
                    strokeWidth="1.2"
                  />
                  <circle cx={secWallX + 41} cy="273" r="4.5" fill="#10B981" />
                  <text x={secWallX + 54} y="277" fontSize="10" fontWeight="700" fill="#10B981">
                    ربر EPDM
                  </text>
                  <text
                    x={secCenterX}
                    y="253"
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill={colorDef.isLightSurface ? "#161311" : "#FFFFFF"}
                  >
                    حلق WPC متكامل
                  </text>
                </g>
              ) : (
                <text x={secCenterX} y="255" textAnchor="middle" fontSize="12" fontWeight="700" fill="#D19A5E">
                  بدون حلق — تركيب درفة فقط
                </text>
              )}

              {hasFrame && config.architraveOption !== "none" && (
                <g>
                  <rect
                    x={secWallX - 24}
                    y="196"
                    width="18"
                    height="68"
                    rx="2"
                    fill={colorDef.baseHex}
                    stroke="#B87A3D"
                    strokeWidth="1.6"
                  />
                  <text x={secWallX - 34} y="232" textAnchor="end" fontSize="10.5" fontWeight="700" fill="#D19A5E">
                    برواز جهة 1
                  </text>

                  {config.architraveOption === "both_sides" && (
                    <>
                      <rect
                        x={secWallX + secWallW + 6}
                        y="196"
                        width="18"
                        height="68"
                        rx="2"
                        fill={colorDef.baseHex}
                        stroke="#B87A3D"
                        strokeWidth="1.6"
                      />
                      <text x={secWallX + secWallW + 34} y="232" textAnchor="start" fontSize="10.5" fontWeight="700" fill="#D19A5E">
                        برواز جهة 2
                      </text>
                    </>
                  )}
                </g>
              )}

              <rect
                x={secWallX + 44}
                y={hasFrame ? 268 : 272}
                width="46"
                height="120"
                rx="3"
                fill={colorDef.baseHex}
                stroke="#1C1917"
                strokeWidth="1.6"
              />
              <text
                x={secWallX + 67}
                y="332"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill={colorDef.isLightSurface ? "#161311" : "#FFFFFF"}
              >
                45mm
              </text>
              <text
                x={secWallX + 104}
                y="330"
                fontSize="11"
                fontWeight="700"
                fill={isDarkCad ? "#F3E9DC" : "#161311"}
              >
                درفة WPC ({modelDef.code})
              </text>

              <g
                role="button"
                tabIndex={0}
                onClick={() => startInlineEdit("wallThicknessMm", config.wallThicknessMm)}
                className="cursor-pointer"
              >
                <line x1={secWallX} y1="36" x2={secWallX} y2="62" stroke={wallError ? "#DC2626" : dimHelperColor} strokeWidth="1.2" />
                <line x1={secWallX + secWallW} y1="36" x2={secWallX + secWallW} y2="62" stroke={wallError ? "#DC2626" : dimHelperColor} strokeWidth="1.2" />
                <line x1={secWallX} y1="45" x2={secWallX + secWallW} y2="45" stroke={wallError ? "#DC2626" : dimStrokeColor} strokeWidth="2" />
                <rect
                  x={secCenterX - 58}
                  y="32"
                  width="116"
                  height="25"
                  rx="8"
                  fill={wallError ? "#FEE2E2" : dimPillFill}
                  stroke={wallError ? "#DC2626" : "#B87A3D"}
                  strokeWidth="1.4"
                />
                <text
                  x={secCenterX}
                  y="49"
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill={wallError ? "#B91C1C" : dimTextColor}
                >
                  جدار {config.wallThicknessMm} mm ✎
                </text>
              </g>
            </svg>
          </div>
        )}

        {/* VIEW 4: REALISTIC VOLUMETRIC 3D STUDIO WITH LIVE DOOR OPEN / CLOSE */}
        {viewMode === "perspective3d" && (
          <DoorPerspective3D
            config={config}
            geometry={geometry}
            isDarkCad={isDarkCad}
            highlightedPart={highlightedPart}
            hasFinishError={Boolean(finishError)}
          />
        )}
      </div>

      {/* Footer Convention Strip (Desktop only so mobile sticky canvas stays ultra-compact) */}
      <div className="hidden flex-wrap items-center justify-between gap-2 border-t border-[#E5DDD0] bg-[#FCFBF8] px-3.5 py-2 text-[11px] text-[#6E6256] lg:flex">
        <div className="flex items-center gap-1.5">
          <Compass className="h-3.5 w-3.5 text-[#B87A3D]" />
          <span>مرجع النظر: {VIEWING_REFERENCE_CONVENTION.shortAr}</span>
        </div>
        <span className="text-[10.5px] text-[#8A7E71]">
          الرسم تفاعلي وتقديري للعرض الهندسي وليس مخطط تصنيع نهائياً معتمداً
        </span>
      </div>
    </div>
  );
}
