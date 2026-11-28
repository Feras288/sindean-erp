"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArchiveRestore,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Factory,
  FileJson,
  History,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DUPLICATE_POLICY_LABELS_AR,
  SETTINGS_SECTION_META,
  STATION_5_LABELS,
} from "@/domain/settings/config";
import {
  computeSettingsDiff,
  formatRiyadhSettingsDateTime,
} from "@/domain/settings/engine";
import type {
  DuplicateCommsPolicy,
  FactoryOperationalSlaDto,
  FactoryPrintSettingsDto,
  FactoryWorkingCalendarDto,
  LabelPresetKey,
  LiveCommsPolicyRowDto,
  LiveFinanceConfigDto,
  LiveInventoryConfigDto,
  LivePublicTrackingConfigDto,
  ProductionStation5Key,
  SettingsAuditEventDto,
  SettingsImportValidationReport,
  SettingsRolePermissions,
  SettingsSnapshotDto,
  SettingsSnapshotPayload,
  ShiftPolicyMode,
  UnavailableFilmDisplayMode,
} from "@/domain/settings/types";

// ============================================================================
// TAB 2: WORKING CALENDAR & SHIFTS PANEL
// ============================================================================

export function CalendarSettingsPanel({
  calendar,
  canEdit,
  busy,
  onSave,
}: {
  calendar: FactoryWorkingCalendarDto;
  canEdit: boolean;
  busy: boolean;
  onSave: (next: FactoryWorkingCalendarDto, reasonAr: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<FactoryWorkingCalendarDto>(calendar);
  const [newHolidayName, setNewHolidayName] = useState("");
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [reasonAr, setReasonAr] = useState("");

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await onSave(draft, reasonAr);
        setReasonAr("");
      }}
      className="space-y-4 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-[#B87A3D]" />
          <div>
            <h2 className="text-base font-bold text-[#171412] dark:text-white">
              تقويم أيام العمل والورديات وسياسة احتساب الركود
            </h2>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              يُزامن تلقائياً وضع احتساب الركود (`shiftPolicyMode`) مع مركز المتأخرات (الشاشة 13).
            </p>
          </div>
        </div>
        <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-900 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-200">
          المنطقة الزمنية: Asia/Riyadh
        </span>
      </div>

      {/* Weekly Work Days */}
      <div>
        <p className="mb-2 text-xs font-bold text-[#171412] dark:text-stone-200">
          أيام العمل الأسبوعية للمصنع:
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {draft.workDays.map((day, idx) => (
            <button
              key={day.dayKey}
              type="button"
              disabled={!canEdit}
              onClick={() => {
                const nextDays = draft.workDays.map((d, i) =>
                  i === idx ? { ...d, isWorkingDay: !d.isWorkingDay } : d
                );
                setDraft({ ...draft, workDays: nextDays });
              }}
              className={`rounded-xl border px-3 py-2.5 text-center text-xs font-bold transition ${
                day.isWorkingDay
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "border-stone-300 bg-stone-100 text-stone-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400"
              }`}
            >
              <div>{day.labelAr}</div>
              <div className="mt-0.5 text-[10px] font-semibold">
                {day.isWorkingDay ? "يوم عمل" : "إجازة أسبوعية"}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Shifts */}
      <div className="grid gap-3 md:grid-cols-2">
        {draft.shifts.map((shift, idx) => (
          <div
            key={shift.shiftCode}
            className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#171412] dark:text-stone-100">
                {shift.nameAr}
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={shift.enabled}
                  onChange={(e) => {
                    const nextShifts = draft.shifts.map((s, i) =>
                      i === idx ? { ...s, enabled: e.target.checked } : s
                    );
                    setDraft({ ...draft, shifts: nextShifts });
                  }}
                />
                <span>{shift.enabled ? "مفعلة" : "معطلة"}</span>
              </label>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">بداية الوردية</span>
                <input
                  type="time"
                  disabled={!canEdit}
                  value={shift.startTime}
                  onChange={(e) => {
                    const nextShifts = draft.shifts.map((s, i) =>
                      i === idx ? { ...s, startTime: e.target.value } : s
                    );
                    setDraft({ ...draft, shifts: nextShifts });
                  }}
                  className="w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">نهاية الوردية</span>
                <input
                  type="time"
                  disabled={!canEdit}
                  value={shift.endTime}
                  onChange={(e) => {
                    const nextShifts = draft.shifts.map((s, i) =>
                      i === idx ? { ...s, endTime: e.target.value } : s
                    );
                    setDraft({ ...draft, shifts: nextShifts });
                  }}
                  className="w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      {/* Shift Policy Mode Synced to Screen 13 */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40">
          <label
            htmlFor="shift-policy-mode"
            className="block text-xs font-bold text-[#171412] dark:text-stone-100"
          >
            سياسة احتساب ساعات ركود المسح (تُزامن مع الشاشة 13):
          </label>
          <select
            id="shift-policy-mode"
            disabled={!canEdit}
            value={draft.shiftPolicyMode}
            onChange={(e) =>
              setDraft({
                ...draft,
                shiftPolicyMode: e.target.value as ShiftPolicyMode,
              })
            }
            className="mt-2 w-full rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
          >
            <option value="CONTINUOUS_24H">
              ساعات متصلة 24/7 (CONTINUOUS_24H — الافتراضي المعتمد)
            </option>
            <option value="WORKING_HOURS_ONLY">
              ساعات الورديات الرسمية فقط (WORKING_HOURS_ONLY)
            </option>
          </select>
        </div>

        {/* Official Holidays */}
        <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40">
          <p className="text-xs font-bold text-[#171412] dark:text-stone-100">
            الإجازات الرسمية المسجلة ({draft.holidays.length}):
          </p>
          <div className="mt-2 space-y-1.5">
            {draft.holidays.map((h) => (
              <div
                key={h.holidayId}
                className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs dark:bg-stone-900"
              >
                <span className="font-semibold">{h.nameAr}</span>
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-mono text-[11px] text-[#5C534B]">
                    {h.dateKey}
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          holidays: draft.holidays.filter(
                            (x) => x.holidayId !== h.holidayId
                          ),
                        })
                      }
                      aria-label={`حذف ${h.nameAr}`}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {canEdit && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <input
                type="text"
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                placeholder="اسم الإجازة..."
                className="min-w-0 flex-1 rounded-lg border border-[#E3D9CB] bg-white px-2 py-1 text-xs dark:border-stone-700 dark:bg-stone-900"
              />
              <input
                type="date"
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="rounded-lg border border-[#E3D9CB] bg-white px-2 py-1 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newHolidayName.trim() || !newHolidayDate) return;
                  setDraft({
                    ...draft,
                    holidays: [
                      ...draft.holidays,
                      {
                        holidayId: `HOL-${Date.now()}`,
                        nameAr: newHolidayName.trim(),
                        dateKey: newHolidayDate,
                      },
                    ],
                  });
                  setNewHolidayName("");
                  setNewHolidayDate("");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-2.5 py-1 text-xs font-bold text-white dark:bg-[#B87A3D]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
          <input
            type="text"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            required
            minLength={4}
            placeholder="سبب تعديل التقويم والورديات (إلزامي لسجل التدقيق)..."
            className="min-w-56 flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>حفظ ومزامنة التقويم</span>
          </button>
        </div>
      )}
    </form>
  );
}

// ============================================================================
// TAB 3: OPERATIONS, 5-STATION DURATIONS, DELAYS & WORKFLOW SLA PANEL
// ============================================================================

export function OperationsSlaPanel({
  referenceDurations,
  stationCapacities,
  boardStaleHours,
  delayStaleHours,
  alertCooldownMinutes,
  operationalSla,
  canEdit,
  busy,
  onSave,
}: {
  referenceDurations: Record<ProductionStation5Key, number>;
  stationCapacities: Record<ProductionStation5Key, number>;
  boardStaleHours: number;
  delayStaleHours: number;
  alertCooldownMinutes: number;
  operationalSla: FactoryOperationalSlaDto;
  canEdit: boolean;
  busy: boolean;
  onSave: (params: {
    staleThresholdHours: number;
    boardStaleThresholdHours: number;
    alertCooldownMinutes: number;
    referenceDurations: Record<ProductionStation5Key, number>;
    stationCapacities: Record<ProductionStation5Key, number>;
    operationalSla: FactoryOperationalSlaDto;
    reasonAr: string;
  }) => Promise<void>;
}) {
  const [durations, setDurations] = useState(referenceDurations);
  const [capacities, setCapacities] = useState(stationCapacities);
  const [staleH, setStaleH] = useState(delayStaleHours);
  const [boardStaleH, setBoardStaleH] = useState(boardStaleHours);
  const [cooldownM, setCooldownM] = useState(alertCooldownMinutes);
  const [sla, setSla] = useState(operationalSla);
  const [reasonAr, setReasonAr] = useState("");

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await onSave({
          staleThresholdHours: staleH,
          boardStaleThresholdHours: boardStaleH,
          alertCooldownMinutes: cooldownM,
          referenceDurations: durations,
          stationCapacities: capacities,
          operationalSla: sla,
          reasonAr,
        });
        setReasonAr("");
      }}
      className="space-y-4 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
        <div className="flex items-center gap-2">
          <Factory className="h-5 w-5 text-[#0E6B4E]" />
          <div>
            <h2 className="text-base font-bold text-[#171412] dark:text-white">
              إعدادات المحطات الخمس وعتبات الركود ومهل SLA التشغيلية
            </h2>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              مزامنة للأمام فقط إلى الشاشات 10/11 و13 و25 — بوابة الجودة النهائية مستقلة دائماً بعد التغليف ولا تُعد محطة سادسة.
            </p>
          </div>
        </div>
        <Link
          href="/rules"
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
        >
          <span>محرر القواعد البصري (17)</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* 5 Canonical Stations Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-right text-xs">
          <thead>
            <tr className="border-b border-[#E6DDD1] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/60 dark:text-stone-300">
              <th className="px-3 py-2 font-bold">الترتيب والمحطة</th>
              <th className="px-3 py-2 font-bold">الرمز التقني</th>
              <th className="px-3 py-2 font-bold">الزمن المرجعي (دقيقة/باب)</th>
              <th className="px-3 py-2 font-bold">السعة المرجعية (أبواب متزامنة)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
            {STATION_5_LABELS.map((st) => (
              <tr key={st.code}>
                <td className="px-3 py-2 font-bold text-[#171412] dark:text-stone-100">
                  {st.step}. {st.labelAr}
                </td>
                <td className="px-3 py-2">
                  <span dir="ltr" className="font-mono text-[11px] text-[#5C534B] dark:text-stone-400">
                    {st.code}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    min={3}
                    max={240}
                    disabled={!canEdit}
                    aria-label={`الزمن المرجعي لمحطة ${st.labelAr}`}
                    value={durations[st.code]}
                    onChange={(e) =>
                      setDurations({
                        ...durations,
                        [st.code]: Number(e.target.value),
                      })
                    }
                    className="w-24 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    min={1}
                    max={40}
                    disabled={!canEdit}
                    aria-label={`السعة المرجعية لمحطة ${st.labelAr}`}
                    value={capacities[st.code]}
                    onChange={(e) =>
                      setCapacities({
                        ...capacities,
                        [st.code]: Number(e.target.value),
                      })
                    }
                    className="w-24 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Delay Thresholds & Workflow SLA */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
          <span className="font-bold text-[#171412] dark:text-stone-100">
            عتبة ركود عدم المسح — الشاشة 13 (ساعة)
          </span>
          <input
            type="number"
            min={1}
            max={72}
            disabled={!canEdit}
            value={staleH}
            onChange={(e) => setStaleH(Number(e.target.value))}
            className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
          />
        </label>
        <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
          <span className="font-bold text-[#171412] dark:text-stone-100">
            تهدئة تنبيهات التأخير — الشاشة 13 (دقيقة)
          </span>
          <input
            type="number"
            min={5}
            max={240}
            disabled={!canEdit}
            value={cooldownM}
            onChange={(e) => setCooldownM(Number(e.target.value))}
            className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
          />
        </label>
        <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
          <span className="font-bold text-[#171412] dark:text-stone-100">
            عتبة تنبيه لوحة الإنتاج — الشاشة 10 (ساعة)
          </span>
          <input
            type="number"
            min={1}
            max={168}
            disabled={!canEdit}
            value={boardStaleH}
            onChange={(e) => setBoardStaleH(Number(e.target.value))}
            className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
          />
        </label>
        <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
          <span className="font-bold text-[#171412] dark:text-stone-100">
            مهلة SLA لمراجعة الطلب — الشاشة 25 (ساعة)
          </span>
          <input
            type="number"
            min={1}
            max={240}
            disabled={!canEdit}
            value={sla.orderReviewSlaHours}
            onChange={(e) =>
              setSla({ ...sla, orderReviewSlaHours: Number(e.target.value) })
            }
            className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
          />
        </label>
        <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
          <span className="font-bold text-[#171412] dark:text-stone-100">
            مهلة SLA لاعتماد الطلب — الشاشة 25 (ساعة)
          </span>
          <input
            type="number"
            min={1}
            max={240}
            disabled={!canEdit}
            value={sla.approvalSlaHours}
            onChange={(e) =>
              setSla({ ...sla, approvalSlaHours: Number(e.target.value) })
            }
            className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
          />
        </label>
        <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
          <span className="font-bold text-[#171412] dark:text-stone-100">
            نسبة التحذير قبل التصعيد (%)
          </span>
          <input
            type="number"
            min={30}
            max={99}
            disabled={!canEdit}
            value={sla.escalationWarningPct}
            onChange={(e) =>
              setSla({ ...sla, escalationWarningPct: Number(e.target.value) })
            }
            className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
          />
        </label>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
          <input
            type="text"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            required
            minLength={4}
            placeholder="سبب تعديل الأزمنة المرجعية وعتبات الركود (إلزامي لسجل التدقيق)..."
            className="min-w-56 flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>حفظ ومزامنة المحطات وSLA</span>
          </button>
        </div>
      )}
    </form>
  );
}

// ============================================================================
// TAB 4: FINANCE (15) & INVENTORY (14) LIVE POLICIES PANEL
// ============================================================================

export function FinanceInventoryPanel({
  finance,
  inventory,
  canEditFinance,
  canEditInventory,
  busy,
  onSave,
}: {
  finance: LiveFinanceConfigDto;
  inventory: LiveInventoryConfigDto;
  canEditFinance: boolean;
  canEditInventory: boolean;
  busy: boolean;
  onSave: (params: {
    finance?: Omit<LiveFinanceConfigDto, "updatedAt">;
    inventory?: Omit<LiveInventoryConfigDto, "updatedAt">;
    reasonAr: string;
  }) => Promise<void>;
}) {
  const [fin, setFin] = useState<Omit<LiveFinanceConfigDto, "updatedAt">>({
    requireFullPaymentBeforeDelivery: finance.requireFullPaymentBeforeDelivery,
    defaultDownPaymentPct: finance.defaultDownPaymentPct,
    reminderCooldownHours: finance.reminderCooldownHours,
    autoConfirmFactoryCash: finance.autoConfirmFactoryCash,
    demoModeNoExternalSend: finance.demoModeNoExternalSend,
  });
  const [inv, setInv] = useState<Omit<LiveInventoryConfigDto, "updatedAt">>({
    unavailableFilmDisplayMode: inventory.unavailableFilmDisplayMode,
    allowPartialAllocationOnShortage: inventory.allowPartialAllocationOnShortage,
    allowAdminNegativeAvailableOverride:
      inventory.allowAdminNegativeAvailableOverride,
  });
  const [reasonAr, setReasonAr] = useState("");

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await onSave({
          finance: canEditFinance ? fin : undefined,
          inventory: canEditInventory ? inv : undefined,
          reasonAr,
        });
        setReasonAr("");
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Finance Policy (Screen 15) */}
        <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
          <div className="flex items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
            <div className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-[#0E6B4E]" />
              <div>
                <h3 className="text-sm font-bold text-[#171412] dark:text-white">
                  سياسات المالية وحجز التسليم (الشاشة 15 و16)
                </h3>
                <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  الحسابات المالية تُنفذ بالهللات الصحيحة ولا تُعد الدفعة المعلقة سداداً مؤكداً.
                </p>
              </div>
            </div>
            <Link
              href="/payments"
              className="text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
            >
              فتح 15
            </Link>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
            <input
              type="checkbox"
              disabled={!canEditFinance}
              checked={fin.requireFullPaymentBeforeDelivery}
              onChange={(e) =>
                setFin({
                  ...fin,
                  requireFullPaymentBeforeDelivery: e.target.checked,
                })
              }
              className="mt-0.5"
            />
            <div>
              <p className="font-bold text-[#171412] dark:text-stone-100">
                اشتراط السداد المؤكد الكامل (رصيد = 0) قبل إصدار إذن التسليم
              </p>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                البوابة المزدوجة لحماية مستحقات المصنع في الشاشتين 15 و16.
              </p>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/40">
              <span className="font-bold">نسبة الدفعة المقدمة الافتراضية (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canEditFinance}
                value={fin.defaultDownPaymentPct}
                onChange={(e) =>
                  setFin({ ...fin, defaultDownPaymentPct: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono font-bold dark:border-stone-700 dark:bg-stone-900"
              />
            </label>
            <label className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/40">
              <span className="font-bold">تهدئة تذكيرات التحصيل (ساعة)</span>
              <input
                type="number"
                min={1}
                max={168}
                disabled={!canEditFinance}
                value={fin.reminderCooldownHours}
                onChange={(e) =>
                  setFin({ ...fin, reminderCooldownHours: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono font-bold dark:border-stone-700 dark:bg-stone-900"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              disabled={!canEditFinance}
              checked={fin.demoModeNoExternalSend}
              onChange={(e) =>
                setFin({ ...fin, demoModeNoExternalSend: e.target.checked })
              }
            />
            <span>وضع الحماية التجريبي (منع إرسال رسائل واتساب خارجية تلقائية)</span>
          </label>
        </div>

        {/* Inventory Policy (Screen 14) */}
        <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
          <div className="flex items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
            <div className="flex items-center gap-2">
              <Package className="h-5 w-5 text-[#B87A3D]" />
              <div>
                <h3 className="text-sm font-bold text-[#171412] dark:text-white">
                  سياسات المخزون وأفلام التشطيب (الشاشة 14 و03)
                </h3>
                <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  تتحكم بعرض الألوان في معالج التكوين (03) وقواعد الحجز دون خصم فعلي قبل تنفيذ المستودع.
                </p>
              </div>
            </div>
            <Link
              href="/inventory"
              className="text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
            >
              فتح 14
            </Link>
          </div>

          <label className="block rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
            <span className="font-bold text-[#171412] dark:text-stone-100">
              وضع عرض أفلام التشطيب غير المتوفرة في المعالج (03):
            </span>
            <select
              disabled={!canEditInventory}
              value={inv.unavailableFilmDisplayMode}
              onChange={(e) =>
                setInv({
                  ...inv,
                  unavailableFilmDisplayMode: e.target
                    .value as UnavailableFilmDisplayMode,
                })
              }
              className="mt-1.5 w-full rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-2 text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
            >
              <option value="SHOW_UNAVAILABLE_BADGE">
                إظهار اللون مع شارة «غير متوفر حالياً» (موصى به)
              </option>
              <option value="HIDE_FROM_CONFIGURATOR">
                إخفاء اللون غير المتوفر مؤقتاً من المعالج
              </option>
            </select>
          </label>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
            <input
              type="checkbox"
              disabled={!canEditInventory}
              checked={inv.allowPartialAllocationOnShortage}
              onChange={(e) =>
                setInv({
                  ...inv,
                  allowPartialAllocationOnShortage: e.target.checked,
                })
              }
              className="mt-0.5"
            />
            <div>
              <p className="font-bold">السماح بالتخصيص وإطلاق الدفعات الجزئية عند نقص المواد</p>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                يُتيح إطلاق الوحدات المغطاة مخزونياً (مثل 10 أبواب من 20 في ORD-2026-0051).
              </p>
            </div>
          </label>

          <label className="flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
            <input
              type="checkbox"
              disabled={!canEditInventory}
              checked={inv.allowAdminNegativeAvailableOverride}
              onChange={(e) =>
                setInv({
                  ...inv,
                  allowAdminNegativeAvailableOverride: e.target.checked,
                })
              }
            />
            <span>السماح الإداري بتجاوز الرصيد المتاح السالب (يتطلب تدقيقاً مشدداً)</span>
          </label>
        </div>
      </div>

      {(canEditFinance || canEditInventory) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <input
            type="text"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            required
            minLength={4}
            placeholder="سبب تعديل سياسات المالية أو المخزون (إلزامي لسجل التدقيق)..."
            className="min-w-56 flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>حفظ ومزامنة المالية والمخزون</span>
          </button>
        </div>
      )}
    </form>
  );
}

// ============================================================================
// TAB 5: PUBLIC TRACKING (21) & COMMS NOTIFICATION POLICIES (19)
// ============================================================================

export function TrackingCommsPanel({
  publicTracking,
  commsPolicies,
  canEdit,
  busy,
  onSaveTracking,
  onToggleCommsPolicy,
}: {
  publicTracking: LivePublicTrackingConfigDto;
  commsPolicies: LiveCommsPolicyRowDto[];
  canEdit: boolean;
  busy: boolean;
  onSaveTracking: (
    next: Omit<LivePublicTrackingConfigDto, "updatedAt">,
    reasonAr: string
  ) => Promise<void>;
  onToggleCommsPolicy: (
    policy: {
      eventType: string;
      internalEnabled: boolean;
      whatsappEnabled: boolean;
      requireHumanReview: boolean;
      duplicatePolicy: DuplicateCommsPolicy;
    },
    reasonAr: string
  ) => Promise<void>;
}) {
  const [trk, setTrk] = useState<Omit<LivePublicTrackingConfigDto, "updatedAt">>({
    factoryDisplayNameAr: publicTracking.factoryDisplayNameAr,
    factorySubtitleAr: publicTracking.factorySubtitleAr,
    factoryWhatsAppNumber: publicTracking.factoryWhatsAppNumber,
    factoryWhatsAppMode: publicTracking.factoryWhatsAppMode,
    defaultTokenTtlDays: publicTracking.defaultTokenTtlDays,
    rateLimitMaxPerMinute: publicTracking.rateLimitMaxPerMinute,
    unifyInvalidAndExpiredErrors: publicTracking.unifyInvalidAndExpiredErrors,
  });
  const [reasonAr, setReasonAr] = useState("");

  return (
    <div className="space-y-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onSaveTracking(trk, reasonAr);
          setReasonAr("");
        }}
        className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
          <div>
            <h2 className="text-base font-bold text-[#171412] dark:text-white">
              إعدادات صفحة التتبع العامة والأمان (الشاشة 21 — `/track`)
            </h2>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              رقم واتساب الرسمي محكوم على الخادم فقط ولا يُقبل أبداً من معاملات URL.
            </p>
          </div>
          <Link
            href="/track?t=DEMO-VALID-0042&demo=1"
            className="text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
          >
            معاينة التتبع (21)
          </Link>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-xs">
            <span className="font-bold">اسم المصنع الظاهر للعميل</span>
            <input
              type="text"
              disabled={!canEdit}
              value={trk.factoryDisplayNameAr}
              onChange={(e) =>
                setTrk({ ...trk, factoryDisplayNameAr: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
          <label className="text-xs">
            <span className="font-bold">الوصف الترحيبي لصفحة التتبع</span>
            <input
              type="text"
              disabled={!canEdit}
              value={trk.factorySubtitleAr}
              onChange={(e) =>
                setTrk({ ...trk, factorySubtitleAr: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
          <label className="text-xs">
            <span className="font-bold">حالة رقم واتساب الرسمي للمصنع</span>
            <select
              disabled={!canEdit}
              value={trk.factoryWhatsAppMode}
              onChange={(e) =>
                setTrk({
                  ...trk,
                  factoryWhatsAppMode: e.target.value as "CONFIGURED" | "UNCONFIGURED",
                })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
            >
              <option value="UNCONFIGURED">غير مضبوط (عرض نص استفسار قابل للنسخ)</option>
              <option value="CONFIGURED">مُفعّل برقم سعودي رسمي (E.164)</option>
            </select>
          </label>
          <label className="text-xs">
            <span className="font-bold">رقم واتساب المصنع الرسمي (+9665XXXXXXXX)</span>
            <input
              type="text"
              dir="ltr"
              disabled={!canEdit || trk.factoryWhatsAppMode !== "CONFIGURED"}
              value={trk.factoryWhatsAppNumber ?? ""}
              onChange={(e) =>
                setTrk({ ...trk, factoryWhatsAppNumber: e.target.value })
              }
              placeholder="+966501000999"
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
          <label className="text-xs">
            <span className="font-bold">مدة صلاحية رمز التتبع الافتراضية (أيام)</span>
            <input
              type="number"
              min={1}
              max={365}
              disabled={!canEdit}
              value={trk.defaultTokenTtlDays}
              onChange={(e) =>
                setTrk({ ...trk, defaultTokenTtlDays: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
          <label className="text-xs">
            <span className="font-bold">حد الحماية من التخمين (طلب/دقيقة)</span>
            <input
              type="number"
              min={10}
              max={600}
              disabled={!canEdit}
              value={trk.rateLimitMaxPerMinute}
              onChange={(e) =>
                setTrk({ ...trk, rateLimitMaxPerMinute: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={trk.unifyInvalidAndExpiredErrors}
            onChange={(e) =>
              setTrk({ ...trk, unifyInvalidAndExpiredErrors: e.target.checked })
            }
          />
          <span>توحيد رسائل خطأ الرمز غير الصالح والمنتهي لمنع استكشاف الروابط</span>
        </label>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
            <input
              type="text"
              value={reasonAr}
              onChange={(e) => setReasonAr(e.target.value)}
              required
              minLength={4}
              placeholder="سبب تحديث إعدادات التتبع العام (إلزامي)..."
              className="min-w-56 flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>حفظ ومزامنة التتبع العام</span>
            </button>
          </div>
        )}
      </form>

      {/* Screen 19 Comms Notification Policies Matrix */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#171412] dark:text-white">
              سياسات الإشعارات ومنع التكرار الحية (الشاشة 19 — `/notifications`)
            </h3>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              تحكم مباشر في تفعيل الإشعار الداخلي والمراجعة البشرية قبل الإرسال لكل حدث تشغيلي.
            </p>
          </div>
          <Link
            href="/notifications"
            className="text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
          >
            فتح استوديو الإشعارات (19)
          </Link>
        </div>

        {commsPolicies.length === 0 ? (
          <p className="rounded-xl bg-[#FAF8F5] p-4 text-center text-xs text-[#5C534B] dark:bg-stone-800/50 dark:text-stone-400">
            سياسات الإشعارات تُهيّأ تلقائياً عند أول زيارة لمركز الإشعارات (/notifications).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-[#E6DDD1] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/60 dark:text-stone-300">
                  <th className="px-3 py-2 font-bold">الحدث التشغيلي</th>
                  <th className="px-3 py-2 font-bold">داخلي</th>
                  <th className="px-3 py-2 font-bold">واتساب (تجريبي)</th>
                  <th className="px-3 py-2 font-bold">مراجعة بشرية</th>
                  <th className="px-3 py-2 font-bold">سياسة منع التكرار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
                {commsPolicies.map((pol) => (
                  <tr key={pol.eventType}>
                    <td className="px-3 py-2">
                      <p className="font-bold text-[#171412] dark:text-stone-100">
                        {pol.labelAr}
                      </p>
                      <span dir="ltr" className="font-mono text-[10px] text-[#5C534B]">
                        {pol.eventType}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        disabled={!canEdit || busy}
                        checked={pol.internalEnabled}
                        onChange={(e) =>
                          onToggleCommsPolicy(
                            {
                              eventType: pol.eventType,
                              internalEnabled: e.target.checked,
                              whatsappEnabled: pol.whatsappEnabled,
                              requireHumanReview: pol.requireHumanReview,
                              duplicatePolicy: pol.duplicatePolicy,
                            },
                            `تحديث الإشعار الداخلي للحدث ${pol.eventType}`
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        disabled={!canEdit || busy}
                        checked={pol.whatsappEnabled}
                        onChange={(e) =>
                          onToggleCommsPolicy(
                            {
                              eventType: pol.eventType,
                              internalEnabled: pol.internalEnabled,
                              whatsappEnabled: e.target.checked,
                              requireHumanReview: pol.requireHumanReview,
                              duplicatePolicy: pol.duplicatePolicy,
                            },
                            `تحديث قناة واتساب التجريبية للحدث ${pol.eventType}`
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        disabled={!canEdit || busy}
                        checked={pol.requireHumanReview}
                        onChange={(e) =>
                          onToggleCommsPolicy(
                            {
                              eventType: pol.eventType,
                              internalEnabled: pol.internalEnabled,
                              whatsappEnabled: pol.whatsappEnabled,
                              requireHumanReview: e.target.checked,
                              duplicatePolicy: pol.duplicatePolicy,
                            },
                            `تحديث شرط المراجعة البشرية للحدث ${pol.eventType}`
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-lg bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold dark:bg-stone-800">
                        {DUPLICATE_POLICY_LABELS_AR[pol.duplicatePolicy] ?? pol.duplicatePolicy}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// TAB 6: PRINT STANDARDS, SNAPSHOTS BACKUP/RESTORE & AUDIT TRAIL
// ============================================================================

export function PrintBackupAuditPanel({
  printSettings,
  currentLivePayload,
  snapshots,
  auditEvents,
  permissions,
  busy,
  onSavePrint,
  onCreateSnapshot,
  onRestoreSnapshot,
  onResetDefaults,
  onOpenJsonModal,
}: {
  printSettings: FactoryPrintSettingsDto;
  currentLivePayload: SettingsSnapshotPayload;
  snapshots: SettingsSnapshotDto[];
  auditEvents: SettingsAuditEventDto[];
  permissions: SettingsRolePermissions;
  busy: boolean;
  onSavePrint: (next: FactoryPrintSettingsDto, reasonAr: string) => Promise<void>;
  onCreateSnapshot: (titleAr: string, notesAr: string) => Promise<void>;
  onRestoreSnapshot: (snapshotCode: string, reasonAr: string) => Promise<void>;
  onResetDefaults: (reasonAr: string) => Promise<void>;
  onOpenJsonModal: () => void;
}) {
  const [prn, setPrn] = useState(printSettings);
  const [prnReason, setPrnReason] = useState("");
  const [snapTitle, setSnapTitle] = useState("");
  const [snapNotes, setSnapNotes] = useState("");
  const [compareSnap, setCompareSnap] = useState<SettingsSnapshotDto | null>(null);
  const [restoreReason, setRestoreReason] = useState("");
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetReason, setResetReason] = useState("");

  const compareDiffs = compareSnap
    ? computeSettingsDiff(currentLivePayload, compareSnap.payload)
    : [];

  return (
    <div className="space-y-4">
      {/* Print & Documents Standards (Screen 09) */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onSavePrint(prn, prnReason);
          setPrnReason("");
        }}
        className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h3 className="text-sm font-bold text-[#171412] dark:text-white">
                معايير الطباعة وملصقات QR والإقرارات النظامية (الشاشة 09)
              </h3>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                تضمن بقاء إقرار كشف الحساب (ليس فاتورة ZATCA) وإقرار عدم خصم المخزون بالطباعة.
              </p>
            </div>
          </div>
          <Link
            href="/documents"
            className="text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
          >
            فتح مركز المستندات (09)
          </Link>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-xs">
            <span className="font-bold">مقاس ملصق QR الافتراضي</span>
            <select
              disabled={!permissions.canEditPrint}
              value={prn.defaultLabelPreset}
              onChange={(e) =>
                setPrn({
                  ...prn,
                  defaultLabelPreset: e.target.value as LabelPresetKey,
                })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
            >
              <option value="50x30">50 × 30 مم (صغير — 24/صفحة A4)</option>
              <option value="70x40">70 × 40 مم (قياسي افتراضي — 12/صفحة A4)</option>
              <option value="100x50">100 × 50 مم (كبير عالي الوضوح — 10/صفحة A4)</option>
            </select>
          </label>
          <label className="text-xs">
            <span className="font-bold">ترويسة مستند أمر التشغيل</span>
            <input
              type="text"
              disabled={!permissions.canEditPrint}
              value={prn.workOrderSubtitleAr}
              onChange={(e) =>
                setPrn({ ...prn, workOrderSubtitleAr: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
          <label className="text-xs md:col-span-2">
            <span className="font-bold">إقرار كشف الحساب التجاري (غير ZATCA — إلزامي)</span>
            <input
              type="text"
              disabled={!permissions.canEditPrint}
              value={prn.nonZatcaStatementNoticeAr}
              onChange={(e) =>
                setPrn({ ...prn, nonZatcaStatementNoticeAr: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
        </div>

        {permissions.canEditPrint && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              type="text"
              value={prnReason}
              onChange={(e) => setPrnReason(e.target.value)}
              required
              minLength={4}
              placeholder="سبب تحديث معايير الطباعة (إلزامي)..."
              className="min-w-56 flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>حفظ معايير الطباعة</span>
            </button>
          </div>
        )}
      </form>

      {/* Snapshots & Safe Restore Manager */}
      <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <ArchiveRestore className="h-5 w-5 text-violet-700 dark:text-violet-400" />
            <div>
              <h3 className="text-sm font-bold text-[#171412] dark:text-white">
                لقطات النسخ الاحتياطي والاستعادة الآمنة ({snapshots.length})
              </h3>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                تنشئ الاستعادة نسخة أمان تلقائية من الحالة الحية قبل تطبيق اللقطة المستهدفة.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {permissions.canImportExport && (
              <button
                type="button"
                onClick={onOpenJsonModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              >
                <FileJson className="h-3.5 w-3.5 text-[#0E6B4E]" />
                <span>تصدير / استيراد JSON</span>
              </button>
            )}
            {permissions.canManageSnapshots && (
              <button
                type="button"
                onClick={() => setResetConfirmOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>استعادة القيم القياسية</span>
              </button>
            )}
          </div>
        </div>

        {resetConfirmOpen && permissions.canManageSnapshots && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onResetDefaults(resetReason);
              setResetReason("");
              setResetConfirmOpen(false);
            }}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-300 bg-rose-50/70 p-3 dark:border-rose-900 dark:bg-rose-950/30"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
            <input
              type="text"
              required
              minLength={4}
              value={resetReason}
              onChange={(e) => setResetReason(e.target.value)}
              placeholder="تأكيد مزدوج: اكتب سبب استعادة الإعدادات القياسية (يُحفظ سجل التدقيق واللقطات)..."
              className="min-w-56 flex-1 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs dark:border-rose-800 dark:bg-stone-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-800"
            >
              تأكيد إعادة الضبط القياسي
            </button>
          </form>
        )}

        {permissions.canManageSnapshots && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onCreateSnapshot(snapTitle, snapNotes);
              setSnapTitle("");
              setSnapNotes("");
            }}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/40"
          >
            <input
              type="text"
              required
              minLength={3}
              value={snapTitle}
              onChange={(e) => setSnapTitle(e.target.value)}
              placeholder="عنوان اللقطة الاحتياطية الجديدة (مثلاً: قبل تعديل موسم الذروة)..."
              className="min-w-52 flex-1 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-900"
            />
            <input
              type="text"
              value={snapNotes}
              onChange={(e) => setSnapNotes(e.target.value)}
              placeholder="ملاحظة اختيارية..."
              className="w-48 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#171412] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#B87A3D] dark:bg-[#B87A3D]"
            >
              إنشاء نسخة احتياطية الآن
            </button>
          </form>
        )}

        <div className="grid gap-2.5 md:grid-cols-2">
          {snapshots.map((snap) => (
            <div
              key={snap.snapshotCode}
              className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span dir="ltr" className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                  {snap.snapshotCode}
                </span>
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  {formatRiyadhSettingsDateTime(snap.createdAt)}
                </span>
              </div>
              <p className="mt-1 font-bold text-[#171412] dark:text-stone-100">
                {snap.titleAr}
              </p>
              {snap.notesAr && (
                <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                  {snap.notesAr}
                </p>
              )}
              <div className="mt-2 flex items-center justify-between border-t border-[#E6DDD1] pt-2 dark:border-stone-700">
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  {snap.createdBy} ({snap.createdByRole})
                </span>
                <button
                  type="button"
                  onClick={() => setCompareSnap(snap)}
                  className="font-bold text-[#171412] underline hover:text-[#B87A3D] dark:text-stone-200"
                >
                  مقارنة واستعادة
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Inline Diff & Safe Restore Box */}
        {compareSnap && (
          <div className="rounded-xl border-2 border-violet-300 bg-violet-50/60 p-4 text-xs dark:border-violet-800 dark:bg-violet-950/30">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-violet-950 dark:text-violet-100">
                مقارنة الحالة الحية مع اللقطة {compareSnap.snapshotCode} ({compareDiffs.length} فروق)
              </p>
              <button
                type="button"
                onClick={() => setCompareSnap(null)}
                className="rounded-lg p-1 hover:bg-violet-200/50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {compareDiffs.length === 0 ? (
              <p className="mt-2 text-emerald-800 dark:text-emerald-300">
                الإعدادات الحية مطابقة تماماً لهذه اللقطة.
              </p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {compareDiffs.map((d) => (
                  <div
                    key={d.fieldKey}
                    className="rounded-lg bg-white p-2 dark:bg-stone-900"
                  >
                    <p className="font-bold">{d.labelAr}</p>
                    <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                      الحالي: <span dir="ltr" className="font-mono">{d.beforeVal}</span> → اللقطة:{" "}
                      <span dir="ltr" className="font-mono font-bold text-[#0E6B4E]">{d.afterVal}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}
            {permissions.canManageSnapshots && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onRestoreSnapshot(compareSnap.snapshotCode, restoreReason);
                  setRestoreReason("");
                  setCompareSnap(null);
                }}
                className="mt-3 flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  required
                  minLength={4}
                  value={restoreReason}
                  onChange={(e) => setRestoreReason(e.target.value)}
                  placeholder="سبب استعادة هذه اللقطة (إلزامي)..."
                  className="min-w-52 flex-1 rounded-xl border border-violet-300 bg-white px-3 py-1.5 text-xs dark:border-violet-800 dark:bg-stone-900"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-violet-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-violet-800"
                >
                  استعادة اللقطة بأمان
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Settings Append-Only Audit Trail */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#0E6B4E]" />
            <h3 className="text-sm font-bold text-[#171412] dark:text-white">
              سجل تغييرات الإعدادات (متكامل مع سجل التدقيق 23)
            </h3>
          </div>
          <Link
            href="/audit"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
          >
            <span>فتح سجل التدقيق المركزي (23)</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="space-y-2">
          {auditEvents.slice(0, 12).map((ev) => (
            <div
              key={ev.eventId}
              className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      SETTINGS_SECTION_META[ev.sectionCode].badgeClass
                    }`}
                  >
                    {SETTINGS_SECTION_META[ev.sectionCode].labelAr}
                  </span>
                  <span dir="ltr" className="font-mono text-[10px] text-[#5C534B]">
                    {ev.eventId}
                  </span>
                </div>
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  {formatRiyadhSettingsDateTime(ev.occurredAt)}
                </span>
              </div>
              <p className="mt-1 font-bold text-[#171412] dark:text-stone-100">
                {ev.summaryAr}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-300">
                المنفذ: <strong>{ev.actorName}</strong> ({ev.actorRoleLabelAr}) · السبب:{" "}
                {ev.reasonAr}
              </p>
              {ev.syncedTargets.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {ev.syncedTargets.map((t) => (
                    <span
                      key={t}
                      dir="ltr"
                      className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#0E6B4E] dark:bg-stone-900 dark:text-emerald-400"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// JSON EXPORT & VALIDATED IMPORT MODAL
// ============================================================================

export function SettingsJsonModal({
  open,
  busy,
  lastImportReport,
  onClose,
  onExport,
  onImport,
}: {
  open: boolean;
  busy: boolean;
  lastImportReport: SettingsImportValidationReport | null;
  onClose: () => void;
  onExport: () => void;
  onImport: (rawJson: string, reasonAr: string) => Promise<void>;
}) {
  const [rawJson, setRawJson] = useState("");
  const [reasonAr, setReasonAr] = useState("");

  if (!open) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setRawJson(reader.result);
    };
    reader.readAsText(f);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تصدير واستيراد إعدادات المصنع JSON"
    >
      <div className="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between border-b border-[#E6DDD1] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <h3 className="text-base font-bold text-[#171412] dark:text-white">
              تصدير واستيراد حزمة إعدادات المصنع (JSON)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة JSON"
            className="rounded-xl p-1.5 hover:bg-[#E6DDD1] dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[72vh] space-y-4 overflow-y-auto p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/50">
            <div>
              <p className="font-bold">تصدير نسخة إعدادات المصنع الموحدة (خالية من الأسرار)</p>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                تشمل الهوية، الورديات، المحطات، SLA، المالية، المخزون، التتبع العام، والطباعة.
              </p>
            </div>
            <button
              type="button"
              onClick={onExport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B563E]"
            >
              <Download className="h-4 w-4" />
              <span>تصدير JSON</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="settings-import-json" className="font-bold">
                استيراد ملف إعدادات JSON:
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 font-bold dark:border-stone-700 dark:bg-stone-800">
                <Upload className="h-3.5 w-3.5" />
                <span>اختيار ملف</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFile}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              id="settings-import-json"
              rows={6}
              dir="ltr"
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='{"schemaVersion": "24.1.0", "payload": {...}}'
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 font-mono text-xs dark:border-stone-700 dark:bg-stone-950"
            />
            <input
              type="text"
              value={reasonAr}
              onChange={(e) => setReasonAr(e.target.value)}
              placeholder="سبب الاستيراد (إلزامي 4 أحرف على الأقل)..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
            <button
              type="button"
              disabled={busy || !rawJson.trim() || reasonAr.trim().length < 4}
              onClick={() => onImport(rawJson, reasonAr)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2 font-bold text-white disabled:opacity-50 dark:bg-[#B87A3D]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>تحقق وتطبيق مع حفظ نسخة أمان تلقائية</span>
            </button>
          </div>

          {lastImportReport && (
            <div
              className={`rounded-xl border p-3.5 ${
                lastImportReport.valid
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : "border-rose-300 bg-rose-50 text-rose-950"
              }`}
            >
              <p className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {lastImportReport.valid
                    ? `تم الاستيراد بنجاح (${lastImportReport.changedFieldsCount} حقول متغيرة)`
                    : `رُفض الاستيراد بسبب ${lastImportReport.errors.length} أخطاء تحقق`}
                </span>
              </p>
              {lastImportReport.errors.length > 0 && (
                <ul className="mt-1.5 list-inside list-disc text-rose-800">
                  {lastImportReport.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
