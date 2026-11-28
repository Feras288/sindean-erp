"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Code2,
  Eye,
  Info,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
} from "lucide-react";
import {
  AUDIT_EMPTY_STATE_MESSAGES,
  AUDIT_REDACTED_VALUE_AR,
} from "@/domain/audit/config";
import {
  buildAuditEventDiffView,
  formatAuditFieldValue,
} from "@/domain/audit/engine";
import type {
  AuditChangeType,
  AuditEventDto,
  AuditFieldChange,
} from "@/domain/audit/types";

interface AuditDiffViewerProps {
  event: AuditEventDto;
}

const CHANGE_TYPE_BADGE: Record<
  AuditChangeType,
  { labelAr: string; symbol: string; className: string }
> = {
  ADDED: {
    labelAr: "قيمة أُضيفت",
    symbol: "+",
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  },
  MODIFIED: {
    labelAr: "قيمة عُدلت",
    symbol: "Δ",
    className:
      "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
  },
  REMOVED: {
    labelAr: "قيمة أُزيلت",
    symbol: "−",
    className:
      "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  },
  STATUS_CHANGED: {
    labelAr: "حالة تغيرت",
    symbol: "⇄",
    className:
      "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200",
  },
  LINK_CHANGED: {
    labelAr: "ارتباط تغير",
    symbol: "↗",
    className:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  },
  REDACTED: {
    labelAr: "محجوب أمنياً",
    symbol: "🔒",
    className:
      "border-stone-400 bg-stone-200 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100",
  },
  UNCHANGED: {
    labelAr: "دون تغيير",
    symbol: "=",
    className:
      "border-stone-200 bg-stone-50 text-stone-600 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400",
  },
};

function renderStationRoutePills(route: unknown, tone: "before" | "after") {
  const arr = Array.isArray(route) ? route.map(String) : [];
  if (arr.length === 0) return <span className="text-stone-400">—</span>;
  const pillClass =
    tone === "before"
      ? "border-stone-300 bg-white text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
      : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {arr.map((station, idx) => (
        <React.Fragment key={`${station}-${idx}`}>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${pillClass}`}
          >
            <span className="font-mono text-[10px] opacity-70" dir="ltr">
              {idx + 1}
            </span>
            {station}
          </span>
          {idx < arr.length - 1 && (
            <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-stone-400" />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

function renderPermissionsDiff(change: AuditFieldChange) {
  const added = change.addedItems ?? [];
  const removed = change.removedItems ?? [];
  const beforeArr = Array.isArray(change.beforeValue)
    ? change.beforeValue.map(String)
    : [];
  const afterArr = Array.isArray(change.afterValue)
    ? change.afterValue.map(String)
    : [];

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-stone-200 bg-stone-50/80 p-2.5 dark:border-stone-700 dark:bg-stone-900/60">
          <div className="mb-1.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            القيمة السابقة — قبل ({beforeArr.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {beforeArr.length === 0 ? (
              <span className="text-xs text-stone-400">—</span>
            ) : (
              beforeArr.map((p) => {
                const wasRemoved = removed.includes(p);
                return (
                  <span
                    key={p}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
                      wasRemoved
                        ? "border-rose-300 bg-rose-50 text-rose-900 line-through dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                        : "border-stone-200 bg-white text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    {wasRemoved && <Minus className="h-3 w-3 shrink-0" />}
                    {p}
                  </span>
                );
              })
            )}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5 dark:border-emerald-900/70 dark:bg-emerald-950/20">
          <div className="mb-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
            القيمة الجديدة — بعد ({afterArr.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {afterArr.length === 0 ? (
              <span className="text-xs text-stone-400">—</span>
            ) : (
              afterArr.map((p) => {
                const wasAdded = added.includes(p);
                return (
                  <span
                    key={p}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
                      wasAdded
                        ? "border-emerald-400 bg-emerald-100 font-semibold text-emerald-950 dark:border-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-100"
                        : "border-stone-200 bg-white text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    {wasAdded && <Plus className="h-3 w-3 shrink-0" />}
                    {p}
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>
      {(added.length > 0 || removed.length > 0) && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {added.length > 0 && (
            <span className="text-emerald-800 dark:text-emerald-300">
              <strong>صلاحيات أُضيفت:</strong> {added.join("، ")}
            </span>
          )}
          {removed.length > 0 && (
            <span className="text-rose-800 dark:text-rose-300">
              <strong>صلاحيات أُزيلت:</strong> {removed.join("، ")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function renderBomListDiff(change: AuditFieldChange) {
  const rows = change.bomDiffRows ?? [];
  if (rows.length === 0) return null;

  return (
    <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-700">
      <table className="w-full min-w-[440px] border-collapse text-right text-xs">
        <thead className="bg-stone-100/90 text-stone-600 dark:bg-stone-800 dark:text-stone-300">
          <tr>
            <th className="px-3 py-2 font-semibold">المادة</th>
            <th className="px-3 py-2 font-semibold">قبل</th>
            <th className="px-3 py-2 font-semibold">بعد</th>
            <th className="px-3 py-2 font-semibold">الأثر</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-200 dark:divide-stone-700">
          {rows.map((row) => {
            const rowMeta = CHANGE_TYPE_BADGE[row.changeType];
            return (
              <tr
                key={row.materialCode}
                className={
                  row.changeType === "UNCHANGED"
                    ? "bg-white text-stone-600 dark:bg-stone-900/40 dark:text-stone-400"
                    : "bg-amber-50/35 text-stone-900 dark:bg-amber-950/20 dark:text-stone-100"
                }
              >
                <td className="px-3 py-2">
                  <div className="font-medium">{row.materialNameAr}</div>
                  <div
                    className="font-mono text-[10px] text-stone-500"
                    dir="ltr"
                  >
                    {row.materialCode}
                  </div>
                </td>
                <td className="px-3 py-2 font-mono" dir="ltr">
                  {row.beforeQty !== null ? `${row.beforeQty} ${row.unit}` : "—"}
                </td>
                <td className="px-3 py-2 font-mono font-semibold" dir="ltr">
                  {row.afterQty !== null ? `${row.afterQty} ${row.unit}` : "—"}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${rowMeta.className}`}
                  >
                    <span aria-hidden="true">{rowMeta.symbol}</span>
                    {rowMeta.labelAr}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AuditDiffViewer({ event }: AuditDiffViewerProps) {
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [showTechJson, setShowTechJson] = useState(false);

  const diffView = useMemo(
    () => buildAuditEventDiffView(event, showUnchanged),
    [event, showUnchanged]
  );

  // Non-diff operational event viewer (Section 16 & Scenario 6)
  if (!diffView.hasComparableDiff) {
    const metaEntries = event.metadata ? Object.entries(event.metadata) : [];
    return (
      <section
        aria-label="تفاصيل الحدث"
        className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 dark:border-stone-700 dark:bg-stone-900/60"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-[#B87A3D]" />
            <h4 className="text-sm font-bold text-[#171412] dark:text-stone-100">
              تفاصيل الحدث
            </h4>
          </div>
          <span className="rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
            حدث تشغيلي / توثيقي دون مقارنة حقول
          </span>
        </div>

        <p className="mb-3 text-xs text-[#5C534B] dark:text-stone-400">
          {AUDIT_EMPTY_STATE_MESSAGES.NO_DIFF_DATA}
        </p>

        {metaEntries.length > 0 && (
          <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {metaEntries.map(([k, v]) => {
              const redacted = v === AUDIT_REDACTED_VALUE_AR;
              return (
                <div
                  key={k}
                  className="rounded-lg border border-[#E6DDD1] bg-white p-2.5 dark:border-stone-700 dark:bg-stone-800/80"
                >
                  <dt className="text-[11px] font-medium text-[#5C534B] dark:text-stone-400">
                    {k}
                  </dt>
                  <dd className="mt-1 text-xs font-semibold text-[#171412] dark:text-stone-100">
                    {redacted ? (
                      <span className="inline-flex items-center gap-1 rounded bg-stone-200 px-2 py-0.5 text-stone-800 dark:bg-stone-700 dark:text-stone-200">
                        <Lock className="h-3 w-3" />
                        {AUDIT_REDACTED_VALUE_AR}
                      </span>
                    ) : (
                      String(v ?? "—")
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="مقارنة البيانات قبل وبعد التغيير"
      className="space-y-3 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 dark:border-stone-700 dark:bg-stone-900/60"
    >
      {/* Header + Mode Switch (Section 14) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[#171412] dark:text-stone-100">
            مقارنة البيانات قبل وبعد التغيير
          </h4>
          <p className="text-xs text-[#5C534B] dark:text-stone-400">
            {diffView.changedFields.length} حقل متغير
            {event.hasFullSnapshot && diffView.unchangedFields.length > 0
              ? ` · ${diffView.unchangedFields.length} حقل ثابت ضمن اللقطة`
              : ""}
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-medium text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
          <input
            type="checkbox"
            checked={showUnchanged}
            onChange={(e) => setShowUnchanged(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#0E6B4E]"
          />
          <Eye className="h-3.5 w-3.5 text-[#5C534B] dark:text-stone-400" />
          <span>إظهار الحقول غير المتغيرة</span>
        </label>
      </div>

      {/* Role-based partial redaction notice */}
      {event.detailsPartiallyRedactedByRole && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{AUDIT_EMPTY_STATE_MESSAGES.REDACTED_DETAILS}</span>
        </div>
      )}

      {/* Honest Partial Snapshot Disclaimer (Section 14) */}
      {diffView.partialSnapshotOnly && (
        <div className="flex items-start gap-2 rounded-lg border border-stone-300 bg-stone-100/90 px-3 py-2 text-xs text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B87A3D]" />
          <span>{diffView.partialSnapshotNoticeAr}</span>
        </div>
      )}

      {/* Field-by-field Before / After Comparison Cards (2 cols desktop, stacked mobile) */}
      <div className="space-y-3">
        {diffView.displayedFields.map((ch) => {
          const badge = CHANGE_TYPE_BADGE[ch.changeType];
          const isRedacted = ch.isRedacted || ch.changeType === "REDACTED";

          return (
            <div
              key={`${ch.fieldPath}-${ch.changeType}`}
              className={`rounded-xl border p-3 ${
                ch.changeType === "UNCHANGED"
                  ? "border-stone-200 bg-white/70 opacity-85 dark:border-stone-700 dark:bg-stone-900/40"
                  : "border-[#E3D9CB] bg-white shadow-xs dark:border-stone-700 dark:bg-stone-800/90"
              }`}
            >
              {/* Field title & non-color-only change type badge */}
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#171412] dark:text-stone-100">
                    {ch.fieldLabel}
                  </span>
                  {ch.unit && (
                    <span className="rounded bg-[#F2EDE6] px-1.5 py-0.5 text-[10px] font-medium text-[#5C534B] dark:bg-stone-700 dark:text-stone-300">
                      الوحدة: {ch.unit}
                    </span>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                >
                  <span aria-hidden="true">{badge.symbol}</span>
                  <span>{badge.labelAr}</span>
                </span>
              </div>

              {/* Specialized Composite & Redacted Renderers (Section 17 & 18) */}
              {isRedacted ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-stone-300 bg-stone-100 px-3 py-2 text-xs text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
                    <div className="mb-1 text-[10px] font-semibold text-stone-500">
                      القيمة السابقة — قبل
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Lock className="h-3.5 w-3.5 text-stone-500" />
                      {AUDIT_REDACTED_VALUE_AR}
                    </span>
                  </div>
                  <div className="rounded-lg border border-stone-300 bg-stone-100 px-3 py-2 text-xs text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
                    <div className="mb-1 text-[10px] font-semibold text-stone-500">
                      القيمة الجديدة — بعد
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Lock className="h-3.5 w-3.5 text-stone-500" />
                      {AUDIT_REDACTED_VALUE_AR}
                    </span>
                  </div>
                </div>
              ) : ch.valueType === "permissions_set" ? (
                renderPermissionsDiff(ch)
              ) : ch.valueType === "bom_list" ? (
                renderBomListDiff(ch)
              ) : ch.valueType === "station_route" ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-lg border border-stone-200 bg-stone-50 p-2.5 dark:border-stone-700 dark:bg-stone-900/60">
                    <div className="mb-1.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                      القيمة السابقة — قبل
                    </div>
                    {renderStationRoutePills(ch.beforeValue, "before")}
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/20">
                    <div className="mb-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      القيمة الجديدة — بعد
                    </div>
                    {renderStationRoutePills(ch.afterValue, "after")}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {/* BEFORE */}
                  <div className="rounded-lg border border-stone-200 bg-stone-50/90 px-3 py-2.5 dark:border-stone-700 dark:bg-stone-900/70">
                    <div className="mb-1 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                      القيمة السابقة — قبل
                    </div>
                    <div className="break-words text-xs font-medium text-stone-800 dark:text-stone-200">
                      {formatAuditFieldValue(
                        ch.beforeValue,
                        ch.valueType,
                        ch.unit
                      )}
                    </div>
                  </div>

                  {/* AFTER */}
                  <div
                    className={`rounded-lg border px-3 py-2.5 ${
                      ch.changeType === "UNCHANGED"
                        ? "border-stone-200 bg-stone-50/70 dark:border-stone-700 dark:bg-stone-900/50"
                        : "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/30"
                    }`}
                  >
                    <div className="mb-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      القيمة الجديدة — بعد
                    </div>
                    <div className="break-words text-xs font-bold text-[#171412] dark:text-stone-100">
                      {formatAuditFieldValue(
                        ch.afterValue,
                        ch.valueType,
                        ch.unit
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Optional Secondary Safe Technical JSON Inspector (Section 17) */}
      <div className="border-t border-[#E3D9CB] pt-2.5 dark:border-stone-700">
        <button
          type="button"
          onClick={() => setShowTechJson((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C534B] transition hover:text-[#171412] dark:text-stone-400 dark:hover:text-stone-200"
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>عرض تقني للبيانات الآمنة المنقّاة</span>
          {showTechJson ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {showTechJson && (
          <pre
            dir="ltr"
            className="mt-2 max-h-56 overflow-auto rounded-lg border border-stone-300 bg-stone-900 p-3 font-mono text-[11px] text-emerald-200"
          >
            {JSON.stringify(
              {
                before: event.before,
                after: event.after,
                metadata: event.metadata,
              },
              null,
              2
            )}
          </pre>
        )}
      </div>
    </section>
  );
}
