"use client";

import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";

export type SindeanToastTone = "success" | "warn" | "error" | "info";

export interface SindeanToastProps {
  message: React.ReactNode;
  tone?: SindeanToastTone;
  onClose?: () => void;
  testId?: string;
  className?: string;
}

const TONE_CLS: Record<SindeanToastTone, string> = {
  success:
    "border-emerald-400/75 bg-emerald-50/95 text-emerald-950 dark:border-emerald-700/80 dark:bg-emerald-950/95 dark:text-emerald-100",
  warn:
    "border-amber-400/75 bg-amber-50/95 text-amber-950 dark:border-amber-700/80 dark:bg-amber-950/95 dark:text-amber-100",
  error:
    "border-rose-400/75 bg-rose-50/95 text-rose-950 dark:border-rose-700/80 dark:bg-rose-950/95 dark:text-rose-100",
  info:
    "border-[#B87A3D]/60 bg-[#FAF8F5]/95 text-[#171412] dark:border-[#D19A5E]/60 dark:bg-[#221E1B]/95 dark:text-stone-100",
};

function renderToneIcon(tone: SindeanToastTone) {
  switch (tone) {
    case "success":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E6B4E] dark:text-emerald-400" />;
    case "warn":
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />;
    case "error":
      return <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />;
    case "info":
      return <Info className="h-4 w-4 shrink-0 text-[#B87A3D] dark:text-[#D19A5E]" />;
  }
}

/**
 * Zero-layout-shift floating notification toast positioned at the bottom-end corner
 * (bottom-left in RTL) so operational boards and headers never jump vertically.
 */
export function SindeanToast({
  message,
  tone = "success",
  onClose,
  testId,
  className,
}: SindeanToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={cn(
        "no-print fixed bottom-5 left-5 z-50 flex max-w-[min(28rem,calc(100vw-2rem))] items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-extrabold shadow-xl backdrop-blur-md sindean-fade-in",
        TONE_CLS[tone],
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {renderToneIcon(tone)}
        <span className="leading-relaxed">{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق الإشعار"
          className="shrink-0 rounded-lg p-1 opacity-75 transition hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
