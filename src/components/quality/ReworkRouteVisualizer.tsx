"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import type { ProductionStationCode } from "@/domain/production-board/types";
import { STATION_NAME_AR } from "@/domain/quality/config";
import type { ReworkRouteStepCode } from "@/domain/quality/types";

interface ReworkRouteVisualizerProps {
  targetStation: ProductionStationCode;
  routeSteps: ReworkRouteStepCode[];
  completedOperations?: ProductionStationCode[];
  isFuturePlan?: boolean;
  darkMode?: boolean;
}

/**
 * Visual Rework Route Flow Diagram (Section 22).
 * Clearly shows: Quality Fail -> Target Rework Station -> Downstream Repeat Ops -> Reinspection.
 * Explicitly labels future planned routes so they are NEVER mistaken for completed operations!
 */
export function ReworkRouteVisualizer({
  targetStation,
  routeSteps,
  completedOperations = [],
  isFuturePlan = true,
  darkMode = false,
}: ReworkRouteVisualizerProps) {
  const completedSet = new Set<ProductionStationCode>(completedOperations);

  return (
    <div
      data-testid="rework-route-visualizer"
      data-target-station={targetStation}
      className={`rounded-2xl border p-3.5 ${
        darkMode
          ? "border-amber-700/50 bg-amber-950/20"
          : "border-amber-300 bg-amber-50/70"
      }`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-amber-950 dark:text-amber-200">
          <RotateCcw className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <span>مسار إعادة العمل المطلوب</span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
            isFuturePlan
              ? "bg-amber-200/80 text-amber-950 dark:bg-amber-900/60 dark:text-amber-100"
              : "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200"
          }`}
        >
          <Clock className="h-3 w-3" />
          {isFuturePlan
            ? "خطة مستقبلية — لم تُنفذ بعد في المحطات"
            : "سجل تنفيذ فعلي لمسار إعادة العمل"}
        </span>
      </div>

      {/* Horizontal/Wrapping Flow */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Origin Node: Failed QC */}
        <div
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${
            darkMode
              ? "border-rose-700 bg-rose-950/60 text-rose-200"
              : "border-rose-300 bg-rose-100 text-rose-950"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>فحص الجودة — غير مطابق</span>
        </div>

        {routeSteps.map((step) => {
          const isQcEnd = step === "QUALITY_CHECK";
          const isReturnStart = step === targetStation;
          const isCompleted = !isQcEnd && completedSet.has(step);

          const label = isQcEnd
            ? "إعادة فحص الجودة"
            : isReturnStart
              ? `${STATION_NAME_AR[step]} — بدء إعادة العمل`
              : STATION_NAME_AR[step];

          const boxTone = isQcEnd
            ? darkMode
              ? "border-teal-600/70 bg-teal-950/60 text-teal-200"
              : "border-teal-400 bg-teal-50 text-teal-950"
            : isCompleted
              ? darkMode
                ? "border-emerald-600 bg-emerald-950/60 text-emerald-200"
                : "border-emerald-400 bg-emerald-50 text-emerald-950"
              : isReturnStart
                ? darkMode
                  ? "border-amber-500 bg-amber-900/70 text-amber-100 ring-2 ring-amber-500/40"
                  : "border-amber-500 bg-amber-200/90 text-amber-950 ring-2 ring-amber-400/50"
                : darkMode
                  ? "border-dashed border-stone-600 bg-stone-900/80 text-stone-200"
                  : "border-dashed border-amber-400/90 bg-white text-[#171412]";

          return (
            <React.Fragment key={step}>
              <ArrowLeft
                className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden="true"
              />
              <div
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold ${boxTone}`}
              >
                {isQcEnd ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                ) : isCompleted ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isReturnStart ? "bg-amber-600" : "bg-stone-400"
                    }`}
                  />
                )}
                <span>{label}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
