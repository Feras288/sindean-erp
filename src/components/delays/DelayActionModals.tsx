"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FlaskConical,
  History,
  Info,
  MessageSquarePlus,
  PauseCircle,
  Play,
  QrCode,
  RotateCcw,
  Save,
  Settings,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_OVERRUN_SEVERITY_RULES,
  DEFAULT_STALE_SEVERITY_RULES,
  DEFAULT_STALE_THRESHOLD_HOURS,
  FOLLOW_UP_STATUS_META,
  MAX_STALE_THRESHOLD_HOURS,
  MIN_STALE_THRESHOLD_HOURS,
  NOTE_CATEGORY_OPTIONS,
  SHIFT_POLICY_NOTE_AR,
} from "@/domain/delays/config";
import {
  buildSuggestedAlertMessage,
  checkAlertCooldown,
  describeDoorLocationAr,
  formatDurationAr,
  formatRiyadhDateTimeCompact,
  suggestAlertRecipient,
} from "@/domain/delays/engine";
import type {
  DelayAuditEventDto,
  DelayCenterConfigDto,
  DelayDoorRecordDto,
  DelayFollowUpAlertDto,
  EvaluatedOverrunCase,
  EvaluatedStaleCase,
  FollowUpStatusKey,
  NoteCategoryCode,
  OverrunSeverityRules,
  StaleSeverityRules,
} from "@/domain/delays/types";
import {
  DEFAULT_STATION_CONFIGS,
  PRODUCTION_STATIONS_ORDER,
} from "@/domain/production-board/config";
import type { ProductionStationCode } from "@/domain/production-board/types";

/* ============================================================================
 * 1. SEND STATION ALERT MODAL (Section 19 & Scenarios 9-10)
 * ========================================================================== */

interface SendAlertModalProps {
  door: DelayDoorRecordDto | null;
  overrunCase: EvaluatedOverrunCase | null;
  staleCase: EvaluatedStaleCase | null;
  alerts: DelayFollowUpAlertDto[];
  config: DelayCenterConfigDto;
  nowMs: number;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    doorCode: string;
    incidentKind: "OVERRUN" | "STALE" | "BOTH";
    incidentCode: string | null;
    targetStationCode: ProductionStationCode | "QUALITY_CHECK" | null;
    targetRecipientLabelAr: string;
    messageAr: string;
    confirmCooldownOverride: boolean;
  }) => Promise<void>;
}

