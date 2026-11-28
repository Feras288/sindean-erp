"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileDiff,
  FileJson,
  GitBranch,
  History,
  PlusCircle,
  Printer,
  QrCode,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import {
  REVISION_CHANGE_CATEGORIES,
  REVISION_LIFECYCLE_META,
} from "@/domain/revisions/config";
import { detectConfigurationDiffs } from "@/domain/revisions/engine";
import type {
  EngineeringRevisionDto,
  RevisionMaterialImpactSummary,
  RevisionOrderContextDto,
  RevisionPriceImpactSummary,
  RevisionProductionImpactSummary,
} from "@/domain/revisions/types";
import { BeforeAfterDoorSvgCompare } from "./BeforeAfterDoorSvgCompare";

interface TimelineProps {
  order: RevisionOrderContextDto;
  revisions: EngineeringRevisionDto[];
  selectedRevisionCode: string | null;
  comparePair: { fromCode: string; toCode: string } | null;
  darkMode: boolean;
  onSelectRevision: (revCode: string) => void;
  onSetComparePair: (pair: { fromCode: string; toCode: string } | null) => void;
}

export function RevisionsTimelineSection({
  order,
  revisions,
  selectedRevisionCode,
  comparePair,
  darkMode,
  onSelectRevision,
  onSetComparePair,
}: TimelineProps) {
  const [fromSel, setFromSel] = useState(
    comparePair?.fromCode ?? revisions[0]?.revisionCode ?? ""
  );
  const [toSel, setToSel] = useState(
    comparePair?.toCode ?? revisions[1]?.revisionCode ?? revisions[0]?.revisionCode ?? ""
  );

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const fromRev = comparePair
    ? revisions.find((r) => r.revisionCode === comparePair.fromCode)
    : null;
  const toRev = comparePair
    ? revisions.find((r) => r.revisionCode === comparePair.toCode)
    : null;

  const compareSampleDoorId =
    toRev?.affectedDoorIds[0] ?? order.doors[0]?.doorId ?? "DR-000486";
  const fromSnap = fromRev
    ? order.snapshots.find((s) => s.versionId === fromRev.resultingSpecVersion) ??
      order.snapshots[0]
    : null;
  const toSnap = toRev
    ? order.snapshots.find((s) => s.versionId === toRev.resultingSpecVersion) ??
      order.snapshots[order.snapshots.length - 1]
    : null;

  const histBeforeCfg =
    fromSnap?.configurationsByDoor[compareSampleDoorId] ??
    toRev?.beforeConfigs[compareSampleDoorId] ??
    order.doors[0]?.configuration;
  const histAfterCfg =
    toSnap?.configurationsByDoor[compareSampleDoorId] ??
    toRev?.proposedConfigs[compareSampleDoorId] ??
    order.doors[0]?.configuration;

  return (
    <section
      data-testid="revisions-timeline-section"
      className={`space-y-4 rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-black">
          <History className="h-4 w-4 text-[#B87A3D]" />
          <span>الخط الزمني للمراجعات والنسخ المعتمدة ({revisions.length})</span>
        </div>

        {/* Historical Compare Selector (Scenario 11: R01 vs R02) */}
        {revisions.length >= 2 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={fromSel}
              onChange={(e) => setFromSel(e.target.value)}
              aria-label="نسخة الأساس للمقارنة"
              className={`rounded-xl border px-2.5 py-1 text-xs font-bold ${inputCls}`}
            >
              {revisions.map((r) => (
                <option key={r.revisionCode} value={r.revisionCode}>
                  الأساس: {r.revisionCode} ({r.resultingSpecVersion ?? r.baseSpecVersion})
                </option>
              ))}
            </select>
            <select
              value={toSel}
              onChange={(e) => setToSel(e.target.value)}
              aria-label="النسخة المقارنة"
              className={`rounded-xl border px-2.5 py-1 text-xs font-bold ${inputCls}`}
            >
              {revisions.map((r) => (
                <option key={r.revisionCode} value={r.revisionCode}>
                  المقارنة: {r.revisionCode} ({r.resultingSpecVersion ?? r.baseSpecVersion})
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="compare-historical-revs-btn"
              onClick={() => onSetComparePair({ fromCode: fromSel, toCode: toSel })}
              className="inline-flex items-center gap-1 rounded-xl bg-[#B87A3D] px-3 py-1 text-xs font-extrabold text-white hover:bg-[#9A6027]"
            >
              <FileDiff className="h-3.5 w-3.5" />
              <span>مقارنة تاريخية</span>
            </button>
          </div>
        )}
      </div>

      {/* Revisions Cards */}
      {revisions.length === 0 ? (
        <div className={`rounded-2xl border p-6 text-center text-xs text-stone-500 ${softBox}`}>
          لا توجد مراجعات سابقة على الطلب {order.orderCode} بعد (النسخة المعتمدة الحالية:{" "}
          <strong>{order.activeSpecVersion}</strong>). اضغط «فتح مراجعة جديدة» لإنشاء R01 لأول مرة.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {revisions.map((r) => {
            const meta = REVISION_LIFECYCLE_META[r.status];
            const isSelected = r.revisionCode === selectedRevisionCode;
            return (
              <button
                key={r.revisionCode}
                type="button"
                data-testid={`timeline-rev-${r.revisionCode}`}
                onClick={() => {
                  onSetComparePair(null);
                  onSelectRevision(r.revisionCode);
                }}
                className={`flex flex-col justify-between rounded-2xl border p-3.5 text-right text-xs transition ${
                  isSelected
                    ? "border-[#0E6B4E] bg-emerald-50/70 ring-2 ring-[#0E6B4E]/25 dark:bg-emerald-950/35"
                    : softBox
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span dir="ltr" className="rounded bg-[#171412] px-2 py-0.5 font-mono text-[11px] font-black text-white">
                        {r.revisionCode}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${meta.badgeClass}`}
                      >
                        {meta.labelAr}
                      </span>
                    </div>
                    {r.resultingSpecVersion && (
                      <span dir="ltr" className="font-mono text-[10.5px] font-extrabold text-[#0E6B4E]">
                        → {r.resultingSpecVersion}
                      </span>
                    )}
                  </div>
                  <div className="font-black">{r.reasonAr}</div>
                  <div className="text-[11px] text-stone-500">
                    المنشئ: {r.createdBy} · الأبواب المتأثرة: {r.affectedDoorIds.length}
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-black/5 pt-2 text-[10.5px] dark:border-white/10">
                  <span className="text-stone-500">{formatRiyadhDateTime(r.createdAt)}</span>
                  {r.historicalSummary && (
                    <span dir="ltr" className="font-mono font-bold text-[#0E6B4E]">
                      {r.historicalSummary.priceDeltaInclVatHalala > 0 ? "+" : ""}
                      {formatSarFromHalala(r.historicalSummary.priceDeltaInclVatHalala)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Historical Side-by-Side Comparison View (Scenario 11: R01 vs R02 — strictly read-only!) */}
      {comparePair && fromRev && toRev && histBeforeCfg && histAfterCfg && (
        <div
          data-testid="historical-comparison-view"
          className="space-y-4 rounded-2xl border-2 border-[#B87A3D]/50 bg-[#B87A3D]/5 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black">
                مقارنة تاريخية للقراءة فقط: {fromRev.revisionCode} ({fromRev.resultingSpecVersion ?? fromRev.baseSpecVersion}) ← {toRev.revisionCode} ({toRev.resultingSpecVersion ?? toRev.baseSpecVersion})
              </h4>
              <p className="text-[11px] text-stone-500">
                تستخدم البيانات التاريخية المحفوظة دون إعادة تسعير أو تعديل للنسخ المعتمدة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSetComparePair(null)}
              className="rounded-xl border border-stone-300 px-3 py-1 text-xs font-bold dark:border-stone-700"
            >
              إغلاق المقارنة التاريخية
            </button>
          </div>

          <BeforeAfterDoorSvgCompare
            doorId={compareSampleDoorId}
            beforeConfig={histBeforeCfg}
            afterConfig={histAfterCfg}
            beforeLabelAr={`${fromRev.revisionCode} · ${fromRev.resultingSpecVersion ?? fromRev.baseSpecVersion}`}
            afterLabelAr={`${toRev.revisionCode} · ${toRev.resultingSpecVersion ?? toRev.baseSpecVersion}`}
            diffs={detectConfigurationDiffs(histBeforeCfg, histAfterCfg)}
            highlightedZone={null}
            darkMode={darkMode}
          />

          {toRev.historicalSummary && (
            <div className={`space-y-2 rounded-2xl border p-3.5 text-xs ${softBox}`}>
              <div className="flex flex-wrap justify-between gap-2 font-black">
                <span>
                  فرق السعر التاريخي المسجل:{" "}
                  <span dir="ltr" className="font-mono text-[#0E6B4E]">
                    {toRev.historicalSummary.priceDeltaInclVatHalala > 0 ? "+" : ""}
                    {formatSarFromHalala(toRev.historicalSummary.priceDeltaInclVatHalala)}
                  </span>
                </span>
                <span>القرار: معتمد بواسطة {toRev.decidedBy}</span>
              </div>
              <div className="text-[11px] text-stone-600 dark:text-stone-300">
                <strong>أثر المواد المسجل:</strong> {toRev.historicalSummary.materialSummaryAr}
              </div>
              <div className="space-y-1">
                {toRev.historicalSummary.recordedDiffs.map((d, i) => (
                  <div key={i} className="rounded-xl bg-white/75 p-2 text-[11px] dark:bg-stone-900">
                    <strong>{d.fieldLabelAr}:</strong>{" "}
                    <span className="text-rose-700 line-through">{d.beforeAr}</span> ←{" "}
                    <span className="font-black text-[#0E6B4E]">{d.afterAr}</span> ({d.impactAr})
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

interface ApprovalSuccessProps {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto;
  darkMode: boolean;
  onExportJson: () => void;
  onBackToTimeline: () => void;
}

export function RevisionApprovalSuccessView({
  order,
  revision,
  darkMode,
  onExportJson,
  onBackToTimeline,
}: ApprovalSuccessProps) {
  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const heldAfterApproval = order.doors.filter(
    (d) => revision.affectedDoorIds.includes(d.doorId) && d.status === "REVISION_HOLD"
  );
  const reworkAfterApproval = order.doors.filter(
    (d) => revision.affectedDoorIds.includes(d.doorId) && d.status === "REWORK"
  );

  return (
    <div
      data-testid="revision-approval-success-view"
      className={`overflow-hidden rounded-3xl border shadow-lg ${cardCls}`}
    >
      <div className="bg-gradient-to-l from-[#0E6B4E] via-[#0A5940] to-[#171412] px-6 py-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold text-emerald-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>تم إصدار نسخة معتمدة جديدة مع حفظ النسخ السابقة وسجلات التصنيع</span>
            </span>
            <h2 className="text-2xl font-black">تم اعتماد المراجعة بنجاح</h2>
            <p className="text-xs text-emerald-50/90">
              اعتُمدت المراجعة {revision.revisionCode} على الطلب {order.orderCode} وتم تثبيت
              النسخة المعتمدة {revision.resultingSpecVersion}.
            </p>
          </div>
          <div className="rounded-2xl border border-white/20 bg-black/25 px-4 py-3 text-left">
            <div className="text-[10.5px] text-stone-300">النسخة المعتمدة السارية</div>
            <div
              dir="ltr"
              data-testid="success-new-spec-version"
              className="font-mono text-xl font-black text-[#F2C78C]"
            >
              {revision.resultingSpecVersion}
            </div>
            <div className="text-[10.5px] text-emerald-200">
              السابقة محفوظة: {revision.baseSpecVersion}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-5 text-xs">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">الأبواب المتأثرة</div>
            <div className="mt-1 font-black">
              {revision.affectedDoorIds.length} باب ({revision.affectedDoorIds.join("، ")})
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">فرق السعر المسجل</div>
            <div dir="ltr" className="mt-1 font-mono font-black text-[#0E6B4E]">
              {revision.historicalSummary
                ? `${revision.historicalSummary.priceDeltaInclVatHalala > 0 ? "+" : ""}${formatSarFromHalala(revision.historicalSummary.priceDeltaInclVatHalala)}`
                : "0.00 ر.س"}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">أبواب إعادة عمل</div>
            <div className="mt-1 font-black text-rose-700">{reworkAfterApproval.length} باب</div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">المدير المعتمد</div>
            <div className="mt-1 font-bold">{revision.decidedBy}</div>
            <div className="text-[10px] text-stone-500">{formatRiyadhDateTime(revision.decidedAt)}</div>
          </div>
        </div>

        {/* Honest production resumption constraints */}
        <div className="rounded-2xl border border-amber-400 bg-amber-50 p-3.5 text-amber-950">
          <strong>القيود التشغيلية المتبقية قبل استئناف الإنتاج:</strong> لا تعود الأبواب المتوقفة
          للإنتاج تلقائياً عند الاعتماد.{" "}
          {heldAfterApproval.length > 0
            ? `الأبواب (${heldAfterApproval.map((d) => d.doorId).join("، ")}) لا تزال موقوفة لحين استيفاء المواد الناقصة أو المعالجة الفنية الخاصة.`
            : "يُستأنف التنفيذ وفق خطط المعالجة المعتمدة لكل باب على حدة."}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <Link
            href={`/orders/${encodeURIComponent(order.orderCode)}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
          >
            <ExternalLink className="h-4 w-4" />
            <span>عرض تفاصيل الطلب (06)</span>
          </Link>
          <Link
            href={buildDocumentsCenterUrl({
              orderId: order.orderCode,
              doc: "work_order",
              spec: revision.resultingSpecVersion ?? order.activeSpecVersion,
            })}
            data-testid="revision-success-open-work-order-link"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-stone-800"
          >
            <Printer className="h-4 w-4 text-[#E5B176]" />
            <span>
              طباعة أمر التشغيل ({revision.resultingSpecVersion ?? order.activeSpecVersion})
            </span>
          </Link>
          <Link
            href={buildDocumentsCenterUrl({
              orderId: order.orderCode,
              doc: "qr_labels",
              spec: revision.resultingSpecVersion ?? order.activeSpecVersion,
            })}
            data-testid="revision-success-open-qr-labels-link"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-4 py-2.5 text-xs font-extrabold text-[#0E6B4E] dark:text-emerald-300"
          >
            <QrCode className="h-4 w-4" />
            <span>ملصقات QR المحدّثة (09)</span>
          </Link>
          <button
            type="button"
            data-testid="export-approved-revision-json-btn"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-4 py-2.5 text-xs font-extrabold text-[#9A6027] dark:text-[#E5B176]"
          >
            <Download className="h-4 w-4" />
            <span>تصدير المراجعة JSON</span>
          </button>
          <button
            type="button"
            data-testid="back-to-revisions-timeline-btn"
            onClick={onBackToTimeline}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold dark:border-stone-700"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة إلى سجل المراجعات</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ModalsProps {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto | null;
  priceImpact: RevisionPriceImpactSummary | null;
  materialImpact: RevisionMaterialImpactSummary | null;
  productionImpact: RevisionProductionImpactSummary | null;
  darkMode: boolean;
  busy: boolean;
  createOpen: boolean;
  approveOpen: boolean;
  rejectOpen: boolean;
  returnOpen: boolean;
  importOpen: boolean;
  onCloseAll: () => void;
  onCreateRevision: (p: {
    changeCategoryAr: string;
    reasonAr: string;
    affectedDoorIds: string[];
  }) => Promise<void>;
  onApproveRevision: (p: { managerAcknowledged: boolean; decisionNoteAr: string }) => Promise<void>;
  onRejectRevision: (reasonAr: string) => Promise<void>;
  onReturnRevision: (noteAr: string) => Promise<void>;
  onImportOrderJson: (rawJson: string) => Promise<void>;
}

export function RevisionActionModals({
  order,
  revision,
  priceImpact,
  materialImpact,
  productionImpact,
  darkMode,
  busy,
  createOpen,
  approveOpen,
  rejectOpen,
  returnOpen,
  importOpen,
  onCloseAll,
  onCreateRevision,
  onApproveRevision,
  onRejectRevision,
  onReturnRevision,
  onImportOrderJson,
}: ModalsProps) {
  const [newCategory, setNewCategory] = useState<string>(REVISION_CHANGE_CATEGORIES[0]);
  const [newReason, setNewReason] = useState("");
  const [newDoorIds, setNewDoorIds] = useState<string[]>([]);

  // STRICT: Manager acknowledgment ALWAYS starts UNCHECKED!
  const [managerAck, setManagerAck] = useState(false);
  const [approveNote, setApproveNote] = useState("");

  const [rejectReason, setRejectReason] = useState("");
  const [returnNote, setReturnNote] = useState("");
  const [importText, setImportText] = useState("");

  useEffect(() => {
    if (createOpen) {
      setNewReason("");
      const defaultDoor =
        order.doors.find((d) => d.doorId === "DR-000488")?.doorId ??
        order.doors[0]?.doorId ??
        "";
      setNewDoorIds(defaultDoor ? [defaultDoor] : []);
    }
    if (approveOpen) {
      setManagerAck(false);
      setApproveNote("");
    }
    if (rejectOpen) setRejectReason("");
    if (returnOpen) setReturnNote("");
    if (importOpen) setImportText("");
  }, [createOpen, approveOpen, rejectOpen, returnOpen, importOpen, order.doors]);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  return (
    <>
      {/* 1. Create New Revision Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="create-ecm-revision-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <div className="flex items-center gap-2 text-sm font-black">
                <PlusCircle className="h-4 w-4 text-[#0E6B4E]" />
                <span>فتح مراجعة هندسية جديدة على {order.orderCode}</span>
              </div>
              <button type="button" onClick={onCloseAll}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-xs">
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-2.5 text-emerald-950">
                النسخة المعتمدة الأساس: <strong>{order.activeSpecVersion}</strong> — فتح المسودة لا
                يعدّل المواصفات المعتمدة ولا يغيّر حالة الأبواب.
              </div>

              <div>
                <label className="font-bold">تصنيف التعديل:</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                >
                  {REVISION_CHANGE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold">سبب التعديل (إلزامي):</label>
                <textarea
                  rows={3}
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  data-testid="new-rev-reason-input"
                  placeholder="مثال: طلب العميل تعديل عرض الباب DR-000488 من 900 مم إلى 1000 مم..."
                  className={`mt-1 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
                />
              </div>

              <div>
                <label className="font-bold">الأبواب المتأثرة المبدئية:</label>
                <div className="mt-1.5 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                  {order.doors.map((d) => {
                    const checked = newDoorIds.includes(d.doorId);
                    return (
                      <label
                        key={d.doorId}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 font-mono text-[11px] font-bold dark:border-stone-700"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setNewDoorIds((prev) =>
                              e.target.checked
                                ? [...prev, d.doorId]
                                : prev.filter((id) => id !== d.doorId)
                            )
                          }
                        />
                        <span>{d.doorId}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-create-ecm-rev-btn"
                disabled={busy || newReason.trim().length < 5 || newDoorIds.length === 0}
                onClick={() =>
                  void onCreateRevision({
                    changeCategoryAr: newCategory,
                    reasonAr: newReason,
                    affectedDoorIds: newDoorIds,
                  })
                }
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                إنشاء مسودة المراجعة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Manager Approval Impact Modal («مراجعة أثر اعتماد التغيير») */}
      {approveOpen && revision && priceImpact && materialImpact && productionImpact && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="مراجعة أثر اعتماد التغيير"
          data-testid="approve-revision-impact-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`flex max-h-[90vh] w-full max-w-2xl flex-col rounded-3xl border shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
              <div>
                <h3 className="text-base font-black">مراجعة أثر اعتماد التغيير</h3>
                <p className="text-[11px] text-stone-500">
                  المراجعة {revision.revisionCode} على الطلب {order.orderCode} · الأبواب المتأثرة:{" "}
                  {revision.affectedDoorIds.length}
                </p>
              </div>
              <button type="button" onClick={onCloseAll}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-700">
                  <div className="text-[10px] text-stone-500">فرق السعر (شامل الضريبة)</div>
                  <div dir="ltr" className="mt-0.5 font-mono font-black text-[#0E6B4E]">
                    {priceImpact.totalDeltaInclVatHalala > 0 ? "+" : ""}
                    {formatSarFromHalala(priceImpact.totalDeltaInclVatHalala)}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-700">
                  <div className="text-[10px] text-stone-500">أبواب إعادة عمل</div>
                  <div className="mt-0.5 font-mono font-black text-rose-600">
                    {productionImpact.reworkDoorsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-700">
                  <div className="text-[10px] text-stone-500">حالة المخزون</div>
                  <div className="mt-0.5 font-bold">
                    {materialImpact.hasShortage ? "يوجد نقص مواد" : "متوفر"}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-stone-50/80 p-3.5 dark:border-stone-800 dark:bg-stone-900">
                <div className="font-black">ما سيحدث عند اعتماد المراجعة (10 خطوات موثّقة):</div>
                <ol className="mt-2 list-decimal space-y-1 pr-5 text-[11px] leading-relaxed text-stone-600 dark:text-stone-300">
                  <li>حفظ النسخة المعتمدة السابقة ({order.activeSpecVersion}) كاملةً دون تعديل.</li>
                  <li>تثبيت نسخة مواصفات جديدة (SPEC-V{order.snapshots.length + 1}) للوحدات المتأثرة فقط.</li>
                  <li>تسجيل رقم المراجعة وتاريخ الاعتماد وهوية مدير المصنع.</li>
                  <li>تطبيق فروقات الأسعار (دون اعتبارها محصّلة تلقائياً).</li>
                  <li>تسجيل فروقات المواد والحجوزات الإضافية دون رصيد سالب ودون استرجاع المستهلك.</li>
                  <li>تجهيز سجل التعديل المخزني المرتبط بالوحدات المتأثرة.</li>
                  <li>تطبيق قرارات الاستكمال أو إعادة العمل المعتمدة لكل باب.</li>
                  <li>تحديث حالة المراجعة إلى «معتمدة» ومنع تكرار الاعتماد مستقبلاً.</li>
                  <li>تسجيل قرار المدير في سجل التدقيق الزمني.</li>
                  <li>الاحتفاظ الكامل بتاريخ العمليات السابقة لكل باب دون حذف.</li>
                </ol>
              </div>

              <input
                type="text"
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                placeholder="ملاحظة قرار مدير المصنع (اختياري)..."
                className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
              />

              <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-emerald-400 bg-emerald-50/80 p-3 text-emerald-950">
                <input
                  type="checkbox"
                  checked={managerAck}
                  onChange={(e) => setManagerAck(e.target.checked)}
                  data-testid="manager-revision-ack-checkbox"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span className="font-black">
                  أؤكد مراجعة أثر التعديل على المواصفات والإنتاج والمواد والتكلفة.
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-stone-200 px-5 py-3.5 dark:border-stone-800">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-approve-revision-btn"
                disabled={busy || !managerAck}
                onClick={() =>
                  void onApproveRevision({
                    managerAcknowledged: managerAck,
                    decisionNoteAr: approveNote,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-black text-white disabled:opacity-45"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>اعتماد المراجعة وإصدار النسخة الجديدة</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Reject Modal */}
      {rejectOpen && revision && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="reject-revision-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black text-rose-700 dark:text-rose-400">
              رفض المراجعة {revision.revisionCode}
            </h3>
            <p className="mt-1.5 text-xs text-stone-500">
              ستبقى المواصفات المعتمدة ({order.activeSpecVersion}) سارية دون تطبيق فروقات سعر أو
              مخزون، وستُرفع إيقافات المراجعة مع الحفاظ على أي إيقافات سابقة أخرى.
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              data-testid="reject-revision-reason-input"
              placeholder="اكتب سبب رفض المراجعة (إلزامي)..."
              className={`mt-3 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-reject-revision-btn"
                disabled={busy || rejectReason.trim().length < 5}
                onClick={() => void onRejectRevision(rejectReason)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                تأكيد رفض المراجعة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Return Revision for Refinement Modal */}
      {returnOpen && revision && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="return-revision-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">
              إعادة المراجعة {revision.revisionCode} لاستكمال البيانات
            </h3>
            <p className="mt-1.5 text-xs text-stone-500">
              تُعاد المراجعة إلى مسودة دون رفضها نهائياً لاستكمال التقييم أو تأكيد العميل.
            </p>
            <textarea
              rows={3}
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="اذكر المطلوب استكماله من المنسق أو الإنتاج..."
              className={`mt-3 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || returnNote.trim().length < 4}
                onClick={() => void onReturnRevision(returnNote)}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                إعادة للمنسق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Import Order JSON Modal */}
      {importOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="revision-import-json-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <div className="flex items-center gap-2 text-sm font-black">
                <FileJson className="h-4 w-4 text-[#B87A3D]" />
                <span>استيراد بيانات الطلب JSON (من الشاشة 06 أو 07)</span>
              </div>
              <button type="button" onClick={onCloseAll}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold dark:border-stone-700">
              <Upload className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>اختيار ملف JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setImportText(await file.text());
                }}
              />
            </label>
            <textarea
              rows={6}
              dir="ltr"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              data-testid="revision-import-textarea"
              placeholder='{"orderCode":"ORD-2026-8801","customer":{"name":"..."},"generatedDoorUnits":[...]}'
              className={`mt-2.5 w-full rounded-xl border p-2.5 font-mono text-[11px] ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-revision-import-btn"
                disabled={busy || !importText.trim()}
                onClick={() => void onImportOrderJson(importText)}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                استيراد الطلب
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function RevisionBranchIcon() {
  return <GitBranch className="h-4 w-4 text-[#0E6B4E]" />;
}
