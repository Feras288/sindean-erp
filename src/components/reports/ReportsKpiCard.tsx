"use client";

import React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { MetricComparisonResult } from "@/domain/reports/types";

interface ReportsKpiCardProps {
  titleAr: string;
  valueAr: string;
  unitAr?: string;
  comparison?: MetricComparisonResult | null;
  comparisonEnabled: boolean;
  subtitleAr?: string;
  badgeAr?: string;
  onClick?: () => void;
  testId?: string;
}

export function ReportsKpiCard({
  titleAr,
  valueAr,
  unitAr,
  comparison,
  comparisonEnabled,
  subtitleAr,
  badgeAr,
  onClick,
  testId,
}: ReportsKpiCardProps) {
  const toneClass =
    comparison?.tone === "positive"
      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
      : comparison?.tone === "negative"
        ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
        : "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300";

  const Wrapper = onClick ? "button" : "div";

  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      data-testid={testId}
      className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white p-4 text-right shadow-2xs transition dark:border-[#2F2924] dark:bg-[#1B1815] ${
        onClick
          ? "cursor-pointer hover:border-[#B87A3D] hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-[#B87A3D]/40"
          : ""
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-bold text-[#5C534B] dark:text-stone-400">
            {titleAr}
          </span>
          {badgeAr && (
            <span className="shrink-0 rounded-full border border-[#E6DDD1] bg-[#FAF8F5] px-2 py-0.5 text-[10px] font-bold text-[#7B4C1F] dark:border-stone-700 dark:bg-stone-800 dark:text-amber-300">
              {badgeAr}
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
          <span
            dir="ltr"
            className="font-mono text-2xl font-extrabold tracking-tight text-[#171412] dark:text-stone-100"
          >
            {valueAr}
          </span>
          {unitAr && (
            <span className="text-xs font-semibold text-[#5C534B] dark:text-stone-400">
              {unitAr}
            </span>
          )}
        </div>
      </div>

      {comparisonEnabled && comparison && (
        <div className="mt-3 space-y-1.5 border-t border-[#E6DDD1]/70 pt-2.5 dark:border-stone-800">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${toneClass}`}
            >
              {comparison.direction === "up" && (
                <ArrowUpRight className="h-3.5 w-3.5" />
              )}
              {comparison.direction === "down" && (
                <ArrowDownRight className="h-3.5 w-3.5" />
              )}
              {(comparison.direction === "flat" ||
                comparison.direction === "na") && (
                <Minus className="h-3.5 w-3.5" />
              )}
              {comparison.percentChange !== null ? (
                <span dir="ltr" className="font-mono">
                  {comparison.percentChange > 0
                    ? `+${comparison.percentChange}%`
                    : `${comparison.percentChange}%`}
                </span>
              ) : comparison.isPreviousZero ? (
                <span>فترة سابقة صفرية</span>
              ) : (
                <span>غير قابل للحساب</span>
              )}
            </span>

            {comparison.previous !== null && (
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                السابق:{" "}
                <strong dir="ltr" className="font-mono text-[#221E1B] dark:text-stone-200">
                  {comparison.previous.toLocaleString("en-US")}
                </strong>
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-[#5C534B] dark:text-stone-400">
            {comparison.interpretationAr}
          </p>
        </div>
      )}

      {subtitleAr && (!comparisonEnabled || !comparison) && (
        <p className="mt-2.5 border-t border-[#E6DDD1]/70 pt-2 text-[11px] leading-relaxed text-[#5C534B] dark:border-stone-800 dark:text-stone-400">
          {subtitleAr}
        </p>
      )}
    </Wrapper>
  );
}
