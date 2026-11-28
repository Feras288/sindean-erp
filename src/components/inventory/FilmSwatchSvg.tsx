"use client";

import React from "react";
import type { FilmVisualPattern } from "@/domain/inventory/types";

interface FilmSwatchSvgProps {
  pattern: FilmVisualPattern;
  finishNameAr: string;
  finishSku: string;
  className?: string;
}

/**
 * Pure inline SVG decorative finish material swatches (ZERO external images).
 * Visually distinguishes woodgrain films (oak, teak, dark walnut) from smooth matte solid finishes.
 */
export function FilmSwatchSvg({
  pattern,
  finishNameAr,
  finishSku,
  className = "h-36 w-full",
}: FilmSwatchSvgProps) {
  const uid = `swatch-${pattern}-${finishSku.replace(/[^a-zA-Z0-9]/g, "")}`;

  if (pattern === "solid_white") {
    return (
      <svg
        viewBox="0 0 320 140"
        className={className}
        role="img"
        aria-label={`عينة تشطيب ${finishNameAr}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FDFCFA" />
            <stop offset="55%" stopColor="#F4F1EB" />
            <stop offset="100%" stopColor="#E9E4DA" />
          </linearGradient>
          <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#D6CFC2" stopOpacity="0.22" />
          </linearGradient>
        </defs>
        <rect width="320" height="140" fill={`url(#${uid}-bg)`} />
        <rect width="320" height="140" fill={`url(#${uid}-sheen)`} />
        {/* Subtle matte architectural surface micro-bevel */}
        <path
          d="M0 112 L320 82 L320 140 L0 140 Z"
          fill="#EAE5DC"
          opacity="0.45"
        />
        <line x1="18" y1="24" x2="112" y2="24" stroke="#DED8CC" strokeWidth="1.2" />
        <line x1="18" y1="30" x2="74" y2="30" stroke="#E5DFD5" strokeWidth="1" />
      </svg>
    );
  }

  if (pattern === "solid_charcoal") {
    return (
      <svg
        viewBox="0 0 320 140"
        className={className}
        role="img"
        aria-label={`عينة تشطيب ${finishNameAr}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#565B63" />
            <stop offset="50%" stopColor="#3E4249" />
            <stop offset="100%" stopColor="#282B30" />
          </linearGradient>
          <linearGradient id={`${uid}-matte`} x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
            <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        <rect width="320" height="140" fill={`url(#${uid}-bg)`} />
        <rect width="320" height="140" fill={`url(#${uid}-matte)`} />
        {/* Clean dark matte slate diagonal reflection */}
        <polygon points="0,0 145,0 85,140 0,140" fill="#636872" opacity="0.22" />
        <line x1="20" y1="116" x2="140" y2="116" stroke="#707682" strokeOpacity="0.35" strokeWidth="1" />
      </svg>
    );
  }

  if (pattern === "wood_light_oak") {
    return (
      <svg
        viewBox="0 0 320 140"
        className={className}
        role="img"
        aria-label={`عينة تشطيب ${finishNameAr}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`${uid}-base`} x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#DFBE92" />
            <stop offset="45%" stopColor="#D1AA78" />
            <stop offset="100%" stopColor="#C19763" />
          </linearGradient>
        </defs>
        <rect width="320" height="140" fill={`url(#${uid}-base)`} />
        {/* Light oak fine flowing horizontal grain & cathedral curves */}
        <g fill="none" stroke="#A67C49" strokeLinecap="round" opacity="0.55">
          <path d="M-10 12 C60 6, 140 18, 220 11 C265 7, 295 14, 330 10" strokeWidth="1.6" />
          <path d="M-10 26 C70 20, 130 34, 210 24 C265 18, 300 28, 330 22" strokeWidth="1.2" />
          <path d="M-10 42 C55 36, 120 50, 195 39 C250 31, 290 44, 330 38" strokeWidth="2.1" />
          <path d="M-10 58 C80 49, 145 69, 235 56 C278 50, 305 60, 330 55" strokeWidth="1.4" />
          <path d="M-10 74 C60 66, 128 84, 205 72 C260 64, 298 78, 330 72" strokeWidth="2.4" />
          <path d="M-10 92 C72 86, 150 101, 230 89 C275 83, 305 95, 330 90" strokeWidth="1.3" />
          <path d="M-10 108 C65 102, 138 117, 218 106 C268 100, 300 112, 330 107" strokeWidth="1.9" />
          <path d="M-10 126 C85 119, 165 133, 250 123 C286 119, 310 128, 330 124" strokeWidth="1.5" />
        </g>
        {/* Subtle oak knot ellipse */}
        <ellipse cx="215" cy="72" rx="28" ry="6" fill="none" stroke="#9B703E" strokeWidth="1.2" opacity="0.45" />
        <ellipse cx="215" cy="72" rx="14" ry="2.8" fill="#B18652" opacity="0.35" />
      </svg>
    );
  }

  if (pattern === "wood_natural_teak") {
    return (
      <svg
        viewBox="0 0 320 140"
        className={className}
        role="img"
        aria-label={`عينة تشطيب ${finishNameAr}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`${uid}-base`} x1="0" y1="0" x2="1" y2="0.3">
            <stop offset="0%" stopColor="#B87F4B" />
            <stop offset="50%" stopColor="#9D6839" />
            <stop offset="100%" stopColor="#85542A" />
          </linearGradient>
        </defs>
        <rect width="320" height="140" fill={`url(#${uid}-base)`} />
        {/* Rich teak elongated longitudinal veins */}
        <g fill="none" stroke="#683D1A" strokeLinecap="round" opacity="0.65">
          <path d="M-10 14 Q90 4, 180 18 T330 12" strokeWidth="2.8" />
          <path d="M-10 30 Q110 24, 210 35 T330 28" strokeWidth="1.5" />
          <path d="M-10 47 Q80 39, 170 54 T330 46" strokeWidth="3.2" />
          <path d="M-10 64 Q120 56, 220 71 T330 62" strokeWidth="1.8" />
          <path d="M-10 82 Q75 74, 165 89 T330 80" strokeWidth="3.0" />
          <path d="M-10 100 Q115 92, 215 107 T330 98" strokeWidth="1.7" />
          <path d="M-10 118 Q95 110, 195 125 T330 116" strokeWidth="2.6" />
          <path d="M-10 133 Q125 127, 235 137 T330 131" strokeWidth="1.5" />
        </g>
        <g fill="none" stroke="#D19A64" opacity="0.28">
          <path d="M-10 22 Q100 14, 200 26 T330 20" strokeWidth="1.4" />
          <path d="M-10 73 Q95 65, 190 79 T330 71" strokeWidth="1.6" />
          <path d="M-10 109 Q110 101, 210 115 T330 108" strokeWidth="1.2" />
        </g>
      </svg>
    );
  }

  // wood_dark_walnut
  return (
    <svg
      viewBox="0 0 320 140"
      className={className}
      role="img"
      aria-label={`عينة تشطيب ${finishNameAr}`}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={`${uid}-base`} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stopColor="#63422F" />
          <stop offset="50%" stopColor="#4A2F1F" />
          <stop offset="100%" stopColor="#352014" />
        </linearGradient>
      </defs>
      <rect width="320" height="140" fill={`url(#${uid}-base)`} />
      {/* Deep dark walnut bold bands & fine espresso grain */}
      <g fill="none" stroke="#22130B" strokeLinecap="round" opacity="0.78">
        <path d="M-10 10 C75 2, 145 22, 235 12 C278 7, 305 16, 330 11" strokeWidth="3.2" />
        <path d="M-10 28 C60 22, 130 38, 210 27 C268 19, 302 32, 330 26" strokeWidth="2.0" />
        <path d="M-10 48 C85 37, 165 62, 250 47 C288 41, 310 52, 330 46" strokeWidth="3.6" />
        <path d="M-10 68 C70 60, 140 78, 225 66 C272 60, 304 71, 330 66" strokeWidth="2.2" />
        <path d="M-10 88 C80 79, 155 100, 240 86 C282 80, 308 92, 330 87" strokeWidth="3.4" />
        <path d="M-10 109 C65 101, 138 121, 220 108 C270 101, 302 114, 330 109" strokeWidth="2.4" />
        <path d="M-10 128 C82 121, 158 136, 244 126 C285 121, 310 131, 330 127" strokeWidth="3.0" />
      </g>
      <g fill="none" stroke="#855E45" opacity="0.32">
        <path d="M-10 38 C75 30, 150 48, 235 37 T330 38" strokeWidth="1.3" />
        <path d="M-10 98 C75 90, 150 109, 235 97 T330 98" strokeWidth="1.4" />
      </g>
    </svg>
  );
}
