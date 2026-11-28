"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  Cog,
  Layers,
  Package,
  Scissors,
  ShieldCheck,
  Sparkles,
  Truck,
  Wrench,
} from "lucide-react";
import { formatDoorCountAr } from "@/domain/public-tracking/engine";
import type { PublicTrackingViewDto } from "@/domain/public-tracking/types";
import { PublicDoorIllustrationSvg } from "./PublicDoorIllustrationSvg";

interface PublicDoorGroupsSectionProps {
  tracking: PublicTrackingViewDto;
}

function GroupIcon({
  groupId,
  className,
}: {
  groupId: string;
  className?: string;
}) {
  switch (groupId) {
    case "DELIVERED":
      return <Truck className={className} aria-hidden="true" />;
    case "READY":
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case "AWAITING_QC":
      return <ShieldCheck className={className} aria-hidden="true" />;
    case "PACKAGING":
      return <Package className={className} aria-hidden="true" />;
    case "CUTTING":
      return <Scissors className={className} aria-hidden="true" />;
    case "AUTO_LINE":
      return <Cog className={className} aria-hidden="true" />;
    case "FRAMES":
    case "CLADDING":
      return <Layers className={className} aria-hidden="true" />;
    case "IN_PROCESSING":
      return <Wrench className={className} aria-hidden="true" />;
    case "QUEUED_NEXT":
    case "AWAITING_START":
    case "STATUS_UPDATING":
      return <Clock className={className} aria-hidden="true" />;
    default:
      return <Sparkles className={className} aria-hidden="true" />;
  }
}

const GROUP_TONE_STYLES: Record<
  "emerald" | "bronze" | "sky" | "stone",
  {
    border: string;
    iconBg: string;
    badge: string;
  }
> = {
  emerald: {
    border: "border-emerald-industrial/25",
    iconBg: "bg-emerald-industrial/12 text-emerald-industrial",
    badge: "bg-emerald-industrial text-white",
  },
  bronze: {
    border: "border-bronze-400/40",
    iconBg: "bg-bronze-500/12 text-bronze-700",
    badge: "bg-bronze-600 text-white",
  },
  sky: {
    border: "border-sky-200",
    iconBg: "bg-sky-50 text-sky-800",
    badge: "bg-sky-700 text-white",
  },
  stone: {
    border: "border-stone-sand",
    iconBg: "bg-stone-warm text-oak-muted",
    badge: "bg-oak-charcoal text-white",
  },
};

/**
 * Door Progress & Grouped Door Cards Section (Sections 12, 13, 15, 16):
 * - Headline strictly reflects verified QC-passed ready doors (e.g. "7 من أصل 12 باباً جاهزة").
 * - Groups doors without ever duplicating a unit (`sum(groups.count) === totalDoors`).
 * - Renders distinct SVG illustrations per model (FLAT / LINE-H / GLASS-S).
 */
