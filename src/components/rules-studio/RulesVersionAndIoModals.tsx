"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  GitCompare,
  History,
  Rocket,
  RotateCcw,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  buildRulesExportBundle,
  computeRulesStudioDiff,
  validateRulesImportJson,
} from "@/domain/rules-studio/engine";
import type {
  PublishGateStatus,
  RulesStudioAuditEventDto,
  RulesStudioCatalogRef,
  RulesStudioSnapshotPayload,
  RulesStudioTabKey,
  RulesStudioVersionDto,
  RuleTestCase,
} from "@/domain/rules-studio/types";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";

// ============================================================================
// 1. VERSION COMPARISON & PUBLICATION HISTORY MODAL (SECTION 30 & 31)
// ============================================================================

interface VersionCompareModalProps {
  open: boolean;
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  versions: RulesStudioVersionDto[];
  catalogRef: RulesStudioCatalogRef;
  canEdit: boolean;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onBranchFromVersion: (versionCode: string) => Promise<void>;
}

export function VersionCompareModal({
  open,
  publishedSnapshot,
  draftSnapshot,
  versions,
  catalogRef,
  canEdit,
  darkMode,
  busy,
  onClose,
  onBranchFromVersion,
}: VersionCompareModalProps) {
  const selectableSnapshots = useMemo(() => {
    const items: Array<{ key: string; labelAr: string; snapshot: RulesStudioSnapshotPayload }> = [
      {
        key: "DRAFT",
        labelAr: `المسودة الحالية (${draftSnapshot.versionCode})`,
        snapshot: draftSnapshot,
      },
      {
        key: publishedSnapshot.versionCode,
        labelAr: `الإصدار المنشور الحالي (${publishedSnapshot.versionCode})`,
        snapshot: publishedSnapshot,
      },
    ];
    for (const v of versions) {
      if (v.versionCode === publishedSnapshot.versionCode) continue;
      items.push({
        key: v.versionCode,
        labelAr: `${v.versionCode} (${v.status === "PUBLISHED" ? "منشور" : "تاريخي محفوظ"})`,
        snapshot: v.snapshot,
      });
    }
    return items;
  }, [publishedSnapshot, draftSnapshot, versions]);

  const [leftKey, setLeftKey] = useState<string>(publishedSnapshot.versionCode);
  const [rightKey, setRightKey] = useState<string>("DRAFT");

  useEffect(() => {
    if (!open) return;
    setLeftKey(publishedSnapshot.versionCode);
    setRightKey("DRAFT");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, publishedSnapshot.versionCode, onClose]);

  const leftSnap =
    selectableSnapshots.find((s) => s.key === leftKey)?.snapshot ?? publishedSnapshot;
  const rightSnap =
    selectableSnapshots.find((s) => s.key === rightKey)?.snapshot ?? draftSnapshot;

  const diff = useMemo(
    () => computeRulesStudioDiff(leftSnap, rightSnap, catalogRef),
    [leftSnap, rightSnap, catalogRef]
  );

  if (!open) return null;

  const surfaceCls = darkMode
    ? "bg-[#1C1815] text-[#F5EFE8] border-[#383029]"
    : "bg-white text-[#171412] border-[#E3D9CB]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const inputCls = darkMode
    ? "bg-[#161311] border-[#423830] text-[#F5EFE8]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      data-testid="version-compare-modal"
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] px-5 py-4">
          <div className="flex items-center gap-2">
            <GitCompare className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold">
                مقارنة الإصدارات وسجل النشر التاريخي
              </h2>
              <p className="text-xs text-[#5C534B] dark:text-[#B5A99B]">
                مقارنة قبل / بعد بين أي إصدارين أو المسودة دون المساس بالنسخ المنشورة التاريخية.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق النافذة"
            onClick={onClose}
            className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] p-2 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Version Selectors */}
          <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-2xl border p-4 ${subCls}`}>
            <div>
              <label className="mb-1 block text-xs font-bold">الإصدار الأساس (قبل / القديم)</label>
              <select
                data-testid="compare-left-select"
                value={leftKey}
                onChange={(e) => setLeftKey(e.target.value)}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none ${inputCls}`}
              >
                {selectableSnapshots.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">الإصدار المقارن (بعد / الجديد)</label>
              <select
                data-testid="compare-right-select"
                value={rightKey}
                onChange={(e) => setRightKey(e.target.value)}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none ${inputCls}`}
              >
                {selectableSnapshots.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.labelAr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Diff Counters */}
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <span className="rounded-lg bg-[#0E6B4E]/15 px-3 py-1 text-[#0E6B4E] dark:text-emerald-300">
              إجمالي الفروقات: {diff.totalChanges}
            </span>
            <span className="rounded-lg bg-stone-100 dark:bg-stone-800 px-3 py-1">
              قواعد مضافة: {diff.rulesAdded} · معدلة: {diff.rulesModified} · تفعيل/تعطيل: {diff.rulesDisabledOrEnabled}
            </span>
            <span className="rounded-lg bg-amber-50 dark:bg-amber-950/50 px-3 py-1 text-amber-900 dark:text-amber-200">
              المحطات: {diff.stationsChanged} · الركود: {diff.stalePolicyChanged} · الجودة: {diff.defectReasonsChanged}
            </span>
          </div>

          {/* Diff Entries */}
          {diff.entries.length === 0 ? (
            <div className={`rounded-2xl border p-6 text-center text-xs font-bold ${subCls}`}>
              لا توجد فروقات بين الإصدارين المختارين ({leftSnap.versionCode} و {rightSnap.versionCode}).
            </div>
          ) : (
            <div className="space-y-2.5">
              {diff.entries.map((entry) => (
                <div
                  key={entry.id}
                  data-testid={`diff-entry-${entry.entityCode}`}
                  className={`rounded-xl border p-3.5 space-y-2 ${subCls}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold" dir="ltr">
                        {entry.entityCode}
                      </span>
                      <span className="text-xs font-bold">{entry.entityLabelAr}</span>
                    </div>
                    <span className="rounded-md bg-[#B87A3D]/15 px-2 py-0.5 text-[11px] font-bold text-[#99612B] dark:text-[#E6C093]">
                      {entry.fieldSummaryAr}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg border border-rose-300/70 bg-rose-50/70 dark:bg-rose-950/35 px-3 py-2">
                      <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                        القديم ({leftSnap.versionCode}):
                      </div>
                      <div className="mt-0.5 line-through text-rose-950 dark:text-rose-100">
                        {entry.beforeAr}
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald-300/70 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-2">
                      <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        الجديد ({rightSnap.versionCode}):
                      </div>
                      <div className="mt-0.5 font-bold text-emerald-950 dark:text-emerald-100">
                        {entry.afterAr}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Published Versions Archive */}
          <div className="space-y-2 pt-2">
            <h3 className="font-display text-sm font-bold">
              أرشيف الإصدارات المنشورة (غير قابلة للتعديل بأثر رجعي)
            </h3>
            <div className="space-y-2">
              {versions.map((ver) => (
                <div
                  key={ver.versionCode}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-xs ${subCls}`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-extrabold" dir="ltr">
                        {ver.versionCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ver.status === "PUBLISHED"
                            ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                            : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                        }`}
                      >
                        {ver.status === "PUBLISHED" ? "الإصدار المنشور الساري" : "إصدار تاريخي محفوظ"}
                      </span>
                      <span className="font-mono text-[10px] text-[#99612B]" dir="ltr">
                        Catalog: {ver.linkedCatalogVersion}
                      </span>
                    </div>
                    <div className="text-[#5C534B] dark:text-[#B5A99B]">{ver.summaryAr}</div>
                    <div className="text-[10px] text-[#5C534B] dark:text-[#A99D8E]">
                      نشره: {ver.publishedBy} · {formatRiyadhDateTime(ver.publishedAt)}
                      {ver.testRunReference
                        ? ` · الاختبارات وقت النشر: ${ver.testRunReference.passedCount}/${ver.testRunReference.totalCount}`
                        : ""}
                    </div>
                  </div>
                  {canEdit && ver.status !== "PUBLISHED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onBranchFromVersion(ver.versionCode)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-3 py-1.5 text-[11px] font-bold hover:border-[#0E6B4E]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      إنشاء مسودة من هذا الإصدار
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. PUBLISH GATE & RELEASE CONFIRMATION MODAL (SECTION 29 & 30)
// ============================================================================

interface PublishRulesModalProps {
  open: boolean;
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  publishGate: PublishGateStatus;
  catalogRef: RulesStudioCatalogRef;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onJump: (target: { tab: RulesStudioTabKey; ruleCode?: string; testId?: string }) => void;
  onConfirmPublish: (summaryAr: string) => Promise<void>;
}

export function PublishRulesModal({
  open,
  publishedSnapshot,
  draftSnapshot,
  publishGate,
  catalogRef,
  darkMode,
  busy,
  onClose,
  onJump,
  onConfirmPublish,
}: PublishRulesModalProps) {
  const [summaryAr, setSummaryAr] = useState("");

  useEffect(() => {
    if (!open) return;
    setSummaryAr("");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const diff = useMemo(
    () => computeRulesStudioDiff(publishedSnapshot, draftSnapshot, catalogRef),
    [publishedSnapshot, draftSnapshot, catalogRef]
  );

  if (!open) return null;

  const surfaceCls = darkMode
    ? "bg-[#1C1815] text-[#F5EFE8] border-[#383029]"
    : "bg-white text-[#171412] border-[#E3D9CB]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      data-testid="publish-rules-modal"
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] px-5 py-4">
          <div className="flex items-center gap-2">
            <Rocket className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold">
                بوابة النشر والمراجعة النهائية ({draftSnapshot.versionCode})
              </h2>
              <p className="text-xs text-[#5C534B] dark:text-[#B5A99B]">
                لا يُسمح بالنشر إلا بعد استيفاء جميع شروط السلامة ونجاح كافة الاختبارات الإلزامية.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق النافذة"
            onClick={onClose}
            className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] p-2 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 8-Point Publish Gate Checklist */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold">شروط بوابة النشر (8 تحققات إلزامية):</div>
            {publishGate.checks.map((chk) => (
              <div
                key={chk.key}
                data-testid={`publish-check-${chk.key}`}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  chk.passed
                    ? "border-emerald-300/70 bg-emerald-50/60 dark:bg-emerald-950/30"
                    : "border-rose-400 bg-rose-50/80 dark:bg-rose-950/45"
                }`}
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {chk.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <div>
                    <div className="font-bold">{chk.labelAr}</div>
                    <div className="text-[11px] text-[#5C534B] dark:text-[#C5B9AB]">
                      {chk.detailAr}
                    </div>
                  </div>
                </div>
                {!chk.passed && chk.jumpTarget && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJump(chk.jumpTarget!);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                  >
                    <ExternalLink className="h-3 w-3" />
                    الانتقال للمعالجة
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Diff Summary */}
          <div className={`rounded-xl border p-3.5 space-y-2 ${subCls}`}>
            <div className="text-xs font-bold">
              ملخص التعديلات التي ستُعتمد ({diff.totalChanges} تعديلاً):
            </div>
            {diff.entries.length === 0 ? (
              <div className="text-xs text-[#5C534B]">لا توجد تعديلات غير منشورة.</div>
            ) : (
              <ul className="max-h-36 overflow-y-auto space-y-1 text-xs">
                {diff.entries.map((e) => (
                  <li key={e.id}>
                    • <strong className="font-mono">{e.entityCode}</strong> ({e.entityLabelAr}):{" "}
                    {e.fieldSummaryAr}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Release Summary Note */}
          <div>
            <label className="mb-1 block text-xs font-bold">ملخص الإصدار الجديد (للتوثيق في السجل)</label>
            <input
              type="text"
              data-testid="publish-summary-input"
              placeholder="مثال: اعتماد قواعد المقاسات والتوافق وتحديث مدة القص للطلبات المستقبلية"
              value={summaryAr}
              onChange={(e) => setSummaryAr(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${
                darkMode
                  ? "bg-[#161311] border-[#423830] text-[#F5EFE8]"
                  : "bg-white border-[#D9CEBE] text-[#171412]"
              }`}
            />
          </div>

          <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/35 px-3 py-2 text-[11px] font-semibold text-amber-950 dark:text-amber-200">
            ضمان السلامة: يسري الإصدار الجديد على التكوينات والطلبات والعمليات الجديدة فقط — وتبقى الطلبات المعتمدة سابقاً (مثل ORD-2026-0042) والإصدار السابق ({publishedSnapshot.versionCode}) محفوظة دون أي تعديل بأثر رجعي.
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#E3D9CB] dark:border-[#383029] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-4 py-2 text-xs font-bold"
          >
            إغلاق
          </button>
          <button
            type="button"
            disabled={busy || !publishGate.canPublish}
            data-testid="confirm-publish-version-btn"
            onClick={async () => {
              await onConfirmPublish(summaryAr);
              onClose();
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B573F] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Rocket className="h-4 w-4" />
            {busy ? "جارٍ النشر..." : "تأكيد ونشر الإصدار الجديد"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. AUDIT TRAIL MODAL (SECTION 46)
// ============================================================================

interface AuditTrailModalProps {
  open: boolean;
  auditEvents: RulesStudioAuditEventDto[];
  darkMode: boolean;
  onClose: () => void;
}

export function AuditTrailModal({
  open,
  auditEvents,
  darkMode,
  onClose,
}: AuditTrailModalProps) {
  const [entityFilter, setEntityFilter] = useState<string>("ALL");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const filtered = useMemo(
    () =>
      entityFilter === "ALL"
        ? auditEvents
        : auditEvents.filter((e) => e.entityType === entityFilter),
    [auditEvents, entityFilter]
  );

  if (!open) return null;

  const surfaceCls = darkMode
    ? "bg-[#1C1815] text-[#F5EFE8] border-[#383029]"
    : "bg-white text-[#171412] border-[#E3D9CB]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      data-testid="audit-trail-modal"
    >
      <div
        className={`flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h2 className="font-display text-base font-bold">
                سجل التغييرات والتدقيق (Rules & Configuration Audit Trail)
              </h2>
              <p className="text-xs text-[#5C534B] dark:text-[#B5A99B]">
                سجل إضافي فقط لا يُمحى — يوثق القواعد، المحطات، الركود، العمال، الجودة، الاختبارات، والنشر.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق النافذة"
            onClick={onClose}
            className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] p-2 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[#E3D9CB] dark:border-[#383029] px-5 py-2.5 flex flex-wrap gap-1.5">
          {[
            { k: "ALL", lbl: `الكل (${auditEvents.length})` },
            { k: "RULE", lbl: "القواعد" },
            { k: "STATION", lbl: "المحطات" },
            { k: "WORKER_ASSIGNMENT", lbl: "العمال" },
            { k: "STALE_POLICY", lbl: "الركود" },
            { k: "DEFECT_REASON", lbl: "الجودة" },
            { k: "TEST_RUN", lbl: "الاختبارات" },
            { k: "VERSION", lbl: "النشر" },
          ].map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setEntityFilter(f.k)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                entityFilter === f.k
                  ? "bg-[#0E6B4E] text-white"
                  : darkMode
                    ? "bg-[#241F1B]"
                    : "bg-[#F3EFE8]"
              }`}
            >
              {f.lbl}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {filtered.map((ev) => (
            <div key={ev.eventId} className={`rounded-xl border p-3 text-xs space-y-1 ${subCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-extrabold text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                    {ev.entityCode}
                  </span>
                  <span className="rounded bg-black/5 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                    {ev.action}
                  </span>
                  <span className="font-mono text-[10px] text-[#99612B]" dir="ltr">
                    {ev.versionOrDraftRef}
                  </span>
                </div>
                <span className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                  {ev.actorName} · {formatRiyadhDateTime(ev.occurredAt)}
                </span>
              </div>
              {ev.previousValueAr && (
                <div className="text-[11px] text-rose-700 dark:text-rose-300">
                  السابق: {ev.previousValueAr}
                </div>
              )}
              {ev.nextValueAr && (
                <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                  الجديد: {ev.nextValueAr}
                </div>
              )}
              {ev.reasonAr && (
                <div className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                  السبب: {ev.reasonAr}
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
// 4. JSON IMPORT & EXPORT MODAL (SECTION 50 & SCENARIO 21)
// ============================================================================

interface RulesImportExportModalProps {
  open: boolean;
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  testCases: RuleTestCase[];
  versions: RulesStudioVersionDto[];
  auditEvents: RulesStudioAuditEventDto[];
  catalogRef: RulesStudioCatalogRef;
  canImport: boolean;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onApplyImport: (rawJson: string) => Promise<void>;
  onCopySuccess: (msg: string) => void;
}

export function RulesImportExportModal({
  open,
  publishedSnapshot,
  draftSnapshot,
  testCases,
  versions,
  auditEvents,
  catalogRef,
  canImport,
  darkMode,
  busy,
  onClose,
  onApplyImport,
  onCopySuccess,
}: RulesImportExportModalProps) {
  const [includesDraft, setIncludesDraft] = useState(true);
  const [rawJsonInput, setRawJsonInput] = useState("");
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmOverwrite(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const exportBundle = useMemo(
    () =>
      buildRulesExportBundle({
        publishedSnapshot,
        draftSnapshot,
        testCases,
        versions,
        auditEvents,
        includesDraft,
      }),
    [publishedSnapshot, draftSnapshot, testCases, versions, auditEvents, includesDraft]
  );

  const importPreview = useMemo(() => {
    if (!rawJsonInput.trim()) return null;
    return validateRulesImportJson(
      rawJsonInput,
      publishedSnapshot,
      draftSnapshot,
      catalogRef
    );
  }, [rawJsonInput, publishedSnapshot, draftSnapshot, catalogRef]);

  if (!open) return null;

  const surfaceCls = darkMode
    ? "bg-[#1C1815] text-[#F5EFE8] border-[#383029]"
    : "bg-white text-[#171412] border-[#E3D9CB]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";

  const handleDownloadJson = () => {
    const jsonStr = JSON.stringify(exportBundle, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-rules-${publishedSnapshot.versionCode.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onCopySuccess("تم تنزيل ملف القواعد والإعدادات بصيغة JSON.");
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(exportBundle, null, 2));
      onCopySuccess("تم نسخ حزمة القواعد JSON إلى الحافظة.");
    } catch {
      onCopySuccess("تعذر النسخ التلقائي — استخدم زر تنزيل الملف.");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawJsonInput(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      data-testid="rules-import-export-modal"
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] px-5 py-4">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold">
                تصدير واستيراد القواعد والإعدادات (JSON)
              </h2>
              <p className="text-xs text-[#5C534B] dark:text-[#B5A99B]">
                يدعم التصدير الكامل مع الاختبارات والإصدارات، والاستيراد المتحقق إلى المسودة دون تكرار أو استبدال المنشور صامتاً.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق النافذة"
            onClick={onClose}
            className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] p-2 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Export Card */}
          <section className={`rounded-2xl border p-4 space-y-3 ${subCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold">تصدير القواعد والإعدادات JSON</h3>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={includesDraft}
                  onChange={(e) => setIncludesDraft(e.target.checked)}
                />
                تضمين المسودة الحالية ({draftSnapshot.versionCode})
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="export-rules-json-btn"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B573F]"
              >
                <Download className="h-4 w-4" />
                تنزيل ملف JSON
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D9CEBE] dark:border-[#423830] bg-white dark:bg-[#1A1614] px-4 py-2 text-xs font-bold"
              >
                <Copy className="h-4 w-4" />
                نسخ JSON
              </button>
            </div>
          </section>

          {/* Import Card */}
          {canImport && (
            <section className={`rounded-2xl border p-4 space-y-3 ${subCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold">استيراد القواعد JSON (إلى المسودة فقط)</h3>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-3 py-1.5 text-xs font-bold text-[#99612B] dark:text-[#E6C093]">
                  <Upload className="h-3.5 w-3.5" />
                  اختيار ملف JSON (FileReader)
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <textarea
                rows={5}
                dir="ltr"
                data-testid="import-rules-json-textarea"
                placeholder='الصق محتوى ملف JSON هنا للتحقق الفوري...'
                value={rawJsonInput}
                onChange={(e) => setRawJsonInput(e.target.value)}
                className={`w-full rounded-xl border p-3 font-mono text-[11px] outline-none ${
                  darkMode
                    ? "bg-[#161311] border-[#423830] text-[#F5EFE8]"
                    : "bg-white border-[#D9CEBE] text-[#171412]"
                }`}
              />

              {importPreview && (
                <div className="space-y-2 rounded-xl border border-[#D9CEBE] dark:border-[#423830] bg-white dark:bg-[#181412] p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-bold">
                    <span>
                      الحالة:{" "}
                      {importPreview.valid ? (
                        <span className="text-emerald-700 dark:text-emerald-300">
                          ✓ صالح للاستيراد إلى المسودة
                        </span>
                      ) : (
                        <span className="text-rose-700 dark:text-rose-300">
                          ⛔ مرفوض (أخطاء تحقق)
                        </span>
                      )}
                    </span>
                    <span>القواعد: {importPreview.counts.rules}</span>
                    <span>الاختبارات: {importPreview.counts.testCases}</span>
                    <span>المحطات: {importPreview.counts.stations}</span>
                  </div>

                  {importPreview.errors.map((err, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-rose-700 dark:text-rose-300 font-semibold">
                      <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{err}</span>
                    </div>
                  ))}
                  {importPreview.conflicts.map((c, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-amber-800 dark:text-amber-200 font-semibold">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{c}</span>
                    </div>
                  ))}

                  {importPreview.valid && (
                    <div className="pt-2 space-y-2">
                      <label className="flex items-center gap-2 text-xs font-bold">
                        <input
                          type="checkbox"
                          data-testid="confirm-import-overwrite-checkbox"
                          checked={confirmOverwrite}
                          onChange={(e) => setConfirmOverwrite(e.target.checked)}
                        />
                        أؤكد تطبيق بيانات الاستيراد على المسودة الحالية دون مساس بالإصدار المنشور ({publishedSnapshot.versionCode})
                      </label>
                      <button
                        type="button"
                        disabled={busy || !confirmOverwrite}
                        data-testid="apply-import-rules-btn"
                        onClick={async () => {
                          await onApplyImport(rawJsonInput);
                          onClose();
                        }}
                        className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white disabled:opacity-45"
                      >
                        تطبيق الاستيراد على المسودة
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
