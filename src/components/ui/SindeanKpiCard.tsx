"use client";

import React from "react";
import { cn } from "@/lib/cn";

export type SindeanKpiTone =
  | "neutral"
  | "emerald"
  | "bronze"
  | "warning"
  | "danger"
  | "info"
  | "purple"
  | "teal";

export interface SindeanKpiCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: SindeanKpiTone;
  /** Render value in LTR JetBrains Mono with whitespace-nowrap (default true for numbers/SAR) */
  monoValue?: boolean;
  /** Compact density for dense strips (e.g. 10-card Workflow strip or 4-card Approval meta strip) */
  compact?: boolean;
  /** Highlight card as active filter */
  active?: boolean;
  /** When provided, renders as an interactive accessible <button> */
  onClick?: () => void;
  className?: string;
  "data-testid"?: string;
  valueTestId?: string;
}

const CARD_TONE_CLS: Record<SindeanKpiTone, string> = {
  neutral:
    "border-[#E3D9CB] bg-white hover:border-[#B87A3D] dark:border-[#2F2924] dark:bg-[#1B1815] dark:hover:border-[#D19A5E]",
  emerald:
    "border-emerald-300/80 bg-emerald-50/45 hover:border-[#0E6B4E] dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:hover:border-emerald-600",
  bronze:
    "border-[#D19A5E]/70 bg-[#FAF6F0] hover:border-[#B87A3D] dark:border-[#B87A3D]/40 dark:bg-[#241E18] dark:hover:border-[#D19A5E]",
  warning:
    "border-amber-300/85 bg-amber-50/55 hover:border-amber-500 dark:border-amber-900/60 dark:bg-amber-950/25 dark:hover:border-amber-600",
  danger:
    "border-rose-300/85 bg-rose-50/55 hover:border-rose-500 dark:border-rose-900/60 dark:bg-rose-950/25 dark:hover:border-rose-600",
  info:
    "border-sky-300/80 bg-sky-50/50 hover:border-sky-500 dark:border-sky-900/60 dark:bg-sky-950/25 dark:hover:border-sky-600",
  purple:
    "border-purple-300/80 bg-purple-50/50 hover:border-purple-500 dark:border-purple-900/60 dark:bg-purple-950/25 dark:hover:border-purple-600",
  teal:
    "border-teal-300/80 bg-teal-50/50 hover:border-teal-500 dark:border-teal-900/60 dark:bg-teal-950/25 dark:hover:border-teal-600",
};

const VALUE_TONE_CLS: Record<SindeanKpiTone, string> = {
  neutral: "text-[#171412] dark:text-stone-100",
  emerald: "text-[#0E6B4E] dark:text-emerald-300",
  bronze: "text-[#99612B] dark:text-[#E5B176]",
  warning: "text-amber-800 dark:text-amber-300",
  danger: "text-rose-800 dark:text-rose-300",
  info: "text-sky-800 dark:text-sky-300",
  purple: "text-purple-800 dark:text-purple-300",
  teal: "text-teal-800 dark:text-teal-300",
};

const SUB_TONE_CLS: Record<SindeanKpiTone, string> = {
  neutral: "text-[#5C534B] dark:text-stone-400",
  emerald: "text-[#0E6B4E] dark:text-emerald-400",
  bronze: "text-[#99612B] dark:text-[#D19A5E]",
  warning: "text-amber-800 dark:text-amber-300",
  danger: "text-rose-700 dark:text-rose-300",
  info: "text-sky-700 dark:text-sky-300",
  purple: "text-purple-700 dark:text-purple-300",
  teal: "text-teal-700 dark:text-teal-300",
};

export function SindeanKpiCard({
  label,
  value,
  sublabel,
  badge,
  icon,
  tone = "neutral",
  monoValue = true,
  compact = false,
  active = false,
  onClick,
  className,
  "data-testid": testId,
  valueTestId,
}: SindeanKpiCardProps) {
  const sharedClass = cn(
    "group flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border text-right shadow-2xs transition-all",
    compact ? "p-3" : "p-3.5 sm:p-4",
    CARD_TONE_CLS[tone],
    active &&
      "ring-2 ring-[#0E6B4E] ring-offset-1 ring-offset-[#FAF8F5] dark:ring-emerald-400 dark:ring-offset-[#12100E]",
    onClick && "cursor-pointer active:scale-[0.99]",
    className
  );

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "font-semibold leading-snug text-[#5C534B] dark:text-stone-400",
            compact ? "text-[11px]" : "text-[11.5px]"
          )}
        >
          {label}
        </span>
        {icon && (
          <span className="shrink-0 opacity-80 transition group-hover:opacity-100">
            {icon}
          </span>
        )}
        {!icon && badge && <span className="shrink-0">{badge}</span>}
      </div>

      <div
        dir={monoValue ? "ltr" : undefined}
        data-testid={valueTestId}
        className={cn(
          "mt-1.5 whitespace-nowrap font-extrabold leading-tight tracking-tight",
          monoValue && "font-mono tabular-nums text-right",
          compact ? "text-base sm:text-lg" : "text-xl sm:text-2xl",
          VALUE_TONE_CLS[tone]
        )}
      >
        {value}
      </div>

      {sublabel && (
        <div
          className={cn(
            "mt-1 text-[10.5px] font-medium leading-snug",
            SUB_TONE_CLS[tone]
          )}
        >
          {sublabel}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active || undefined}
        data-testid={testId}
        className={sharedClass}
      >
        {inner}
      </button>
    );
  }

  return (
    <div data-testid={testId} className={sharedClass}>
      {inner}
    </div>
  );
}
