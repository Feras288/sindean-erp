"use client";

import React from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  PauseCircle,
  Pin,
  RefreshCw,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { COLOR_SWATCH_META } from "@/domain/production-board/config";
import {
  formatLiveDuration,
  formatShortMinutesAr,
} from "@/domain/production-board/engine";
import type { EnrichedProductionDoor } from "@/domain/production-board/types";

interface DoorProductionCardProps {
  item: EnrichedProductionDoor;
  compactQueue?: boolean;
  wallboardMode: boolean;
  darkMode: boolean;
  highlightedOrderCode: string | null;
  pinnedOrderCode: string | null;
  onHoverOrder: (orderCode: string | null) => void;
  onTogglePinOrder: (orderCode: string) => void;
  onSelectDoor: (doorCode: string) => void;
  onInspectException: (doorCode: string, kind: "late" | "stale") => void;
  onDragAttemptBlocked: () => void;
}

export function DoorProductionCard({
  item,
  compactQueue = false,
  wallboardMode,
  darkMode,
  highlightedOrderCode,
  pinnedOrderCode,
  onHoverOrder,
  onTogglePinOrder,
  onSelectDoor,
  onInspectException,
  onDragAttemptBlocked,
}: DoorProductionCardProps) {
  const { door, timers, flags } = item;
  const swatch = COLOR_SWATCH_META[door.colorCode];

  const isOrderHighlighted =
    highlightedOrderCode !== null && highlightedOrderCode === door.orderCode;
  const isDimmed =
    highlightedOrderCode !== null && highlightedOrderCode !== door.orderCode;
  const isPinned = pinnedOrderCode === door.orderCode;

  const isDarkSurface = darkMode || wallboardMode;

  const borderTone = isOrderHighlighted
    ? "border-[#D19A5E] ring-2 ring-[#D19A5E]/60"
    : flags.isStopped
      ? isDarkSurface
        ? "border-rose-500/80 bg-rose-950/35"
        : "border-rose-400 bg-rose-50/75"
      : flags.isRework
        ? isDarkSurface
          ? "border-purple-500/80 bg-purple-950/30"
          : "border-purple-400 bg-purple-50/70"
        : flags.isTimeOverrun
          ? isDarkSurface
            ? "border-red-500/70 bg-[#221A17]"
            : "border-red-300 bg-red-50/40"
          : isDarkSurface
            ? "border-stone-700/90 bg-[#1E1A17]"
            : "border-[#E3D9CB] bg-white";

  const barColor =
    timers.timeBand === "overrun"
      ? "bg-rose-600"
      : timers.timeBand === "warning"
        ? "bg-amber-500"
        : "bg-[#0E6B4E]";

  return (
    <article
      draggable
      onDragStart={(e) => {
        e.preventDefault();
        onDragAttemptBlocked();
      }}
      onMouseEnter={() => onHoverOrder(door.orderCode)}
      onMouseLeave={() => onHoverOrder(null)}
      onFocus={() => onHoverOrder(door.orderCode)}
      onBlur={() => onHoverOrder(null)}
      data-testid={`door-card-${door.doorCode}`}
      data-order-code={door.orderCode}
      data-highlighted={isOrderHighlighted ? "true" : "false"}
      className={`group relative rounded-2xl border transition-all ${borderTone} ${
        isDimmed ? "opacity-35" : "opacity-100"
      } ${
        wallboardMode
          ? "p-3.5 shadow-md"
          : compactQueue
            ? "p-2.5 shadow-2xs"
            : "p-3 shadow-xs hover:shadow-md"
      }`}
    >
      {/* Top Row: Door ID (Most Prominent) + Order Code + Pin Highlight */}
      <div className="flex items-start justify-between gap-1.5">
        <button
          type="button"
          onClick={() => onSelectDoor(door.doorCode)}
          data-testid={`open-door-${door.doorCode}`}
          className="min-w-0 text-right focus:outline-none"
        >
          <div
            dir="ltr"
            className={`font-mono font-black tracking-tight transition group-hover:text-[#0E6B4E] dark:group-hover:text-emerald-300 ${
              wallboardMode
                ? "text-base text-white"
                : compactQueue
                  ? "text-xs"
                  : "text-sm"
            }`}
          >
            {door.doorCode}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-stone-500 dark:text-stone-400">
            <span dir="ltr" className="font-mono font-bold">
              {door.orderCode}
            </span>
            {door.source === "WORK_ORDER_LIVE" && (
              <span className="rounded bg-[#0E6B4E] px-1 py-0.5 text-[9px] font-bold text-white">
                حي
              </span>
            )}
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {!wallboardMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePinOrder(door.orderCode);
              }}
              data-testid={`pin-order-${door.doorCode}`}
              title={
                isPinned
                  ? `إلغاء تثبيت إبراز الطلب ${door.orderCode}`
                  : `تثبيت إبراز جميع أبواب الطلب ${door.orderCode}`
              }
              aria-label={`تثبيت إبراز الطلب ${door.orderCode}`}
              className={`rounded-lg p-1 transition ${
                isPinned
                  ? "bg-[#B87A3D] text-white"
                  : isDarkSurface
                    ? "text-stone-400 hover:bg-stone-800 hover:text-[#D19A5E]"
                    : "text-stone-400 hover:bg-stone-100 hover:text-[#B87A3D]"
              }`}
            >
              <Pin className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Model + Wood Finish SVG Swatch + Dimensions */}
      <button
        type="button"
        onClick={() => onSelectDoor(door.doorCode)}
        className="mt-2 block w-full text-right focus:outline-none"
      >
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
              isDarkSurface
                ? "bg-stone-800 text-stone-200"
                : "bg-[#F3EEE6] text-[#171412]"
            }`}
          >
            {door.modelCode}
          </span>

          <span className="inline-flex items-center gap-1">
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              aria-hidden="true"
              className="shrink-0 rounded-sm"
            >
              <rect
                x="0.5"
                y="0.5"
                width="13"
                height="13"
                rx="2.5"
                fill={swatch.baseHex}
                stroke={swatch.borderHex}
              />
              <line
                x1="3"
                y1="2"
                x2="3"
                y2="12"
                stroke={swatch.grainHex}
                strokeWidth="0.9"
                opacity="0.7"
              />
              <line
                x1="7.5"
                y1="2"
                x2="7.5"
                y2="12"
                stroke={swatch.grainHex}
                strokeWidth="0.8"
                opacity="0.55"
              />
              <line
                x1="11"
                y1="2"
                x2="11"
                y2="12"
                stroke={swatch.grainHex}
                strokeWidth="0.7"
                opacity="0.5"
              />
            </svg>
            <span
              className={`truncate font-semibold ${
                wallboardMode ? "text-xs text-stone-200" : "text-[10.5px]"
              }`}
            >
              {door.colorNameAr}
            </span>
          </span>

          <span
            dir="ltr"
            className="font-mono text-[10.5px] font-semibold text-stone-500 dark:text-stone-400"
          >
            {door.widthMm}×{door.heightMm}
          </span>
        </div>

        {/* Operational Status + Live Timestamp-Driven Timers */}
        {door.locationKind === "station" && door.currentOperation ? (
          <div className="mt-2.5 space-y-1.5">
            {/* Active Processing Time vs Reference */}
            <div className="flex items-center justify-between gap-1 text-[10.5px]">
              <span className="inline-flex items-center gap-1 font-bold text-stone-500 dark:text-stone-400">
                <Timer className="h-3 w-3 text-[#B87A3D]" />
                <span>{flags.isStopped ? "تشغيل متجمد" : "تشغيل فعلي"}</span>
              </span>
              <span
                dir="ltr"
                data-testid={`active-timer-${door.doorCode}`}
                className={`font-mono font-black ${
                  timers.timeBand === "overrun"
                    ? "text-rose-600 dark:text-rose-400"
                    : timers.timeBand === "warning"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-[#0E6B4E] dark:text-emerald-400"
                } ${wallboardMode ? "text-sm" : "text-[11px]"}`}
              >
                {formatLiveDuration(timers.activeProcessingMs)} /{" "}
                {Math.round(timers.expectedDurationMs / 60_000)}د
              </span>
            </div>

            {/* Reference Time Progress Bar (capped cleanly at 100% width!) */}
            <div
              className={`h-2 w-full overflow-hidden rounded-full ${
                isDarkSurface ? "bg-stone-800" : "bg-stone-200"
              }`}
              title={`استهلاك المدة المرجعية: ${timers.progressPct}%`}
            >
              <div
                data-testid={`time-bar-${door.doorCode}`}
                data-band={timers.timeBand}
                className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                style={{ width: `${timers.displayBarPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
              <span className="font-mono text-stone-500 dark:text-stone-400">
                بالمحطة: {formatLiveDuration(timers.residenceMs)}
              </span>
              {timers.timeBand === "overrun" ? (
                <span
                  data-testid={`overrun-label-${door.doorCode}`}
                  className="font-extrabold text-rose-600 dark:text-rose-400"
                >
                  تجاوز بـ +{timers.overrunMinutes} د ({timers.progressPct}%)
                </span>
              ) : timers.timeBand === "warning" ? (
                <span className="font-extrabold text-amber-700 dark:text-amber-400">
                  تنبيه {timers.progressPct}%
                </span>
              ) : (
                <span className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                  {timers.progressPct}%
                </span>
              )}
            </div>

            {/* Active Stop Live Timer + Reason (never mixed with active processing!) */}
            {flags.isStopped && door.activeStop && (
              <div
                data-testid={`stop-box-${door.doorCode}`}
                className={`rounded-xl border px-2.5 py-1.5 text-[10.5px] ${
                  isDarkSurface
                    ? "border-rose-500/60 bg-rose-950/60 text-rose-200"
                    : "border-rose-300 bg-rose-100/80 text-rose-950"
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-extrabold">
                  <span className="inline-flex items-center gap-1">
                    <PauseCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>توقف مستمر</span>
                  </span>
                  <span
                    dir="ltr"
                    data-testid={`stop-timer-${door.doorCode}`}
                    className="font-mono font-black"
                  >
                    {formatLiveDuration(timers.stopDurationMs)}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[10px] opacity-90">
                  {door.activeStop.reasonAr}
                </p>
              </div>
            )}
          </div>
        ) : door.locationKind === "ready" ? (
          <div className="mt-2 flex items-center justify-between gap-1 rounded-xl bg-emerald-500/10 px-2.5 py-1.5 text-[10.5px] font-extrabold text-[#0E6B4E] dark:text-emerald-300">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>جاهز (اجتاز الجودة)</span>
            </span>
            <span className="font-mono text-[10px]">
              منذ {formatShortMinutesAr(timers.residenceMs)}
            </span>
          </div>
        ) : (
          <div className="mt-2 flex items-center justify-between gap-1 rounded-xl bg-stone-500/10 px-2 py-1.5 text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-bold text-stone-600 dark:text-stone-300">
              {door.locationKind === "quality_queue" ? (
                <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-[#B87A3D]" />
              )}
              <span>
                {door.locationKind === "quality_queue" ? "انتظار فحص" : "انتظار"}
              </span>
            </span>
            <span
              dir="ltr"
              data-testid={`wait-timer-${door.doorCode}`}
              className={`font-mono font-black ${
                wallboardMode ? "text-xs text-white" : "text-[10.5px]"
              }`}
            >
              {formatLiveDuration(timers.waitDurationMs)}
            </span>
          </div>
        )}
      </button>

      {/* Applicable Exception Badges ONLY (NEVER shown by default!) */}
      {(flags.isStopped || flags.isRework || flags.isLate || flags.isStale) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {flags.isStopped && (
            <span
              data-testid={`badge-stopped-${door.doorCode}`}
              className="inline-flex items-center gap-1 rounded-full border border-rose-400 bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-900"
            >
              <PauseCircle className="h-2.5 w-2.5" />
              <span>متوقف</span>
            </span>
          )}
          {flags.isRework && (
            <span
              data-testid={`badge-rework-${door.doorCode}`}
              className="inline-flex items-center gap-1 rounded-full border border-purple-400 bg-purple-100 px-2 py-0.5 text-[10px] font-extrabold text-purple-950"
            >
              <RefreshCw className="h-2.5 w-2.5" />
              <span>إعادة عمل</span>
            </span>
          )}
          {flags.isLate && (
            <button
              type="button"
              data-testid={`badge-late-${door.doorCode}`}
              onClick={(e) => {
                e.stopPropagation();
                onInspectException(door.doorCode, "late");
              }}
              className="inline-flex items-center gap-1 rounded-full border border-red-400 bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-900 hover:bg-red-200"
            >
              <AlertOctagon className="h-2.5 w-2.5" />
              <span>متأخر</span>
            </button>
          )}
          {flags.isStale && (
            <button
              type="button"
              data-testid={`badge-stale-${door.doorCode}`}
              onClick={(e) => {
                e.stopPropagation();
                onInspectException(door.doorCode, "stale");
              }}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-950 hover:bg-amber-200"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              <span>راكد ({flags.staleHours}س)</span>
            </button>
          )}
        </div>
      )}
    </article>
  );
}
