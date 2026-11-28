import React from "react";
import { cn } from "@/lib/cn";

interface SindeanLogoProps {
  variant?: "dark" | "light";
  className?: string;
}

export function SindeanLogo({
  variant = "dark",
  className,
}: SindeanLogoProps) {
  const isLight = variant === "light";

  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <svg
        width="40"
        height="40"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="36"
          height="36"
          rx="8"
          fill={isLight ? "#221E1B" : "#171412"}
          stroke="#B87A3D"
          strokeWidth="1.5"
        />
        {/* Architectural double-frame door portal motif */}
        <path
          d="M11 31V11.5C11 10.6716 11.6716 10 12.5 10H27.5C28.3284 10 29 10.6716 29 11.5V31"
          stroke="#FAF8F5"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M15.5 31V14.5H24.5V31"
          stroke="#D19A5E"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Precision bronze door handle accent */}
        <line
          x1="21.5"
          y1="21"
          x2="21.5"
          y2="25"
          stroke="#FAF8F5"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display text-lg font-bold tracking-tight",
            isLight ? "text-stone-alabaster" : "text-oak-ink"
          )}
        >
          سنديان
        </span>
        <span
          className={cn(
            "font-mono text-[10px] font-semibold tracking-[0.22em] uppercase mt-1 whitespace-nowrap",
            isLight ? "text-bronze-400" : "text-bronze-600"
          )}
        >
          SINDEAN WPC
        </span>
      </div>
    </div>
  );
}
