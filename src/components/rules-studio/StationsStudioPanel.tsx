"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Edit3,
  GripVertical,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { CatalogStation5Code } from "@/domain/catalog-studio/types";
import type { QualityChecklistType } from "@/domain/quality/types";
import {
  CANONICAL_RULES_STATIONS,
  QUALITY_CHECKLIST_CATEGORY_LABELS_AR,
  STALE_LOCATION_LABELS_AR,
  STATION_CODE_TO_NAME_AR,
} from "@/domain/rules-studio/config";
import {
  formatHalalaSar,
  validateStationSequence,
} from "@/domain/rules-studio/engine";
import type {
  DemoWorkerProfile,
  FrozenApprovedOrderRef,
  FrozenHistoricalOperationRef,
  QualityDefectReasonConfig,
  RulesStudioSnapshotPayload,
  StaleThresholdPolicy,
  StationConfiguration,
} from "@/domain/rules-studio/types";

interface StationsStudioPanelProps {
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  workersDirectory: DemoWorkerProfile[];
  approvedOrderSnapshots: FrozenApprovedOrderRef[];
  historicalOperations: FrozenHistoricalOperationRef[];
  canEdit: boolean;
  darkMode: boolean;
  busy: boolean;
  onReorderStations: (fromIndex: number, toIndex: number) => Promise<void>;
  onSaveStation: (station: StationConfiguration, reasonAr: string) => Promise<void>;
  onSaveStalePolicy: (policy: StaleThresholdPolicy, reasonAr: string) => Promise<void>;
  onSaveDefectReason: (
    reason: QualityDefectReasonConfig,
    isNew: boolean,
    reasonAr: string
  ) => Promise<void>;
  onToggleDefectReason: (
    reasonId: string,
    activeStatus: "ACTIVE" | "INACTIVE"
  ) => Promise<void>;
}

