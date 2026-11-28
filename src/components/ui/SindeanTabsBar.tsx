"use client";

import React from "react";
import { cn } from "@/lib/cn";

export interface SindeanTabItem<T extends string = string> {
  key: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  badgeTone?: "neutral" | "danger" | "warning" | "emerald" | "bronze";
  testId?: string;
  disabled?: boolean;
}

export interface SindeanTabsBarProps<T extends string = string> {
  items: ReadonlyArray<SindeanTabItem<T>>;
  activeKey: T;
  onChange: (key: T) => void;
  ariaLabel: string;
  /** Emerald primary active pill (default) or Charcoal executive variant */
  variant?: "emerald" | "charcoal";
  /** Optional controls placed at the end of the bar (e.g. view toggles) */
  endSlot?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

export function SindeanTabsBar<T extends string = string>({
  items,
  activeKey,
  onChange,
  ariaLabel,
  variant = "emerald",
  endSlot,
  className,
  "data-testid": testId,
}: SindeanTabsBarProps<T>) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "flex flex-col gap-2 rounded-2xl border border-[#E3D9CB] bg-white p-1.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between dark:border-[#2F2924] dark:bg-[#1B1815]",
        className
      )}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="sindean-surface-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0"
      >
        {items.map((tab) => {
          const isActive = tab.key === activeKey;
          const activeCls =
            variant === "charcoal"
              ? "bg-[#171412] text-white shadow-xs dark:bg-[#B87A3D] dark:text-white"
              : "bg-[#0E6B4E] text-white shadow-xs dark:bg-[#0E6B4E] dark:text-white";

          const badgeCls = isActive
            ? "bg-white/20 text-white"
            : tab.badgeTone === "danger"
              ? "bg-rose-600 text-white"
              : tab.badgeTone === "warning"
                ? "bg-amber-500/20 text-amber-900 dark:text-amber-200"
                : tab.badgeTone === "emerald"
                  ? "bg-emerald-500/15 text-[#0E6B4E] dark:text-emerald-300"
                  : tab.badgeTone === "bronze"
                    ? "bg-[#B87A3D]/20 text-[#8F5823] dark:text-[#F0C997]"
                    : "bg-[#EFE8DD] text-[#5C534B] dark:bg-stone-800 dark:text-stone-300";

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={tab.disabled}
              data-testid={tab.testId}
              onClick={() => onChange(tab.key)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer disabled:opacity-50",
                isActive
                  ? activeCls
                  : "text-[#5C534B] hover:bg-[#FAF8F5] hover:text-[#171412] dark:text-stone-300 dark:hover:bg-[#26211D] dark:hover:text-white"
              )}
            >
              {tab.icon && <span className="shrink-0">{tab.icon}</span>}
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge !== null && (
                <span
                  dir="ltr"
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none tabular-nums",
                    badgeCls
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {endSlot && (
        <div className="flex shrink-0 items-center gap-1.5 border-t border-[#EAE2D6] pt-1.5 sm:border-t-0 sm:border-r sm:pt-0 sm:pr-2 dark:border-[#2F2924]">
          {endSlot}
        </div>
      )}
    </div>
  );
}
