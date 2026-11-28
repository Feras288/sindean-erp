"use client";

import React from "react";
import { cn } from "@/lib/cn";

export interface SindeanFormFieldProps {
  label: React.ReactNode;
  hint?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Uniform bottom-aligned form field wrapper for multi-column ERP grids.
 * Keeps adjacent <input>/<select> controls aligned to the exact same baseline
 * even when one Arabic label wraps onto 2 lines (e.g. VAT % in Settings).
 */
export function SindeanFormField({
  label,
  hint,
  htmlFor,
  required = false,
  children,
  className,
}: SindeanFormFieldProps) {
  return (
    <div className={cn("flex h-full flex-col justify-between gap-1.5", className)}>
      <div className="space-y-0.5">
        <label
          htmlFor={htmlFor}
          className="block text-xs font-bold leading-snug text-[#171412] dark:text-stone-200"
        >
          <span>{label}</span>
          {required && (
            <span className="ms-1 text-rose-600 dark:text-rose-400">*</span>
          )}
        </label>
        {hint && (
          <p className="text-[10.5px] leading-snug text-[#5C534B] dark:text-stone-400">
            {hint}
          </p>
        )}
      </div>
      <div>{children}</div>
    </div>
  );
}
