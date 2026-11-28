"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileJson,
  GitBranch,
  History,
  Lock,
  ShieldAlert,
  Upload,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import {
  AUDIT_CATEGORY_META,
  AUDIT_ENTITY_TYPE_META,
  AUDIT_EVENT_TYPE_LABELS,
  AUDIT_IMMUTABILITY_BADGE_AR,
  AUDIT_SOURCE_MODULE_LABELS,
  AUDIT_STATUS_META,
  resolveAuditEntityLink,
} from "@/domain/audit/config";
import {
  computeRecordLagSeconds,
  extractCorrelationChain,
  extractEntityHistory,
  formatRiyadhAuditDateTime,
  validateAuditImportJson,
} from "@/domain/audit/engine";
import {
  AUDIT_SCHEMA_VERSION,
  type AuditActorProfileDto,
  type AuditEntityType,
  type AuditEventDto,
  type AuditImportValidationReport,
  type AuditRoleKey,
} from "@/domain/audit/types";
import { AuditDiffViewer } from "./AuditDiffViewer";

// ============================================================================
// 1. AUDIT EVENT DETAILS DRAWER (Section 12)
// ============================================================================

interface AuditEventDetailsDrawerProps {
  event: AuditEventDto | null;
  role: AuditRoleKey;
  actorProfiles: Record<string, AuditActorProfileDto>;
  allVisibleEvents: AuditEventDto[];
  onClose: () => void;
  onOpenEntityHistory: (entityType: AuditEntityType, entityId: string) => void;
  onOpenCorrelation: (correlationId: string) => void;
  onCopySuccess: (eventId: string) => void;
}

