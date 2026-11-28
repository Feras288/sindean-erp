"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpLeft,
  CheckCircle2,
  Info,
  Palette,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { DoorColorCode } from "@/domain/cpq/types";
import type {
  PortalFinishAvailabilityDto,
  PortalPermissionsDto,
} from "@/domain/portal/types";
import { FinishTextureSwatch } from "./PortalVisuals";

interface PortalFinishesSectionProps {
  finishes: PortalFinishAvailabilityDto[];
  permissions: PortalPermissionsDto;
  catalogVersion: string;
  busyAction: string | null;
  onDesignWithFinish: (
    finishCode: DoorColorCode
  ) => Promise<{ targetUrl?: string } | null>;
}

/**
 * External Finish Availability Inquiry ("هل اللون الذي تريده متوفر؟").
 * Strictly shows ONLY binary availability ("متوفر" | "غير متوفر حالياً") —
 * NEVER displays internal stock balances, reserved m², reorder thresholds, or rack locations!
 */
export function PortalFinishesSection({
  finishes,
  permissions,
  catalogVersion,
  busyAction,
  onDesignWithFinish,
}: PortalFinishesSectionProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<DoorColorCode>(
    finishes[0]?.finishId ?? "snow_white"
  );

  const selectedFinish = useMemo(
    () => finishes.find((f) => f.finishId === selectedId) ?? finishes[0] ?? null,
    [finishes, selectedId]
  );

  const alternativeFinishes = useMemo(() => {
    if (!selectedFinish) return [];
    return finishes.filter(
      (f) =>
        f.finishId !== selectedFinish.finishId &&
        f.externallyAvailable === true &&
        selectedFinish.alternativeFinishIds.includes(f.finishId)
    );
  }, [finishes, selectedFinish]);

  return (
    <section
      aria-labelledby="portal-finishes-heading"
      className="space-y-5"
    >
      {/* Hero Banner */}
      <div className="rounded-3xl border border-stone-sand bg-gradient-to-l from-white via-stone-alabaster to-stone-warm/60 p-5 shadow-xs dark:border-stone-800 dark:from-stone-900 dark:via-stone-900 dark:to-stone-950 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-bronze-400/40 bg-bronze-500/10 px-3 py-1 text-xs font-semibold text-bronze-700 dark:text-bronze-400">
              <Palette className="h-3.5 w-3.5" />
              الاستعلام الفوري عن ألوان التشطيب
            </span>
            <h2
              id="portal-finishes-heading"
              className="text-xl font-bold text-oak-ink dark:text-stone-100 sm:text-2xl"
            >
              هل اللون الذي تريده متوفر؟
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-oak-muted dark:text-stone-400">
              اختر التشطيب المطلوب لمعاينة ملمسه والتحقق الفوري من توفره للطلبات
              الجديدة وفق الكتالوج المنشور ({catalogVersion}).
            </p>
          </div>
        </div>
      </div>

      {/* Swatch Selector Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {finishes.map((finish) => {
          const isSelected = finish.finishId === selectedFinish?.finishId;
          const isAvail = finish.externallyAvailable === true;
          const isUnavail = finish.externallyAvailable === false;

          return (
            <button
              key={finish.finishId}
              type="button"
              onClick={() => setSelectedId(finish.finishId)}
              aria-pressed={isSelected}
              className={`group flex min-h-36 flex-col items-center justify-between gap-3 rounded-2xl border p-4 text-center transition-all ${
                isSelected
                  ? "border-emerald-700 bg-white shadow-md ring-2 ring-emerald-600/20 dark:border-emerald-500 dark:bg-stone-900"
                  : "border-stone-sand bg-white/80 hover:border-bronze-400 hover:bg-white dark:border-stone-800 dark:bg-stone-900/70"
              }`}
            >
              <FinishTextureSwatch
                finish={finish}
                size="md"
                selected={isSelected}
              />

              <div className="space-y-1">
                <p className="text-sm font-bold text-oak-ink dark:text-stone-100">
                  {finish.nameAr}
                </p>
                <p className="text-[11px] text-oak-muted dark:text-stone-400">
                  {finish.finishTypeAr}
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  isAvail
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : isUnavail
                      ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                      : "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                }`}
              >
                {isAvail ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : isUnavail ? (
                  <XCircle className="h-3 w-3" />
                ) : (
                  <Info className="h-3 w-3" />
                )}
                {isAvail
                  ? "متوفر"
                  : isUnavail
                    ? "غير متوفر حالياً"
                    : "قيد التحقق"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Finish Result Card */}
      {selectedFinish ? (
        <div className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <FinishTextureSwatch finish={selectedFinish} size="lg" selected />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-oak-ink dark:text-stone-100">
                    {selectedFinish.nameAr}
                  </h3>
                  <span
                    dir="ltr"
                    className="rounded-lg bg-stone-warm px-2 py-0.5 font-mono text-xs text-oak-muted dark:bg-stone-800 dark:text-stone-300"
                  >
                    {selectedFinish.sku}
                  </span>
                </div>

                {/* Clear Binary Availability Pill */}
                <div>
                  {selectedFinish.externallyAvailable === true ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-1 text-sm font-bold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      متوفر
                    </span>
                  ) : selectedFinish.externallyAvailable === false ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3.5 py-1 text-sm font-bold text-rose-900 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
                      <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                      غير متوفر حالياً
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-stone-100 px-3.5 py-1 text-xs font-semibold text-stone-700">
                      <Info className="h-4 w-4" />
                      {selectedFinish.availabilityLabelAr}
                    </span>
                  )}
                </div>

                <p className="max-w-xl text-sm leading-relaxed text-oak-muted dark:text-stone-400">
                  {selectedFinish.descriptionAr}
                </p>
              </div>
            </div>

            {/* Action Area */}
            <div className="flex shrink-0 flex-col gap-2 sm:min-w-56">
              {selectedFinish.externallyAvailable === true ? (
                permissions.canCreateOrder ? (
                  <button
                    type="button"
                    disabled={busyAction === "PREPARE_CONFIGURATOR_HANDOFF"}
                    onClick={async () => {
                      const res = await onDesignWithFinish(
                        selectedFinish.finishId
                      );
                      if (res?.targetUrl) {
                        router.push(res.targetUrl);
                      }
                    }}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-industrial px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    {busyAction === "PREPARE_CONFIGURATOR_HANDOFF"
                      ? "جارٍ فتح المصمم..."
                      : "صمّم باباً بهذا اللون"}
                    <ArrowUpLeft className="h-4 w-4" />
                  </button>
                ) : (
                  <p className="rounded-xl border border-stone-sand bg-stone-alabaster p-3 text-xs text-oak-muted dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                    إنشاء الطلبات الجديدة لهذا الحساب يتم عبر الموزع المعتمد.
                  </p>
                )
              ) : (
                <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/30">
                  <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                    خيارات بديلة متوفرة حالياً:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {alternativeFinishes.map((alt) => (
                      <button
                        key={alt.finishId}
                        type="button"
                        onClick={() => setSelectedId(alt.finishId)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-oak-ink transition hover:border-emerald-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: alt.baseHex }}
                        />
                        {alt.nameAr}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Engineering & Stock Policy Disclaimer */}
          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-stone-sand bg-stone-alabaster/80 p-3.5 text-xs leading-relaxed text-oak-muted dark:border-stone-800 dark:bg-stone-950/70 dark:text-stone-400">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-bronze-500" />
            <p>
              {selectedFinish.technicalNoteAr} لا يعني ظهور اللون ضمن قائمة
              «متوفر» توافقه تلقائياً مع كل موديل أو كفاية الكمية لطلب مشروع كبير
              قبل التحقق النهائي عند تكوين الطلب واعتماده.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
