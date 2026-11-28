"use client";

import React from "react";
import Link from "next/link";
import {
  ExternalLink,
  History,
  Lock,
  Ruler,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  COLOR_SWATCH_META,
  MODEL_LABEL_AR,
} from "@/domain/production-board/config";
import type { ProductionBoardDoorDto } from "@/domain/production-board/types";
import {
  deriveDefaultFrameSpecAr,
  deriveDefaultLockSpecAr,
} from "@/domain/quality/config";

interface QualityDoorSpecCardProps {
  door: ProductionBoardDoorDto;
  darkMode: boolean;
  inspectionCount: number;
  reworkCount: number;
  onOpenHistory: () => void;
}

/**
 * Approved Specification Reference Card + Dynamic Engineering SVG (Section 10).
 * Dynamically renders model geometry (FLAT / LINE-H / GLASS-S), finish color,
 * exact W×H dimension lines, frame/architrave, hinges, lock, and opening swing arc!
 */
export function QualityDoorSpecCard({
  door,
  darkMode,
  inspectionCount,
  reworkCount,
  onOpenHistory,
}: QualityDoorSpecCardProps) {
  const swatch = COLOR_SWATCH_META[door.colorCode] ?? COLOR_SWATCH_META.light_oak;
  const dirCode = door.openingDirectionCode ?? "right_push";
  const dirAr = door.openingDirectionAr || "يمين دفع";
  const isRightHinge = dirCode === "right_push" || dirCode === "right_pull";
  const isPush = dirCode === "right_push" || dirCode === "left_push";
  const handleX = isRightHinge ? 34 : 110;
  const frameSpecAr = deriveDefaultFrameSpecAr(door);
  const lockSpecAr = deriveDefaultLockSpecAr(door);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const subBoxCls = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  return (
    <section
      data-testid="quality-door-spec-card"
      className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${cardCls}`}
    >
      {/* Top Identity Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200/80 pb-3.5 dark:border-stone-800">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              dir="ltr"
              data-testid="selected-door-code"
              className="font-mono text-2xl font-black tracking-tight sm:text-3xl"
            >
              {door.doorCode}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#B87A3D]/40 bg-[#B87A3D]/12 px-2.5 py-0.5 font-mono text-xs font-bold text-[#99612B] dark:text-[#E5B176]">
              <Sparkles className="h-3.5 w-3.5" />
              {door.specVersion}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-emerald-600/10 px-2.5 py-0.5 text-xs font-bold text-[#0E6B4E] dark:text-emerald-300">
              <Lock className="h-3 w-3" />
              مواصفات معتمدة (مرجع ثابت)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
            <span>
              الطلب:{" "}
              <Link
                href={`/orders/${door.orderCode}?doorId=${door.doorCode}`}
                dir="ltr"
                className="font-mono font-bold text-[#0E6B4E] underline-offset-2 hover:underline dark:text-emerald-400"
              >
                {door.orderCode}
              </Link>
            </span>
            <span>العميل: {door.customerName}</span>
            {door.roomLocationAr && <span>الموقع: {door.roomLocationAr}</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenHistory}
            data-testid="open-door-history-btn"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              darkMode
                ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                : "border-[#DDD2C2] bg-[#FAF8F5] hover:border-[#B87A3D]"
            }`}
          >
            <History className="h-4 w-4 text-[#B87A3D]" />
            <span>سجل الفحوص ({inspectionCount})</span>
            {reworkCount > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:text-amber-300">
                إعادة عمل {reworkCount}
              </span>
            )}
          </button>

          <Link
            href={`/revisions?orderId=${door.orderCode}`}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              darkMode
                ? "border-stone-700 text-stone-300 hover:border-amber-500"
                : "border-[#DDD2C2] text-[#5C534B] hover:border-[#B87A3D]"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            <span>مراجعة هندسية (08)</span>
            <ExternalLink className="h-3 w-3 opacity-60" />
          </Link>
        </div>
      </div>

      {/* Main Content: Dynamic Architectural Door SVG + Approved Specs Grid */}
      <div className="mt-4 grid grid-cols-1 gap-4 2xl:grid-cols-[216px_1fr]">
        {/* Architectural SVG Elevation + Opening Swing */}
        <div
          className={`flex flex-row flex-wrap items-center justify-around gap-3 rounded-2xl border p-3.5 2xl:flex-col 2xl:justify-between ${subBoxCls}`}
        >
          <svg
            width="136"
            height="188"
            viewBox="0 0 164 226"
            fill="none"
            role="img"
            data-testid="quality-door-svg"
            data-model={door.modelCode}
            data-color={door.colorCode}
            data-direction={dirCode}
            aria-label={`رسم هندسي لباب ${door.doorCode} موديل ${door.modelCode} بلون ${swatch.nameAr} مقاس ${door.widthMm} في ${door.heightMm} مم`}
            className="shrink-0"
          >
            {/* Top Width Dimension Line */}
            <line x1="20" y1="12" x2="124" y2="12" stroke="#5C534B" strokeWidth="1.2" />
            <line x1="20" y1="7" x2="20" y2="17" stroke="#5C534B" strokeWidth="1.2" />
            <line x1="124" y1="7" x2="124" y2="17" stroke="#5C534B" strokeWidth="1.2" />
            <rect x="47" y="3" width="50" height="16" rx="4" fill="#FAF8F5" />
            <text
              x="72"
              y="14"
              textAnchor="middle"
              fill="#171412"
              fontSize="10"
              fontWeight="800"
              fontFamily="JetBrains Mono, monospace"
            >
              {door.widthMm}mm
            </text>

            {/* Right Height Dimension Line */}
            <line x1="142" y1="24" x2="142" y2="216" stroke="#5C534B" strokeWidth="1.2" />
            <line x1="137" y1="24" x2="147" y2="24" stroke="#5C534B" strokeWidth="1.2" />
            <line x1="137" y1="216" x2="147" y2="216" stroke="#5C534B" strokeWidth="1.2" />
            <text
              x="154"
              y="124"
              textAnchor="middle"
              fill="#171412"
              fontSize="10"
              fontWeight="800"
              fontFamily="JetBrains Mono, monospace"
              transform="rotate(90 154 124)"
            >
              {door.heightMm}mm
            </text>

            {/* Outer WPC Architrave Frame */}
            <rect
              x="20"
              y="24"
              width="104"
              height="192"
              rx="6"
              fill={swatch.borderHex}
              fillOpacity="0.22"
              stroke={swatch.borderHex}
              strokeWidth="3.2"
            />
            {/* Inner Door Leaf */}
            <rect
              x="29"
              y="33"
              width="86"
              height="180"
              rx="2.5"
              fill={swatch.baseHex}
              stroke={swatch.borderHex}
              strokeWidth="2"
            />

            {/* Subtle Grain Texture Lines */}
            <line
              x1="48"
              y1="38"
              x2="48"
              y2="208"
              stroke={swatch.grainHex}
              strokeOpacity="0.28"
              strokeWidth="1.2"
            />
            <line
              x1="96"
              y1="38"
              x2="96"
              y2="208"
              stroke={swatch.grainHex}
              strokeOpacity="0.28"
              strokeWidth="1.2"
            />

            {/* Model-Specific Geometry */}
            {door.modelCode === "LINE-H" && (
              <g stroke={swatch.grainHex} strokeWidth="3" strokeLinecap="round">
                <line x1="36" y1="64" x2="108" y2="64" />
                <line x1="36" y1="94" x2="108" y2="94" />
                <line x1="36" y1="124" x2="108" y2="124" />
                <line x1="36" y1="154" x2="108" y2="154" />
                <line x1="36" y1="184" x2="108" y2="184" />
              </g>
            )}

            {door.modelCode === "GLASS-S" && (
              <g>
                <rect
                  x="60"
                  y="48"
                  width="24"
                  height="148"
                  rx="3"
                  fill="#E0F2FE"
                  fillOpacity="0.9"
                  stroke={swatch.borderHex}
                  strokeWidth="2.2"
                />
                <line
                  x1="65"
                  y1="62"
                  x2="79"
                  y2="76"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <line
                  x1="65"
                  y1="78"
                  x2="75"
                  y2="88"
                  stroke="#FFFFFF"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* 3 Heavy-duty Hinges */}
            <g fill="#221E1B">
              <rect x={isRightHinge ? 113 : 27} y="54" width="4.5" height="14" rx="1" />
              <rect x={isRightHinge ? 113 : 27} y="114" width="4.5" height="14" rx="1" />
              <rect x={isRightHinge ? 113 : 27} y="174" width="4.5" height="14" rx="1" />
            </g>

            {/* Lock & Lever Handle */}
            <circle cx={handleX} cy="126" r="4.5" fill="#171412" />
            <rect
              x={isRightHinge ? handleX - 1 : handleX - 11}
              y="124"
              width="12"
              height="4"
              rx="2"
              fill="#171412"
            />
            <rect
              x={handleX - 2}
              y="134"
              width="4"
              height="9"
              rx="1.5"
              fill="#171412"
            />
          </svg>

          {/* Compact Opening Direction Schematic */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E3D9CB] bg-white/90 px-3.5 py-2.5 text-[#171412] 2xl:w-full dark:border-stone-700 dark:bg-stone-950/70 dark:text-stone-100">
            <svg width="56" height="42" viewBox="0 0 84 64" fill="none">
              <rect x="4" y="29" width="14" height="6" rx="1" fill="currentColor" />
              <rect x="66" y="29" width="14" height="6" rx="1" fill="currentColor" />
              {isRightHinge && isPush && (
                <>
                  <line x1="66" y1="32" x2="66" y2="6" stroke="#0E6B4E" strokeWidth="4.5" strokeLinecap="round" />
                  <path d="M 18 32 A 48 48 0 0 1 66 6" stroke="#B87A3D" strokeWidth="2.5" strokeDasharray="4 3" />
                </>
              )}
              {isRightHinge && !isPush && (
                <>
                  <line x1="66" y1="32" x2="66" y2="58" stroke="#0E6B4E" strokeWidth="4.5" strokeLinecap="round" />
                  <path d="M 18 32 A 48 48 0 0 0 66 58" stroke="#B87A3D" strokeWidth="2.5" strokeDasharray="4 3" />
                </>
              )}
              {!isRightHinge && isPush && (
                <>
                  <line x1="18" y1="32" x2="18" y2="6" stroke="#0E6B4E" strokeWidth="4.5" strokeLinecap="round" />
                  <path d="M 66 32 A 48 48 0 0 0 18 6" stroke="#B87A3D" strokeWidth="2.5" strokeDasharray="4 3" />
                </>
              )}
              {!isRightHinge && !isPush && (
                <>
                  <line x1="18" y1="32" x2="18" y2="58" stroke="#0E6B4E" strokeWidth="4.5" strokeLinecap="round" />
                  <path d="M 66 32 A 48 48 0 0 1 18 58" stroke="#B87A3D" strokeWidth="2.5" strokeDasharray="4 3" />
                </>
              )}
            </svg>
            <div className="text-right">
              <div className="text-xs font-black">{dirAr}</div>
              <div className="text-[10.5px] text-stone-500 dark:text-stone-400">
                {isRightHinge ? "مفصلات يمين" : "مفصلات يسار"} ·{" "}
                {isPush ? "دفع" : "سحب"}
              </div>
            </div>
          </div>
        </div>

        {/* Specification Details Grid */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className={`rounded-xl border p-3 ${subBoxCls}`}>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-500 dark:text-stone-400">
              <Ruler className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>المقاس المعتمد (عرض × ارتفاع)</span>
            </div>
            <div
              dir="ltr"
              className="mt-1 whitespace-nowrap text-right font-mono text-base font-black sm:text-lg"
            >
              {door.widthMm} × {door.heightMm} mm
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
              سماكة الجدار المعتمدة:{" "}
              <span dir="ltr" className="font-mono font-bold">
                {door.wallThicknessMm} mm
              </span>
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${subBoxCls}`}>
            <div className="text-[11px] font-bold text-stone-500 dark:text-stone-400">
              الموديل واللون المعتمد
            </div>
            <div className="mt-1 flex items-center gap-2.5">
              <span
                className="h-9 w-9 shrink-0 rounded-lg border-2 shadow-inner"
                style={{
                  backgroundColor: swatch.baseHex,
                  borderColor: swatch.borderHex,
                }}
              />
              <div className="min-w-0">
                <div className="whitespace-nowrap text-sm font-black">
                  {MODEL_LABEL_AR[door.modelCode]}
                </div>
                <div className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                  {door.colorNameAr}
                </div>
              </div>
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${subBoxCls}`}>
            <div className="text-[11px] font-bold text-stone-500 dark:text-stone-400">
              الحلق والبراويز المعتمدة
            </div>
            <div className="mt-1 text-xs font-bold leading-relaxed">
              {frameSpecAr}
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${subBoxCls}`}>
            <div className="text-[11px] font-bold text-stone-500 dark:text-stone-400">
              القفل والمفصلات المعتمدة
            </div>
            <div className="mt-1 text-xs font-bold leading-relaxed">
              {lockSpecAr}
            </div>
          </div>

          <div
            className={`sm:col-span-2 rounded-xl border border-dashed px-3.5 py-2.5 text-[11.5px] leading-relaxed ${
              darkMode
                ? "border-stone-700 bg-stone-900/50 text-stone-300"
                : "border-[#D8CBB8] bg-[#FAF8F5] text-[#5C534B]"
            }`}
          >
            <strong className="text-[#171412] dark:text-stone-100">
              قاعدة مرجعية:
            </strong>{" "}
            المواصفات المعروضة هنا مأخوذة مباشرة من اللقطة المعتمدة{" "}
            <span dir="ltr" className="font-mono font-bold">
              {door.specVersion}
            </span>{" "}
            ولا يجوز تعديلها من شاشة الجودة. عند الاشتباه بخطأ في المواصفة نفسها،
            سجّل عدم مطابقة وأحِل الطلب إلى شاشة المراجعات الهندسية (08).
          </div>
        </div>
      </div>
    </section>
  );
}
