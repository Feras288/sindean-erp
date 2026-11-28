"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SindeanDataTableFrameProps {
  /** Optional header title shown above the table */
  title?: React.ReactNode;
  /** Optional subtitle below the title */
  subtitle?: React.ReactNode;
  /** Optional count/status badge next to title */
  badge?: React.ReactNode;
  /** Optional right/end toolbar controls (filters, buttons, toggles) */
  toolbar?: React.ReactNode;
  /** The table element itself */
  children: React.ReactNode;
  /** Optional footer strip (pagination, legend, totals) */
  footer?: React.ReactNode;
  /** Show subtle horizontal scroll cue whenever table overflows horizontally (default true) */
  showScrollCue?: boolean;
  className?: string;
  scrollContainerClassName?: string;
  "data-testid"?: string;
}

export function SindeanDataTableFrame({
  title,
  subtitle,
  badge,
  toolbar,
  children,
  footer,
  showScrollCue = true,
  className,
  scrollContainerClassName,
  "data-testid": testId,
}: SindeanDataTableFrameProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollMore, setCanScrollMore] = useState(false);

  const measureOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const overflow = el.scrollWidth - el.clientWidth > 6;
    setHasOverflow(overflow);
    if (!overflow) {
      setCanScrollMore(false);
      return;
    }
    // Works reliably across RTL browsers (negative or positive scrollLeft)
    const scrolledDistance = Math.abs(el.scrollLeft);
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollMore(scrolledDistance < maxScroll - 8);
  }, []);

  useEffect(() => {
    measureOverflow();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureOverflow());
    observer.observe(el);
    window.addEventListener("resize", measureOverflow);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureOverflow);
    };
  }, [measureOverflow, children]);

  const handleNudgeScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    // In RTL, scrolling left is negative delta in modern Chromium/Firefox/Safari
    el.scrollBy({ left: -260, behavior: "smooth" });
  };

  return (
    <section
      data-testid={testId}
      className={cn(
        "overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xs transition-colors dark:border-[#2F2924] dark:bg-[#1B1815]",
        className
      )}
    >
      {(title || toolbar || (showScrollCue && hasOverflow)) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EAE2D6] px-4 py-3 dark:border-[#2F2924]">
          <div className="min-w-0">
            {title && (
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-extrabold text-[#171412] sm:text-base dark:text-stone-100">
                  {title}
                </h2>
                {badge}
              </div>
            )}
            {subtitle && (
              <p className="mt-0.5 text-[11.5px] text-[#5C534B] dark:text-stone-400">
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showScrollCue && hasOverflow && canScrollMore && (
              <button
                type="button"
                onClick={handleNudgeScroll}
                data-testid="table-scroll-cue"
                className="inline-flex items-center gap-1 rounded-full border border-[#D19A5E]/60 bg-[#FAF6F0] px-2.5 py-1 text-[10.5px] font-bold text-[#8F5823] transition hover:bg-[#F3E9DB] dark:border-[#B87A3D]/50 dark:bg-[#241E18] dark:text-[#E5B176] cursor-pointer"
              >
                <span>أعمدة إضافية</span>
                <ArrowLeft className="h-3 w-3" />
              </button>
            )}
            {toolbar}
          </div>
        </div>
      )}

      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={measureOverflow}
          className={cn(
            "sindean-surface-scroll w-full overflow-x-auto",
            scrollContainerClassName
          )}
        >
          {children}
        </div>

        {/* Subtle RTL left-edge scroll shadow cue when columns extend past viewport */}
        {showScrollCue && hasOverflow && canScrollMore && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#171412]/10 to-transparent dark:from-black/35"
          />
        )}
      </div>

      {footer && (
        <div className="border-t border-[#EAE2D6] bg-[#FAF8F5]/70 px-4 py-2.5 text-xs dark:border-[#2F2924] dark:bg-[#151210]">
          {footer}
        </div>
      )}
    </section>
  );
}