export function SendAlertModal({
  door,
  overrunCase,
  staleCase,
  alerts,
  config,
  nowMs,
  busy,
  darkMode,
  onClose,
  onSubmit,
}: SendAlertModalProps) {
  const incidentKind: "OVERRUN" | "STALE" | "BOTH" =
    overrunCase && staleCase ? "BOTH" : overrunCase ? "OVERRUN" : "STALE";

  const suggestion = useMemo(
    () => (door ? suggestAlertRecipient(door) : null),
    [door]
  );

  const cooldown = useMemo(
    () =>
      door
        ? checkAlertCooldown({
            alerts,
            doorCode: door.doorCode,
            cooldownMinutes: config.alertCooldownMinutes,
            nowMs,
          })
        : null,
    [alerts, door, config.alertCooldownMinutes, nowMs]
  );

  const [selectedRecipient, setSelectedRecipient] = useState("");
  const [selectedStation, setSelectedStation] = useState<
    ProductionStationCode | "QUALITY_CHECK" | null
  >(null);
  const [messageAr, setMessageAr] = useState("");
  const [confirmOverride, setConfirmOverride] = useState(false);

  useEffect(() => {
    if (!door || !suggestion) return;
    setSelectedRecipient(
      suggestion.recipientAvailable
        ? suggestion.targetRecipientLabelAr
        : suggestion.fallbackOptions[0]?.labelAr ?? ""
    );
    setSelectedStation(
      suggestion.recipientAvailable
        ? suggestion.targetStationCode
        : (suggestion.fallbackOptions[0]?.stationCode ?? null)
    );
    setMessageAr(
      buildSuggestedAlertMessage({
        door,
        kind: incidentKind,
        thresholdHours: config.staleThresholdHours,
      })
    );
    setConfirmOverride(false);
  }, [door, suggestion, incidentKind, config.staleThresholdHours]);

  useEffect(() => {
    if (!door) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [door, onClose]);

  if (!door || !suggestion) return null;

  const modalBg = darkMode
    ? "bg-[#1A1614] text-[#F5EFE8] border-[#332C26]"
    : "bg-white text-[#171412] border-[#E6DDD1]";
  const subBg = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#FAF8F5] border-[#EAE2D7]";
  const muted = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";

  const blockedByCooldown = Boolean(cooldown?.inCooldown && !confirmOverride);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-alert-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="send-alert-modal"
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden ${modalBg}`}
      >
        <div className="flex items-center justify-between border-b border-[#E6DDD1]/80 dark:border-[#2E2823] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0E6B4E]/15 text-[#0E6B4E]">
              <Bell className="h-4 w-4" />
            </span>
            <div>
              <h2 id="send-alert-title" className="text-sm font-bold">
                تنبيه المحطة (محاكاة متابعة إشرافية)
              </h2>
              <p className={`text-[11px] ${muted}`}>
                الباب{" "}
                <span dir="ltr" className="font-mono font-bold">
                  {door.doorCode}
                </span>{" "}
                · الطلب{" "}
                <span dir="ltr" className="font-mono">
                  {door.orderCode}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (blockedByCooldown || !messageAr.trim()) return;
            await onSubmit({
              doorCode: door.doorCode,
              incidentKind,
              incidentCode:
                overrunCase?.openIncident?.incidentCode ??
                staleCase?.openIncident?.incidentCode ??
                null,
              targetStationCode: selectedStation,
              targetRecipientLabelAr: selectedRecipient,
              messageAr: messageAr.trim(),
              confirmCooldownOverride: confirmOverride,
            });
          }}
          className="p-5 space-y-4 text-xs"
        >
          {/* Case Context Summary */}
          <div className={`rounded-xl border p-3 grid grid-cols-2 gap-2.5 ${subBg}`}>
            <div>
              <div className={muted}>نوع الاستثناء</div>
              <div className="font-bold mt-0.5">
                {incidentKind === "BOTH"
                  ? "متأخر تشغيلياً + راكد"
                  : incidentKind === "OVERRUN"
                    ? "تجاوز زمن التشغيل"
                    : "ركود — غياب مسح"}
              </div>
            </div>
            <div>
              <div className={muted}>الموقع الحالي</div>
              <div className="font-bold mt-0.5">
                {describeDoorLocationAr(door)}
              </div>
            </div>
            {overrunCase && (
              <div>
                <div className={muted}>مدة التجاوز التشغيلي</div>
                <div className="font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                  +{formatDurationAr(overrunCase.overrunMs)} ({overrunCase.overrunPct}%)
                </div>
              </div>
            )}
            {staleCase && (
              <div>
                <div className={muted}>تجاوز عتبة الركود</div>
                <div className="font-bold text-amber-800 dark:text-amber-300 mt-0.5">
                  +{formatDurationAr(staleCase.exceededByMs)}
                </div>
              </div>
            )}
          </div>

          {/* Cooldown Anti-Spam Warning (Scenario 10!) */}
          {cooldown?.inCooldown && cooldown.lastAlert && (
            <div
              data-testid="alert-cooldown-warning"
              className="rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/50 dark:border-amber-500/60 p-3 space-y-2"
            >
              <div className="flex items-start gap-2 text-amber-950 dark:text-amber-200 font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  تنبيه سابق مسجّل قبل {cooldown.minutesSinceLast ?? 0} دقيقة (
                  <span dir="ltr" className="font-mono">
                    {formatRiyadhDateTimeCompact(cooldown.lastAlert.createdAt)}
                  </span>
                  ) — المتبقي من فترة التهدئة: {cooldown.remainingMinutes} د
                </span>
              </div>
              <p className="text-[11px] text-amber-900 dark:text-amber-100">
                الجهة السابقة: {cooldown.lastAlert.targetRecipientLabelAr}. لتجنب إزعاج المحطة بلا سياق، يرجى تأكيد ضرورة التصعيد قبل تكرار التنبيه.
              </p>
              <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-950 dark:text-amber-100">
                <input
                  type="checkbox"
                  checked={confirmOverride}
                  onChange={(e) => setConfirmOverride(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#B87A3D]"
                />
                <span>أؤكد ضرورة تكرار التنبيه والتصعيد لهذه الحالة الآن</span>
              </label>
            </div>
          )}

          {/* Target Recipient Selection */}
          <div>
            <label
              htmlFor="alert-recipient-select"
              className="block font-bold mb-1"
            >
              الجهة المستهدفة المقترحة
            </label>
            <p className={`text-[11px] mb-1.5 ${muted}`}>
              {suggestion.explanationAr}
            </p>
            <select
              id="alert-recipient-select"
              value={selectedRecipient}
              onChange={(e) => {
                const label = e.target.value;
                setSelectedRecipient(label);
                const opt = suggestion.fallbackOptions.find(
                  (o) => o.labelAr === label
                );
                setSelectedStation(
                  opt ? opt.stationCode : suggestion.targetStationCode
                );
              }}
              className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold ${subBg}`}
            >
              {suggestion.recipientAvailable && (
                <option value={suggestion.targetRecipientLabelAr}>
                  {suggestion.targetRecipientLabelAr} (المقترح تلقائياً)
                </option>
              )}
              {suggestion.fallbackOptions
                .filter((o) => o.labelAr !== suggestion.targetRecipientLabelAr)
                .map((opt) => (
                  <option key={opt.labelAr} value={opt.labelAr}>
                    {opt.labelAr}
                  </option>
                ))}
            </select>
          </div>

          {/* Message Textarea */}
          <div>
            <label htmlFor="alert-message-input" className="block font-bold mb-1">
              نص التنبيه المقترح
            </label>
            <textarea
              id="alert-message-input"
              rows={3}
              required
              value={messageAr}
              onChange={(e) => setMessageAr(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs leading-relaxed ${subBg}`}
            />
          </div>

          {/* Honest Prototype Disclosure */}
          <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/80 dark:bg-sky-950/30 dark:border-sky-500/40 p-2.5 text-[11px] text-sky-950 dark:text-sky-100">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-700 dark:text-sky-300" />
            <span>
              تُسجّل هذه العملية كمحاكاة إرسال تنبيه محلية في سجل المتابعة، ولا ترسل إشعاراً خارجياً إلى جهاز عامل، ولا تغيّر حالة الباب أو تنقله بين المحطات.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E6DDD1] dark:border-[#332C26] px-4 py-2 font-bold hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy || blockedByCooldown || !messageAr.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B563F] disabled:opacity-45 transition"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>تأكيد محاكاة إرسال التنبيه</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. ADD FOLLOW-UP NOTE MODAL (Section 20 & Scenario 11)
 * ========================================================================== */

interface AddNoteModalProps {
  door: DelayDoorRecordDto | null;
  overrunCase: EvaluatedOverrunCase | null;
  staleCase: EvaluatedStaleCase | null;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    doorCode: string;
    incidentKind: "OVERRUN" | "STALE" | "BOTH" | "GENERAL";
    incidentCode: string | null;
    categoryCode: NoteCategoryCode;
    textAr: string;
    followUpStatusAfter: FollowUpStatusKey;
  }) => Promise<void>;
}

export function AddNoteModal({
  door,
  overrunCase,
  staleCase,
  busy,
  darkMode,
  onClose,
  onSubmit,
}: AddNoteModalProps) {
  const [categoryCode, setCategoryCode] =
    useState<NoteCategoryCode>("CONTACTED_OPERATOR");
  const [textAr, setTextAr] = useState("");
  const [followUpStatusAfter, setFollowUpStatusAfter] =
    useState<FollowUpStatusKey>("FOLLOWED_UP");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!door) return;
    setCategoryCode("CONTACTED_OPERATOR");
    setTextAr("");
    setFollowUpStatusAfter("FOLLOWED_UP");
    setValidationError(null);
  }, [door]);

  useEffect(() => {
    if (!door) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [door, onClose]);

  if (!door) return null;

  const incidentKind: "OVERRUN" | "STALE" | "BOTH" | "GENERAL" =
    overrunCase && staleCase
      ? "BOTH"
      : overrunCase
        ? "OVERRUN"
        : staleCase
          ? "STALE"
          : "GENERAL";

  const modalBg = darkMode
    ? "bg-[#1A1614] text-[#F5EFE8] border-[#332C26]"
    : "bg-white text-[#171412] border-[#E6DDD1]";
  const subBg = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#FAF8F5] border-[#EAE2D7]";
  const muted = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-note-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="add-note-modal"
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden ${modalBg}`}
      >
        <div className="flex items-center justify-between border-b border-[#E6DDD1]/80 dark:border-[#2E2823] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#B87A3D]/15 text-[#99612B]">
              <MessageSquarePlus className="h-4 w-4" />
            </span>
            <div>
              <h2 id="add-note-title" className="text-sm font-bold">
                إضافة ملاحظة متابعة إشرافية
              </h2>
              <p className={`text-[11px] ${muted}`}>
                الباب{" "}
                <span dir="ltr" className="font-mono font-bold">
                  {door.doorCode}
                </span>{" "}
                · {door.customerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!textAr.trim()) {
              setValidationError("يرجى كتابة نص الملاحظة قبل الحفظ.");
              return;
            }
            setValidationError(null);
            await onSubmit({
              doorCode: door.doorCode,
              incidentKind,
              incidentCode:
                overrunCase?.openIncident?.incidentCode ??
                staleCase?.openIncident?.incidentCode ??
                null,
              categoryCode,
              textAr: textAr.trim(),
              followUpStatusAfter,
            });
          }}
          className="p-5 space-y-4 text-xs"
        >
          {/* Category Chips */}
          <div>
            <div className="font-bold mb-1.5">تصنيف الملاحظة (اختيار سريع)</div>
            <div className="flex flex-wrap gap-1.5">
              {NOTE_CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => {
                    setCategoryCode(opt.code);
                    if (!textAr.trim() && opt.templateAr) {
                      setTextAr(opt.templateAr);
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    categoryCode === opt.code
                      ? "bg-[#171412] text-white border-[#171412]"
                      : `${subBg} hover:border-[#B87A3D]`
                  }`}
                >
                  {opt.labelAr}
                </button>
              ))}
            </div>
          </div>

          {/* Note Input */}
          <div>
            <label htmlFor="follow-up-note-input" className="block font-bold mb-1">
              نص ملاحظة المتابعة
            </label>
            <textarea
              id="follow-up-note-input"
              rows={3}
              placeholder="مثال: تم التواصل مع عامل المحطة وتبين انتظار معايرة مقص الليزر..."
              value={textAr}
              onChange={(e) => {
                setTextAr(e.target.value);
                if (validationError) setValidationError(null);
              }}
              className={`w-full rounded-xl border px-3 py-2 text-xs leading-relaxed ${subBg}`}
            />
            {validationError && (
              <p className="mt-1 text-[11px] font-bold text-rose-600">
                {validationError}
              </p>
            )}
          </div>

          {/* Administrative Follow-up Status */}
          <div>
            <label
              htmlFor="note-followup-status"
              className="block font-bold mb-1"
            >
              حالة المتابعة الإدارية بعد الحفظ
            </label>
            <select
              id="note-followup-status"
              value={followUpStatusAfter}
              onChange={(e) =>
                setFollowUpStatusAfter(e.target.value as FollowUpStatusKey)
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold ${subBg}`}
            >
              {(
                [
                  "FOLLOWED_UP",
                  "AWAITING_STATION",
                  "NEEDS_ESCALATION",
                  "NEW",
                ] as const
              ).map((k) => (
                <option key={k} value={k}>
                  {FOLLOW_UP_STATUS_META[k].labelAr}
                </option>
              ))}
            </select>
          </div>

          {/* Strict Rule Reminder */}
          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50/75 dark:bg-amber-950/30 dark:border-amber-500/40 p-2.5 text-[11px] text-amber-950 dark:text-amber-100">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
            <span>
              حفظ الملاحظة يوثّق المتابعة الإدارية فقط — ولا يغيّر وقت آخر مسح (
              <span dir="ltr" className="font-mono">
                lastScanAt
              </span>
              )، ولا يُعد تقدماً إنتاجياً، ولا يغلق حالة التأخر أو الركود تلقائياً.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E6DDD1] dark:border-[#332C26] px-4 py-2 font-bold hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2 font-bold text-white hover:bg-[#99612B] disabled:opacity-45 transition"
            >
              <Save className="h-3.5 w-3.5" />
              <span>حفظ الملاحظة</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. STALE POLICY & RULES SETTINGS MODAL (Section 11 & Scenario 8)
 * ========================================================================== */

interface DelaySettingsModalProps {
  open: boolean;
  config: DelayCenterConfigDto;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSave: (payload: {
    staleThresholdHours: number;
    alertCooldownMinutes: number;
    stationExpectedDurations: Record<ProductionStationCode, number>;
    overrunSeverityRules: OverrunSeverityRules;
    staleSeverityRules: StaleSeverityRules;
    syncBoardStaleThreshold: boolean;
    resetToDefaults?: boolean;
  }) => Promise<void>;
}

export function DelaySettingsModal({
  open,
  config,
  busy,
  darkMode,
  onClose,
  onSave,
}: DelaySettingsModalProps) {
  const [thresholdHours, setThresholdHours] = useState<string>(
    String(config.staleThresholdHours)
  );
  const [cooldownMin, setCooldownMin] = useState<string>(
    String(config.alertCooldownMinutes)
  );
  const [durations, setDurations] = useState<Record<ProductionStationCode, number>>(
    config.stationExpectedDurations
  );
  const [overrunRules, setOverrunRules] = useState<OverrunSeverityRules>(
    config.overrunSeverityRules
  );
  const [staleRules, setStaleRules] = useState<StaleSeverityRules>(
    config.staleSeverityRules
  );
  const [syncBoard, setSyncBoard] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setThresholdHours(String(config.staleThresholdHours));
    setCooldownMin(String(config.alertCooldownMinutes));
    setDurations({ ...config.stationExpectedDurations });
    setOverrunRules({ ...config.overrunSeverityRules });
    setStaleRules({ ...config.staleSeverityRules });
    setSyncBoard(false);
    setErrorMsg(null);
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const modalBg = darkMode
    ? "bg-[#1A1614] text-[#F5EFE8] border-[#332C26]"
    : "bg-white text-[#171412] border-[#E6DDD1]";
  const subBg = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#FAF8F5] border-[#EAE2D7]";
  const muted = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delay-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="delay-settings-modal"
        className={`w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ${modalBg}`}
      >
        <div className="flex items-center justify-between border-b border-[#E6DDD1]/80 dark:border-[#2E2823] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#171412] text-[#D19A5E]">
              <Settings className="h-4 w-4" />
            </span>
            <div>
              <h2 id="delay-settings-title" className="text-sm font-bold">
                تعديل قاعدة الركود والمدد المرجعية للمحاكاة
              </h2>
              <p className={`text-[11px] ${muted}`}>
                إعدادات محلية فورية تعيد احتساب الحالات دون تعديل أوقات المسح الأصلية أو التاريخ.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const parsed = Number(thresholdHours);
            if (
              !Number.isFinite(parsed) ||
              parsed < MIN_STALE_THRESHOLD_HOURS ||
              parsed > MAX_STALE_THRESHOLD_HOURS
            ) {
              setErrorMsg(
                `يجب إدخال قيمة صحيحة بين ${MIN_STALE_THRESHOLD_HOURS} و ${MAX_STALE_THRESHOLD_HOURS} ساعة (لا يُقبل الصفر أو القيم السالبة).`
              );
              return;
            }
            const parsedCooldown = Math.max(
              1,
              Math.min(240, Math.round(Number(cooldownMin) || 30))
            );
            setErrorMsg(null);
            await onSave({
              staleThresholdHours: Math.round(parsed),
              alertCooldownMinutes: parsedCooldown,
              stationExpectedDurations: durations,
              overrunSeverityRules: overrunRules,
              staleSeverityRules: staleRules,
              syncBoardStaleThreshold: syncBoard,
            });
          }}
          className="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto"
        >
          {/* Stale Threshold */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stale-threshold-input"
                className="block font-bold mb-1"
              >
                عتبة الركود (بالساعات: {MIN_STALE_THRESHOLD_HOURS}–{MAX_STALE_THRESHOLD_HOURS})
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="stale-threshold-input"
                  type="number"
                  min={MIN_STALE_THRESHOLD_HOURS}
                  max={MAX_STALE_THRESHOLD_HOURS}
                  step={1}
                  value={thresholdHours}
                  onChange={(e) => {
                    setThresholdHours(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  dir="ltr"
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold ${subBg}`}
                />
                <span className="font-bold shrink-0">ساعة</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="alert-cooldown-input"
                className="block font-bold mb-1"
              >
                فترة تهدئة تكرار التنبيه (دقيقة)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="alert-cooldown-input"
                  type="number"
                  min={1}
                  max={240}
                  step={1}
                  value={cooldownMin}
                  onChange={(e) => setCooldownMin(e.target.value)}
                  dir="ltr"
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold ${subBg}`}
                />
                <span className="font-bold shrink-0">دقيقة</span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-lg bg-rose-50 border border-rose-300 px-3 py-2 font-bold text-rose-800">
              {errorMsg}
            </p>
          )}

          {/* Shift Policy Note (Section 10) */}
          <div className={`rounded-xl border p-3 text-[11px] leading-relaxed ${subBg}`}>
            <div className="font-bold text-[#99612B] mb-0.5">
              سياسة الورديات المطبقة حالياً (ساعات متصلة 24/7):
            </div>
            <p className={muted}>{SHIFT_POLICY_NOTE_AR}</p>
          </div>

          {/* Station Reference Durations */}
          <div>
            <div className="font-bold mb-1">
              المدد المرجعية للمحطات الخمس (قيم محاكاة بالدقائق)
            </div>
            <p className={`text-[11px] mb-2 ${muted}`}>
              العمليات الجارية والتاريخية تحتفظ بمدتها المرجعية المحفوظة وقت بدئها، ولا يُعاد حسابها بأثر رجعي.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {PRODUCTION_STATIONS_ORDER.map((st) => (
                <div
                  key={st}
                  className={`rounded-xl border p-2 text-center ${subBg}`}
                >
                  <div className="text-[11px] font-bold truncate">
                    {DEFAULT_STATION_CONFIGS[st].shortNameAr}
                  </div>
                  <input
                    type="number"
                    min={3}
                    max={240}
                    aria-label={`المدة المرجعية لمحطة ${DEFAULT_STATION_CONFIGS[st].nameAr}`}
                    value={durations[st]}
                    onChange={(e) =>
                      setDurations((prev) => ({
                        ...prev,
                        [st]: Math.max(3, Math.min(240, Number(e.target.value) || 10)),
                      }))
                    }
                    dir="ltr"
                    className="mt-1.5 w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 text-center font-mono text-xs font-bold"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Editable Severity Classification Rules (Section 15) */}
          <div className={`rounded-xl border p-3 space-y-3 ${subBg}`}>
            <div>
              <div className="font-bold text-[#99612B]">
                قواعد تصنيف الخطورة القابلة للتعديل (تصنيف محاكاة إشرافي)
              </div>
              <p className={`text-[11px] mt-0.5 ${muted}`}>
                يتدرج التصنيف إلى: يحتاج متابعة → مرتفع → حرج. التصنيف إرشادي تشغيلي وليس تقييم سلامة صناعية رسمياً.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label
                  htmlFor="ovr-crit-pct"
                  className={`block text-[10px] font-bold mb-1 ${muted}`}
                >
                  حرج: نسبة التجاوز ≥ %
                </label>
                <input
                  id="ovr-crit-pct"
                  type="number"
                  min={20}
                  max={500}
                  value={overrunRules.criticalPct}
                  onChange={(e) =>
                    setOverrunRules((r) => ({
                      ...r,
                      criticalPct: Math.max(20, Math.min(500, Number(e.target.value) || 100)),
                    }))
                  }
                  dir="ltr"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 font-mono text-xs font-bold"
                />
              </div>
              <div>
                <label
                  htmlFor="ovr-crit-min"
                  className={`block text-[10px] font-bold mb-1 ${muted}`}
                >
                  حرج: تجاوز ≥ (دقيقة)
                </label>
                <input
                  id="ovr-crit-min"
                  type="number"
                  min={2}
                  max={240}
                  value={overrunRules.criticalMinutes}
                  onChange={(e) =>
                    setOverrunRules((r) => ({
                      ...r,
                      criticalMinutes: Math.max(2, Math.min(240, Number(e.target.value) || 15)),
                    }))
                  }
                  dir="ltr"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 font-mono text-xs font-bold"
                />
              </div>
              <div>
                <label
                  htmlFor="ovr-high-pct"
                  className={`block text-[10px] font-bold mb-1 ${muted}`}
                >
                  مرتفع: نسبة التجاوز ≥ %
                </label>
                <input
                  id="ovr-high-pct"
                  type="number"
                  min={10}
                  max={400}
                  value={overrunRules.highPct}
                  onChange={(e) =>
                    setOverrunRules((r) => ({
                      ...r,
                      highPct: Math.max(10, Math.min(400, Number(e.target.value) || 50)),
                    }))
                  }
                  dir="ltr"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 font-mono text-xs font-bold"
                />
              </div>
              <div>
                <label
                  htmlFor="ovr-high-min"
                  className={`block text-[10px] font-bold mb-1 ${muted}`}
                >
                  مرتفع: تجاوز ≥ (دقيقة)
                </label>
                <input
                  id="ovr-high-min"
                  type="number"
                  min={1}
                  max={180}
                  value={overrunRules.highMinutes}
                  onChange={(e) =>
                    setOverrunRules((r) => ({
                      ...r,
                      highMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 8)),
                    }))
                  }
                  dir="ltr"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 font-mono text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E6DDD1]/70 dark:border-[#332C26]">
              <div>
                <label
                  htmlFor="stl-crit-hrs"
                  className={`block text-[10px] font-bold mb-1 ${muted}`}
                >
                  ركود حرج: تجاوز العتبة ≥ (ساعة)
                </label>
                <input
                  id="stl-crit-hrs"
                  type="number"
                  min={2}
                  max={168}
                  value={staleRules.criticalOverThresholdHours}
                  onChange={(e) =>
                    setStaleRules((r) => ({
                      ...r,
                      criticalOverThresholdHours: Math.max(
                        2,
                        Math.min(168, Number(e.target.value) || 8)
                      ),
                    }))
                  }
                  dir="ltr"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 font-mono text-xs font-bold"
                />
              </div>
              <div>
                <label
                  htmlFor="stl-high-hrs"
                  className={`block text-[10px] font-bold mb-1 ${muted}`}
                >
                  ركود مرتفع: تجاوز العتبة ≥ (ساعة)
                </label>
                <input
                  id="stl-high-hrs"
                  type="number"
                  min={1}
                  max={120}
                  value={staleRules.highOverThresholdHours}
                  onChange={(e) =>
                    setStaleRules((r) => ({
                      ...r,
                      highOverThresholdHours: Math.max(
                        1,
                        Math.min(120, Number(e.target.value) || 2)
                      ),
                    }))
                  }
                  dir="ltr"
                  className="w-full rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2 py-1 font-mono text-xs font-bold"
                />
              </div>
            </div>
          </div>

          {/* Optional Sync with Screen 10 */}
          <label className={`flex items-start gap-2 rounded-xl border p-3 cursor-pointer ${subBg}`}>
            <input
              type="checkbox"
              checked={syncBoard}
              onChange={(e) => setSyncBoard(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[#0E6B4E]"
            />
            <span className="text-[11px] leading-relaxed">
              توحيد عتبة الركود هذه مع لوحة الإنتاج (الشاشة 10) أيضاً — العتبة الحالية في شاشة 10 هي{" "}
              <strong dir="ltr" className="font-mono">
                {config.productionBoardStaleThresholdHours}h
              </strong>
              .
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6DDD1]/80 dark:border-[#2E2823]">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onSave({
                  staleThresholdHours: DEFAULT_STALE_THRESHOLD_HOURS,
                  alertCooldownMinutes: 30,
                  stationExpectedDurations: {
                    CLADDING: 14,
                    CUTTING: 12,
                    AUTO_LINE: 18,
                    FRAMES: 15,
                    PACKAGING: 10,
                  },
                  overrunSeverityRules: { ...DEFAULT_OVERRUN_SEVERITY_RULES },
                  staleSeverityRules: { ...DEFAULT_STALE_SEVERITY_RULES },
                  syncBoardStaleThreshold: false,
                  resetToDefaults: true,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD1] dark:border-[#332C26] px-3 py-2 font-bold hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>استعادة الافتراضي (4 ساعات)</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#E6DDD1] dark:border-[#332C26] px-4 py-2 font-bold hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B563F] disabled:opacity-45"
              >
                <Save className="h-3.5 w-3.5" />
                <span>حفظ وإعادة الاحتساب</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. DEMO SCENARIOS, IMPORT/EXPORT & AUDIT TRAIL DRAWER (Sections 36-37)
 * ========================================================================== */

interface DelaysDemoToolsDrawerProps {
  open: boolean;
  overrunCases: EvaluatedOverrunCase[];
  staleCases: EvaluatedStaleCase[];
  auditEvents: DelayAuditEventDto[];
  canRunSim: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSimRecordScan: (doorCode: string) => Promise<void>;
  onSimCompleteOverrun: (doorCode: string) => Promise<void>;
  onSimToggleStop: (doorCode: string) => Promise<void>;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImportJson: (rawJson: string) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function DelaysDemoToolsDrawer({
  open,
  overrunCases,
  staleCases,
  auditEvents,
  canRunSim,
  busy,
  darkMode,
  onClose,
  onSimRecordScan,
  onSimCompleteOverrun,
  onSimToggleStop,
  onExportJson,
  onExportCsv,
  onImportJson,
  onResetDemo,
}: DelaysDemoToolsDrawerProps) {
  const [importText, setImportText] = useState("");
  const [selectedScanDoor, setSelectedScanDoor] = useState("");
  const [selectedOverrunDoor, setSelectedOverrunDoor] = useState("");

  useEffect(() => {
    if (!open) return;
    if (!selectedScanDoor && staleCases[0]) {
      setSelectedScanDoor(staleCases[0].door.doorCode);
    }
    const runningOverrun = overrunCases.find((c) => !c.isStopped) ?? overrunCases[0];
    if (!selectedOverrunDoor && runningOverrun) {
      setSelectedOverrunDoor(runningOverrun.door.doorCode);
    }
  }, [open, staleCases, overrunCases, selectedScanDoor, selectedOverrunDoor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const panelBg = darkMode
    ? "bg-[#171412] text-[#F5EFE8] border-[#2E2823]"
    : "bg-white text-[#171412] border-[#E6DDD1]";
  const subBg = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#FAF8F5] border-[#EAE2D7]";
  const muted = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-tools-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="delays-demo-drawer"
        className={`relative flex h-full w-full max-w-[520px] flex-col border-r shadow-2xl ${panelBg}`}
      >
        <div className="flex items-center justify-between border-b border-[#E6DDD1]/80 dark:border-[#2E2823] px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#B87A3D]/15 text-[#99612B]">
              <FlaskConical className="h-4 w-4" />
            </span>
            <div>
              <h2 id="demo-tools-drawer-title" className="text-sm font-bold">
                أدوات العرض التجريبي والاستيراد والتصدير وسجل الأحداث
              </h2>
              <p className={`text-[11px] ${muted}`}>
                اختبار سيناريوهات التجاوز والركود (1–16) وتبادل بيانات JSON بين الشاشات
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs">
          {/* Interactive Simulation Triggers (Scenarios 3, 14, live scan recovery) */}
          <div className={`rounded-xl border p-3.5 space-y-3 ${subBg}`}>
            <h3 className="font-bold text-[#99612B] flex items-center gap-1.5">
              <Play className="h-3.5 w-3.5" />
              <span>محاكاة سيناريوهات التشغيل الحية</span>
            </h3>

            {/* Record fresh scan -> resolves stale preserving history */}
            <div className="space-y-1.5">
              <div className="font-semibold">
                1. محاكاة مسح جديد لباب راكد (يحدّث lastScanAt ويغلق الركود مع حفظ التاريخ)
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={selectedScanDoor}
                  onChange={(e) => setSelectedScanDoor(e.target.value)}
                  className="flex-1 rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2.5 py-1.5 font-mono text-xs"
                >
                  {staleCases.map((s) => (
                    <option key={s.door.doorCode} value={s.door.doorCode}>
                      {s.door.doorCode} ({s.locationLabelAr})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!canRunSim || busy || !selectedScanDoor}
                  onClick={() => onSimRecordScan(selectedScanDoor)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-3 py-1.5 font-bold text-white hover:bg-[#0B563F] disabled:opacity-45"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>تسجيل مسح</span>
                </button>
              </div>
            </div>

            {/* Complete Overrun Op (Scenario 14) or Toggle Stop (Scenario 3) */}
            <div className="space-y-1.5 pt-2 border-t border-[#E6DDD1]/70 dark:border-[#332C26]">
              <div className="font-semibold">
                2. سيناريو 3 و14 — إيقاف/استئناف أو إكمال عملية متجاوزة (تُغلق وتبقى بالخريطة)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedOverrunDoor}
                  onChange={(e) => setSelectedOverrunDoor(e.target.value)}
                  className="flex-1 min-w-[160px] rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2.5 py-1.5 font-mono text-xs"
                >
                  {overrunCases.map((o) => (
                    <option key={o.door.doorCode} value={o.door.doorCode}>
                      {o.door.doorCode} ({o.stationNameAr}
                      {o.isStopped ? " — متوقف" : ""})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!canRunSim || busy || !selectedOverrunDoor}
                  onClick={() => onSimToggleStop(selectedOverrunDoor)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-45"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>إيقاف / استئناف</span>
                </button>
                <button
                  type="button"
                  disabled={!canRunSim || busy || !selectedOverrunDoor}
                  onClick={() => onSimCompleteOverrun(selectedOverrunDoor)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-2.5 py-1.5 font-bold text-white hover:bg-[#2F2A26] disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>إكمال العملية</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E6DDD1]/70 dark:border-[#332C26] flex justify-end">
              <button
                type="button"
                disabled={!canRunSim || busy}
                onClick={onResetDemo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-45"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>إعادة ضبط بيانات العرض التجريبية</span>
              </button>
            </div>
          </div>

          {/* Export / Import Section (Section 36) */}
          <div className={`rounded-xl border p-3.5 space-y-3 ${subBg}`}>
            <h3 className="font-bold text-[#0E6B4E] dark:text-[#34D399]">
              استيراد وتصدير البيانات (JSON / CSV)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportJson}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2 font-bold text-white hover:bg-[#0B563F]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير تقرير الاستثناءات JSON</span>
              </button>
              <button
                type="button"
                onClick={onExportCsv}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#171412] dark:border-[#E6DDD1] px-3 py-2 font-bold hover:bg-[#171412] hover:text-white"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>تصدير الجدول المصفّى CSV</span>
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#E6DDD1]/70 dark:border-[#332C26]">
              <div className="font-semibold">
                استيراد بيانات الإنتاج JSON (متوافق مع الشاشات 06 و10 و11 و12 و13)
              </div>
              <input
                type="file"
                accept=".json,application/json"
                disabled={!canRunSim}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === "string") {
                      setImportText(reader.result);
                    }
                  };
                  reader.readAsText(file);
                }}
                className="block w-full text-[11px]"
              />
              <textarea
                rows={4}
                placeholder='{"schemaVersion":"1.0.0","doors":[...],"historicalIncidents":[...]}'
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                dir="ltr"
                className="w-full rounded-xl border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] p-2.5 font-mono text-[11px]"
              />
              <button
                type="button"
                disabled={!canRunSim || busy || !importText.trim()}
                onClick={async () => {
                  await onImportJson(importText);
                  setImportText("");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-3.5 py-2 font-bold text-white hover:bg-[#99612B] disabled:opacity-45"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>تحقق واستيراد JSON</span>
              </button>
            </div>
          </div>

          {/* Audit Event Log */}
          <div className={`rounded-xl border p-3.5 space-y-2.5 ${subBg}`}>
            <h3 className="font-bold flex items-center gap-1.5">
              <History className="h-4 w-4 text-[#B87A3D]" />
              <span>سجل الأحداث والإجراءات ({auditEvents.length})</span>
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {auditEvents.slice(0, 25).map((ev) => (
                <div
                  key={ev.eventCode}
                  className="rounded-lg border border-[#E6DDD1]/80 dark:border-[#332C26] bg-white dark:bg-[#171412] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{ev.titleAr}</span>
                    <span dir="ltr" className={`font-mono text-[10px] ${muted}`}>
                      {formatRiyadhDateTimeCompact(ev.occurredAt)}
                    </span>
                  </div>
                  <p className={`mt-0.5 text-[11px] ${muted}`}>
                    {ev.descriptionAr}
                  </p>
                  <div className={`mt-1 text-[10px] ${muted}`}>
                    المستخدم: {ev.actorName}
                    {ev.doorCode ? ` · الباب ${ev.doorCode}` : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
