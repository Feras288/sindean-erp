"use client";

import React from "react";
import { cn } from "@/lib/cn";

export type SindeanBadgeTone =
  | "neutral"
  | "emerald"
  | "bronze"
  | "warning"
  | "danger"
  | "info"
  | "purple"
  | "charcoal";

export interface SindeanStatusBadgeProps {
  children: React.ReactNode;
  tone?: SindeanBadgeTone;
  size?: "xs" | "sm";
  dot?: boolean;
  mono?: boolean;
  icon?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
  title?: string;
}

const TONE_STYLES: Record<SindeanBadgeTone, string> = {
  neutral:
    "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300",
  emerald:
    "border-emerald-300/80 bg-emerald-50 text-[#0E6B4E] dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300",
  bronze:
    "border-[#D19A5E]/60 bg-[#B87A3D]/12 text-[#8F5823] dark:border-[#B87A3D]/50 dark:bg-[#B87A3D]/20 dark:text-[#F0C997]",
  warning:
    "border-amber-300/90 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/45 dark:text-amber-300",
  danger:
    "border-rose-300/90 bg-rose-50 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200",
  info:
    "border-sky-300/80 bg-sky-50 text-sky-900 dark:border-sky-800/80 dark:bg-sky-950/45 dark:text-sky-300",
  purple:
    "border-purple-300/80 bg-purple-50 text-purple-900 dark:border-purple-800/80 dark:bg-purple-950/45 dark:text-purple-300",
  charcoal:
    "border-[#2E2823] bg-[#171412] text-[#F2C78C] dark:border-[#3D352E] dark:bg-[#221E1B] dark:text-[#F2C78C]",
};

const DOT_STYLES: Record<SindeanBadgeTone, string> = {
  neutral: "bg-stone-400",
  emerald: "bg-[#0E6B4E] dark:bg-emerald-400",
  bronze: "bg-[#B87A3D] dark:bg-[#D19A5E]",
  warning: "bg-amber-500",
  danger: "bg-rose-600",
  info: "bg-sky-600",
  purple: "bg-purple-600",
  charcoal: "bg-[#D19A5E]",
};

export function SindeanStatusBadge({
  children,
  tone = "neutral",
  size = "sm",
  dot = false,
  mono = false,
  icon,
  className,
  "data-testid": testId,
  title,
}: SindeanStatusBadgeProps) {
  return (
    <span
      data-testid={testId}
      title={title}
      dir={mono ? "ltr" : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-bold leading-none transition-colors",
        size === "xs" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]",
        mono && "font-mono tabular-nums",
        TONE_STYLES[tone],
        className
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_STYLES[tone])}
        />
      )}
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
