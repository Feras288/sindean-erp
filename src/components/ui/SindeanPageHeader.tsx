"use client";

import React from "react";
import { cn } from "@/lib/cn";

export interface SindeanPageHeaderProps {
  /** Main H1 title */
  title: React.ReactNode;
  /** Optional subtitle/description beneath H1 */
  description?: React.ReactNode;
  /** Optional bronze governance/policy notice line */
  notice?: React.ReactNode;
  /** Optional eyebrow badge/pill rendered above the title */
  eyebrow?: React.ReactNode;
  /** Optional inline badge(s) next to H1 (count pill, active role chip, etc.) */
  badges?: React.ReactNode;
  /** Primary & secondary actions aligned to the left (RTL end) */
  actions?: React.ReactNode;
  /** Optional extra bottom strip inside the header card */
  footer?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

export function SindeanPageHeader({
  title,
  description,
  notice,
  eyebrow,
  badges,
  actions,
  footer,
  className,
  "data-testid": testId,
}: SindeanPageHeaderProps) {
  return (
    <section
      data-testid={testId}
      className={cn(
        "rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-2xs transition-colors sm:p-5 dark:border-[#2F2924] dark:bg-[#1B1815]",
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3.5">
        <div className="min-w-[260px] flex-1 space-y-1">
          {eyebrow && (
            <div className="flex flex-wrap items-center gap-2">{eyebrow}</div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-[#171412] sm:text-2xl dark:text-white">
              {title}
            </h1>
            {badges}
          </div>
          {description && (
            <p className="text-xs leading-relaxed text-[#5C534B] sm:text-[13px] dark:text-stone-300">
              {description}
            </p>
          )}
          {notice && (
            <p className="pt-0.5 text-[11px] font-semibold leading-relaxed text-[#99612B] dark:text-[#E5B176]">
              {notice}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {actions}
          </div>
        )}
      </div>

      {footer && (
        <div className="mt-3.5 border-t border-[#EAE2D6] pt-3 dark:border-[#2F2924]">
          {footer}
        </div>
      )}
    </section>
  );
}