export function PublicDoorGroupsSection({
  tracking,
}: PublicDoorGroupsSectionProps) {
  const clampedPct = Math.max(0, Math.min(100, tracking.readinessPct));

  return (
    <section
      aria-labelledby="door-progress-heading"
      data-testid="public-door-progress-section"
      className="space-y-4"
    >
      {/* Door Progress Summary Card */}
      <div className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2
              id="door-progress-heading"
              className="font-display text-lg font-bold text-oak-ink sm:text-xl"
            >
              تقدم طلبك
            </h2>
            <p
              data-testid="door-progress-headline"
              className="mt-1 font-display text-base font-bold text-emerald-industrial sm:text-lg"
            >
              {tracking.progressHeadlineAr}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-oak-muted sm:text-sm">
              {tracking.progressSubLabelAr}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-industrial/20 bg-emerald-industrial/[0.06] px-4 py-2.5 text-center">
            <span className="block text-[11px] font-semibold text-oak-muted">
              نسبة الجاهزية
            </span>
            <span
              dir="ltr"
              data-testid="door-readiness-pct"
              className="mt-0.5 block font-mono text-2xl font-bold text-emerald-industrial"
            >
              {tracking.readinessPct.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Accessible Progress Bar */}
        <div className="mt-5">
          <div
            role="progressbar"
            aria-valuenow={Math.round(clampedPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`نسبة جاهزية الأبواب ${tracking.readinessPct.toFixed(1)}%`}
            className="h-3 w-full overflow-hidden rounded-full bg-stone-warm"
          >
            <div
              className="h-full rounded-full bg-gradient-to-l from-emerald-industrial to-emerald-bright transition-all duration-500"
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>

        {/* 3 Compact Counters */}
        <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-2xl border border-stone-sand/80 bg-stone-alabaster px-3 py-3 text-center">
            <span className="block text-[11px] font-medium text-oak-muted">
              إجمالي الأبواب
            </span>
            <span
              dir="ltr"
              data-testid="stat-total-doors"
              className="mt-1 block font-mono text-lg font-bold text-oak-ink sm:text-xl"
            >
              {tracking.totalDoors}
            </span>
          </div>

          <div className="rounded-2xl border border-emerald-industrial/20 bg-emerald-industrial/[0.05] px-3 py-3 text-center">
            <span className="block text-[11px] font-medium text-emerald-industrial">
              {tracking.deliveredDoors === tracking.totalDoors &&
              tracking.totalDoors > 0
                ? "تم تسليمها"
                : "أبواب جاهزة"}
            </span>
            <span
              dir="ltr"
              data-testid="stat-ready-doors"
              className="mt-1 block font-mono text-lg font-bold text-emerald-industrial sm:text-xl"
            >
              {tracking.deliveredDoors === tracking.totalDoors &&
              tracking.totalDoors > 0
                ? tracking.deliveredDoors
                : tracking.readyDoors}
            </span>
          </div>

          <div className="rounded-2xl border border-bronze-400/30 bg-bronze-400/[0.07] px-3 py-3 text-center">
            <span className="block text-[11px] font-medium text-bronze-700">
              قيد التجهيز
            </span>
            <span
              dir="ltr"
              data-testid="stat-inprogress-doors"
              className="mt-1 block font-mono text-lg font-bold text-bronze-700 sm:text-xl"
            >
              {tracking.inProgressDoors}
            </span>
          </div>
        </div>
      </div>

      {/* Grouped Door Cards */}
      {tracking.publicDoorGroups.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tracking.publicDoorGroups.map((group) => {
            const toneStyle =
              GROUP_TONE_STYLES[group.tone] ?? GROUP_TONE_STYLES.stone;

            return (
              <article
                key={group.groupId}
                data-testid={`door-group-${group.groupId}`}
                className={`rounded-3xl border bg-white p-5 shadow-xs ${toneStyle.border}`}
              >
                {/* Group Header */}
                <div className="flex items-start justify-between gap-3 border-b border-stone-sand/70 pb-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${toneStyle.iconBg}`}
                    >
                      <GroupIcon groupId={group.groupId} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-oak-ink">
                        {group.publicStageName} — {formatDoorCountAr(group.count)}
                      </h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-oak-muted">
                        {group.publicStageNoteAr}
                      </p>
                    </div>
                  </div>

                  <span
                    dir="ltr"
                    data-testid={`door-group-count-${group.groupId}`}
                    className={`shrink-0 rounded-full px-2.5 py-1 font-mono text-xs font-bold ${toneStyle.badge}`}
                  >
                    {group.count}
                  </span>
                </div>

                {/* Model Cards inside group */}
                <div className="mt-3.5 space-y-2.5">
                  {group.modelSummaries.map((model) => (
                    <div
                      key={`${group.groupId}-${model.modelCode}-${model.finishPreviewKey}`}
                      data-testid={`door-model-card-${group.groupId}-${model.modelCode}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-stone-sand/80 bg-stone-alabaster/80 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <PublicDoorIllustrationSvg
                          modelCode={model.illustrationType}
                          finishCode={model.finishPreviewKey}
                          baseHex={model.finishBaseHex}
                          grainHex={model.finishGrainHex}
                          modelDisplayName={model.modelDisplayName}
                          finishDisplayName={model.finishDisplayName}
                          className="h-14 w-10"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-sm font-bold text-oak-ink">
                              {model.modelDisplayName}
                            </span>
                            <span
                              dir="ltr"
                              className="rounded-md border border-stone-sand bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-oak-muted"
                            >
                              {model.modelCode}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-oak-muted">
                            <span
                              className="inline-block h-3 w-3 shrink-0 rounded-full border border-black/15"
                              style={{ backgroundColor: model.finishBaseHex }}
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {model.finishDisplayName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-end">
                        <span className="inline-flex items-center rounded-xl border border-stone-sand bg-white px-2.5 py-1 text-xs font-bold text-oak-ink">
                          {formatDoorCountAr(model.count)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