export function StationsStudioPanel({
  publishedSnapshot,
  draftSnapshot,
  workersDirectory,
  approvedOrderSnapshots,
  historicalOperations,
  canEdit,
  darkMode,
  busy,
  onReorderStations,
  onSaveStation,
  onSaveStalePolicy,
  onSaveDefectReason,
  onToggleDefectReason,
}: StationsStudioPanelProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [editingStation, setEditingStation] = useState<StationConfiguration | null>(null);
  const [stationReason, setStationReason] = useState("");

  const [staleHoursDraft, setStaleHoursDraft] = useState<number>(
    draftSnapshot.stalePolicy.globalThresholdHours
  );
  const [staleReason, setStaleReason] = useState("");

  const [defectModal, setDefectModal] = useState<{
    open: boolean;
    item: QualityDefectReasonConfig | null;
    isNew: boolean;
  }>({ open: false, item: null, isNew: false });
  const [defectReasonNote, setDefectReasonNote] = useState("");

  const sortedStations = useMemo(
    () => [...draftSnapshot.stationConfigurations].sort((a, b) => a.sequence - b.sequence),
    [draftSnapshot.stationConfigurations]
  );

  const pubStationByCode = useMemo(
    () => new Map(publishedSnapshot.stationConfigurations.map((s) => [s.stationCode, s])),
    [publishedSnapshot.stationConfigurations]
  );

  const stationValidation = useMemo(
    () => validateStationSequence(sortedStations),
    [sortedStations]
  );

  const workerById = useMemo(
    () => new Map(workersDirectory.map((w) => [w.workerId, w])),
    [workersDirectory]
  );

  const cardCls = darkMode
    ? "bg-[#1C1815] border-[#383029] text-[#F5EFE8]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const inputCls = darkMode
    ? "bg-[#161311] border-[#423830] text-[#F5EFE8]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  const stationsForWorker = (workerId: string): string[] =>
    sortedStations
      .filter((st) => st.assignedWorkerIds.includes(workerId))
      .map((st) => st.stationNameAr);

  return (
    <div className="space-y-6" data-testid="stations-studio-tab">
      {/* ============================================================ */}
      {/* 1. VISUAL 5-STATION SEQUENCE & DURATION EDITOR               */}
      {/* ============================================================ */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">
              مسار المحطات الإنتاجية الخمس والمدد المرجعية
            </h2>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-[#B5A99B]">
              هذه المساحة لإدارة تعريفات وسياسات المحطات ضمن المسودة (ليست لوحة تشغيل حي). اسحب البطاقات أو استخدم أزرار النقل لتجربة الترتيب والتحقق من التبعيات قبل النشر.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-3 py-1.5 font-mono font-bold" dir="ltr">
              Total: {stationValidation.totalMinutes} min
            </span>
            <Link
              href="/production-board"
              className="rounded-xl border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-3 py-1.5 font-bold text-[#0E6B4E] dark:text-emerald-300"
            >
              لوحة الإنتاج (10)
            </Link>
            <Link
              href="/station"
              className="rounded-xl border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-3 py-1.5 font-bold text-[#99612B] dark:text-[#E6C093]"
            >
              شاشة المحطة (11)
            </Link>
          </div>
        </div>

        {/* Routing Validation Banner */}
        {stationValidation.isValid ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              التسلسل الخماسي المرجعي صالح ومتوافق مع تبعيات المصنع (التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف) متبوعاً ببوابة الجودة المستقلة.
            </span>
          </div>
        ) : (
          <div
            data-testid="station-routing-error-banner"
            className="rounded-xl border border-rose-400 bg-rose-50 dark:bg-rose-950/50 p-3.5 space-y-1.5"
          >
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-900 dark:text-rose-200">
              <AlertOctagon className="h-4 w-4 text-rose-600" />
              مخالفة تبعية مسار — سيمنع النظام نشر المسودة حتى تصحيح الترتيب:
            </div>
            {stationValidation.issues.map((iss, i) => (
              <div key={i} className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                • {iss.messageAr}
              </div>
            ))}
          </div>
        )}

        {/* 5 Draggable Connected Station Cards + Locked QC Gate */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
          {sortedStations.map((st, idx) => {
            const pubSt = pubStationByCode.get(st.stationCode);
            const isModified =
              !pubSt ||
              pubSt.sequence !== st.sequence ||
              pubSt.expectedDurationMinutes !== st.expectedDurationMinutes ||
              pubSt.leadWorkerId !== st.leadWorkerId ||
              pubSt.staleThresholdOverrideHours !== st.staleThresholdOverrideHours ||
              JSON.stringify([...pubSt.assignedWorkerIds].sort()) !==
                JSON.stringify([...st.assignedWorkerIds].sort());
            const hasViolation = stationValidation.violatingStations.includes(st.stationCode);
            const lead = workerById.get(st.leadWorkerId);

            return (
              <div
                key={st.stationCode}
                draggable={canEdit && !busy}
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx && canEdit) {
                    void onReorderStations(dragIdx, idx);
                  }
                  setDragIdx(null);
                }}
                data-testid={`station-card-${st.stationCode}`}
                className={`flex flex-col justify-between rounded-2xl border p-3.5 transition ${
                  hasViolation
                    ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/40"
                    : isModified
                      ? "border-[#B87A3D] bg-[#FCF7EF] dark:bg-[#292017]"
                      : subCls
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#171412] dark:bg-[#0E6B4E] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      {canEdit && <GripVertical className="h-3 w-3 opacity-70" />}
                      #{st.sequence}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[#5C534B] dark:text-[#B5A99B]" dir="ltr">
                      {st.stationCode}
                    </span>
                  </div>

                  <div>
                    <div className="font-display text-sm font-bold">{st.stationNameAr}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs font-extrabold text-[#0E6B4E] dark:text-emerald-300">
                      <Clock className="h-3.5 w-3.5" />
                      <span dir="ltr" className="font-mono">
                        {st.expectedDurationMinutes} min
                      </span>
                      <span className="text-[10px] font-semibold text-[#5C534B] dark:text-[#B5A99B]">
                        (تجريبي)
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                    <div className="font-semibold text-[#171412] dark:text-[#EAE2D7]">
                      {st.responsibleTeamAr}
                    </div>
                    <div className="flex items-center gap-1">
                      <Users className="h-3 w-3 shrink-0 text-[#99612B]" />
                      <span className="truncate">
                        {lead?.fullName ?? st.leadWorkerId} ({st.assignedWorkerIds.length} عمال)
                      </span>
                    </div>
                    <div>
                      الركود:{" "}
                      <strong className="text-[#171412] dark:text-white">
                        {st.staleThresholdOverrideHours !== null
                          ? `${st.staleThresholdOverrideHours} س (استثناء)`
                          : `${draftSnapshot.stalePolicy.globalThresholdHours} س (عام)`}
                      </strong>
                    </div>
                  </div>

                  {isModified && (
                    <span className="inline-block rounded-md bg-amber-100 dark:bg-amber-900/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                      تعديل غير منشور
                    </span>
                  )}
                </div>

                {/* Keyboard / Touch Reorder Alternative + Edit Button */}
                <div className="mt-3 flex items-center justify-between gap-1 border-t border-black/10 dark:border-white/10 pt-2.5">
                  {canEdit ? (
                    <>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy || idx === 0}
                          aria-label={`نقل ${st.stationNameAr} للأعلى`}
                          data-testid={`station-move-up-${st.stationCode}`}
                          onClick={() => onReorderStations(idx, idx - 1)}
                          className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1 hover:bg-black/5 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy || idx === sortedStations.length - 1}
                          aria-label={`نقل ${st.stationNameAr} للأسفل`}
                          data-testid={`station-move-down-${st.stationCode}`}
                          onClick={() => onReorderStations(idx, idx + 1)}
                          className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1 hover:bg-black/5 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        data-testid={`edit-station-${st.stationCode}`}
                        onClick={() => {
                          setEditingStation(structuredClone(st));
                          setStationReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E]/15 px-2.5 py-1 text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-300 hover:bg-[#0E6B4E]/25"
                      >
                        <Edit3 className="h-3 w-3" />
                        تعديل
                      </button>
                    </>
                  ) : (
                    <span className="text-[10px] font-semibold text-[#5C534B]">
                      عرض فقط
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {/* Locked Independent Quality Check Gate (NEVER Station 6!) */}
          <div
            className="flex flex-col justify-between rounded-2xl border-2 border-dashed border-emerald-500/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5"
            data-testid="locked-qc-gate-card"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                  <Lock className="h-3 w-3" />
                  بوابة مستقلة
                </span>
                <span className="font-mono text-[10px] font-bold text-emerald-800 dark:text-emerald-300" dir="ltr">
                  QUALITY_CHECK
                </span>
              </div>
              <div className="font-display text-sm font-bold text-emerald-950 dark:text-emerald-100">
                فحص الجودة النهائي
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-900/90 dark:text-emerald-200/90">
                مرحلة تحقق إلزامية بعد التغليف — <strong>ليست محطة إنتاج سادسة</strong> ولا يمكن حذفها أو تجاوزها. «جاهز» يعني اجتياز الفحص فقط.
              </p>
            </div>
            <Link
              href="/quality"
              className="mt-3 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              فتح شاشة الجودة (12)
            </Link>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 2. STALE THRESHOLD POLICY (ALIGNED WITH SCREEN 13)           */}
      {/* ============================================================ */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#B87A3D]" />
              سياسة حد الركود دون مسح (متوافقة مع الشاشة 13)
            </h2>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-[#B5A99B]">
              تعديل عتبة الركود في المسودة لا يغيّر وقت آخر مسح للأبواب ولا يصبح سارياً إلا بعد النشر.
            </p>
          </div>
          <Link
            href="/delays"
            className="rounded-xl border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-3 py-1.5 text-xs font-bold text-[#99612B] dark:text-[#E6C093]"
          >
            مركز المتأخرات والركود (13)
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className={`lg:col-span-6 rounded-2xl border p-4 space-y-3 ${subCls}`}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[160px]">
                <label className="mb-1 block text-xs font-bold">
                  حد الركود العام للمصنع (ساعات دون مسح)
                </label>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={72}
                  disabled={!canEdit || busy}
                  data-testid="stale-global-hours-input"
                  value={staleHoursDraft}
                  onChange={(e) => setStaleHoursDraft(Number(e.target.value))}
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold outline-none ${inputCls}`}
                />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="mb-1 block text-xs font-bold">سبب التعديل</label>
                <input
                  type="text"
                  disabled={!canEdit || busy}
                  placeholder="مثال: توسيع مهلة الوردية المسائية"
                  value={staleReason}
                  onChange={(e) => setStaleReason(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={
                    busy ||
                    !Number.isFinite(staleHoursDraft) ||
                    staleHoursDraft < 1 ||
                    staleHoursDraft > 72
                  }
                  data-testid="save-stale-policy-btn"
                  onClick={() =>
                    onSaveStalePolicy(
                      {
                        ...draftSnapshot.stalePolicy,
                        globalThresholdHours: staleHoursDraft,
                      },
                      staleReason
                    )
                  }
                  className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B573F] disabled:opacity-50"
                >
                  حفظ في المسودة
                </button>
              )}
            </div>

            <div className="text-xs space-y-1">
              <div>
                <strong>المنشور حالياً:</strong>{" "}
                <span className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                  {publishedSnapshot.stalePolicy.globalThresholdHours}h
                </span>{" "}
                · <strong>المسودة الحالية:</strong>{" "}
                <span className="font-mono font-bold text-[#B87A3D]" dir="ltr">
                  {draftSnapshot.stalePolicy.globalThresholdHours}h
                </span>
              </div>
              <p className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                <strong>قاعدة الأولوية:</strong> إذا عُيّن حد ركود خاص بمحطة يُطبق عليها، وإلا يُطبق الحد العام ({draftSnapshot.stalePolicy.globalThresholdHours} ساعات) على المواقع: {draftSnapshot.stalePolicy.appliesToLocations.map((l) => STALE_LOCATION_LABELS_AR[l]).join("، ")}.
              </p>
            </div>
          </div>

          {/* Explicit Distinction: Overrun vs Stale (Section 44) */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/35 p-3.5 space-y-1.5">
              <div className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
                التأخر التشغيلي (Overrun)
              </div>
              <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-100/90">
                {draftSnapshot.stalePolicy.overrunDefinitionAr}
              </p>
            </div>
            <div className="rounded-2xl border border-sky-300 bg-sky-50/70 dark:border-sky-500/40 dark:bg-sky-950/35 p-3.5 space-y-1.5">
              <div className="text-xs font-extrabold text-sky-950 dark:text-sky-200">
                الركود (Stale — عدم المسح)
              </div>
              <p className="text-[11px] leading-relaxed text-sky-900 dark:text-sky-100/90">
                {draftSnapshot.stalePolicy.staleDefinitionAr}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 3. QUALITY DEFECT REASONS CATALOG (ALIGNED WITH SCREEN 12)   */}
      {/* ============================================================ */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-rose-600" />
              كتالوج أسباب رفض الجودة (فصل المحطة المسؤولة عن محطة بدء إعادة العمل)
            </h2>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-[#B5A99B]">
              تستخدمه شاشة الجودة (12) لاقتراح المحطة المسؤولة ومحطة العودة عند الرفض — تعديله لا يغيّر تقارير الفحص السابقة ولا يُحذف سبب مستخدم تاريخياً.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setDefectReasonNote("");
                setDefectModal({
                  open: true,
                  isNew: true,
                  item: {
                    reasonId: `QDR-${Date.now().toString(36).slice(-4).toUpperCase()}`,
                    reasonCode: `CUSTOM_${draftSnapshot.defectReasons.length + 1}`,
                    nameAr: "",
                    descriptionAr: "",
                    checklistCategory: "finishing",
                    suggestedResponsibleStationCode: "CLADDING",
                    suggestedReworkStartStationCode: "CLADDING",
                    severityLevel: "MEDIUM",
                    activeStatus: "ACTIVE",
                    historicallyUsedCount: 0,
                    lastModifiedBy: "م. عبدالكريم السديري",
                    lastModifiedAt: new Date().toISOString(),
                  },
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B573F]"
            >
              <Plus className="h-4 w-4" />
              إضافة سبب رفض جودة
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E3D9CB] dark:border-[#383029]">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead
              className={
                darkMode
                  ? "bg-[#241F1B] text-[#C5B9AB]"
                  : "bg-[#F5F1EA] text-[#5C534B]"
              }
            >
              <tr>
                <th className="px-3 py-2.5 font-bold">الرمز</th>
                <th className="px-3 py-2.5 font-bold">السبب والوصف</th>
                <th className="px-3 py-2.5 font-bold">بند الفحص</th>
                <th className="px-3 py-2.5 font-bold">المحطة المسؤولة عن العيب</th>
                <th className="px-3 py-2.5 font-bold">محطة بدء إعادة العمل</th>
                <th className="px-3 py-2.5 font-bold">الحالة</th>
                <th className="px-3 py-2.5 font-bold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD1] dark:divide-[#342C26]">
              {draftSnapshot.defectReasons.map((dr) => {
                const distinctStations =
                  dr.suggestedResponsibleStationCode !==
                  dr.suggestedReworkStartStationCode;
                return (
                  <tr
                    key={dr.reasonId}
                    data-testid={`defect-reason-row-${dr.reasonCode}`}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-3 py-2.5 font-mono font-bold" dir="ltr">
                      {dr.reasonCode}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold">{dr.nameAr}</div>
                      <div className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                        {dr.descriptionAr}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-semibold">
                      {QUALITY_CHECKLIST_CATEGORY_LABELS_AR[dr.checklistCategory]}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 font-bold text-amber-950 dark:text-amber-200">
                        {STATION_CODE_TO_NAME_AR[dr.suggestedResponsibleStationCode]}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="rounded-lg border border-sky-300 bg-sky-50 dark:bg-sky-950/50 px-2 py-0.5 font-bold text-sky-950 dark:text-sky-200">
                          {STATION_CODE_TO_NAME_AR[dr.suggestedReworkStartStationCode]}
                        </span>
                        {distinctStations && (
                          <span className="rounded bg-[#0E6B4E]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#0E6B4E] dark:text-emerald-300">
                            مسار عودة منفصل
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          dr.activeStatus === "ACTIVE"
                            ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                            : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                        }`}
                      >
                        {dr.activeStatus === "ACTIVE" ? "نشط" : "معطّل"}
                      </span>
                      {dr.historicallyUsedCount > 0 && (
                        <div className="mt-0.5 text-[10px] text-[#5C534B] dark:text-[#A89C8E]">
                          مستخدم {dr.historicallyUsedCount} مرات (محمي من الحذف)
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {canEdit && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`edit-defect-${dr.reasonCode}`}
                            onClick={() => {
                              setDefectReasonNote("");
                              setDefectModal({
                                open: true,
                                isNew: false,
                                item: structuredClone(dr),
                              });
                            }}
                            className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] px-2.5 py-1 text-[11px] font-bold hover:border-[#0E6B4E]"
                          >
                            تحرير
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onToggleDefectReason(
                                dr.reasonId,
                                dr.activeStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE"
                              )
                            }
                            className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] px-2 py-1 text-[11px] font-bold"
                          >
                            {dr.activeStatus === "ACTIVE" ? "تعطيل" : "تفعيل"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ============================================================ */}
      {/* 4. HISTORICAL IMMUTABILITY PROOF (APPROVED ORDERS & OPS)     */}
      {/* ============================================================ */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#0E6B4E]" />
            ضمان عدم الأثر الرجعي (الطلبات المعتمدة والعمليات التاريخية المحمية)
          </h3>
          <Link
            href="/revisions"
            className="text-xs font-bold text-[#0E6B4E] dark:text-emerald-300 hover:underline"
          >
            مسار مراجعات الطلبات القديمة (08-revision) ←
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Frozen Approved Orders */}
          {approvedOrderSnapshots.map((ord) => (
            <div
              key={ord.orderCode}
              data-testid={`frozen-order-${ord.orderCode}`}
              className={`rounded-xl border p-3.5 space-y-1.5 ${subCls}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-extrabold" dir="ltr">
                    {ord.orderCode}
                  </span>
                  <span className="text-xs font-bold">{ord.customerName}</span>
                </div>
                <span className="rounded-md bg-[#0E6B4E]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                  {ord.rulesVersion} · {ord.catalogVersion}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>
                  الإجمالي المجمد:{" "}
                  <strong className="font-mono" dir="ltr">
                    {formatHalalaSar(ord.grandTotalHalala)}
                  </strong>
                </span>
                <span>
                  الأبواب: <strong className="font-mono">{ord.readyDoorsCount}/{ord.doorCount}</strong> جاهز
                </span>
                <span>
                  المتبقي:{" "}
                  <strong className="font-mono" dir="ltr">
                    {formatHalalaSar(ord.unpaidBalanceHalala)}
                  </strong>
                </span>
              </div>
              <p className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                {ord.frozenPricingNoteAr}
              </p>
            </div>
          ))}
        </div>

        {/* Frozen Historical Operations & QC Inspections */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {historicalOperations.map((op) => (
            <div
              key={op.recordId}
              className={`rounded-xl border p-3 text-[11px] space-y-1 ${subCls}`}
            >
              <div className="flex items-center justify-between font-bold">
                <span className="font-mono" dir="ltr">
                  {op.doorCode} ({op.orderCode})
                </span>
                <span className="font-mono text-[#99612B]" dir="ltr">
                  {op.rulesVersionAtTime}
                </span>
              </div>
              <div className="font-semibold">
                المحطة: {STATION_CODE_TO_NAME_AR[op.stationCode]} · المنفذ: {op.operatorName}
                {op.recordedReferenceMinutes ? ` · المرجع وقت التنفيذ: ${op.recordedReferenceMinutes} د` : ""}
              </div>
              <p className="text-[#5C534B] dark:text-[#B5A99B]">{op.immutabilityNoteAr}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Station Edit Modal (Duration + Stale Override + Team & Multi-Worker Assignment) */}
      {editingStation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="station-edit-modal"
        >
          <div className={`w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 shadow-2xl space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] pb-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  إعدادات محطة «{editingStation.stationNameAr}» ({editingStation.stationCode})
                </h3>
                <p className="text-xs text-[#5C534B] dark:text-[#B5A99B]">
                  تُحفظ التعديلات في المسودة وتسري على العمليات الجديدة فقط بعد النشر.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStation(null)}
                className="rounded-lg p-1.5 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">المدة المرجعية (دقائق) *</label>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={240}
                  data-testid="station-duration-input"
                  value={editingStation.expectedDurationMinutes}
                  onChange={(e) =>
                    setEditingStation((prev) =>
                      prev
                        ? { ...prev, expectedDurationMinutes: Number(e.target.value) }
                        : prev
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">
                  استثناء حد الركود (ساعات — اتركه فارغاً للحد العام {draftSnapshot.stalePolicy.globalThresholdHours} س)
                </label>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={72}
                  placeholder={`افتراضي (${draftSnapshot.stalePolicy.globalThresholdHours} س)`}
                  value={editingStation.staleThresholdOverrideHours ?? ""}
                  onChange={(e) =>
                    setEditingStation((prev) =>
                      prev
                        ? {
                            ...prev,
                            staleThresholdOverrideHours:
                              e.target.value === "" ? null : Number(e.target.value),
                          }
                        : prev
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">الفريق المسؤول</label>
                <input
                  type="text"
                  value={editingStation.responsibleTeamAr}
                  onChange={(e) =>
                    setEditingStation((prev) =>
                      prev ? { ...prev, responsibleTeamAr: e.target.value } : prev
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">المسؤول الرئيسي للمحطة</label>
                <select
                  data-testid="station-lead-worker-select"
                  value={editingStation.leadWorkerId}
                  onChange={(e) => {
                    const nextLead = e.target.value;
                    setEditingStation((prev) =>
                      prev
                        ? {
                            ...prev,
                            leadWorkerId: nextLead,
                            assignedWorkerIds: prev.assignedWorkerIds.includes(nextLead)
                              ? prev.assignedWorkerIds
                              : [nextLead, ...prev.assignedWorkerIds],
                          }
                        : prev
                    );
                  }}
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {workersDirectory.map((w) => (
                    <option key={w.workerId} value={w.workerId}>
                      {w.fullName} — {w.roleTitleAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-Worker Assignment Checklist */}
            <div className="space-y-2">
              <div className="text-xs font-bold">
                العاملون المرتبطون بالمحطة (يمكن ربط أكثر من عامل؛ لا يُعد تسجيلاً تلقائياً للحضور):
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-48 overflow-y-auto pe-1">
                {workersDirectory.map((w) => {
                  const checked = editingStation.assignedWorkerIds.includes(w.workerId);
                  const otherStations = stationsForWorker(w.workerId).filter(
                    (name) => name !== editingStation.stationNameAr
                  );
                  return (
                    <label
                      key={w.workerId}
                      className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs cursor-pointer ${
                        checked
                          ? "border-[#0E6B4E] bg-[#0E6B4E]/10"
                          : subCls
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setEditingStation((prev) => {
                            if (!prev) return prev;
                            const exists = prev.assignedWorkerIds.includes(w.workerId);
                            const nextList = exists
                              ? prev.assignedWorkerIds.filter((id) => id !== w.workerId)
                              : [...prev.assignedWorkerIds, w.workerId];
                            return { ...prev, assignedWorkerIds: nextList };
                          });
                        }}
                      />
                      <div className="min-w-0">
                        <div className="font-bold">{w.fullName}</div>
                        <div className="text-[10px] text-[#5C534B] dark:text-[#B5A99B]">
                          {w.roleTitleAr} · {w.shiftLabelAr}
                        </div>
                        {otherStations.length > 0 && (
                          <div className="text-[10px] text-[#99612B]">
                            مرتبط أيضاً بـ: {otherStations.join("، ")}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">سبب التعديل (لسجل التدقيق)</label>
              <input
                type="text"
                placeholder="مثال: تحديث زمن القص المعياري إلى 15 دقيقة"
                value={stationReason}
                onChange={(e) => setStationReason(e.target.value)}
                className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E3D9CB] dark:border-[#383029] pt-3">
              <button
                type="button"
                onClick={() => setEditingStation(null)}
                className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  editingStation.expectedDurationMinutes <= 0 ||
                  editingStation.assignedWorkerIds.length === 0
                }
                data-testid="save-station-modal-btn"
                onClick={async () => {
                  await onSaveStation(editingStation, stationReason);
                  setEditingStation(null);
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B573F] disabled:opacity-50"
              >
                حفظ إعدادات المحطة في المسودة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Defect Reason Editor Modal */}
      {defectModal.open && defectModal.item && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="defect-reason-modal"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3.5 ${cardCls}`}>
            <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] pb-2.5">
              <h3 className="font-display text-base font-bold">
                {defectModal.isNew ? "إضافة سبب رفض جودة" : `تحرير سبب الجودة: ${defectModal.item.reasonCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setDefectModal({ open: false, item: null, isNew: false })}
                className="rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">رمز السبب *</label>
                <input
                  type="text"
                  dir="ltr"
                  disabled={!defectModal.isNew}
                  value={defectModal.item.reasonCode}
                  onChange={(e) =>
                    setDefectModal((p) =>
                      p.item
                        ? {
                            ...p,
                            item: {
                              ...p.item,
                              reasonCode: e.target.value.toUpperCase(),
                            },
                          }
                        : p
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">بند الفحص المرتبط</label>
                <select
                  value={defectModal.item.checklistCategory}
                  onChange={(e) =>
                    setDefectModal((p) =>
                      p.item
                        ? {
                            ...p,
                            item: {
                              ...p.item,
                              checklistCategory: e.target.value as QualityChecklistType,
                            },
                          }
                        : p
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {Object.entries(QUALITY_CHECKLIST_CATEGORY_LABELS_AR).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">اسم السبب بالعربية *</label>
                <input
                  type="text"
                  value={defectModal.item.nameAr}
                  onChange={(e) =>
                    setDefectModal((p) =>
                      p.item ? { ...p, item: { ...p.item, nameAr: e.target.value } } : p
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">الوصف</label>
                <textarea
                  rows={2}
                  value={defectModal.item.descriptionAr}
                  onChange={(e) =>
                    setDefectModal((p) =>
                      p.item
                        ? { ...p, item: { ...p.item, descriptionAr: e.target.value } }
                        : p
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
              </div>

              {/* Explicitly SEPARATE Responsible Station vs Rework Start Station */}
              <div>
                <label className="mb-1 block text-xs font-bold text-amber-800 dark:text-amber-300">
                  المحطة المسؤولة عن العيب (افتراضياً)
                </label>
                <select
                  data-testid="defect-responsible-station-select"
                  value={defectModal.item.suggestedResponsibleStationCode}
                  onChange={(e) =>
                    setDefectModal((p) =>
                      p.item
                        ? {
                            ...p,
                            item: {
                              ...p.item,
                              suggestedResponsibleStationCode: e.target
                                .value as CatalogStation5Code,
                            },
                          }
                        : p
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {CANONICAL_RULES_STATIONS.map((s) => (
                    <option key={s.stationCode} value={s.stationCode}>
                      {s.stationNameAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-sky-800 dark:text-sky-300">
                  محطة بدء إعادة العمل المقترحة (حقل مستقل)
                </label>
                <select
                  data-testid="defect-rework-station-select"
                  value={defectModal.item.suggestedReworkStartStationCode}
                  onChange={(e) =>
                    setDefectModal((p) =>
                      p.item
                        ? {
                            ...p,
                            item: {
                              ...p.item,
                              suggestedReworkStartStationCode: e.target
                                .value as CatalogStation5Code,
                            },
                          }
                        : p
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {CANONICAL_RULES_STATIONS.map((s) => (
                    <option key={s.stationCode} value={s.stationCode}>
                      {s.stationNameAr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">سبب التعديل</label>
                <input
                  type="text"
                  placeholder="مثال: توجيه إعادة العمل مباشرة إلى التلبيس"
                  value={defectReasonNote}
                  onChange={(e) => setDefectReasonNote(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDefectModal({ open: false, item: null, isNew: false })}
                className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || !defectModal.item.nameAr.trim()}
                data-testid="save-defect-reason-btn"
                onClick={async () => {
                  await onSaveDefectReason(
                    defectModal.item!,
                    defectModal.isNew,
                    defectReasonNote
                  );
                  setDefectModal({ open: false, item: null, isNew: false });
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
              >
                حفظ سبب الجودة في المسودة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
