"use client";

import React, { useEffect, useState } from "react";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import type { Locale } from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface ProgressiveDoorCanvasProps {
  locale: Locale;
}

interface AssemblyStage {
  step: number;
  label: { ar: string; en: string };
  spec: { ar: string; en: string };
}

const ASSEMBLY_STAGES: AssemblyStage[] = [
  {
    step: 1,
    label: { ar: "هيكل الباب", en: "Core Structure" },
    spec: { ar: "مركب WPC شبكي 45 مم", en: "45mm WPC Truss Core" },
  },
  {
    step: 2,
    label: { ar: "طبقة التشطيب", en: "Surface Finish" },
    spec: { ar: "قشرة سنديان طبيعي SND-01", en: "Natural Oak Film SND-01" },
  },
  {
    step: 3,
    label: { ar: "الحلق", en: "WPC Frame" },
    spec: { ar: "حلق WPC مقاوم للماء + ربل EPDM", en: "Waterproof Jamb + EPDM Seal" },
  },
  {
    step: 4,
    label: { ar: "البرواز", en: "Architrave & Lock" },
    spec: { ar: "براويز مشطوفة + قفل مغناطيسي", en: "Mitered Trim + Magnetic Lock" },
  },
];

export function ProgressiveDoorCanvas({ locale }: ProgressiveDoorCanvasProps) {
  const [stage, setStage] = useState<number>(4);
  const [manualPinned, setManualPinned] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => {
      const prefersReduced = media.matches;
      setReducedMotion(prefersReduced);
      if (prefersReduced) {
        setStage(4);
      } else {
        setStage(1);
      }
    };
    syncPreference();
    media.addEventListener("change", syncPreference);
    return () => media.removeEventListener("change", syncPreference);
  }, []);

  useEffect(() => {
    if (reducedMotion || manualPinned) return;
    const interval = window.setInterval(() => {
      setStage((prev) => (prev >= 4 ? 1 : prev + 1));
    }, 2600);
    return () => window.clearInterval(interval);
  }, [reducedMotion, manualPinned]);

  const activeStageMeta = ASSEMBLY_STAGES[stage - 1] ?? ASSEMBLY_STAGES[3]!;

  return (
    <div
      data-testid="login-visual-stage"
      className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#14110F] px-8 py-8 text-stone-alabaster xl:px-12 xl:py-10"
    >
      {/* Architectural Drafting Grid & Warm Ambient Spotlight */}
      <div className="architectural-grid pointer-events-none absolute inset-0 opacity-35" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-bronze-500/12 blur-3xl"
      />

      {/* Top Brand Header */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <SindeanLogo variant="light" />
        <span className="rounded-full border border-white/12 bg-white/6 px-3.5 py-1.5 text-[11px] font-medium text-stone-sand/85">
          {locale === "ar"
            ? "مصنع سنديان لأبواب WPC — الرياض"
            : "SINDEAN WPC Factory — Riyadh"}
        </span>
      </div>

      {/* Center Stage: Progressive WPC Door SVG Assembly */}
      <div className="relative z-10 my-auto flex flex-col items-center py-3">
        <div className="relative w-full max-w-[285px] xl:max-w-[310px]">
          {/* Subtle Telemetry Top Bar */}
          <div className="mb-3 flex items-center justify-between font-mono text-[10px] text-stone-sand/65">
            <span dir="ltr">900 × 2100 mm • WPC-45</span>
            <span className="text-bronze-400">
              0{stage} / 04 — {activeStageMeta.label[locale]}
            </span>
          </div>

          <svg
            viewBox="0 0 340 430"
            direction="ltr"
            role="img"
            aria-label={
              locale === "ar"
                ? "رسم هندسي تفاعلي لباب WPC سنديان يتشكل تدريجياً عبر أربع مراحل"
                : "Interactive engineering schematic of a SINDEAN WPC door assembling across four stages"
            }
            className="w-full h-auto drop-shadow-[0_24px_48px_rgba(0,0,0,0.65)]"
          >
            <defs>
              <linearGradient id="sindeanOakSkin" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#C89B67" />
                <stop offset="52%" stopColor="#A67847" />
                <stop offset="100%" stopColor="#7C542D" />
              </linearGradient>
              <linearGradient id="sindeanJambGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5C4128" />
                <stop offset="100%" stopColor="#3B2818" />
              </linearGradient>
              <linearGradient id="sindeanTrimGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8A613A" />
                <stop offset="100%" stopColor="#4F351F" />
              </linearGradient>
              <linearGradient id="sindeanBronzeHandle" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#E6BA82" />
                <stop offset="100%" stopColor="#9B6A37" />
              </linearGradient>
              <pattern
                id="sindeanGrain"
                width="16"
                height="60"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M4 0 V60 M11 0 V60"
                  stroke="#3E2511"
                  strokeOpacity="0.16"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            {/* Architectural Drafting Dimension Guides (Always Visible) */}
            <g opacity="0.72">
              {/* Width 900 mm */}
              <line x1="82" y1="24" x2="258" y2="24" stroke="#B87A3D" strokeWidth="1" />
              <line x1="82" y1="18" x2="82" y2="30" stroke="#B87A3D" strokeWidth="1" />
              <line x1="258" y1="18" x2="258" y2="30" stroke="#B87A3D" strokeWidth="1" />
              <text
                x="170"
                y="17"
                textAnchor="middle"
                fill="#D19A5E"
                fontSize="10"
                fontFamily="monospace"
                fontWeight="600"
              >
                900 mm
              </text>

              {/* Height 2100 mm */}
              <line x1="34" y1="48" x2="34" y2="394" stroke="#B87A3D" strokeWidth="1" />
              <line x1="28" y1="48" x2="40" y2="48" stroke="#B87A3D" strokeWidth="1" />
              <line x1="28" y1="394" x2="40" y2="394" stroke="#B87A3D" strokeWidth="1" />
              <text
                x="23"
                y="222"
                textAnchor="middle"
                fill="#D19A5E"
                fontSize="10"
                fontFamily="monospace"
                fontWeight="600"
                transform="rotate(-90 23 222)"
              >
                2100 mm
              </text>
            </g>

            {/* Floor Datum Line */}
            <line
              x1="46"
              y1="396"
              x2="294"
              y2="396"
              stroke="#FAF8F5"
              strokeOpacity="0.35"
              strokeWidth="1.5"
            />

            {/* STAGE 4: Outer Mitered Architrave Trim (البرواز) */}
            <g
              className="transition-all duration-700 ease-out"
              style={{
                opacity: stage >= 4 ? 1 : 0,
                transform: stage >= 4 ? "scale(1)" : "scale(1.03)",
                transformOrigin: "170px 220px",
              }}
            >
              <rect
                x="58"
                y="34"
                width="224"
                height="362"
                rx="3"
                fill="url(#sindeanTrimGrad)"
                stroke="#D19A5E"
                strokeOpacity="0.45"
                strokeWidth="1.2"
              />
              {/* 45-degree miter corner drafting lines */}
              <line x1="58" y1="34" x2="72" y2="48" stroke="#14110F" strokeOpacity="0.55" strokeWidth="1.2" />
              <line x1="282" y1="34" x2="268" y2="48" stroke="#14110F" strokeOpacity="0.55" strokeWidth="1.2" />
            </g>

            {/* STAGE 3: Structural WPC Frame / Jamb & EPDM Gasket (الحلق) */}
            <g
              className="transition-all duration-700 ease-out"
              style={{
                opacity: stage >= 3 ? 1 : 0,
              }}
            >
              <rect
                x="70"
                y="42"
                width="200"
                height="354"
                fill="url(#sindeanJambGrad)"
                stroke="#D19A5E"
                strokeOpacity="0.55"
                strokeWidth="1.2"
              />
              {/* Emerald EPDM Acoustic Perimeter Seal */}
              <rect
                x="78"
                y="46"
                width="184"
                height="348"
                fill="none"
                stroke="#10B981"
                strokeOpacity="0.65"
                strokeWidth="1.4"
                strokeDasharray="4 2"
              />
            </g>

            {/* STAGE 1: Core Door Structure Wireframe & Internal WPC Truss (هيكل الباب) */}
            <g
              className="transition-opacity duration-700 ease-out"
              style={{ opacity: stage >= 1 ? 1 : 0 }}
            >
              <rect
                x="82"
                y="50"
                width="176"
                height="344"
                fill="#1D1916"
                stroke="#D19A5E"
                strokeWidth="1.6"
              />
              {/* Internal Structural WPC Cellular Ribs */}
              <g stroke="#B87A3D" strokeOpacity="0.42" strokeWidth="1">
                <line x1="112" y1="50" x2="112" y2="394" />
                <line x1="142" y1="50" x2="142" y2="394" />
                <line x1="170" y1="50" x2="170" y2="394" />
                <line x1="198" y1="50" x2="198" y2="394" />
                <line x1="228" y1="50" x2="228" y2="394" />
                <line x1="82" y1="118" x2="258" y2="118" strokeDasharray="3 3" />
                <line x1="82" y1="222" x2="258" y2="222" strokeDasharray="3 3" />
                <line x1="82" y1="326" x2="258" y2="326" strokeDasharray="3 3" />
              </g>
              {/* Lock Block Structural Reinforcement */}
              <rect
                x="220"
                y="196"
                width="34"
                height="62"
                fill="#B87A3D"
                fillOpacity="0.18"
                stroke="#D19A5E"
                strokeDasharray="2 2"
                strokeWidth="1"
              />
            </g>

            {/* STAGE 2: WPC Wood-Grain Surface Finish & Architectural Panels (طبقة التشطيب) */}
            <g
              className="transition-all duration-700 ease-out"
              style={{
                opacity: stage >= 2 ? 1 : 0,
              }}
            >
              <rect
                x="82"
                y="50"
                width="176"
                height="344"
                fill="url(#sindeanOakSkin)"
              />
              <rect
                x="82"
                y="50"
                width="176"
                height="344"
                fill="url(#sindeanGrain)"
              />
              {/* Modern Architectural Recessed Panel Geometry */}
              <rect
                x="104"
                y="74"
                width="132"
                height="128"
                rx="2"
                fill="none"
                stroke="#3A2312"
                strokeOpacity="0.4"
                strokeWidth="2.4"
              />
              <rect
                x="104"
                y="222"
                width="132"
                height="144"
                rx="2"
                fill="none"
                stroke="#3A2312"
                strokeOpacity="0.4"
                strokeWidth="2.4"
              />
              {/* Subtle vertical brushed brass accent line */}
              <rect
                x="118"
                y="50"
                width="2.5"
                height="344"
                fill="#E6BA82"
                opacity="0.7"
              />
            </g>

            {/* STAGE 4 Details: Italian Magnetic Lever Handle & Key Escutcheon */}
            <g
              className="transition-all duration-700 ease-out"
              style={{
                opacity: stage >= 4 ? 1 : 0,
                transform: stage >= 4 ? "translateX(0)" : "translateX(6px)",
              }}
            >
              <circle cx="236" cy="224" r="6.5" fill="url(#sindeanBronzeHandle)" />
              <rect
                x="204"
                y="220.5"
                width="35"
                height="7"
                rx="3.5"
                fill="url(#sindeanBronzeHandle)"
              />
              <circle cx="236" cy="248" r="4.5" fill="url(#sindeanBronzeHandle)" opacity="0.92" />
              {/* Concealed Hinge Precision Markers */}
              <rect x="81" y="96" width="3" height="22" fill="#E6BA82" opacity="0.85" />
              <rect x="81" y="210" width="3" height="22" fill="#E6BA82" opacity="0.85" />
              <rect x="81" y="328" width="3" height="22" fill="#E6BA82" opacity="0.85" />
            </g>
          </svg>
        </div>

        {/* Interactive 4-Layer Stage Indicators */}
        <div
          role="group"
          aria-label={locale === "ar" ? "مراحل تكوين الباب" : "Door assembly stages"}
          className="mt-5 grid w-full max-w-md grid-cols-4 gap-2"
        >
          {ASSEMBLY_STAGES.map((item) => {
            const isActive = stage === item.step;
            const isCompleted = stage > item.step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => {
                  setStage(item.step);
                  setManualPinned(true);
                }}
                aria-pressed={isActive}
                className={cn(
                  "rounded-xl border px-2 py-2 text-center transition-all cursor-pointer",
                  isActive
                    ? "border-bronze-400 bg-bronze-500/20 text-white shadow-sm"
                    : isCompleted
                      ? "border-emerald-bright/30 bg-emerald-industrial/15 text-emerald-100"
                      : "border-white/10 bg-white/4 text-stone-sand/65 hover:border-white/25 hover:text-white"
                )}
              >
                <div className="font-mono text-[10px] font-bold text-bronze-400">
                  0{item.step}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold leading-tight">
                  {item.label[locale]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Core Brand Statement */}
      <div className="relative z-10 border-t border-white/10 pt-5 space-y-1.5">
        <h2 className="font-display text-2xl font-bold text-white xl:text-3xl">
          {locale === "ar"
            ? "كل باب، من الطلب إلى التسليم"
            : "Every Door, From Order to Delivery"}
        </h2>
        <p className="text-xs sm:text-sm text-stone-sand/80 leading-relaxed max-w-md">
          {locale === "ar"
            ? "منصة واحدة لتنظيم الطلبات وتنسيق الإنتاج ومتابعة كل مرحلة بدقة."
            : "One unified manufacturing platform to validate specs, coordinate production, and track every door unit."}
        </p>
      </div>
    </div>
  );
}
