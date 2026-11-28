"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpLeft,
  Calculator,
  Check,
  ChevronDown,
  Compass,
  Info,
  Layers,
  Lock,
  Package,
  Palette,
  Ruler,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLOR_LIST,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LEAF_TYPES,
  CPQ_LIMITS,
  CPQ_LOCK_LIST,
  CPQ_MODEL_LIST,
  CPQ_SWING_PRESETS,
  formatSarDeltaFromHalala,
  formatSarFromHalala,
  getEffectiveLeafType,
  isColorCompatibleWithModel,
  QUICK_SIZE_PRESETS,
  QUICK_SIZE_PRESETS_DOUBLE,
  VIEWING_REFERENCE_CONVENTION,
} from "@/domain/cpq/config";
import {
  checkPublishedModelFinishCompatibility,
  type PublishedCatalogRuntimeContext,
} from "@/domain/cpq/published-catalog-bridge";
import type {
  AccordionSectionId,
  ArchitraveOption,
  CanvasHighlightPart,
  CpqOrderLine,
  CpqRoleContext,
  DoorColorCode,
  DoorConfiguration,
  DoorModelCode,
  DraftEvaluation,
  FrameOption,
  HingeSide,
  LineEvaluation,
  LockType,
  SwingDirection,
} from "@/domain/cpq/types";
import { MiniDoorThumbnail } from "./MiniDoorThumbnail";

interface PropertiesAndPricingPanelProps {
  line: CpqOrderLine;
  evaluation: LineEvaluation;
  draftEval: DraftEvaluation;
  publishedCatalog?: PublishedCatalogRuntimeContext | null;
  roleContext: CpqRoleContext;
  openSections: Record<AccordionSectionId, boolean>;
  onToggleSection: (id: AccordionSectionId) => void;
  highlightedFieldId: string | null;
  onUpdateConfig: (patch: Partial<DoorConfiguration>) => void;
  onUpdateLineMeta: (patch: { quantity?: number; locationNote?: string; notes?: string }) => void;
  onJumpToField: (section: AccordionSectionId, fieldId: string) => void;
  onHighlightCanvasPart: (part: CanvasHighlightPart) => void;
  onDuplicateForSplit: () => void;
  fieldMeasurementMode: boolean;
  onExitFieldMode: () => void;
}

function SwingMiniSvg({
  hingeSide,
  swingDirection,
  active,
}: {
  hingeSide: HingeSide;
  swingDirection: SwingDirection;
  active: boolean;
}) {
  const isRight = hingeSide === "right";
  const isPull = swingDirection === "pull";
  const hingeX = isRight ? 34 : 10;
  const hingeY = isPull ? 20 : 24;
  const closedX = isRight ? 10 : 34;
  const openY = isPull ? 40 : 4;
  const sweep = isRight && !isPull ? 1 : isRight && isPull ? 0 : !isRight && !isPull ? 0 : 1;

  return (
    <svg viewBox="0 0 44 44" direction="ltr" className="h-10 w-10 shrink-0" aria-hidden="true">
      {/* Wall segments */}
      <rect x="2" y="19" width="8" height="6" fill="#94A3B8" rx="1" />
      <rect x="34" y="19" width="8" height="6" fill="#94A3B8" rx="1" />
      {/* Closed line */}
      <line x1={hingeX} y1={hingeY} x2={closedX} y2={hingeY} stroke="#CBD5E1" strokeWidth="1.5" strokeDasharray="3 2" />
      {/* Arc */}
      <path
        d={`M ${closedX} ${hingeY} A 24 24 0 0 ${sweep} ${hingeX} ${openY}`}
        fill="none"
        stroke={active ? "#B87A3D" : "#64748B"}
        strokeWidth="1.6"
        strokeDasharray="3 2"
      />
      {/* Open leaf */}
      <line
        x1={hingeX}
        y1={hingeY}
        x2={hingeX}
        y2={openY}
        stroke={active ? "#161311" : "#475569"}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Hinge dot */}
      <circle cx={hingeX} cy={hingeY} r="3" fill="#0E6B4E" />
    </svg>
  );
}

