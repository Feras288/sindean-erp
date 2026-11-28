"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  History,
  PauseCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import {
  COLOR_SWATCH_META,
  MODEL_LABEL_AR,
  PRODUCTION_STATIONS_ORDER,
} from "@/domain/production-board/config";
import {
  formatLiveDuration,
  formatShortMinutesAr,
} from "@/domain/production-board/engine";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import { formatRiyadhDateTime, formatRiyadhShortDate } from "@/domain/orders/constants";
import type {
  EnrichedProductionDoor,
  ProductionBoardConfigDto,
  ProductionBoardRoleKey,
  ProductionStationCode,
} from "@/domain/production-board/types";

interface DoorJourneyDrawerProps {
  item: EnrichedProductionDoor | null;
  config: ProductionBoardConfigDto;
  role: ProductionBoardRoleKey;
  darkMode: boolean;
  onClose: () => void;
  onNotify: (kind: "success" | "warn" | "error", text: string) => void;
}

export function DoorJourneyDrawer({
  item,
  config,
  role,
  darkMode,
  onClose,
  onNotify,
}: DoorJourneyDrawerProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item) return null;

  const { door, timers, flags } = item;
  const swatch = COLOR_SWATCH_META[door.colorCode];

  const completedStations = new Set<ProductionStationCode>();
  for (const ev of door.events) {
    if (
      ev.type === "OPERATION_COMPLETED" &&
      ev.stationCode &&
      ev.stationCode !== "QUALITY_CHECK"
    ) {
      completedStations.add(ev.stationCode);
    }
  }

  const handleCopyDoorCode = async () => {
    try {
      await navigator.clipboard.writeText(door.doorCode);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedCode(true);
    onNotify("success", `تم نسخ معرف الباب ${door.doorCode}.`);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const panelCls = darkMode
    ? "border-stone-800 bg-[#181512] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/75"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const reversedEvents = [...door.events].reverse();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`رحلة الباب ${door.doorCode}`}
      data-testid="production-door-journey-drawer"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-2xl flex-col border-r shadow-2xl ${panelCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                data-testid="journey-door-code"
                className="font-mono text-xl font-black tracking-tight"
              >
                {door.doorCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyDoorCode()}
                data-testid="journey-copy-door-btn"
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-0.5 text-[11px] font-bold hover:border-[#B87A3D] dark:border-stone-700"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3 w-3 text-[#0E6B4E]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
              <span className="rounded-full bg-[#0E6B4E]/15 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0E6B4E] dark:text-emerald-300">
                {flags.operationalStatusLabelAr}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#9A6027] dark:text-[#E5B176]">
                <Sparkles className="h-3 w-3" />
                {door.specVersion}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
              <span>
                الطلب:{" "}
                <strong dir="ltr" className="font-mono text-stone-800 dark:text-stone-200">
                  {door.orderCode}
                </strong>{" "}
                ({door.lineId})
              </span>
              <span>العميل: {door.customerName}</span>
              <span>{MODEL_LABEL_AR[door.modelCode]}</span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-3 w-3 rounded-xs border"
                  style={{
                    backgroundColor: swatch.baseHex,
                    borderColor: swatch.borderHex,
                  }}
                />
                <span>{door.colorNameAr}</span>
              </span>
              <span dir="ltr" className="font-mono">
                {door.widthMm}×{door.heightMm} مم (جدار {door.wallThicknessMm})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="close-journey-drawer-btn"
            aria-label="إغلاق سجل الباب"
            className="rounded-xl p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* 5-Station Progress Strip + Independent Quality Gate */}
          <div className={`rounded-2xl border p-4 ${softBox}`}>
            <div className="mb-2.5 flex items-center justify-between font-black">
              <span>مسار المحطات الخمس + بوابة الجودة المستقلة</span>
              <span className="text-[11px] font-semibold text-stone-500">
                آخر تقدم: {formatRiyadhDateTime(door.lastProgressAt)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {PRODUCTION_STATIONS_ORDER.map((stCode) => {
                const st = config.stations[stCode];
                const isCurrent =
                  door.locationKind === "station" && door.locationStation === stCode;
                const isQueuedHere =
                  door.locationKind === "interstation_queue" &&
                  door.locationStation === stCode;
                const isDone = completedStations.has(stCode) && !isCurrent;

                const tone = isCurrent
                  ? flags.isStopped
                    ? "border-rose-400 bg-rose-100 text-rose-950"
                    : flags.isRework
                      ? "border-purple-400 bg-purple-100 text-purple-950"
                      : "border-[#B87A3D] bg-[#B87A3D]/20 text-[#171412] dark:text-amber-100"
                  : isDone
                    ? "border-emerald-400 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : isQueuedHere
                      ? "border-sky-400 bg-sky-50 text-sky-950"
                      : "border-dashed border-stone-300 text-stone-400 dark:border-stone-700";

                return (
                  <div
                    key={stCode}
                    className={`rounded-xl border p-2 text-center ${tone}`}
                  >
                    <div className="font-mono text-[10px] opacity-75">
                      {st.stepOrder}
                    </div>
                    <div className="mt-0.5 text-[11px] font-extrabold">
                      {st.shortNameAr}
                    </div>
                    <div className="mt-0.5 text-[9.5px] font-bold">
                      {isCurrent
                        ? flags.isStopped
                          ? "متوقف"
                          : flags.isRework
                            ? "إعادة عمل"
                            : "جارٍ الآن"
                        : isDone
                          ? "✓ مكتملة"
                          : isQueuedHere
                            ? "منتظر"
                            : "قادمة"}
                    </div>
                  </div>
                );
              })}

              {/* Independent Quality Gate (NEVER Station 6) */}
              <div
                className={`rounded-xl border p-2 text-center ${
                  door.qualityStatus === "PASSED"
                    ? "border-emerald-500 bg-emerald-100 text-emerald-950"
                    : door.locationKind === "quality_queue"
                      ? "border-teal-500 bg-teal-50 text-teal-950"
                      : door.qualityStatus === "FAILED_REWORK"
                        ? "border-purple-400 bg-purple-100 text-purple-950"
                        : "border-dashed border-stone-300 text-stone-400 dark:border-stone-700"
                }`}
              >
                <div className="text-[10px] font-black">بوابة QC</div>
                <div className="mt-0.5 text-[11px] font-extrabold">الجودة</div>
                <div className="mt-0.5 text-[9.5px] font-bold">
                  {door.qualityStatus === "PASSED"
                    ? "✓ مقبول"
                    : door.locationKind === "quality_queue"
                      ? "بانتظار الفحص"
                      : door.qualityStatus === "FAILED_REWORK"
                        ? "رُفض سابقاً"
                        : "لاحقاً"}
                </div>
              </div>
            </div>
          </div>

          {/* Live Time Separation Breakdown (Section 9 & 29) */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className={`rounded-2xl border p-3 ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">زمن الوجود بالموقع</div>
              <div dir="ltr" className="mt-1 font-mono text-sm font-black">
                {formatLiveDuration(timers.residenceMs)}
              </div>
            </div>
            <div className={`rounded-2xl border p-3 ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">زمن التشغيل الفعلي</div>
              <div
                dir="ltr"
                className={`mt-1 font-mono text-sm font-black ${
                  timers.timeBand === "overrun" ? "text-rose-600" : "text-[#0E6B4E]"
                }`}
              >
                {door.locationKind === "station" && door.currentOperation
                  ? formatLiveDuration(timers.activeProcessingMs)
                  : "—"}
              </div>
              {door.currentOperation && (
                <div className="mt-0.5 text-[10px] text-stone-500">
                  المرجعي: {Math.round(timers.expectedDurationMs / 60_000)} د (
                  {timers.progressPct}%)
                </div>
              )}
            </div>
            <div className={`rounded-2xl border p-3 ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">موعد التسليم المخطط</div>
              <div className="mt-1 font-bold">
                {door.plannedDeliveryAt
                  ? formatRiyadhShortDate(door.plannedDeliveryAt)
                  : "غير محدد"}
              </div>
              {flags.isLate && (
                <div className="mt-0.5 text-[10px] font-extrabold text-rose-600">
                  متأخر بـ {flags.lateHours} ساعة
                </div>
              )}
            </div>
            <div className={`rounded-2xl border p-3 ${softBox}`}>
              <div className="text-[10.5px] text-stone-500">الركود منذ آخر تقدم</div>
              <div className="mt-1 font-bold">
                {formatShortMinutesAr(timers.staleDurationMs)}
              </div>
              {flags.isStale && (
                <div className="mt-0.5 text-[10px] font-extrabold text-amber-700">
                  تجاوز عتبة {config.staleThresholdHours} ساعة
                </div>
              )}
            </div>
          </div>

          {/* Active Stop Record */}
          {flags.isStopped && door.activeStop && (
            <div className="space-y-1.5 rounded-2xl border border-rose-400 bg-rose-50 p-4 text-rose-950">
              <div className="flex flex-wrap items-center justify-between gap-2 font-black">
                <span className="inline-flex items-center gap-1.5">
                  <PauseCircle className="h-4 w-4 text-rose-600" />
                  <span>توقف تشغيلي نشط — {door.activeStop.stopId}</span>
                </span>
                <span dir="ltr" className="font-mono text-sm font-black text-rose-700">
                  {formatLiveDuration(timers.stopDurationMs)}
                </span>
              </div>
              <p className="font-semibold">{door.activeStop.reasonAr}</p>
              <div className="text-[11px] opacity-85">
                بداية التوقف: {formatRiyadhDateTime(door.activeStop.startedAt)} · سجّله:{" "}
                <strong>{door.activeStop.recordedBy}</strong> · زمن التشغيل الفعلي متجمد ولا
                يُحتسب خلال التوقف.
              </div>
            </div>
          )}

          {/* Active Rework Record */}
          {door.activeRework && (
            <div className="space-y-1.5 rounded-2xl border border-purple-400 bg-purple-50 p-4 text-purple-950">
              <div className="flex flex-wrap items-center justify-between gap-2 font-black">
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw className="h-4 w-4 text-purple-700" />
                  <span>سجل إعادة العمل — {door.activeRework.reworkId}</span>
                </span>
                {door.activeRework.linkedRevisionCode && (
                  <span className="rounded bg-purple-200 px-2 py-0.5 font-mono text-[10.5px] font-extrabold">
                    مرتبط بمراجعة {door.activeRework.linkedRevisionCode}
                  </span>
                )}
              </div>
              <p className="font-semibold">السبب: {door.activeRework.reasonAr}</p>
              <p className="text-[11px]">
                المصدر: <strong>{door.activeRework.sourceStationOrGateAr}</strong> ← المحطة
                المستهدفة:{" "}
                <strong>
                  {config.stations[door.activeRework.targetStationCode].nameAr}
                </strong>
              </p>
              <p className="text-[11px]">قرار المعالجة: {door.activeRework.decisionAr}</p>
            </div>
          )}

          {/* Late / Stale Warnings */}
          {(flags.isLate || flags.isStale) && (
            <div className="grid gap-2 sm:grid-cols-2">
              {flags.isLate && flags.lateExplanationAr && (
                <div className="rounded-2xl border border-red-300 bg-red-50 p-3 text-red-950">
                  <div className="flex items-center gap-1.5 font-black">
                    <AlertOctagon className="h-4 w-4 text-red-600" />
                    <span>تأخر عن موعد التسليم</span>
                  </div>
                  <p className="mt-1 text-[11px]">{flags.lateExplanationAr}</p>
                </div>
              )}
              {flags.isStale && flags.staleExplanationAr && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                  <div className="flex items-center gap-1.5 font-black">
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    <span>ركود تشغيلي</span>
                  </div>
                  <p className="mt-1 text-[11px]">{flags.staleExplanationAr}</p>
                </div>
              )}
            </div>
          )}

          {/* Quality Records History */}
          {door.qualityRecords.length > 0 && (
            <div className={`space-y-2 rounded-2xl border p-4 ${softBox}`}>
              <div className="flex items-center gap-1.5 font-black">
                <ShieldCheck className="h-4 w-4 text-[#0E6B4E]" />
                <span>سجل فحوصات الجودة ({door.qualityRecords.length})</span>
              </div>
              {door.qualityRecords.map((qr) => (
                <div
                  key={qr.qualityId}
                  className="rounded-xl border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-950/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold">{qr.qualityId}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                        qr.result === "PASSED"
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-rose-100 text-rose-900"
                      }`}
                    >
                      {qr.result === "PASSED" ? "مقبول ✓" : "مرفوض — إعادة عمل"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px]">{qr.findingsAr}</p>
                  <div className="mt-1 text-[10.5px] text-stone-500">
                    المفتش: {qr.inspectorName} · {formatRiyadhDateTime(qr.inspectedAt)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Complete Chronological Production Event History */}
          <div className={`space-y-2.5 rounded-2xl border p-4 ${softBox}`}>
            <div className="flex items-center justify-between font-black">
              <span className="inline-flex items-center gap-1.5">
                <History className="h-4 w-4 text-[#B87A3D]" />
                <span>سجل أحداث التصنيع الكامل ({reversedEvents.length})</span>
              </span>
              <span className="text-[10.5px] font-normal text-stone-500">
                الأحدث أولاً — لا يُمحى عند إعادة العمل
              </span>
            </div>

            {reversedEvents.length === 0 ? (
              <p className="py-4 text-center text-stone-500">
                لا توجد أحداث تشغيلية مسجلة بعد (وحدة بانتظار بدء الإنتاج).
              </p>
            ) : (
              <div className="space-y-2">
                {reversedEvents.map((ev) => (
                  <div
                    key={ev.eventId}
                    data-testid={`journey-event-${ev.eventId}`}
                    className="rounded-xl border border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-950/60"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-extrabold">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        <span>{ev.typeLabelAr}</span>
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                          {ev.stationLabelAr}
                        </span>
                      </div>
                      <span className="text-[10.5px] text-stone-500">
                        {formatRiyadhDateTime(ev.timestamp)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-600 dark:text-stone-300">
                      <span>
                        المسؤول: <strong>{ev.actorName}</strong>
                      </span>
                      {ev.actualMinutes !== null && (
                        <span>
                          الفعلي: <strong className="font-mono">{ev.actualMinutes} د</strong>
                        </span>
                      )}
                      {ev.referenceMinutes !== null && (
                        <span>
                          المرجعي:{" "}
                          <strong className="font-mono">{ev.referenceMinutes} د</strong>
                        </span>
                      )}
                      {ev.varianceMinutes !== null && (
                        <span
                          className={`font-mono font-extrabold ${
                            ev.varianceMinutes > 0
                              ? "text-rose-600"
                              : ev.varianceMinutes < 0
                                ? "text-[#0E6B4E]"
                                : "text-stone-500"
                          }`}
                        >
                          الفرق: {ev.varianceMinutes > 0 ? `+${ev.varianceMinutes}` : ev.varianceMinutes} د
                        </span>
                      )}
                      {ev.resultAr && (
                        <span className="font-bold text-[#0E6B4E] dark:text-emerald-300">
                          النتيجة: {ev.resultAr}
                        </span>
                      )}
                    </div>

                    {ev.notesAr && (
                      <p className="mt-1 text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                        {ev.notesAr}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Cross-Screen Actions (Sections 32 & 33) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/orders/${encodeURIComponent(door.orderCode)}?doorId=${encodeURIComponent(door.doorCode)}&tab=doors&role=${role === "factory_manager" ? "factory_manager" : "production_manager"}`}
              data-testid="journey-open-order-06-link"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>عرض الطلب كاملاً (06)</span>
            </Link>

            <Link
              href={buildDocumentsCenterUrl({
                orderId: door.orderCode,
                doc: "qr_labels",
              })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-3 py-2 text-xs font-bold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>ملصق QR (09)</span>
            </Link>

            <Link
              href={`/station?station=${encodeURIComponent((door.locationStation ?? "CUTTING").toLowerCase())}&doorId=${encodeURIComponent(door.doorCode)}`}
              data-testid="journey-open-station-11-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold hover:border-[#0E6B4E] dark:border-stone-700"
            >
              <Wrench className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>شاشة المحطة (11)</span>
            </Link>

            <Link
              href={`/quality?doorId=${encodeURIComponent(door.doorCode)}`}
              data-testid="journey-open-quality-12-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-500/50 bg-teal-50 px-3 py-2 text-xs font-extrabold text-teal-900 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-200"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span>فحص الجودة (12)</span>
            </Link>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>العودة للوحة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
