"use client";

import React from "react";
import {
  BadgeCheck,
  Check,
  ClipboardCheck,
  Factory,
  Inbox,
  PackageCheck,
  PauseCircle,
  Truck,
  XCircle,
} from "lucide-react";
import { formatPublicShortDateAr } from "@/domain/public-tracking/engine";
import type {
  PublicTimelineItemDto,
  PublicTimelineStageCode,
} from "@/domain/public-tracking/types";

interface PublicOrderTimelineProps {
  timeline: PublicTimelineItemDto[];
}

function StageIcon({
  stageCode,
  className,
}: {
  stageCode: PublicTimelineStageCode;
  className?: string;
}) {
  switch (stageCode) {
    case "RECEIVED":
      return <Inbox className={className} aria-hidden="true" />;
    case "REVIEW":
      return <ClipboardCheck className={className} aria-hidden="true" />;
    case "APPROVED":
      return <BadgeCheck className={className} aria-hidden="true" />;
    case "MANUFACTURING":
      return <Factory className={className} aria-hidden="true" />;
    case "READY":
      return <PackageCheck className={className} aria-hidden="true" />;
    case "DELIVERED":
      return <Truck className={className} aria-hidden="true" />;
  }
}

/**
 * 6-Stage Order Journey Timeline (Sections 8, 9, 41):
 * استلام ← مراجعة ← اعتماد ← تصنيع ← جاهز ← تسليم
 *
 * - Mobile (390px): Crisp vertical timeline with zero horizontal scroll.
 * - Tablet/Desktop (md+): Spacious 6-step horizontal connected stepper.
 * - Accessible without color alone: explicit check icon + text status labels.
 * - Calm reduced-motion-safe pulse around ONLY the current stage.
 */