export function PropertiesAndPricingPanel({
  line,
  evaluation,
  draftEval,
  publishedCatalog = null,
  roleContext,
  openSections,
  onToggleSection,
  highlightedFieldId,
  onUpdateConfig,
  onUpdateLineMeta,
  onJumpToField,
  onHighlightCanvasPart,
  onDuplicateForSplit,
  fieldMeasurementMode,
  onExitFieldMode,
}: PropertiesAndPricingPanelProps) {
  const [bottomTab, setBottomTab] = useState<"pricing" | "bom">("pricing");
  const [bomScope, setBomScope] = useState<"unit" | "line" | "order">("unit");
  const [colorConflictExplain, setColorConflictExplain] = useState<DoorColorCode | null>(null);

  const cfg = line.configuration;
  const leafType = getEffectiveLeafType(cfg);
  const isDouble = leafType === "double";
  const activeWidthBounds = isDouble
    ? CPQ_LIMITS.doubleOpeningWidthMm
    : CPQ_LIMITS.openingWidthMm;
  const activeSizePresets = isDouble ? QUICK_SIZE_PRESETS_DOUBLE : QUICK_SIZE_PRESETS;
  const blockingMsgs = evaluation.messages.filter((m) => m.severity === "blocking");
  const warningMsgs = evaluation.messages.filter((m) => m.severity === "warning");
  const infoMsgs = evaluation.messages.filter((m) => m.severity === "info");

  const hasFieldError = (fieldId: string) =>
    blockingMsgs.some((m) => m.fieldId === fieldId);

  const sectionHasBlocking = (section: AccordionSectionId) =>
    blockingMsgs.some((m) => m.accordionSection === section);

  const fieldHighlightClass = (fieldId: string) =>
    highlightedFieldId === fieldId
      ? "ring-2 ring-[#B87A3D] ring-offset-2 bg-[#FFFBF2] transition-all"
      : "";

  const handleNumericInput = (
    field: "openingWidthMm" | "openingHeightMm" | "wallThicknessMm",
    raw: string
  ) => {
    const parsed = raw === "" ? 0 : Number(raw);
    if (Number.isFinite(parsed)) {
      // Never silently clamp or auto-correct invalid user inputs!
      onUpdateConfig({ [field]: parsed });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* PINNED EXECUTIVE LIVE PRICE & TELEMETRY SUMMARY CARD */}
      <div className="overflow-hidden rounded-2xl border border-[#2B2520] bg-[#161311] p-3.5 text-white shadow-md">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[#D19A5E]">
              <span>التسعير الحي الفوري</span>
              <span className="text-white/30">•</span>
              <span dir="ltr" className="font-mono text-white/80">
                {line.lineId}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                dir="ltr"
                className="whitespace-nowrap font-mono text-lg font-black tracking-tight text-white sm:text-xl"
              >
                {formatSarFromHalala(evaluation.pricing.unitTotalHalala)}
              </span>
              <span className="whitespace-nowrap text-[11px] text-[#BFB3A5]">/ للباب الواحد</span>
            </div>
          </div>

          <div className="shrink-0 text-left">
            <div className="whitespace-nowrap text-[10px] font-semibold text-[#BFB3A5]">
              إجمالي الطلب (شامل 15%)
            </div>
            <div
              dir="ltr"
              className="mt-0.5 whitespace-nowrap font-mono text-sm font-extrabold text-[#10B981]"
            >
              {formatSarFromHalala(draftEval.grandTotalHalala)}
            </div>
            <div className="whitespace-nowrap text-[10px] text-[#9E9284]">
              {draftEval.totalLines} بند • {draftEval.totalUnits} وحدة
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[11px]">
          <span className="text-[#C9BEB0]">
            إجمالي البند ({line.quantity}×):{" "}
            <strong dir="ltr" className="whitespace-nowrap font-mono text-white">
              {formatSarFromHalala(evaluation.pricing.lineTotalHalala)}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setBottomTab("pricing");
                document.getElementById("cpq-pricing-bom-card")?.scrollIntoView({
                  behavior: "smooth",
                  block: "nearest",
                });
              }}
              className="rounded-lg bg-white/10 px-2 py-1 text-[10.5px] font-bold text-[#F3E9DC] transition hover:bg-white/20"
            >
              تفاصيل السعر
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab("bom");
                document.getElementById("cpq-pricing-bom-card")?.scrollIntoView({
                  behavior: "smooth",
                  block: "nearest",
                });
              }}
              className="rounded-lg bg-[#B87A3D]/25 px-2 py-1 text-[10.5px] font-bold text-[#F1CA89] transition hover:bg-[#B87A3D]/40"
            >
              قائمة BOM ({evaluation.bom.length})
            </button>
          </div>
        </div>
      </div>

      {/* FIELD MEASUREMENT MODE OVERLAY PANEL */}
      {fieldMeasurementMode && (
        <div
          data-testid="field-measurement-panel"
          className="rounded-2xl border-2 border-[#0E6B4E] bg-[#F3FAF7] p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0E6B4E] px-2.5 py-0.5 text-[10.5px] font-bold text-white">
                <Ruler className="h-3 w-3" />
                وضع القياس الميداني النشط
              </span>
              <h3 className="mt-1 text-base font-extrabold text-[#161311]">
                إدخال مقاسات الفتحة السريع ({line.lineId})
              </h3>
            </div>
          </div>

          <div className="mt-3 space-y-3">
            {(
              [
                {
                  id: "field-mode-width",
                  label: "عرض الفتحة (مم)",
                  key: "openingWidthMm" as const,
                  val: cfg.openingWidthMm,
                  hint: `${CPQ_LIMITS.openingWidthMm.min}–${CPQ_LIMITS.openingWidthMm.max} مم`,
                  step: 50,
                  nextId: "field-mode-height",
                },
                {
                  id: "field-mode-height",
                  label: "ارتفاع الفتحة (مم)",
                  key: "openingHeightMm" as const,
                  val: cfg.openingHeightMm,
                  hint: `${CPQ_LIMITS.openingHeightMm.min}–${CPQ_LIMITS.openingHeightMm.max} مم`,
                  step: 50,
                  nextId: "field-mode-wall",
                },
                {
                  id: "field-mode-wall",
                  label: "سماكة الجدار (مم)",
                  key: "wallThicknessMm" as const,
                  val: cfg.wallThicknessMm,
                  hint: `1–${CPQ_LIMITS.wallThicknessMm.max} مم`,
                  step: 10,
                  nextId: null,
                },
              ] as const
            ).map((item) => (
              <div key={item.id} className="rounded-xl border border-[#CFE5DC] bg-white p-3">
                <div className="flex items-center justify-between">
                  <label htmlFor={item.id} className="text-sm font-extrabold text-[#161311]">
                    {item.label}
                  </label>
                  <span className="text-[11px] font-semibold text-[#6E6256]">{item.hint}</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ [item.key]: item.val - item.step })}
                    className="h-12 w-12 shrink-0 rounded-xl border border-[#D4C8B8] bg-[#FAF8F4] font-mono text-base font-extrabold text-[#161311] active:scale-95"
                  >
                    -{item.step}
                  </button>
                  <input
                    id={item.id}
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    value={item.val}
                    onChange={(e) => handleNumericInput(item.key, e.target.value)}
                    className="h-12 min-w-0 flex-1 rounded-xl border-2 border-[#0E6B4E]/40 bg-white px-3 text-center font-mono text-xl font-black text-[#161311] focus:border-[#0E6B4E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ [item.key]: item.val + item.step })}
                    className="h-12 w-12 shrink-0 rounded-xl border border-[#D4C8B8] bg-[#FAF8F4] font-mono text-base font-extrabold text-[#161311] active:scale-95"
                  >
                    +{item.step}
                  </button>
                </div>
                {item.nextId && (
                  <button
                    type="button"
                    onClick={() => document.getElementById(item.nextId!)?.focus()}
                    className="mt-1.5 text-[11px] font-bold text-[#0E6B4E] hover:underline"
                  >
                    انتقال للحقل التالي ←
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onExitFieldMode}
            className="mt-4 w-full rounded-xl bg-[#0E6B4E] py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#0A553E]"
          >
            حفظ المقاسات والمتابعة لبقية الخيارات
          </button>
        </div>
      )}

      {/* UNIFIED VALIDATION MESSAGES PANEL (All blocking, warning, info together) */}
      <div
        data-testid="validation-messages-panel"
        className={`rounded-2xl border p-3.5 shadow-sm ${
          blockingMsgs.length > 0
            ? "border-red-300 bg-red-50/75"
            : warningMsgs.length > 0
              ? "border-amber-300 bg-amber-50/75"
              : "border-emerald-200 bg-emerald-50/60"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {blockingMsgs.length > 0 ? (
              <ShieldAlert className="h-4 w-4 text-red-600" />
            ) : warningMsgs.length > 0 ? (
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            ) : (
              <Check className="h-4 w-4 text-emerald-700" />
            )}
            <h3 className="text-xs font-extrabold text-[#161311]">
              محرك التحقق الفوري ({line.lineId})
            </h3>
          </div>
          <div className="flex items-center gap-1.5 text-[10.5px] font-bold">
            <span
              data-testid="blocking-count-badge"
              className={`rounded-full px-2 py-0.5 ${
                blockingMsgs.length > 0
                  ? "bg-red-600 text-white"
                  : "bg-emerald-700 text-white"
              }`}
            >
              موانع: {blockingMsgs.length}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">
              تحذيرات: {warningMsgs.length}
            </span>
          </div>
        </div>

        <div className="mt-2.5 space-y-2">
          {blockingMsgs.map((msg) => (
            <div
              key={msg.id}
              data-testid={`validation-blocking-${msg.code}`}
              className="rounded-xl border border-red-200 bg-white p-2.5 text-xs shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                  <div>
                    <p className="font-extrabold text-red-800">{msg.titleAr}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#574D43]">
                      {msg.reasonAr}
                    </p>
                    <p className="mt-1 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-900">
                      الاقتراح: {msg.suggestionAr}
                    </p>
                    {msg.quickFixLabelAr && msg.quickFixPatch && (
                      <button
                        type="button"
                        data-testid={`quickfix-${msg.code}`}
                        onClick={() => onUpdateConfig(msg.quickFixPatch!)}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs transition hover:bg-[#0A553E]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{msg.quickFixLabelAr}</span>
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToField(msg.accordionSection, msg.fieldId)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#161311] px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-[#2F2924]"
                >
                  <span>اذهب إلى الحقل</span>
                  <ArrowUpLeft className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}

          {warningMsgs.map((msg) => (
            <div
              key={msg.id}
              className="rounded-xl border border-amber-200 bg-white p-2.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold text-amber-900">{msg.titleAr}</p>
                    <p className="mt-0.5 text-[11px] text-[#574D43]">{msg.reasonAr}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToField(msg.accordionSection, msg.fieldId)}
                  className="shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10.5px] font-bold text-amber-900 hover:bg-amber-100"
                >
                  اذهب إلى الحقل
                </button>
              </div>
            </div>
          ))}

          {blockingMsgs.length === 0 && warningMsgs.length === 0 && infoMsgs[0] && (
            <div className="flex items-start gap-1.5 rounded-xl bg-white/80 px-2.5 py-2 text-[11px] text-emerald-900">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>التكوين الحالي صالح بالكامل. {infoMsgs[0].reasonAr}</span>
            </div>
          )}
        </div>
      </div>

      {/* 7-SECTION COLLAPSIBLE ACCORDION PROPERTIES */}
      {!fieldMeasurementMode && (
        <div className="space-y-2">
          {/* SECTION 1: DIMENSIONS & LEAF CONFIGURATION */}
          <AccordionCard
            id="dimensions"
            title="1. نظام الضلف والمقاسات (مم)"
            subtitle={`${CPQ_LEAF_TYPES[leafType].shortAr} • ${cfg.openingWidthMm} × ${cfg.openingHeightMm} مم`}
            icon={<Ruler className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.dimensions}
            hasBlocking={sectionHasBlocking("dimensions")}
            onToggle={() => onToggleSection("dimensions")}
          >
            {/* Single vs Double Leaf Switcher */}
            <div className="mb-3">
              <span className="text-[11px] font-bold text-[#574D43]">نظام فتح الباب (عدد الضلف):</span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(["single", "double"] as const).map((lt) => {
                  const def = CPQ_LEAF_TYPES[lt];
                  const active = leafType === lt;
                  return (
                    <button
                      key={lt}
                      type="button"
                      data-testid={`leaf-type-${lt}`}
                      onClick={() => {
                        if (lt === "double" && cfg.openingWidthMm < 1200) {
                          onUpdateConfig({ leafType: "double", openingWidthMm: 1600 });
                        } else if (lt === "single" && cfg.openingWidthMm > 1200) {
                          onUpdateConfig({ leafType: "single", openingWidthMm: 900 });
                        } else {
                          onUpdateConfig({ leafType: lt });
                        }
                      }}
                      className={`rounded-xl border p-2 text-right transition ${
                        active
                          ? "border-[#161311] bg-[#161311] text-white shadow-xs"
                          : "border-[#E2D9CC] bg-[#FAF8F4] text-[#161311] hover:border-[#B87A3D]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold">{def.shortAr}</span>
                        <span
                          dir="ltr"
                          className={`font-mono text-[10px] font-bold ${
                            active ? "text-[#D19A5E]" : "text-[#0E6B4E]"
                          }`}
                        >
                          {def.widthRangeAr}
                        </span>
                      </div>
                      <div
                        dir="ltr"
                        className={`mt-0.5 font-mono text-[10px] ${
                          active ? "text-[#C9BEB0]" : "text-[#7A6E62]"
                        }`}
                      >
                        {formatSarDeltaFromHalala(def.surchargeHalala)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Sizes (Adapts to Single vs Double Leaf!) */}
            <div>
              <span className="text-[11px] font-bold text-[#574D43]">
                {isDouble ? "مقاسات شائعة للباب المزدوج (ضلفتان):" : "المقاسات السريعة الشائعة:"}
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {activeSizePresets.map((preset) => {
                  const selected =
                    cfg.openingWidthMm === preset.widthMm &&
                    cfg.openingHeightMm === preset.heightMm;
                  return (
                    <button
                      key={preset.labelAr}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          openingWidthMm: preset.widthMm,
                          openingHeightMm: preset.heightMm,
                        })
                      }
                      className={`rounded-xl border px-2 py-2 text-center transition ${
                        selected
                          ? "border-[#0E6B4E] bg-[#0E6B4E] text-white shadow-xs"
                          : "border-[#E2D9CC] bg-[#FAF8F4] text-[#161311] hover:border-[#B87A3D]"
                      }`}
                    >
                      <div
                        dir="ltr"
                        className={`font-mono text-xs font-extrabold ${
                          selected ? "text-white" : "text-[#161311]"
                        }`}
                      >
                        {preset.widthMm}×{preset.heightMm}
                      </div>
                      <div
                        className={`text-[10px] font-semibold ${
                          selected ? "text-emerald-100" : "text-[#7A6E62]"
                        }`}
                      >
                        {preset.hintAr}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3 Numeric Dimension Inputs */}
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className={`rounded-xl p-1 ${fieldHighlightClass("cpq-field-width")}`}>
                <label
                  htmlFor="cpq-field-width"
                  className="block text-[11px] font-bold text-[#3B332C]"
                >
                  عرض الفتحة (مم)
                </label>
                <input
                  id="cpq-field-width"
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  value={cfg.openingWidthMm}
                  onChange={(e) => handleNumericInput("openingWidthMm", e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-center font-mono text-sm font-extrabold focus:outline-none ${
                    hasFieldError("cpq-field-width")
                      ? "border-red-500 bg-red-50 text-red-900"
                      : "border-[#D8CEC0] bg-white text-[#161311] focus:border-[#B87A3D]"
                  }`}
                />
                <span className="mt-0.5 block text-center font-mono text-[10px] text-[#8A7E71]">
                  {activeWidthBounds.min}–{activeWidthBounds.max}
                </span>
              </div>

              <div className={`rounded-xl p-1 ${fieldHighlightClass("cpq-field-height")}`}>
                <label
                  htmlFor="cpq-field-height"
                  className="block text-[11px] font-bold text-[#3B332C]"
                >
                  ارتفاع الفتحة (مم)
                </label>
                <input
                  id="cpq-field-height"
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  value={cfg.openingHeightMm}
                  onChange={(e) => handleNumericInput("openingHeightMm", e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-center font-mono text-sm font-extrabold focus:outline-none ${
                    hasFieldError("cpq-field-height")
                      ? "border-red-500 bg-red-50 text-red-900"
                      : "border-[#D8CEC0] bg-white text-[#161311] focus:border-[#B87A3D]"
                  }`}
                />
                <span className="mt-0.5 block text-center font-mono text-[10px] text-[#8A7E71]">
                  1900–2600
                </span>
              </div>

              <div className={`rounded-xl p-1 ${fieldHighlightClass("cpq-field-wall")}`}>
                <label
                  htmlFor="cpq-field-wall"
                  className="block text-[11px] font-bold text-[#3B332C]"
                >
                  سماكة الجدار (مم)
                </label>
                <input
                  id="cpq-field-wall"
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  value={cfg.wallThicknessMm}
                  onChange={(e) => handleNumericInput("wallThicknessMm", e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-center font-mono text-sm font-extrabold focus:outline-none ${
                    hasFieldError("cpq-field-wall")
                      ? "border-red-500 bg-red-50 text-red-900"
                      : "border-[#D8CEC0] bg-white text-[#161311] focus:border-[#B87A3D]"
                  }`}
                />
                <span className="mt-0.5 block text-center font-mono text-[10px] text-[#8A7E71]">
                  1–250
                </span>
              </div>
            </div>

            {/* Interactive Precision Range Sliders (smoothly morph SVG live; never clamp manual out-of-range typing!) */}
            <div className="mt-3 space-y-2.5 rounded-xl border border-[#EFE9DF] bg-[#FCFBF8] p-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between text-[10.5px] font-bold text-[#574D43]">
                  <span>ضبط العرض السلس</span>
                  <span dir="ltr" className="font-mono text-[#161311]">
                    {cfg.openingWidthMm} mm
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="منزلق عرض فتحة الباب"
                  min={activeWidthBounds.min}
                  max={activeWidthBounds.max}
                  step={10}
                  value={Math.min(
                    activeWidthBounds.max,
                    Math.max(activeWidthBounds.min, cfg.openingWidthMm || activeWidthBounds.min)
                  )}
                  onChange={(e) => onUpdateConfig({ openingWidthMm: Number(e.target.value) })}
                  className="sindean-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[10.5px] font-bold text-[#574D43]">
                  <span>ضبط الارتفاع السلس</span>
                  <span dir="ltr" className="font-mono text-[#161311]">
                    {cfg.openingHeightMm} mm
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="منزلق ارتفاع فتحة الباب"
                  min={CPQ_LIMITS.openingHeightMm.min}
                  max={CPQ_LIMITS.openingHeightMm.max}
                  step={10}
                  value={Math.min(
                    CPQ_LIMITS.openingHeightMm.max,
                    Math.max(CPQ_LIMITS.openingHeightMm.min, cfg.openingHeightMm || 2100)
                  )}
                  onChange={(e) => onUpdateConfig({ openingHeightMm: Number(e.target.value) })}
                  className="sindean-slider w-full cursor-pointer"
                />
              </div>
            </div>

            {/* Net Leaf vs Opening Summary */}
            <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[#FAF8F4] px-3 py-2 text-[11px] text-[#574D43]">
              <span>
                {isDouble
                  ? "صافي كل ضلفة (×2 بعد الحلق وفاصل الالتقاء):"
                  : "صافي الدرفة التقديري (بعد سماحات الحلق والخلوص):"}
              </span>
              <span dir="ltr" className="font-mono font-extrabold text-[#0E6B4E]">
                {isDouble
                  ? `${evaluation.geometry.singleLeafWidthMm} × ${evaluation.geometry.netLeafHeightMm} mm`
                  : `${evaluation.geometry.netLeafWidthMm} × ${evaluation.geometry.netLeafHeightMm} mm`}
              </span>
            </div>
          </AccordionCard>

          {/* SECTION 2: MODEL SELECTION */}
          <AccordionCard
            id="model"
            title="2. اختيار الموديل"
            subtitle={`${CPQ_MODEL_LIST.find((m) => m.code === cfg.model)?.nameAr} (${cfg.model})`}
            icon={<Layers className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.model}
            hasBlocking={sectionHasBlocking("model")}
            onToggle={() => onToggleSection("model")}
          >
            <div className="grid grid-cols-3 gap-2">
              {CPQ_MODEL_LIST.map((m) => {
                const selected = cfg.model === m.code;
                const pubModel = publishedCatalog?.modelsByCode[m.code];
                const displayNameAr = pubModel?.nameAr ?? m.nameAr;
                const displayBaseHalala = pubModel?.basePriceHalala ?? m.basePriceHalala;
                return (
                  <button
                    key={m.code}
                    type="button"
                    data-testid={`model-card-${m.code}`}
                    onClick={() => onUpdateConfig({ model: m.code as DoorModelCode })}
                    className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                      selected
                        ? "border-[#B87A3D] bg-[#FBF7F0] ring-1 ring-[#B87A3D]"
                        : "border-[#E5DDD0] bg-white hover:border-[#C5B5A0]"
                    }`}
                  >
                    <MiniDoorThumbnail
                      config={{ ...cfg, model: m.code }}
                      className="h-16 w-12"
                    />
                    <span className="mt-1.5 text-xs font-extrabold text-[#161311]">
                      {displayNameAr}
                    </span>
                    <span dir="ltr" className="font-mono text-[10px] font-bold text-[#7A6E62]">
                      {m.code}
                    </span>
                    <span dir="ltr" className="mt-1 font-mono text-[10.5px] font-bold text-[#0E6B4E]">
                      {formatSarFromHalala(displayBaseHalala)}
                    </span>
                  </button>
                );
              })}
            </div>
          </AccordionCard>

          {/* SECTION 3: COLOR & FINISH (Availability vs Compatibility!) */}
          <AccordionCard
            id="color"
            title="3. اللون والتشطيب"
            subtitle={CPQ_COLORS[cfg.color].nameAr}
            icon={<Palette className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.color}
            hasBlocking={sectionHasBlocking("color")}
            onToggle={() => onToggleSection("color")}
          >
            <div
              id="cpq-field-color"
              tabIndex={-1}
              className={`rounded-xl p-1 ${fieldHighlightClass("cpq-field-color")}`}
            >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {CPQ_COLOR_LIST.map((c) => {
                  const selected = cfg.color === c.code;
                  const pubFinish = publishedCatalog?.finishesByCode[c.code];
                  const compatCheck = publishedCatalog
                    ? checkPublishedModelFinishCompatibility(c.code, cfg.model, publishedCatalog)
                    : { compatible: isColorCompatibleWithModel(c.code, cfg.model), blockReasonAr: null };
                  const compatible = compatCheck.compatible;
                  const liveStockAvailable = pubFinish ? pubFinish.availableForNewOrders : true;
                  const displayPriceDelta = pubFinish
                    ? pubFinish.priceDeltaHalala
                    : c.priceDeltaHalala;
                  // Per Prompt 03 Section 11:
                  // If model is incompatible with finish, prevent newly selecting it and explain on click/focus.
                  // If already selected when model switched, keep it selected & show conflict!
                  const isBlockedForNewPick = !compatible && !selected;

                  return (
                    <button
                      key={c.code}
                      type="button"
                      data-testid={`color-swatch-${c.code}`}
                      aria-disabled={isBlockedForNewPick}
                      onClick={() => {
                        if (isBlockedForNewPick) {
                          setColorConflictExplain(c.code);
                          return;
                        }
                        setColorConflictExplain(null);
                        onUpdateConfig({ color: c.code });
                      }}
                      onFocus={() => {
                        if (!compatible) setColorConflictExplain(c.code);
                      }}
                      className={`relative flex flex-col items-start rounded-xl border p-2 text-right transition ${
                        selected && !compatible
                          ? "border-red-500 bg-red-50 ring-2 ring-red-400"
                          : selected
                            ? "border-[#161311] bg-[#FAF8F4] ring-1 ring-[#161311]"
                            : isBlockedForNewPick
                              ? "cursor-not-allowed border-dashed border-red-300 bg-[#F6F3EE] opacity-75"
                              : "border-[#E5DDD0] bg-white hover:border-[#B87A3D]"
                      }`}
                    >
                      {/* Woodgrain Visual Swatch */}
                      <div
                        className="h-9 w-full rounded-lg border border-black/15 shadow-inner"
                        style={{
                          background: `repeating-linear-gradient(90deg, ${c.baseHex} 0px, ${c.baseHex} 8px, ${c.grainHex} 10px, ${c.highlightHex} 12px)`,
                        }}
                      />
                      <div className="mt-1.5 flex w-full items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-[#161311]">
                          {pubFinish?.nameAr ?? c.nameAr}
                        </span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#0E6B4E]" />
                        )}
                      </div>
                      <div className="mt-0.5 flex w-full items-center justify-between text-[10px]">
                        <span className={liveStockAvailable ? "text-[#0E6B4E]" : "font-bold text-amber-700"}>
                          {liveStockAvailable ? "متوفر" : "مخزون منخفض"}
                        </span>
                        <span
                          className={
                            compatible
                              ? "font-semibold text-[#574D43]"
                              : "font-extrabold text-red-700"
                          }
                        >
                          {compatible ? "متوافق" : "غير متوافق"}
                        </span>
                      </div>
                      <span dir="ltr" className="mt-0.5 font-mono text-[10px] text-[#7A6E62]">
                        {formatSarDeltaFromHalala(displayPriceDelta)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Explicit Click/Focus Explanation Box for Incompatible Color */}
              {(colorConflictExplain ||
                !(publishedCatalog
                  ? checkPublishedModelFinishCompatibility(cfg.color, cfg.model, publishedCatalog).compatible
                  : isColorCompatibleWithModel(cfg.color, cfg.model))) && (
                <div
                  data-testid="color-incompatibility-explanation"
                  className="mt-2.5 rounded-xl border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-900"
                >
                  <p className="font-extrabold">
                    توضيح التوافق (متوفر في الكتالوج، لكن غير متوافق مع {cfg.model}):
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    {(publishedCatalog
                      ? checkPublishedModelFinishCompatibility(
                          colorConflictExplain ?? cfg.color,
                          cfg.model,
                          publishedCatalog
                        ).blockReasonAr
                      : null) ??
                      CPQ_COLORS[colorConflictExplain ?? cfg.color].incompatibilityReasonAr ??
                      "اللون المختار غير متوافق فنياً مع هذا الموديل في الإصدار المنشور من الكتالوج."}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(
                      CPQ_COLORS[colorConflictExplain ?? cfg.color].suggestedAlternatives ?? [
                        "natural_teak",
                        "snow_white",
                      ]
                    ).map((alt) => (
                      <button
                        key={alt}
                        type="button"
                        onClick={() => {
                          setColorConflictExplain(null);
                          onUpdateConfig({ color: alt });
                        }}
                        className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#161311] hover:border-[#0E6B4E] hover:bg-emerald-50"
                      >
                        تطبيق البديل المقترح: {CPQ_COLORS[alt].nameAr}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </AccordionCard>

          {/* SECTION 4: SWING DIRECTION */}
          <AccordionCard
            id="swing"
            title="4. اتجاه فتح الباب"
            subtitle={
              CPQ_SWING_PRESETS.find(
                (p) =>
                  p.hingeSide === cfg.hingeSide && p.swingDirection === cfg.swingDirection
              )?.labelAr ?? ""
            }
            icon={<Compass className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.swing}
            hasBlocking={sectionHasBlocking("swing")}
            onToggle={() => onToggleSection("swing")}
          >
            <div className="mb-2.5 rounded-xl bg-[#FAF8F4] px-3 py-2 text-[11px] leading-relaxed text-[#574D43]">
              <strong className="text-[#161311]">مرجع النظر الموحد:</strong>{" "}
              {VIEWING_REFERENCE_CONVENTION.fullAr}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {CPQ_SWING_PRESETS.map((preset) => {
                const active =
                  cfg.hingeSide === preset.hingeSide &&
                  cfg.swingDirection === preset.swingDirection;
                return (
                  <button
                    key={preset.labelAr}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        hingeSide: preset.hingeSide,
                        swingDirection: preset.swingDirection,
                      })
                    }
                    className={`flex items-center gap-2 rounded-xl border p-2 text-right transition ${
                      active
                        ? "border-[#B87A3D] bg-[#FBF7F0] ring-1 ring-[#B87A3D]"
                        : "border-[#E5DDD0] bg-white hover:border-[#C5B5A0]"
                    }`}
                  >
                    <SwingMiniSvg
                      hingeSide={preset.hingeSide}
                      swingDirection={preset.swingDirection}
                      active={active}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#161311]">{preset.labelAr}</div>
                      <div className="text-[10px] text-[#6E6256]">{preset.shortAr}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </AccordionCard>

          {/* SECTION 5: FRAME & ARCHITRAVES */}
          <AccordionCard
            id="frame"
            title="5. الحلق والبراويز"
            subtitle={`${CPQ_FRAME_OPTIONS[cfg.frameOption].nameAr} • ${CPQ_ARCHITRAVE_OPTIONS[cfg.architraveOption].nameAr}`}
            icon={<SlidersHorizontal className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.frame}
            hasBlocking={sectionHasBlocking("frame")}
            onToggle={() => onToggleSection("frame")}
          >
            <div
              id="cpq-field-frame"
              tabIndex={-1}
              className={`space-y-3 rounded-xl p-1 ${fieldHighlightClass("cpq-field-frame")}`}
            >
              <div>
                <span className="text-[11px] font-bold text-[#574D43]">خيار الحلق:</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(["with_frame", "without_frame"] as FrameOption[]).map((f) => {
                    const def = CPQ_FRAME_OPTIONS[f];
                    const active = cfg.frameOption === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => onUpdateConfig({ frameOption: f })}
                        className={`rounded-xl border p-2.5 text-right transition ${
                          active
                            ? "border-[#161311] bg-[#161311] text-white"
                            : "border-[#E5DDD0] bg-white text-[#161311] hover:border-[#B87A3D]"
                        }`}
                      >
                        <div className="text-xs font-extrabold">{def.nameAr}</div>
                        <div
                          dir="ltr"
                          className={`mt-1 font-mono text-[10.5px] font-bold ${
                            active ? "text-[#E6C596]" : "text-[#0E6B4E]"
                          }`}
                        >
                          {formatSarDeltaFromHalala(def.priceHalala)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="text-[11px] font-bold text-[#574D43]">خيار البراويز:</span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(["none", "one_side", "both_sides"] as ArchitraveOption[]).map((a) => {
                    const def = CPQ_ARCHITRAVE_OPTIONS[a];
                    const active = cfg.architraveOption === a;
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => onUpdateConfig({ architraveOption: a })}
                        className={`rounded-xl border p-2 text-center transition ${
                          active
                            ? "border-[#B87A3D] bg-[#FBF7F0] text-[#161311] ring-1 ring-[#B87A3D]"
                            : "border-[#E5DDD0] bg-white text-[#4A4138] hover:border-[#C5B5A0]"
                        }`}
                      >
                        <div className="text-[11px] font-extrabold">{def.nameAr}</div>
                        <div dir="ltr" className="mt-0.5 font-mono text-[10px] font-bold text-[#0E6B4E]">
                          {formatSarDeltaFromHalala(def.priceHalala)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </AccordionCard>

          {/* SECTION 6: LOCK & HARDWARE */}
          <AccordionCard
            id="lock"
            title="6. القفل والملحقات"
            subtitle={CPQ_LOCK_LIST.find((l) => l.code === cfg.lockType)?.nameAr ?? ""}
            icon={<Lock className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.lock}
            hasBlocking={sectionHasBlocking("lock")}
            onToggle={() => onToggleSection("lock")}
          >
            <div
              id="cpq-field-lock"
              tabIndex={-1}
              className={`space-y-2 rounded-xl p-1 ${fieldHighlightClass("cpq-field-lock")}`}
            >
              {CPQ_LOCK_LIST.map((lock) => {
                const active = cfg.lockType === lock.code;
                return (
                  <button
                    key={lock.code}
                    type="button"
                    onClick={() => onUpdateConfig({ lockType: lock.code as LockType })}
                    className={`flex w-full items-start justify-between gap-2 rounded-xl border p-2.5 text-right transition ${
                      active
                        ? "border-[#B87A3D] bg-[#FBF7F0] ring-1 ring-[#B87A3D]"
                        : "border-[#E5DDD0] bg-white hover:border-[#C5B5A0]"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-extrabold text-[#161311]">{lock.nameAr}</div>
                      <p className="mt-0.5 text-[11px] text-[#6E6256]">{lock.descriptionAr}</p>
                    </div>
                    <span
                      dir="ltr"
                      className="shrink-0 font-mono text-[11px] font-bold text-[#0E6B4E]"
                    >
                      {formatSarDeltaFromHalala(lock.priceDeltaHalala)}
                    </span>
                  </button>
                );
              })}
            </div>
          </AccordionCard>

          {/* SECTION 7: QUANTITY, LOCATION & NOTES */}
          <AccordionCard
            id="quantity"
            title="7. الكمية وموقع الباب والملاحظات"
            subtitle={`الكمية: ${line.quantity} وحدة${line.locationNote ? ` • ${line.locationNote}` : ""}`}
            icon={<Package className="h-4 w-4 text-[#B87A3D]" />}
            isOpen={openSections.quantity}
            hasBlocking={sectionHasBlocking("quantity")}
            onToggle={() => onToggleSection("quantity")}
          >
            <div className="space-y-3">
              <div className={`rounded-xl p-1 ${fieldHighlightClass("cpq-field-quantity")}`}>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="cpq-field-quantity" className="text-xs font-bold text-[#161311]">
                    عدد الوحدات المتطابقة في هذا البند:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLineMeta({ quantity: Math.max(1, line.quantity - 1) })
                      }
                      className="h-8 w-8 rounded-lg border border-[#D8CEC0] bg-[#FAF8F4] font-mono text-sm font-extrabold"
                    >
                      -
                    </button>
                    <input
                      id="cpq-field-quantity"
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      value={line.quantity}
                      onChange={(e) => {
                        const v = e.target.value === "" ? 0 : Number(e.target.value);
                        if (Number.isFinite(v)) onUpdateLineMeta({ quantity: v });
                      }}
                      className={`h-8 w-16 rounded-lg border text-center font-mono text-sm font-extrabold ${
                        hasFieldError("cpq-field-quantity")
                          ? "border-red-500 bg-red-50 text-red-900"
                          : "border-[#D8CEC0] bg-white text-[#161311]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateLineMeta({ quantity: line.quantity + 1 })}
                      className="h-8 w-8 rounded-lg border border-[#D8CEC0] bg-[#FAF8F4] font-mono text-sm font-extrabold"
                    >
                      +
                    </button>
                  </div>
                </div>
                {line.quantity > 1 && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF8F4] px-2.5 py-2 text-[11px] text-[#574D43]">
                    <span>
                      يمثل هذا البند <strong>{line.quantity} وحدات باب</strong> بالتكوين نفسه (تُمنح
                      معرفات DR الإنتاجية لاحقاً عند الاعتماد).
                    </span>
                    <button
                      type="button"
                      onClick={onDuplicateForSplit}
                      className="font-bold text-[#B87A3D] hover:underline"
                    >
                      فصل/تكرار بمقاس مختلف ←
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="cpq-field-location" className="block text-xs font-bold text-[#3B332C]">
                  موقع الباب في المشروع (اختياري)
                </label>
                <input
                  id="cpq-field-location"
                  type="text"
                  placeholder="مثال: غرفة نوم 2، المكتب الرئيسي، المدخل الداخلي..."
                  value={line.locationNote}
                  onChange={(e) => onUpdateLineMeta({ locationNote: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] bg-white px-3 py-2 text-xs text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cpq-field-notes" className="block text-xs font-bold text-[#3B332C]">
                  ملاحظات إضافية للبند (تظهر للمنسق)
                </label>
                <textarea
                  id="cpq-field-notes"
                  rows={2}
                  placeholder="أي ملاحظات خاصة بالتشطيب أو التركيب أو مقاسات الموقع..."
                  value={line.notes}
                  onChange={(e) => onUpdateLineMeta({ notes: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] bg-white px-3 py-2 text-xs text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                />
              </div>
            </div>
          </AccordionCard>
        </div>
      )}

      {/* DYNAMIC PRICING & BOM PREVIEW CARD */}
      <div
        id="cpq-pricing-bom-card"
        className="overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white shadow-sm"
      >
        <div className="flex border-b border-[#EFE9DF] bg-[#FAF8F4] p-1">
          <button
            type="button"
            onClick={() => setBottomTab("pricing")}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
              bottomTab === "pricing"
                ? "bg-[#161311] text-white shadow-xs"
                : "text-[#574D43] hover:text-[#161311]"
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>التسعير الديناميكي</span>
          </button>
          <button
            type="button"
            data-testid="tab-bom-preview"
            onClick={() => setBottomTab("bom")}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
              bottomTab === "bom"
                ? "bg-[#161311] text-white shadow-xs"
                : "text-[#574D43] hover:text-[#161311]"
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            <span>قائمة المواد ({evaluation.bom.length})</span>
          </button>
        </div>

        {bottomTab === "pricing" ? (
          <div className="p-3.5">
            {evaluation.pricing.isConditional && (
              <div className="mb-2.5 flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>تقدير مشروط: توجد موانع تقنية يجب معالجتها قبل الاعتماد.</span>
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              <PriceRow
                label={`السعر الأساسي (${cfg.model})`}
                value={formatSarFromHalala(evaluation.pricing.modelBaseHalala)}
              />
              {evaluation.pricing.doubleLeafHalala > 0 && (
                <PriceRow
                  label="إضافة الضلفة الثانية والترابس (باب ضلفتين)"
                  value={formatSarDeltaFromHalala(evaluation.pricing.doubleLeafHalala)}
                />
              )}
              <PriceRow
                label={`فرق اللون (${CPQ_COLORS[cfg.color].nameAr})`}
                value={formatSarDeltaFromHalala(evaluation.pricing.colorDeltaHalala)}
              />
              <PriceRow
                label="تكلفة الحلق"
                value={formatSarDeltaFromHalala(evaluation.pricing.frameHalala)}
              />
              <PriceRow
                label="تكلفة البراويز"
                value={formatSarDeltaFromHalala(evaluation.pricing.architraveHalala)}
              />
              <PriceRow
                label="فرق القفل والملحقات"
                value={formatSarDeltaFromHalala(evaluation.pricing.lockHalala)}
              />
              {evaluation.pricing.sizeSurchargeHalala > 0 && (
                <PriceRow
                  label="إضافات المقاس الموسّع"
                  value={formatSarDeltaFromHalala(evaluation.pricing.sizeSurchargeHalala)}
                />
              )}

              <div className="my-2 border-t border-dashed border-[#E2D9CC] pt-2">
                <div className="flex items-center justify-between font-bold text-[#161311]">
                  <span>سعر الوحدة الواحدة:</span>
                  <span dir="ltr" className="font-mono text-sm">
                    {formatSarFromHalala(evaluation.pricing.unitTotalHalala)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-xs font-extrabold text-[#0E6B4E]">
                  <span>
                    إجمالي البند ({line.quantity} × الوحدة):
                  </span>
                  <span dir="ltr" className="font-mono text-sm">
                    {formatSarFromHalala(evaluation.pricing.lineTotalHalala)}
                  </span>
                </div>
              </div>

              {/* Full Draft Totals + 15% VAT */}
              <div className="rounded-xl bg-[#FAF8F4] p-2.5">
                <div className="flex items-center justify-between text-[11.5px] text-[#574D43]">
                  <span>إجمالي الطلب قبل الضريبة ({draftEval.totalUnits} وحدة):</span>
                  <span dir="ltr" className="font-mono font-bold text-[#161311]">
                    {formatSarFromHalala(draftEval.subtotalHalala)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11.5px] text-[#574D43]">
                  <span>ضريبة القيمة المضافة (15%):</span>
                  <span dir="ltr" className="font-mono font-bold text-[#161311]">
                    {formatSarFromHalala(draftEval.vatHalala)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between border-t border-[#E5DDD0] pt-1.5 text-sm font-black text-[#161311]">
                  <span>الإجمالي شامل الضريبة:</span>
                  <span dir="ltr" data-testid="draft-grand-total" className="font-mono text-[#0E6B4E]">
                    {formatSarFromHalala(draftEval.grandTotalHalala)}
                  </span>
                </div>
              </div>
            </div>

            <p className="mt-2.5 text-center text-[11px] font-semibold text-[#7A6E62]">
              السعر تقديري — يخضع للمراجعة والاعتماد النهائي.
            </p>
          </div>
        ) : (
          <div className="p-3.5" data-testid="bom-preview-panel">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#574D43]">
                {roleContext === "distributor"
                  ? "ملخص المكونات المرفقة مع الطلب:"
                  : "انقر أو مرر على أي مادة لإبرازها في الرسم:"}
              </span>
              <div className="inline-flex rounded-lg bg-[#F3EFE8] p-0.5 text-[10.5px] font-bold">
                {(
                  [
                    { id: "unit", label: "للوحدة" },
                    { id: "line", label: `للبند (×${line.quantity})` },
                    { id: "order", label: "كل الطلب" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setBomScope(s.id)}
                    className={`rounded-md px-2 py-1 ${
                      bomScope === s.id
                        ? "bg-[#161311] text-white"
                        : "text-[#574D43] hover:text-[#161311]"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {bomScope === "order" ? (
              <div className="space-y-1.5">
                {draftEval.bomSummary.map((item) => (
                  <div
                    key={`${item.code}-${item.unitAr}`}
                    className="flex items-center justify-between rounded-xl border border-[#EFE9DF] bg-[#FAF8F4] px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-[#161311]">{item.nameAr}</span>
                    <span className="font-mono font-extrabold text-[#0E6B4E]">
                      {item.totalQty} {item.unitAr}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">
                {evaluation.bom.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onMouseEnter={() => onHighlightCanvasPart(item.canvasPart)}
                    onMouseLeave={() => onHighlightCanvasPart("none")}
                    onClick={() => onHighlightCanvasPart(item.canvasPart)}
                    className="flex w-full items-center justify-between rounded-xl border border-[#EFE9DF] bg-[#FAF8F4] px-3 py-2 text-right text-xs transition hover:border-[#0E6B4E] hover:bg-emerald-50/60"
                  >
                    <div>
                      <div className="font-bold text-[#161311]">{item.nameAr}</div>
                      <div className="text-[10.5px] text-[#6E6256]">{item.detailAr}</div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-white px-2 py-1 font-mono text-xs font-extrabold text-[#0E6B4E] shadow-2xs">
                      {bomScope === "unit" ? item.qtyPerUnit : item.qtyForLine} {item.unitAr}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <p className="mt-2.5 text-[10.5px] text-[#8A7E71]">
              قائمة المواد تقديرية وتعتمد على القواعد المركزية دون خلط وحدات القطع والأمتار.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function PriceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-[#574D43]">
      <span>{label}</span>
      <span dir="ltr" className="font-mono font-semibold text-[#161311]">
        {value}
      </span>
    </div>
  );
}

function AccordionCard({
  id,
  title,
  subtitle,
  icon,
  isOpen,
  hasBlocking,
  onToggle,
  children,
}: {
  id: AccordionSectionId;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  isOpen: boolean;
  hasBlocking: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      data-accordion-section={id}
      className={`overflow-hidden rounded-2xl border bg-white shadow-2xs ${
        hasBlocking ? "border-red-300" : "border-[#E5DDD0]"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-right transition hover:bg-[#FAF8F4]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {icon}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-extrabold text-[#161311]">{title}</span>
              {hasBlocking && (
                <span className="h-2 w-2 rounded-full bg-red-600" aria-label="يوجد خطأ مانع" />
              )}
            </div>
            {!isOpen && (
              <p className="truncate text-[11px] text-[#7A6E62]">{subtitle}</p>
            )}
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#7A6E62] transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && <div className="border-t border-[#F2ECE2] px-3.5 py-3">{children}</div>}
    </section>
  );
}
