"use client";

import React, { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  PauseCircle,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  PRODUCTION_STATIONS_ORDER,
  STOP_REASON_META,
} from "@/domain/production-board/config";
import { formatLiveDuration } from "@/domain/production-board/engine";
import { formatRiyadhDateTime, formatRiyadhShortDate } from "@/domain/orders/constants";
import type {
  EnrichedProductionDoor,
  ProductionBoardConfigDto,
  ProductionStationCode,
  ProductionStopRecord,
} from "@/domain/production-board/types";

interface SimulationPanelProps {
  doors: EnrichedProductionDoor[];
  config: ProductionBoardConfigDto;
  autoSimRunning: boolean;
  busy: boolean;
  darkMode: boolean;
  onToggleAutoSim: () => void;
  onAction: (payload: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
}

export function ProductionSimulationDrawer({
  doors,
  config,
  autoSimRunning,
  busy,
  darkMode,
  onToggleAutoSim,
  onAction,
  onClose,
}: SimulationPanelProps) {
  const queuedDoors = doors.filter(
    (d) =>
      d.door.locationKind === "interstation_queue" ||
      d.door.locationKind === "preproduction_queue"
  );
  const runningDoors = doors.filter(
    (d) =>
      d.door.locationKind === "station" &&
      !d.door.isStopped &&
      d.door.currentOperation?.state === "RUNNING"
  );
  const stoppedDoors = doors.filter((d) => d.door.isStopped);
  const qcDoors = doors.filter((d) => d.door.locationKind === "quality_queue");

  const [startTarget, setStartTarget] = useState(queuedDoors[0]?.door.doorCode ?? "");
  const [completeTarget, setCompleteTarget] = useState(
    runningDoors[0]?.door.doorCode ?? ""
  );
  const [stopTarget, setStopTarget] = useState(runningDoors[0]?.door.doorCode ?? "");
  const [stopReasonCode, setStopReasonCode] =
    useState<ProductionStopRecord["reasonCode"]>("MATERIAL_SHORTAGE");
  const [stopReasonText, setStopReasonText] = useState(
    "نقص مادة — بانتظار توريد شريحة أو برواز مطابق"
  );
  const [resumeTarget, setResumeTarget] = useState(
    stoppedDoors[0]?.door.doorCode ?? ""
  );
  const [qcTarget, setQcTarget] = useState(qcDoors[0]?.door.doorCode ?? "");
  const [qcFailStation, setQcFailStation] =
    useState<ProductionStationCode>("CLADDING");
  const [qcFailReason, setQcFailReason] = useState(
    "ملاحظة تشطيب سطحي في فحص الجودة — إعادة معالجة في التلبيس"
  );
  const [confirmReset, setConfirmReset] = useState(false);

  const effectiveStart =
    queuedDoors.find((d) => d.door.doorCode === startTarget)?.door.doorCode ??
    queuedDoors[0]?.door.doorCode ??
    "";
  const effectiveComplete =
    runningDoors.find((d) => d.door.doorCode === completeTarget)?.door.doorCode ??
    runningDoors[0]?.door.doorCode ??
    "";
  const effectiveStop =
    runningDoors.find((d) => d.door.doorCode === stopTarget)?.door.doorCode ??
    runningDoors[0]?.door.doorCode ??
    "";
  const effectiveResume =
    stoppedDoors.find((d) => d.door.doorCode === resumeTarget)?.door.doorCode ??
    stoppedDoors[0]?.door.doorCode ??
    "";
  const effectiveQc =
    qcDoors.find((d) => d.door.doorCode === qcTarget)?.door.doorCode ??
    qcDoors[0]?.door.doorCode ??
    "";

  const surfaceCls = darkMode
    ? "border-stone-800 bg-[#181512] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const boxCls = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-950 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="لوحة محاكاة أحداث التشغيل"
      data-testid="production-simulation-drawer"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-md flex-col border-l shadow-2xl ${surfaceCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h2 className="text-sm font-black">لوحة محاكاة أحداث التشغيل (للعرض والاختبار)</h2>
              <p className="text-[10.5px] text-stone-500">
                أدوات تجريبية منفصلة — التنفيذ الفعلي للعامل يكون في الشاشة 11
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق لوحة المحاكاة"
            className="rounded-lg p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {/* Auto-Simulation Toggle */}
          <div className={`rounded-2xl border p-3.5 ${boxCls}`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-black">تشغيل محاكاة حركة الإنتاج التلقائية</div>
                <p className="mt-0.5 text-[10.5px] text-stone-500">
                  يصدر حدث انتقال تشغيلي صحيح واحداً كل 7 ثوانٍ (أحداث عرض تجريبية وليست بثاً
                  مباشراً من الماكينات).
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-auto-sim-btn"
                onClick={onToggleAutoSim}
                className={`shrink-0 rounded-xl px-3 py-2 text-xs font-extrabold text-white transition ${
                  autoSimRunning
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#0E6B4E] hover:bg-[#0a553d]"
                }`}
              >
                {autoSimRunning ? "إيقاف المحاكاة" : "تشغيل تلقائي"}
              </button>
            </div>
          </div>

          {/* 1. Start Operation (Queue -> Station) */}
          <div className={`space-y-2 rounded-2xl border p-3.5 ${boxCls}`}>
            <div className="flex items-center gap-1.5 font-black">
              <Play className="h-3.5 w-3.5 text-[#0E6B4E]" />
              <span>1. بدء عملية باب منتظر في طابور ({queuedDoors.length})</span>
            </div>
            <select
              value={effectiveStart}
              onChange={(e) => setStartTarget(e.target.value)}
              data-testid="sim-start-select"
              className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
            >
              {queuedDoors.length === 0 ? (
                <option value="">لا توجد أبواب منتظرة حالياً</option>
              ) : (
                queuedDoors.map((d) => (
                  <option key={d.door.doorCode} value={d.door.doorCode}>
                    {d.door.doorCode} ({d.door.orderCode}) ←{" "}
                    {d.door.locationStation
                      ? config.stations[d.door.locationStation].nameAr
                      : "التلبيس"}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={busy || !effectiveStart}
              data-testid="sim-start-op-btn"
              onClick={() =>
                void onAction({
                  action: "SIM_START_OPERATION",
                  doorCode: effectiveStart,
                })
              }
              className="w-full rounded-xl bg-[#0E6B4E] py-2 font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-45"
            >
              بدء التشغيل في المحطة التالية
            </button>
          </div>

          {/* 2. Complete Running Operation (Station -> Next Queue / Quality Queue) */}
          <div className={`space-y-2 rounded-2xl border p-3.5 ${boxCls}`}>
            <div className="flex items-center gap-1.5 font-black">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B4E]" />
              <span>2. إكمال عملية جارية ونقل الباب للطابور التالي ({runningDoors.length})</span>
            </div>
            <select
              value={effectiveComplete}
              onChange={(e) => setCompleteTarget(e.target.value)}
              data-testid="sim-complete-select"
              className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
            >
              {runningDoors.length === 0 ? (
                <option value="">لا توجد عمليات جارية حالياً</option>
              ) : (
                runningDoors.map((d) => (
                  <option key={d.door.doorCode} value={d.door.doorCode}>
                    {d.door.doorCode} ({d.door.orderCode}) —{" "}
                    {d.door.locationStation
                      ? config.stations[d.door.locationStation].nameAr
                      : ""}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={busy || !effectiveComplete}
              data-testid="sim-complete-op-btn"
              onClick={() =>
                void onAction({
                  action: "SIM_COMPLETE_OPERATION",
                  doorCode: effectiveComplete,
                })
              }
              className="w-full rounded-xl bg-[#171412] py-2 font-extrabold text-white hover:bg-stone-800 disabled:opacity-45"
            >
              تسجيل إكمال المحطة والانتقال
            </button>
          </div>

          {/* 3. Quality Check Decision (Scenario 15: Quality Queue -> Ready or Rework!) */}
          <div className={`space-y-2 rounded-2xl border p-3.5 ${boxCls}`}>
            <div className="flex items-center gap-1.5 font-black">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
              <span>3. قرار بوابة فحص الجودة ({qcDoors.length} بانتظار الفحص)</span>
            </div>
            <select
              value={effectiveQc}
              onChange={(e) => setQcTarget(e.target.value)}
              data-testid="sim-qc-select"
              className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
            >
              {qcDoors.length === 0 ? (
                <option value="">لا توجد أبواب بانتظار الفحص</option>
              ) : (
                qcDoors.map((d) => (
                  <option key={d.door.doorCode} value={d.door.doorCode}>
                    {d.door.doorCode} ({d.door.orderCode} · {d.door.modelCode})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={busy || !effectiveQc}
              data-testid="sim-qc-pass-btn"
              onClick={() =>
                void onAction({
                  action: "SIM_QC_PASS",
                  doorCode: effectiveQc,
                })
              }
              className="w-full rounded-xl bg-teal-700 py-2 font-extrabold text-white hover:bg-teal-800 disabled:opacity-45"
            >
              قبول الجودة ← تحويل الباب إلى «جاهز»
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <select
                value={qcFailStation}
                onChange={(e) =>
                  setQcFailStation(e.target.value as ProductionStationCode)
                }
                className={`rounded-xl border px-2 py-1.5 text-[11px] font-bold ${inputCls}`}
              >
                {PRODUCTION_STATIONS_ORDER.map((st) => (
                  <option key={st} value={st}>
                    إعادة إلى: {config.stations[st].nameAr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !effectiveQc}
                data-testid="sim-qc-fail-btn"
                onClick={() =>
                  void onAction({
                    action: "SIM_QC_FAIL_REWORK",
                    doorCode: effectiveQc,
                    targetStationCode: qcFailStation,
                    findingsAr: qcFailReason,
                  })
                }
                className="rounded-xl border border-purple-400 bg-purple-50 py-1.5 text-[11px] font-extrabold text-purple-900 hover:bg-purple-100 disabled:opacity-45"
              >
                رفض وإعادة عمل
              </button>
            </div>
            <input
              type="text"
              value={qcFailReason}
              onChange={(e) => setQcFailReason(e.target.value)}
              className={`w-full rounded-xl border px-2.5 py-1.5 text-[11px] ${inputCls}`}
              placeholder="ملاحظة فشل الجودة..."
            />
          </div>

          {/* 4. Stop / Resume Door */}
          <div className={`space-y-2 rounded-2xl border p-3.5 ${boxCls}`}>
            <div className="flex items-center gap-1.5 font-black">
              <PauseCircle className="h-3.5 w-3.5 text-rose-600" />
              <span>4. تسجيل توقف تشغيلي / استئناف</span>
            </div>
            <select
              value={effectiveStop}
              onChange={(e) => setStopTarget(e.target.value)}
              className={`w-full rounded-xl border px-3 py-1.5 text-xs font-bold ${inputCls}`}
            >
              {runningDoors.map((d) => (
                <option key={d.door.doorCode} value={d.door.doorCode}>
                  إيقاف: {d.door.doorCode} ({d.door.locationStation ? config.stations[d.door.locationStation].nameAr : ""})
                </option>
              ))}
            </select>
            <select
              value={stopReasonCode}
              onChange={(e) => {
                const code = e.target.value as ProductionStopRecord["reasonCode"];
                setStopReasonCode(code);
                const found = STOP_REASON_META.find((m) => m.code === code);
                if (found) setStopReasonText(found.labelAr);
              }}
              className={`w-full rounded-xl border px-3 py-1.5 text-xs font-bold ${inputCls}`}
            >
              {STOP_REASON_META.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.labelAr}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !effectiveStop}
              data-testid="sim-stop-door-btn"
              onClick={() =>
                void onAction({
                  action: "SIM_STOP_DOOR",
                  doorCode: effectiveStop,
                  reasonCode: stopReasonCode,
                  reasonAr: stopReasonText,
                })
              }
              className="w-full rounded-xl border border-rose-400 bg-rose-50 py-1.5 font-extrabold text-rose-900 hover:bg-rose-100 disabled:opacity-45"
            >
              تسجيل التوقف (تجميد عداد التشغيل)
            </button>

            {stoppedDoors.length > 0 && (
              <div className="flex gap-2 border-t border-stone-200 pt-2 dark:border-stone-800">
                <select
                  value={effectiveResume}
                  onChange={(e) => setResumeTarget(e.target.value)}
                  className={`flex-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold ${inputCls}`}
                >
                  {stoppedDoors.map((d) => (
                    <option key={d.door.doorCode} value={d.door.doorCode}>
                      استئناف: {d.door.doorCode}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !effectiveResume}
                  data-testid="sim-resume-door-btn"
                  onClick={() =>
                    void onAction({
                      action: "SIM_RESUME_DOOR",
                      doorCode: effectiveResume,
                    })
                  }
                  className="rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-[11px] font-extrabold text-white"
                >
                  استئناف
                </button>
              </div>
            )}
          </div>

          {/* 5. Reset Demo Data (with Confirmation) */}
          <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-3.5 text-amber-950">
            {!confirmReset ? (
              <button
                type="button"
                data-testid="sim-request-reset-btn"
                onClick={() => setConfirmReset(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500 bg-white py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>استعادة بيانات العرض الأصلية</span>
              </button>
            ) : (
              <div className="space-y-2">
                <p className="font-bold">
                  تأكيد استعادة السيناريوهات التجريبية الـ 15؟ (تبقى أوامر التشغيل الحية كما هي)
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="sim-confirm-reset-btn"
                    onClick={async () => {
                      await onAction({ action: "RESET_DEMO_DATA" });
                      setConfirmReset(false);
                    }}
                    className="flex-1 rounded-xl bg-amber-700 py-1.5 font-extrabold text-white"
                  >
                    نعم، استعادة الآن
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-bold"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface AuxModalsProps {
  config: ProductionBoardConfigDto;
  darkMode: boolean;
  busy: boolean;
  importOpen: boolean;
  configOpen: boolean;
  queueModal: {
    titleAr: string;
    doors: EnrichedProductionDoor[];
  } | null;
  exceptionModal: {
    item: EnrichedProductionDoor;
    kind: "late" | "stale";
  } | null;
  onCloseAll: () => void;
  onAction: (payload: Record<string, unknown>) => Promise<boolean>;
  onSelectDoor: (doorCode: string) => void;
}

export function ProductionBoardAuxModals({
  config,
  darkMode,
  busy,
  importOpen,
  configOpen,
  queueModal,
  exceptionModal,
  onCloseAll,
  onAction,
  onSelectDoor,
}: AuxModalsProps) {
  const [importText, setImportText] = useState("");
  const [staleHours, setStaleHours] = useState(config.staleThresholdHours);
  const [stationDraft, setStationDraft] = useState(() =>
    Object.fromEntries(
      PRODUCTION_STATIONS_ORDER.map((code) => [
        code,
        {
          referenceMinutes: config.stations[code].referenceMinutes,
          referenceCapacity: config.stations[code].referenceCapacity,
        },
      ])
    ) as Record<
      ProductionStationCode,
      { referenceMinutes: number; referenceCapacity: number }
    >
  );

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  // 1. JSON Import Modal
  if (importOpen) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        role="dialog"
        aria-modal="true"
        data-testid="production-import-modal"
        onClick={onCloseAll}
      >
        <div
          className={`w-full max-w-xl space-y-3 rounded-3xl border p-5 shadow-2xl ${cardCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-black">
              <Upload className="h-4 w-4 text-[#B87A3D]" />
              <span>استيراد بيانات الإنتاج JSON (متوافق مع الشاشات 06 / 07 / 08 / 10)</span>
            </div>
            <button type="button" onClick={onCloseAll} className="rounded-lg p-1">
              <X className="h-5 w-5" />
            </button>
          </div>
          <p className="text-xs text-stone-500">
            يتحقق النظام من صحة JSON وعدم تكرار المعرفات؛ الطلبات التجارية فقط (بدون أحداث تصنيع)
            تُدرج بصدق في «بانتظار بدء الإنتاج» دون اختلاق تواريخ تصنيع.
          </p>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#B87A3D] px-3 py-2 text-xs font-bold text-[#9A6027] hover:bg-[#B87A3D]/10">
            <Upload className="h-3.5 w-3.5" />
            <span>اختيار ملف JSON من جهازك</span>
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setImportText(String(reader.result ?? ""));
                reader.readAsText(file);
                e.target.value = "";
              }}
            />
          </label>
          <textarea
            rows={7}
            dir="ltr"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder='{"orderCode":"ORD-2026-9001","customer":{"name":"..."},"generatedDoors":[{"doorId":"DR-009001","modelCode":"FLAT","colorCode":"light_oak","widthMm":900,"heightMm":2100}]}'
            className={`w-full rounded-2xl border p-3 font-mono text-xs ${inputCls}`}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCloseAll}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold dark:border-stone-700"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={busy || !importText.trim()}
              data-testid="confirm-production-import-btn"
              onClick={async () => {
                const ok = await onAction({
                  action: "IMPORT_JSON",
                  rawJson: importText,
                });
                if (ok) {
                  setImportText("");
                  onCloseAll();
                }
              }}
              className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
            >
              تحقق واستيراد الآن
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Central Thresholds & Capacities Config Modal
  if (configOpen) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        role="dialog"
        aria-modal="true"
        data-testid="production-config-modal"
        onClick={onCloseAll}
      >
        <div
          className={`w-full max-w-xl space-y-4 rounded-3xl border p-5 shadow-2xl ${cardCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-black">
              <Settings2 className="h-4 w-4 text-[#B87A3D]" />
              <span>إعدادات المدد المرجعية وعتبات الركود والاختناق (مركزية)</span>
            </div>
            <button type="button" onClick={onCloseAll} className="rounded-lg p-1">
              <X className="h-5 w-5" />
            </button>
          </div>

          <p className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-950">
            هذه المدد والقدرات أرقام مرجعية تجريبية قابلة للتخصيص، ولا تمثل معيار تشغيل صناعي
            معتمداً قبل المعايرة الفعلية على خطوط مصنع سنديان.
          </p>

          <div className="flex items-center justify-between gap-3 text-xs">
            <label className="font-bold">عتبة الركود (ساعة دون تقدم تشغيلي مؤثر):</label>
            <input
              type="number"
              min={1}
              max={240}
              value={staleHours}
              onChange={(e) => setStaleHours(Number(e.target.value) || 48)}
              className={`w-24 rounded-xl border px-3 py-1.5 text-center font-mono font-bold ${inputCls}`}
            />
          </div>

          <div className="space-y-2 text-xs">
            {PRODUCTION_STATIONS_ORDER.map((code) => (
              <div
                key={code}
                className="grid grid-cols-3 items-center gap-2 rounded-xl border border-stone-200 p-2.5 dark:border-stone-800"
              >
                <span className="font-extrabold">{config.stations[code].nameAr}</span>
                <label className="flex items-center gap-1.5 text-[11px]">
                  <span>المرجعي (د):</span>
                  <input
                    type="number"
                    min={3}
                    max={120}
                    value={stationDraft[code].referenceMinutes}
                    onChange={(e) =>
                      setStationDraft((prev) => ({
                        ...prev,
                        [code]: {
                          ...prev[code],
                          referenceMinutes: Number(e.target.value) || 10,
                        },
                      }))
                    }
                    className={`w-16 rounded-lg border px-2 py-1 text-center font-mono font-bold ${inputCls}`}
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px]">
                  <span>القدرة:</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={stationDraft[code].referenceCapacity}
                    onChange={(e) =>
                      setStationDraft((prev) => ({
                        ...prev,
                        [code]: {
                          ...prev[code],
                          referenceCapacity: Number(e.target.value) || 3,
                        },
                      }))
                    }
                    className={`w-16 rounded-lg border px-2 py-1 text-center font-mono font-bold ${inputCls}`}
                  />
                </label>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCloseAll}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold dark:border-stone-700"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={busy}
              data-testid="save-production-config-btn"
              onClick={async () => {
                const ok = await onAction({
                  action: "UPDATE_CONFIG",
                  staleThresholdHours: staleHours,
                  stationsPatch: stationDraft,
                });
                if (ok) onCloseAll();
              }}
              className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
            >
              حفظ الإعدادات
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Inter-station Queue Inspector Modal (sorted oldest -> newest!)
  if (queueModal) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        role="dialog"
        aria-modal="true"
        data-testid="queue-inspector-modal"
        onClick={onCloseAll}
      >
        <div
          className={`max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-3xl border p-5 shadow-2xl ${cardCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
            <div className="flex items-center gap-2 font-black">
              <Clock className="h-4 w-4 text-[#B87A3D]" />
              <span>
                طابور الانتظار: {queueModal.titleAr} ({queueModal.doors.length} أبواب — مرتبة من
                الأقدم دخولاً)
              </span>
            </div>
            <button type="button" onClick={onCloseAll} className="rounded-lg p-1">
              <X className="h-5 w-5" />
            </button>
          </div>

          <p className="mt-2 text-[11px] text-stone-500">
            زمن الانتظار هنا يُحسب من لحظة دخول الطابور ولا يُحتسب زمن تشغيل للمحطة التالية.
          </p>

          <div className="mt-3 space-y-2 text-xs">
            {queueModal.doors.length === 0 ? (
              <div className="py-6 text-center text-stone-500">
                لا توجد أبواب منتظرة في هذا الطابور حالياً.
              </div>
            ) : (
              queueModal.doors.map((item, idx) => (
                <button
                  key={item.door.doorCode}
                  type="button"
                  onClick={() => {
                    onCloseAll();
                    onSelectDoor(item.door.doorCode);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-stone-200 p-3 text-right transition hover:border-[#0E6B4E] dark:border-stone-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-stone-400">
                        #{idx + 1}
                      </span>
                      <span dir="ltr" className="font-mono font-black">
                        {item.door.doorCode}
                      </span>
                      <span dir="ltr" className="font-mono text-[11px] text-stone-500">
                        {item.door.orderCode}
                      </span>
                      {item.flags.isLate && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[9.5px] font-bold text-red-900">
                          متأخر
                        </span>
                      )}
                      {item.flags.isStale && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-950">
                          راكد
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-stone-500">
                      {item.door.modelCode} · {item.door.colorNameAr} · التسليم المخطط:{" "}
                      {item.door.plannedDeliveryAt
                        ? formatRiyadhShortDate(item.door.plannedDeliveryAt)
                        : "غير محدد"}
                    </div>
                  </div>
                  <div className="text-left">
                    <div dir="ltr" className="font-mono text-xs font-black text-[#B87A3D]">
                      {formatLiveDuration(item.timers.waitDurationMs)}
                    </div>
                    <div className="text-[10px] text-stone-400">مدة الانتظار</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // 4. Late / Stale Badge Explanation Modal (Sections 11 & 12)
  if (exceptionModal) {
    const { item, kind } = exceptionModal;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        role="dialog"
        aria-modal="true"
        data-testid="exception-detail-modal"
        onClick={onCloseAll}
      >
        <div
          className={`w-full max-w-md space-y-3 rounded-3xl border p-5 shadow-2xl text-xs ${cardCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-black">
              {kind === "late" ? (
                <AlertOctagon className="h-5 w-5 text-red-600" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-amber-600" />
              )}
              <span>
                {kind === "late"
                  ? `تفاصيل التأخير — ${item.door.doorCode}`
                  : `تفاصيل الركود التشغيلي — ${item.door.doorCode}`}
              </span>
            </div>
            <button type="button" onClick={onCloseAll}>
              <X className="h-5 w-5" />
            </button>
          </div>

          {kind === "late" ? (
            <div className="space-y-2 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-red-950">
              <p className="font-bold">{item.flags.lateExplanationAr}</p>
              <div>
                الموعد المخطط لتسليم الطلب:{" "}
                <strong>
                  {item.door.plannedDeliveryAt
                    ? formatRiyadhDateTime(item.door.plannedDeliveryAt)
                    : "—"}
                </strong>
              </div>
              <div>
                الحالة الحالية: <strong>{item.flags.operationalStatusLabelAr}</strong>
              </div>
              <p className="text-[11px] opacity-85">
                ملاحظة: شارة «متأخر» مرتبطة بموعد التسليم المخطط للطلب وليست ناتجة عن مجرد تجاوز
                مدة محطة واحدة.
              </p>
            </div>
          ) : (
            <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950">
              <p className="font-bold">{item.flags.staleExplanationAr}</p>
              <div>
                آخر تقدم تشغيلي فعلي:{" "}
                <strong>{formatRiyadhDateTime(item.door.lastProgressAt)}</strong>
              </div>
              <div>
                الموقع الحالي: <strong>{item.flags.operationalStatusLabelAr}</strong>
              </div>
              <p className="text-[11px] opacity-85">
                تحديث الشاشة أو فتح سجل الباب لا يصفر عداد الركود؛ يصفّر فقط بحدث تقدم إنتاجي حقيقي.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                onCloseAll();
                onSelectDoor(item.door.doorCode);
              }}
              className="rounded-xl bg-[#0E6B4E] px-4 py-2 font-extrabold text-white"
            >
              فتح سجل الباب الكامل
            </button>
            <button
              type="button"
              onClick={onCloseAll}
              className="rounded-xl border border-stone-300 px-3 py-2 font-bold dark:border-stone-700"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