export function AuditEventDetailsDrawer({
  event,
  role,
  actorProfiles,
  allVisibleEvents,
  onClose,
  onOpenEntityHistory,
  onOpenCorrelation,
  onCopySuccess,
}: AuditEventDetailsDrawerProps) {
  const [copied, setCopied] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!event) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [event, onClose]);

  if (!event) return null;

  const statusMeta = AUDIT_STATUS_META[event.eventStatus];
  const categoryMeta = AUDIT_CATEGORY_META[event.eventCategory];
  const entityMeta = AUDIT_ENTITY_TYPE_META[event.entityType];
  const currentActor = actorProfiles[event.actorId] ?? null;
  const recordLagSec = computeRecordLagSeconds(
    event.occurredAt,
    event.recordedAt
  );
  const entityLink = resolveAuditEntityLink({
    entityType: event.entityType,
    entityId: event.entityId,
    relatedOrderId: event.relatedOrderId,
    sourceModule: event.sourceModule,
    role,
  });

  const correlatedCount = event.correlationId
    ? allVisibleEvents.filter((e) => e.correlationId === event.correlationId)
        .length
    : 0;

  const roleChangedSinceEvent =
    currentActor &&
    currentActor.currentRoleLabelAr !== event.actorRoleLabelArSnapshot;
  const stationChangedSinceEvent =
    currentActor &&
    event.actorScopeSnapshot &&
    currentActor.currentStationAr &&
    !event.actorScopeSnapshot.includes(currentActor.currentStationAr);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard?.writeText(event.eventId);
    } catch {
      // Ignore clipboard permission fallback in non-HTTPS test context
    }
    setCopied(true);
    onCopySuccess(event.eventId);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل حدث التدقيق ${event.eventId}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-[#1C1917]">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-[#FAF8F5] px-4 py-4 sm:px-6 dark:border-stone-800 dark:bg-stone-900">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-md bg-[#171412] px-2 py-0.5 font-mono text-xs font-semibold text-[#FAF8F5] dark:bg-stone-700"
                dir="ltr"
              >
                {event.eventId}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                <span aria-hidden="true">{statusMeta.symbol}</span>
                {statusMeta.labelAr}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${categoryMeta.badgeClass}`}
              >
                {categoryMeta.labelAr}
              </span>
              {event.isSimulation && (
                <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                  محاكاة محلية
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-[#171412] sm:text-lg dark:text-stone-100">
              {event.operation}
            </h3>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              {AUDIT_EVENT_TYPE_LABELS[event.eventType] ?? event.eventType} ·
              مصدر الحدث:{" "}
              {AUDIT_SOURCE_MODULE_LABELS[event.sourceModule] ??
                event.sourceModule}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="إغلاق تفاصيل الحدث"
            className="rounded-lg border border-[#E3D9CB] bg-white p-2 text-[#5C534B] transition hover:bg-stone-100 hover:text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Read-only immutability reminder inside Drawer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DDD1] bg-[#F2EDE6]/70 px-4 py-2 text-[11px] text-[#5C534B] sm:px-6 dark:border-stone-800 dark:bg-stone-900/70 dark:text-stone-400">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#171412] dark:text-stone-200">
            <Lock className="h-3.5 w-3.5 text-[#0E6B4E]" />
            {AUDIT_IMMUTABILITY_BADGE_AR} — عرض للقراءة والاستكشاف فقط
          </span>
          <button
            type="button"
            onClick={handleCopyId}
            className="inline-flex items-center gap-1 rounded-md border border-[#E3D9CB] bg-white px-2 py-1 text-[11px] font-medium text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[#0E6B4E]" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copied ? "تم نسخ المعرف" : "نسخ معرف الحدث"}</span>
          </button>
        </div>

        {/* Drawer Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          {/* Executive Arabic Summary & Reason */}
          <div className="rounded-xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900/70">
            <div className="mb-1 text-xs font-semibold text-[#5C534B] dark:text-stone-400">
              ملخص التغيير والأثر التشغيلي
            </div>
            <p className="text-sm leading-relaxed font-medium text-[#171412] dark:text-stone-100">
              {event.summary}
            </p>
            {event.reason && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <strong>السبب الموثق: </strong>
                {event.reason}
              </div>
            )}
          </div>

          {/* Exact Riyadh Timestamps (Section 8) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-900/50">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                <Clock className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>وقت حدوث العملية (Asia/Riyadh)</span>
              </div>
              <div className="mt-1.5 text-xs font-bold text-[#171412] dark:text-stone-100">
                {formatRiyadhAuditDateTime(event.occurredAt)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-900/50">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                <Clock className="h-3.5 w-3.5 text-[#0E6B4E]" />
                <span>وقت التسجيل في السجل</span>
              </div>
              <div className="mt-1.5 text-xs font-bold text-[#171412] dark:text-stone-100">
                {formatRiyadhAuditDateTime(event.recordedAt)}
              </div>
              {recordLagSec !== null && (
                <div className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  فارق زمني موثق عن لحظة التنفيذ:{" "}
                  <span className="font-mono" dir="ltr">
                    {recordLagSec > 0 ? `+${recordLagSec}s` : `${recordLagSec}s`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Actor Historical Identity Snapshot vs Current State (Section 9 & 37) */}
          <div className="rounded-xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900/70">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#171412] dark:text-stone-100">
                هوية المنفذ (لقطة تاريخية محفوظة وقت التنفيذ)
              </span>
              <span
                className="font-mono text-[11px] text-[#5C534B] dark:text-stone-400"
                dir="ltr"
              >
                {event.actorId}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <div className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-300">
                  وقت تنفيذ العملية (تاريخي ثابت)
                </div>
                <div className="mt-1 text-sm font-bold text-[#171412] dark:text-stone-100">
                  {event.actorDisplayNameSnapshot}
                </div>
                <div className="mt-1 text-xs text-[#5C534B] dark:text-stone-300">
                  الدور وقتها: <strong>{event.actorRoleLabelArSnapshot}</strong>
                </div>
                {event.actorScopeSnapshot && (
                  <div className="mt-0.5 text-xs text-[#5C534B] dark:text-stone-300">
                    النطاق / المحطة وقتها:{" "}
                    <strong>{event.actorScopeSnapshot}</strong>
                  </div>
                )}
              </div>

              {currentActor && (
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-700 dark:bg-stone-800/70">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                    <span>حالة الحساب الحالية (منفصلة عن الحدث)</span>
                    {currentActor.accountStatus === "DISABLED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                        <UserX className="h-3 w-3" />
                        حساب معطل حالياً
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        <UserCheck className="h-3 w-3" />
                        نشط حالياً
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs text-stone-700 dark:text-stone-200">
                    الدور الحالي: <strong>{currentActor.currentRoleLabelAr}</strong>
                  </div>
                  {currentActor.currentStationAr && (
                    <div className="mt-0.5 text-xs text-stone-700 dark:text-stone-200">
                      المحطة الحالية:{" "}
                      <strong>{currentActor.currentStationAr}</strong>
                    </div>
                  )}
                  {(roleChangedSinceEvent || stationChangedSinceEvent) && (
                    <div className="mt-1.5 text-[11px] font-medium text-[#99612B] dark:text-amber-300">
                      ملاحظة: تغيرت بيانات المستخدم لاحقاً، وبقي السجل التاريخي
                      محتفظاً بدوره ومحطته وقت التنفيذ.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Entity & Correlation Traceability Card (Sections 22, 23, 38) */}
          <div className="rounded-xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900/70">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                  الكيان المتأثر ({entityMeta.labelAr})
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    className="rounded bg-[#F2EDE6] px-2 py-0.5 font-mono text-xs font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-100"
                    dir="ltr"
                  >
                    {event.entityId}
                  </span>
                  <span className="text-xs font-medium text-[#171412] dark:text-stone-200">
                    {event.entityDisplayLabel}
                  </span>
                </div>
                {event.relatedOrderId && event.relatedOrderId !== event.entityId && (
                  <div className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
                    الطلب المرتبط:{" "}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenEntityHistory("ORDER", event.relatedOrderId!)
                      }
                      className="font-mono font-semibold text-[#0E6B4E] underline hover:text-[#094e38] dark:text-emerald-400"
                      dir="ltr"
                    >
                      {event.relatedOrderId}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenEntityHistory(event.entityType, event.entityId)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0E6B4E] bg-[#0E6B4E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0b563e]"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>
                    {event.entityType === "ORDER"
                      ? "عرض سجل هذا الطلب"
                      : "عرض سجل هذا الكيان"}
                  </span>
                </button>

                {entityLink.available && entityLink.href ? (
                  <Link
                    href={entityLink.href}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>فتح الكيان ({entityLink.screenLabelAr})</span>
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-1.5 text-[11px] text-stone-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400">
                    {entityLink.unavailableReasonAr}
                  </span>
                )}
              </div>
            </div>

            {/* Correlation Bar */}
            {event.correlationId && (
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2.5 dark:border-indigo-900/70 dark:bg-indigo-950/30">
                <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-950 dark:text-indigo-200">
                  <GitBranch className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <span>معرف العملية المرتبطة:</span>
                  <span className="font-mono font-bold" dir="ltr">
                    {event.correlationId}
                  </span>
                  {event.causationEventId && (
                    <span className="text-[11px] opacity-85">
                      (نتيجة الحدث{" "}
                      <span className="font-mono" dir="ltr">
                        {event.causationEventId}
                      </span>
                      )
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCorrelation(event.correlationId!)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-900 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"
                >
                  <span>عرض الأحداث المرتبطة ({correlatedCount})</span>
                </button>
              </div>
            )}
          </div>

          {/* Before & After Semantic Diff Viewer */}
          <AuditDiffViewer event={event} />
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. ENTITY HISTORY TIMELINE DRAWER (Section 22)
// ============================================================================

interface AuditEntityHistoryDrawerProps {
  target: { entityType: AuditEntityType; entityId: string } | null;
  allVisibleEvents: AuditEventDto[];
  onClose: () => void;
  onSelectEntity: (entityType: AuditEntityType, entityId: string) => void;
  onSelectEvent: (event: AuditEventDto) => void;
  historyStack: Array<{ entityType: AuditEntityType; entityId: string }>;
  onPopHistory: () => void;
}

export function AuditEntityHistoryDrawer({
  target,
  allVisibleEvents,
  onClose,
  onSelectEntity,
  onSelectEvent,
  historyStack,
  onPopHistory,
}: AuditEntityHistoryDrawerProps) {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  const result = useMemo(() => {
    if (!target) return null;
    return extractEntityHistory(
      allVisibleEvents,
      target.entityType,
      target.entityId
    );
  }, [target, allVisibleEvents]);

  if (!target || !result) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تاريخ الكيان ${result.entityId}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-[#1C1917]">
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-[#FAF8F5] px-4 py-4 sm:px-6 dark:border-stone-800 dark:bg-stone-900">
          <div className="space-y-1">
            {historyStack.length > 0 && (
              <button
                type="button"
                onClick={onPopHistory}
                className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-[#0E6B4E] hover:underline dark:text-emerald-400"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>
                  العودة إلى {historyStack[historyStack.length - 1]?.entityId}
                </span>
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <History className="h-4 w-4 text-[#0E6B4E]" />
              <h3 className="text-base font-bold text-[#171412] dark:text-stone-100">
                الخط الزمني للكيان:{" "}
                <span className="font-mono" dir="ltr">
                  {result.entityId}
                </span>
              </h3>
            </div>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              {result.entityDisplayLabel} · {result.events.length} حدثاً موثقاً
              مستخرجاً مباشرة من السجل
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تاريخ الكيان"
            className="rounded-lg border border-[#E3D9CB] bg-white p-2 text-[#5C534B] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          {/* Related Entities Jump Strip (e.g. ORD-2026-0042 -> DR-000488) */}
          {result.relatedEntities.length > 0 && (
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-900/60">
              <div className="mb-2 text-xs font-bold text-[#171412] dark:text-stone-200">
                الكيانات المرتبطة بهذا السجل (اضغط للانتقال السريع):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {result.relatedEntities.map((rel) => (
                  <button
                    key={`${rel.entityType}-${rel.entityId}`}
                    type="button"
                    onClick={() => onSelectEntity(rel.entityType, rel.entityId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 text-xs font-medium text-[#171412] transition hover:border-[#0E6B4E] hover:text-[#0E6B4E] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                  >
                    <span className="font-mono font-semibold" dir="ltr">
                      {rel.entityId}
                    </span>
                    <span className="text-[10px] text-[#5C534B] dark:text-stone-400">
                      ({AUDIT_ENTITY_TYPE_META[rel.entityType].labelAr} ·{" "}
                      {rel.eventCount})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Chronological Vertical Timeline */}
          {result.events.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E3D9CB] p-8 text-center text-sm text-[#5C534B] dark:border-stone-700 dark:text-stone-400">
              لا توجد أحداث مسجلة لهذا الكيان ضمن صلاحياتك الحالية.
            </div>
          ) : (
            <ol className="relative space-y-3 border-r-2 border-[#E3D9CB] pr-5 dark:border-stone-700">
              {result.events.map((ev, index) => {
                const statusMeta = AUDIT_STATUS_META[ev.eventStatus];
                return (
                  <li key={ev.eventId} className="relative">
                    <span
                      className="absolute -right-[27px] top-3 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-[#0E6B4E] text-[9px] font-bold text-white dark:border-stone-900"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectEvent(ev)}
                      className="w-full rounded-xl border border-[#E3D9CB] bg-white p-3.5 text-right transition hover:border-[#B87A3D] hover:shadow-xs dark:border-stone-800 dark:bg-stone-900/70"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#171412] dark:text-stone-100">
                            {ev.operation}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.symbol} {statusMeta.shortAr}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                          {formatRiyadhAuditDateTime(ev.occurredAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#5C534B] dark:text-stone-300">
                        {ev.summary}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#5C534B] dark:text-stone-400">
                        <span>
                          المنفذ:{" "}
                          <strong className="text-[#171412] dark:text-stone-200">
                            {ev.actorDisplayNameSnapshot}
                          </strong>{" "}
                          ({ev.actorRoleLabelArSnapshot})
                        </span>
                        <span className="font-mono" dir="ltr">
                          {ev.entityId}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. CORRELATION & CAUSATION EXPLORER DRAWER (Section 23)
// ============================================================================

interface AuditCorrelationDrawerProps {
  correlationId: string | null;
  allVisibleEvents: AuditEventDto[];
  onClose: () => void;
  onSelectEvent: (event: AuditEventDto) => void;
}

export function AuditCorrelationDrawer({
  correlationId,
  allVisibleEvents,
  onClose,
  onSelectEvent,
}: AuditCorrelationDrawerProps) {
  useEffect(() => {
    if (!correlationId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [correlationId, onClose]);

  const group = useMemo(() => {
    if (!correlationId) return null;
    return extractCorrelationChain(allVisibleEvents, correlationId);
  }, [correlationId, allVisibleEvents]);

  if (!correlationId || !group) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`الأحداث المرتبطة ${correlationId}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-[#1C1917]">
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-[#FAF8F5] px-4 py-4 sm:px-6 dark:border-stone-800 dark:bg-stone-900">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-base font-bold text-[#171412] dark:text-stone-100">
                سلسلة الأحداث المرتبطة
              </h3>
            </div>
            <p className="font-mono text-xs text-[#5C534B] dark:text-stone-400" dir="ltr">
              {group.correlationId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الأحداث المرتبطة"
            className="rounded-lg border border-[#E3D9CB] bg-white p-2 text-[#5C534B] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
          {/* Summary Bar — Honestly reports individual event outcomes! */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] p-2.5 text-center dark:border-stone-800 dark:bg-stone-900">
              <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                إجمالي السلسلة
              </div>
              <div className="mt-0.5 font-mono text-base font-bold">
                {group.events.length}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-center dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                نجحت
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-emerald-900 dark:text-emerald-200">
                {group.succeededCount}
              </div>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-center dark:border-sky-900 dark:bg-sky-950/30">
              <div className="text-[11px] text-sky-800 dark:text-sky-300">
                محاكاة
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-sky-900 dark:text-sky-200">
                {group.simulationCount}
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-center dark:border-rose-900 dark:bg-rose-950/30">
              <div className="text-[11px] text-rose-800 dark:text-rose-300">
                مرفوض / فشل
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-rose-900 dark:text-rose-200">
                {group.rejectedCount + group.failedCount}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {group.events.map((ev, idx) => {
              const statusMeta = AUDIT_STATUS_META[ev.eventStatus];
              return (
                <button
                  key={ev.eventId}
                  type="button"
                  onClick={() => onSelectEvent(ev)}
                  className="w-full rounded-xl border border-[#E3D9CB] bg-white p-4 text-right transition hover:border-indigo-400 hover:shadow-xs dark:border-stone-800 dark:bg-stone-900/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 font-mono text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-[#171412] dark:text-stone-100">
                        {ev.operation}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.symbol} {statusMeta.labelAr}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#5C534B] dark:text-stone-400" dir="ltr">
                      {ev.eventId}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#5C534B] dark:text-stone-300">
                    {ev.summary}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-[#5C534B] dark:text-stone-400">
                    <span>{formatRiyadhAuditDateTime(ev.occurredAt)}</span>
                    <span>
                      الكيان:{" "}
                      <strong className="font-mono" dir="ltr">
                        {ev.entityId}
                      </strong>
                    </span>
                    {ev.causationEventId && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
                        مُسبَّب من:{" "}
                        <span className="font-mono" dir="ltr">
                          {ev.causationEventId}
                        </span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. AUDIT JSON IMPORT MODAL WITH CONFLICT & SECRET VALIDATION (Section 42)
// ============================================================================

interface AuditJsonImportModalProps {
  open: boolean;
  existingEvents: AuditEventDto[];
  busy: boolean;
  onClose: () => void;
  onConfirmImport: (rawJson: string) => Promise<void>;
}

export function AuditJsonImportModal({
  open,
  existingEvents,
  busy,
  onClose,
  onConfirmImport,
}: AuditJsonImportModalProps) {
  const [rawJson, setRawJson] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const previewReport: AuditImportValidationReport | null = useMemo(() => {
    if (!rawJson.trim()) return null;
    return validateAuditImportJson(rawJson, existingEvents);
  }, [rawJson, existingEvents]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFileError("حجم الملف يتجاوز الحد المسموح (2 ميجابايت).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawJson(reader.result);
      }
    };
    reader.onerror = () => {
      setFileError("تعذر قراءة الملف المختار.");
    };
    reader.readAsText(file, "utf-8");
  };

  const loadSample = (kind: "valid" | "duplicate" | "conflict" | "secret") => {
    setFileError(null);
    const nowIso = new Date().toISOString();
    if (kind === "valid") {
      setRawJson(
        JSON.stringify(
          {
            schemaVersion: AUDIT_SCHEMA_VERSION,
            events: [
              {
                eventId: `AUD-IMP-${Date.now().toString(36).toUpperCase()}`,
                eventType: "inventory.stocktake_adjusted",
                eventCategory: "INVENTORY",
                operationGroup: "UPDATE",
                eventStatus: "SUCCESS",
                occurredAt: nowIso,
                actorId: "USR-WH-FAHAD",
                actorDisplayNameSnapshot: "أ. فهد المطيري",
                actorRoleSnapshot: "warehouse_manager",
                actorRoleLabelArSnapshot: "مسؤول المستودع",
                entityType: "MATERIAL",
                entityId: "MAT-LOCK-MAG",
                entityDisplayLabel: "قفل مغناطيسي صامت (MAT-LOCK-MAG)",
                operation: "تسوية جرد مستوردة (تجريبي)",
                summary:
                  "حدث استيراد تجريبي صالح لتسوية رصيد الأقفال المغناطيسية بناءً على محضر جرد.",
                reason: "مطابقة الجرد الجزئي في مستودع الرياض",
                sourceModule: "IMPORTED_JSON",
                before: { onHandQty: 140 },
                after: { onHandQty: 138 },
                hasFullSnapshot: true,
              },
            ],
          },
          null,
          2
        )
      );
    } else if (kind === "duplicate") {
      const existing = existingEvents[0];
      setRawJson(
        JSON.stringify(
          {
            schemaVersion: AUDIT_SCHEMA_VERSION,
            events: existing ? [existing] : [],
          },
          null,
          2
        )
      );
    } else if (kind === "conflict") {
      const existing =
        existingEvents.find((e) => e.eventId === "AUD-2026-0052") ??
        existingEvents[0];
      setRawJson(
        JSON.stringify(
          {
            schemaVersion: AUDIT_SCHEMA_VERSION,
            events: existing
              ? [
                  {
                    ...existing,
                    summary: "محاولة تعديل بيانات حدث قديم بقيمة مختلفة!",
                    after: { ...(existing.after ?? {}), basePriceSar: 1200 },
                  },
                ]
              : [],
          },
          null,
          2
        )
      );
    } else {
      setRawJson(
        JSON.stringify(
          {
            schemaVersion: AUDIT_SCHEMA_VERSION,
            events: [
              {
                eventId: `AUD-SEC-${Date.now().toString(36).toUpperCase()}`,
                eventType: "user.password_reset_initiated",
                eventCategory: "USERS_SECURITY",
                operationGroup: "SECURITY",
                eventStatus: "SUCCESS",
                occurredAt: nowIso,
                actorId: "USR-MGR-ABDELKARIM",
                actorDisplayNameSnapshot: "م. عبدالكريم السديري",
                actorRoleSnapshot: "factory_manager",
                actorRoleLabelArSnapshot: "مدير المصنع",
                entityType: "USER",
                entityId: "USR-CRD-REEM",
                operation: "محاولة استيراد غير آمنة",
                summary: "حدث يحتوي على سر صريح يجب رفضه.",
                after: { tempPassword: "PlainTextPassword123!" },
              },
            ],
          },
          null,
          2
        )
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="استيراد بيانات تدقيق JSON والتحقق منها"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-[#1C1917]">
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h3 className="text-base font-bold text-[#171412] dark:text-stone-100">
                استيراد بيانات تدقيق تجريبية (JSON)
              </h3>
              <p className="text-xs text-[#5C534B] dark:text-stone-400">
                يُلحق الأحداث الصالحة الجديدة فقط، ويمنع التكرار أو الاستبدال
                الصامت للبيانات التاريخية.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الاستيراد"
            className="rounded-lg border border-[#E3D9CB] bg-white p-1.5 text-[#5C534B] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* File upload + QA quick samples */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-2 text-xs font-semibold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:border-emerald-700 dark:text-emerald-300">
              <Upload className="h-3.5 w-3.5" />
              <span>اختيار ملف JSON عبر FileReader</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => loadSample("valid")}
                className="rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-1 text-[11px] font-medium text-[#171412] hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                نموذج صالح
              </button>
              <button
                type="button"
                onClick={() => loadSample("duplicate")}
                className="rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-1 text-[11px] font-medium text-[#171412] hover:border-amber-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                اختبار تكرار
              </button>
              <button
                type="button"
                onClick={() => loadSample("conflict")}
                className="rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-1 text-[11px] font-medium text-rose-800 hover:border-rose-500 dark:border-stone-700 dark:bg-stone-800 dark:text-rose-300"
              >
                اختبار تعارض معرف
              </button>
              <button
                type="button"
                onClick={() => loadSample("secret")}
                className="rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-1 text-[11px] font-medium text-rose-800 hover:border-rose-500 dark:border-stone-700 dark:bg-stone-800 dark:text-rose-300"
              >
                اختبار رفض سر
              </button>
            </div>
          </div>

          {fileError && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              {fileError}
            </div>
          )}

          <textarea
            dir="ltr"
            rows={7}
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            placeholder='{"schemaVersion":"23.1.0","events":[...]}'
            className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 font-mono text-xs text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
          />

          {/* Live Validation & Conflict Report Preview */}
          {previewReport && (
            <div className="space-y-2.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-700 dark:bg-stone-900/70">
              {!previewReport.validSyntax ? (
                <div className="flex items-start gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{previewReport.syntaxErrorAr}</span>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                      صالح للإلحاق: {previewReport.validNewCount}
                    </span>
                    <span className="rounded-full bg-stone-200 px-2.5 py-0.5 font-semibold text-stone-800 dark:bg-stone-800 dark:text-stone-200">
                      مكرر مُتجاهل: {previewReport.duplicateSkippedCount}
                    </span>
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200">
                      تعارض معرف: {previewReport.conflictCount}
                    </span>
                    {previewReport.secretRejectedCount > 0 && (
                      <span className="rounded-full bg-rose-200 px-2.5 py-0.5 font-semibold text-rose-950">
                        مرفوض (أسرار): {previewReport.secretRejectedCount}
                      </span>
                    )}
                    {previewReport.invalidCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-950">
                        غير صالح: {previewReport.invalidCount}
                      </span>
                    )}
                  </div>

                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {previewReport.issues.map((issue) => (
                      <div
                        key={`${issue.index}-${issue.eventId}`}
                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                          issue.kind === "VALID_NEW"
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                            : issue.kind === "CONFLICT_DIFFERENT_DATA" ||
                              issue.kind === "SECRET_REJECTED"
                            ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                            : "border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
                        }`}
                      >
                        {issue.kind === "VALID_NEW" ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        )}
                        <div>
                          <span className="font-mono font-bold" dir="ltr">
                            {issue.eventId}
                          </span>
                          {" — "}
                          <span>{issue.messageAr}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5 dark:border-stone-800 dark:bg-stone-900">
          <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
            لا يتم استبدال أو تعديل أي حدث تاريخي قائم أبداً.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E3D9CB] bg-white px-3.5 py-2 text-xs font-semibold text-[#171412] hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={
                busy ||
                !previewReport?.validSyntax ||
                (previewReport?.validNewCount ?? 0) === 0
              }
              onClick={async () => {
                await onConfirmImport(rawJson);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0b563e] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? "جارٍ الإلحاق..."
                  : `إلحاق الأحداث الصالحة (${previewReport?.validNewCount ?? 0})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
