"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  PauseCircle,
  RefreshCcw,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { MiniDoorThumbnail } from "@/components/configurator/MiniDoorThumbnail";
import { DOOR_UNIT_STATUS_META, formatRiyadhDateTime } from "@/domain/orders/constants";
import {
  DOOR_5_STATIONS,
  DOOR_QUALITY_META,
  STATION_STATE_META,
} from "@/domain/order-detail/constants";
import { computeDoorOperationMetrics } from "@/domain/order-detail/engine";
import type { Order360DoorUnit } from "@/domain/order-detail/types";

interface Props {
  door: Order360DoorUnit | null;
  darkMode: boolean;
  onClose: () => void;
}

export function DoorJourneyDrawer({ door, darkMode, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!door) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [door, onClose]);

  if (!door) return null;

  const panelCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const computedOps = door.operations.map((op) => ({
    op,
    timing: computeDoorOperationMetrics(op),
  }));

  const completedOps = computedOps.filter((item) => !item.timing.isOngoing);
  const ongoingOps = computedOps.filter((item) => item.timing.isOngoing);
  const totalActualMin = completedOps.reduce((s, x) => s + x.timing.actualMinutes, 0);
  const totalRefMin = completedOps.reduce((s, x) => s + x.op.referenceMinutes, 0);
  const totalVariance = totalActualMin - totalRefMin;

  const copyDoorCode = async () => {
    try {
      await navigator.clipboard.writeText(door.doorCode);
    } catch {
      // ignore in test env
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`رحلة الباب ${door.doorCode}`}
      data-testid="door-journey-drawer"
    >
      <div
        className={`flex h-full w-full max-w-xl flex-col border-r shadow-2xl ${panelCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Drawer Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <span
              dir="ltr"
              data-testid="drawer-door-code"
              className="font-mono text-lg font-black"
            >
              {door.doorCode}
            </span>
            <button
              type="button"
              onClick={() => void copyDoorCode()}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-0.5 text-[11px] font-bold hover:border-[#B87A3D] dark:border-stone-700"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#0E6B4E]" />
                  <span>نُسخ</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>نسخ</span>
                </>
              )}
            </button>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${DOOR_UNIT_STATUS_META[door.status].badgeClass}`}
            >
              {DOOR_UNIT_STATUS_META[door.status].labelAr}
            </span>
          </div>

          <button
            type="button"
            data-testid="close-door-journey-btn"
            onClick={onClose}
            aria-label="إغلاق رحلة الباب"
            className="rounded-xl p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Door Visual + Specs + Independent Quality Badge */}
          <div className={`flex items-center gap-4 rounded-2xl border p-3.5 ${softBox}`}>
            <div className="shrink-0">
              <MiniDoorThumbnail
                config={{
                  leafType: "single",
                  openingWidthMm: door.widthMm,
                  openingHeightMm: door.heightMm,
                  wallThicknessMm: door.wallThicknessMm,
                  model: door.modelCode,
                  color: door.colorCode,
                  hingeSide: "right",
                  swingDirection: "push",
                  frameOption: "with_frame",
                  architraveOption: "both_sides",
                  lockType: "standard",
                }}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-[#171412] px-2 py-0.5 font-mono text-[10.5px] font-bold text-white">
                  {door.lineId}
                </span>
                <span className="font-extrabold">موديل {door.modelCode}</span>
                <span className="text-stone-500">· {door.colorNameAr}</span>
              </div>
              <div className="text-[11px] text-stone-600 dark:text-stone-300">
                المقاس:{" "}
                <strong dir="ltr" className="font-mono">
                  {door.widthMm} × {door.heightMm} مم
                </strong>{" "}
                · سماكة الجدار:{" "}
                <strong dir="ltr" className="font-mono">
                  {door.wallThicknessMm} مم
                </strong>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span
                  data-testid="drawer-quality-badge"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${DOOR_QUALITY_META[door.qualityState].badgeClass}`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>الجودة المستقلة: {DOOR_QUALITY_META[door.qualityState].labelAr}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Hold or Rework Alert Callout */}
          {door.status === "ON_HOLD" && door.holdReasonAr && (
            <div
              data-testid="drawer-hold-alert"
              className="rounded-2xl border border-amber-400 bg-amber-50 p-3.5 text-amber-950"
            >
              <div className="flex items-center gap-1.5 font-black">
                <PauseCircle className="h-4 w-4 text-amber-700" />
                <span>توقف تشغيلي نشط</span>
              </div>
              <p className="mt-1 leading-relaxed">{door.holdReasonAr}</p>
              {door.holdSinceAt && (
                <div className="mt-1 text-[10.5px] font-semibold text-amber-800">
                  تاريخ بداية التوقف: {formatRiyadhDateTime(door.holdSinceAt)} — سجل المحطات
                  المكتملة السابقة محفوظ بالكامل.
                </div>
              )}
            </div>
          )}

          {door.status === "REWORK" && door.reworkReasonAr && (
            <div
              data-testid="drawer-rework-alert"
              className="rounded-2xl border border-rose-400 bg-rose-50 p-3.5 text-rose-950"
            >
              <div className="flex items-center gap-1.5 font-black">
                <RefreshCcw className="h-4 w-4 text-rose-700" />
                <span>إعادة عمل مرتبطة بفحص الجودة</span>
              </div>
              <p className="mt-1 leading-relaxed">{door.reworkReasonAr}</p>
              <div className="mt-1 text-[10.5px] font-semibold text-rose-800">
                تم الاحتفاظ بجميع العمليات الأصلية في السجل التاريخي أدناه دون حذف أو استبدال.
              </div>
            </div>
          )}

          {/* 5-Station Progress Strip (STRICTLY 5 stations — QC is independent!) */}
          <div className={`rounded-2xl border p-3.5 ${softBox}`}>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-extrabold">مسار المحطات الخمس</span>
              <span className="text-[10.5px] text-stone-500">
                فحص الجودة مرحلة مستقلة بعد التغليف
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {DOOR_5_STATIONS.map((st) => {
                const state = door.stationStates[st.code];
                const meta = STATION_STATE_META[state];
                return (
                  <div
                    key={st.code}
                    className="flex flex-col items-center rounded-xl border border-stone-200/80 bg-white/80 p-2 text-center dark:border-stone-700 dark:bg-stone-900"
                  >
                    <span className={`h-2.5 w-2.5 rounded-full border ${meta.dotClass}`} />
                    <span className="mt-1 text-[10px] font-bold leading-tight">
                      {st.labelAr}
                    </span>
                    <span className={`mt-0.5 text-[9.5px] font-semibold ${meta.textClass}`}>
                      {meta.labelAr}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Timing Totals Summary (Completed vs Ongoing) */}
          <div className="grid grid-cols-3 gap-2">
            <div className={`rounded-xl border p-2.5 text-center ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">المدة المرجعية (المكتملة)</div>
              <div className="mt-0.5 font-mono text-sm font-black">{totalRefMin} دقيقة</div>
            </div>
            <div className={`rounded-xl border p-2.5 text-center ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">المدة الفعلية (المكتملة)</div>
              <div className="mt-0.5 font-mono text-sm font-black">{totalActualMin} دقيقة</div>
            </div>
            <div className={`rounded-xl border p-2.5 text-center ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">الانحراف الإجمالي</div>
              <div
                data-testid="drawer-total-variance"
                className={`mt-0.5 font-mono text-sm font-black ${
                  totalVariance > 0
                    ? "text-rose-600"
                    : totalVariance < 0
                      ? "text-[#0E6B4E]"
                      : ""
                }`}
              >
                {totalVariance > 0 ? `+${totalVariance}` : totalVariance} دقيقة
              </div>
            </div>
          </div>

          {/* Chronological Operations Journey */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between font-extrabold">
              <span>سجل رحلة الباب الزمني ({door.operations.length} حدثاً)</span>
              {ongoingOps.length > 0 && (
                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10.5px] font-bold text-sky-900">
                  {ongoingOps.length} عملية جارية الآن
                </span>
              )}
            </div>

            {computedOps.length === 0 ? (
              <div className={`rounded-2xl border p-4 text-center text-stone-500 ${softBox}`}>
                لم تبدأ عمليات التصنيع لهذا الباب بعد — الباب بانتظار الدخول إلى محطة التلبيس.
              </div>
            ) : (
              <div className="space-y-2.5">
                {computedOps.map(({ op, timing }) => {
                  const isVarianceHigh = !timing.isOngoing && timing.varianceMinutes > 0;
                  const eventBorder =
                    op.eventKind === "DEFECT" || op.eventKind === "REWORK"
                      ? "border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30"
                      : op.eventKind === "HOLD"
                        ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                        : timing.isOngoing
                          ? "border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/30"
                          : softBox;

                  return (
                    <div
                      key={op.opId}
                      data-testid={`door-op-${op.opId}`}
                      className={`rounded-2xl border p-3.5 ${eventBorder}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-extrabold">
                          {op.eventKind === "QUALITY_CHECK" ? (
                            <CheckCircle2 className="h-4 w-4 text-[#0E6B4E]" />
                          ) : op.eventKind === "DEFECT" || op.eventKind === "REWORK" ? (
                            <AlertTriangle className="h-4 w-4 text-rose-600" />
                          ) : op.eventKind === "HOLD" ? (
                            <PauseCircle className="h-4 w-4 text-amber-600" />
                          ) : (
                            <Wrench className="h-3.5 w-3.5 text-[#B87A3D]" />
                          )}
                          <span>{op.stationLabelAr}</span>
                          {op.isRework && (
                            <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              إعادة عمل
                            </span>
                          )}
                        </div>

                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                            timing.isOngoing
                              ? "bg-sky-200/80 text-sky-950"
                              : isVarianceHigh
                                ? "bg-rose-100 text-rose-900"
                                : "bg-emerald-100 text-emerald-900"
                          }`}
                        >
                          {timing.varianceLabelAr}
                        </span>
                      </div>

                      <p className="mt-1.5 font-semibold">{op.resultAr}</p>
                      {op.notesAr && (
                        <p className="mt-1 text-[11px] text-stone-600 dark:text-stone-300">
                          {op.notesAr}
                        </p>
                      )}

                      <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-black/10 pt-2 text-[10.5px] text-stone-600 dark:border-white/10 dark:text-stone-300">
                        <div>المشغّل: {op.operatorName}</div>
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <span>
                            مرجعي: {op.referenceMinutes} د · فعلي:{" "}
                            {timing.isOngoing
                              ? `${timing.actualMinutes} د (مستمرة)`
                              : `${timing.actualMinutes} د`}
                          </span>
                        </div>
                        <div>البداية: {formatRiyadhDateTime(op.startedAt)}</div>
                        <div data-testid={`op-end-${op.opId}`}>
                          النهاية:{" "}
                          {op.completedAt ? (
                            formatRiyadhDateTime(op.completedAt)
                          ) : (
                            <strong className="text-sky-700 dark:text-sky-300">
                              جارية الآن (لم تنتهِ بعد)
                            </strong>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