export function PublicOrderTimeline({ timeline }: PublicOrderTimelineProps) {
  return (
    <section
      aria-labelledby="tracking-timeline-heading"
      data-testid="public-order-timeline"
      className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs sm:p-7"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="tracking-timeline-heading"
            className="font-display text-lg font-bold text-oak-ink sm:text-xl"
          >
            مسار طلبك
          </h2>
          <p className="mt-0.5 text-xs text-oak-muted sm:text-sm">
            المراحل الست الرئيسية من استلام الطلب حتى التسليم الفعلي
          </p>
        </div>
        <span className="inline-flex items-center rounded-full border border-stone-sand bg-stone-alabaster px-3 py-1 text-xs font-semibold text-oak-muted">
          6 مراحل معتمدة
        </span>
      </div>

      {/* Mobile Vertical Timeline (< md) — Zero Horizontal Scroll */}
      <ol className="space-y-0 md:hidden" aria-label="مراحل الطلب">
        {timeline.map((item, idx) => {
          const isLast = idx === timeline.length - 1;
          const isCompleted = item.state === "COMPLETED";
          const isCurrent = item.state === "CURRENT";
          const isStopped = item.state === "STOPPED";
          const isCancelled = item.state === "CANCELLED";
          const shortDate = formatPublicShortDateAr(item.completedAt);

          return (
            <li
              key={item.stageCode}
              data-testid={`timeline-stage-mobile-${item.stageCode}`}
              data-stage-state={item.state}
              aria-current={isCurrent ? "step" : undefined}
              className="relative flex gap-3.5 pb-5 last:pb-0"
            >
              {/* Vertical connector line */}
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={`absolute start-5 top-11 bottom-0 w-0.5 -translate-x-1/2 ${
                    isCompleted
                      ? "bg-emerald-industrial/60"
                      : "bg-stone-sand"
                  }`}
                />
              ) : null}

              {/* Stage circle */}
              <div
                className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 transition-colors ${
                  isCompleted
                    ? "border-emerald-industrial bg-emerald-industrial text-white"
                    : isCurrent
                      ? "sindean-stage-pulse border-bronze-500 bg-bronze-500/12 text-bronze-700"
                      : isStopped
                        ? "border-rose-500 bg-rose-50 text-rose-700"
                        : isCancelled
                          ? "border-stone-500 bg-stone-100 text-stone-700"
                          : "border-stone-sand bg-stone-alabaster text-oak-muted/70"
                }`}
              >
                {isCompleted ? (
                  <Check className="h-5 w-5" aria-hidden="true" />
                ) : isStopped ? (
                  <PauseCircle className="h-5 w-5" aria-hidden="true" />
                ) : isCancelled ? (
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <StageIcon stageCode={item.stageCode} className="h-4.5 w-4.5" />
                )}
              </div>

              {/* Stage content */}
              <div
                className={`min-w-0 flex-1 rounded-2xl border px-3.5 py-2.5 ${
                  isCurrent
                    ? "border-bronze-400/70 bg-bronze-400/8"
                    : isCompleted
                      ? "border-emerald-industrial/20 bg-emerald-industrial/[0.03]"
                      : isStopped
                        ? "border-rose-200 bg-rose-50/70"
                        : isCancelled
                          ? "border-stone-300 bg-stone-100/70"
                          : "border-stone-sand/70 bg-stone-alabaster/50"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-oak-ink">
                      {item.stageName}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        isCompleted
                          ? "bg-emerald-industrial/15 text-emerald-industrial"
                          : isCurrent
                            ? "bg-bronze-500 text-white"
                            : isStopped
                              ? "bg-rose-100 text-rose-800"
                              : isCancelled
                                ? "bg-stone-200 text-stone-800"
                                : "bg-stone-warm text-oak-muted"
                      }`}
                    >
                      {item.stateLabelAr}
                    </span>
                  </div>
                  {shortDate ? (
                    <span className="text-[11px] font-medium text-oak-muted">
                      {shortDate}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-oak-muted">
                  {item.descriptionAr}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Tablet & Desktop Horizontal Stepper (>= md) */}
      <ol
        className="hidden md:grid md:grid-cols-6 md:gap-2"
        aria-label="مراحل الطلب الست"
      >
        {timeline.map((item, idx) => {
          const isLast = idx === timeline.length - 1;
          const isCompleted = item.state === "COMPLETED";
          const isCurrent = item.state === "CURRENT";
          const isStopped = item.state === "STOPPED";
          const isCancelled = item.state === "CANCELLED";
          const shortDate = formatPublicShortDateAr(item.completedAt);

          return (
            <li
              key={item.stageCode}
              data-testid={`timeline-stage-${item.stageCode}`}
              data-stage-state={item.state}
              aria-current={isCurrent ? "step" : undefined}
              className="relative flex flex-col items-center text-center"
            >
              {/* Horizontal connector bar (RTL: flows from start/right to end/left) */}
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-6 start-[calc(50%+24px)] end-[calc(-50%+24px)] h-0.5 rounded-full ${
                    isCompleted
                      ? "bg-emerald-industrial/70"
                      : "bg-stone-sand"
                  }`}
                />
              ) : null}

              {/* Icon node */}
              <div
                className={`relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl border-2 transition-all ${
                  isCompleted
                    ? "border-emerald-industrial bg-emerald-industrial text-white shadow-xs"
                    : isCurrent
                      ? "sindean-stage-pulse border-bronze-500 bg-bronze-500 text-white shadow-md"
                      : isStopped
                        ? "border-rose-500 bg-rose-50 text-rose-700"
                        : isCancelled
                          ? "border-stone-500 bg-stone-100 text-stone-700"
                          : "border-stone-sand bg-stone-alabaster text-oak-muted/65"
                }`}
              >
                {isCompleted ? (
                  <Check className="h-5 w-5" aria-hidden="true" />
                ) : isStopped ? (
                  <PauseCircle className="h-5 w-5" aria-hidden="true" />
                ) : isCancelled ? (
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <StageIcon stageCode={item.stageCode} className="h-5 w-5" />
                )}
              </div>

              {/* Stage Title */}
              <span
                className={`mt-3 font-display text-sm font-bold ${
                  isCurrent
                    ? "text-bronze-700"
                    : isCompleted
                      ? "text-oak-ink"
                      : isStopped
                        ? "text-rose-800"
                        : "text-oak-muted"
                }`}
              >
                {item.stageName}
              </span>

              {/* Explicit accessible status badge (never relies on color alone) */}
              <span
                className={`mt-1.5 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isCompleted
                    ? "bg-emerald-industrial/12 text-emerald-industrial"
                    : isCurrent
                      ? "bg-bronze-500/15 text-bronze-700 ring-1 ring-bronze-400/50"
                      : isStopped
                        ? "bg-rose-100 text-rose-800"
                        : isCancelled
                          ? "bg-stone-200 text-stone-800"
                          : "bg-stone-warm/80 text-oak-muted"
                }`}
              >
                {item.stateLabelAr}
              </span>

              {/* Completion date when documented */}
              <span className="mt-1.5 min-h-[16px] text-[11px] text-oak-muted">
                {shortDate || ""}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
