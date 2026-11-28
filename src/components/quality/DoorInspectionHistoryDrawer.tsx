"use client";

import React, { useEffect } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import type { ProductionBoardDoorDto } from "@/domain/production-board/types";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import { STATION_NAME_AR } from "@/domain/quality/config";
import type {
  QualityAuditEventDto,
  QualityInspectionDto,
  QualityReworkPlanDto,
} from "@/domain/quality/types";
import { ReworkRouteVisualizer } from "./ReworkRouteVisualizer";

interface DoorInspectionHistoryDrawerProps {
  open: boolean;
  door: ProductionBoardDoorDto | null;
  inspections: QualityInspectionDto[];
  reworkPlans: QualityReworkPlanDto[];
  events: QualityAuditEventDto[];
  darkMode: boolean;
  onClose: () => void;
}

/**
 * Immutable Door Inspection & Rework History Drawer (Section 27).
 * Shows the complete chronological chain: Attempt #1 -> Rework Cycle #1 -> Attempt #2...
 */
export function DoorInspectionHistoryDrawer({
  open,
  door,
  inspections,
  reworkPlans,
  events,
  darkMode,
  onClose,
}: DoorInspectionHistoryDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !door) return null;

  const sortedInspections = [...inspections].sort(
    (a, b) => a.attemptNumber - b.attemptNumber
  );
  const doorEvents = events.filter((e) => e.doorCode === door.doorCode);

  const panelCls = darkMode
    ? "border-stone-800 bg-[#181512] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/75"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  return (
    <div
      data-testid="door-inspection-history-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={`سجل فحوص الباب ${door.doorCode}`}
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-2xl flex-col border-r shadow-2xl ${panelCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div>
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-[#B87A3D]" />
              <h2 className="text-lg font-black">سجل فحوص وإعادة عمل الباب</h2>
              <span dir="ltr" className="font-mono text-base font-black text-[#0E6B4E] dark:text-emerald-400">
                {door.doorCode}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              سجل تاريخي محفوظ بالكامل وغير قابل للتعديل المباشر بعد الإغلاق
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق السجل"
            className="rounded-xl p-2 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Attempts Timeline */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-black">
              <FileCheck2 className="h-4 w-4 text-[#0E6B4E]" />
              <span>محاولات فحص الجودة ({sortedInspections.length})</span>
            </h3>

            {sortedInspections.length === 0 ? (
              <div className={`rounded-2xl border p-4 text-center ${softBox}`}>
                لا توجد سجلات فحص جودة سابقة لهذا الباب حتى الآن.
              </div>
            ) : (
              sortedInspections.map((insp) => {
                const linkedPlan = reworkPlans.find(
                  (p) =>
                    p.reworkPlanCode === insp.linkedReworkPlanCode ||
                    p.sourceInspectionCode === insp.inspectionCode
                );

                return (
                  <div
                    key={insp.inspectionCode}
                    data-testid={`history-attempt-${insp.attemptNumber}`}
                    className={`space-y-3 rounded-2xl border p-4 ${softBox}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#171412] px-2 py-0.5 font-mono text-[11px] font-black text-white dark:bg-stone-700">
                          المحاولة #{insp.attemptNumber}
                        </span>
                        <span dir="ltr" className="font-mono font-bold">
                          {insp.inspectionCode}
                        </span>
                        <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10.5px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                          {insp.inspectionType === "REINSPECTION"
                            ? "إعادة فحص"
                            : "فحص أولي"}
                        </span>
                      </div>

                      {insp.status === "PASSED" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-extrabold text-emerald-900">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          مكتمل — مطابق
                        </span>
                      )}
                      {insp.status === "FAILED" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-extrabold text-rose-900">
                          <XCircle className="h-3.5 w-3.5" />
                          مكتمل — غير مطابق
                        </span>
                      )}
                      {insp.status === "IN_PROGRESS" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-extrabold text-amber-900">
                          <Clock className="h-3.5 w-3.5" />
                          جارٍ الفحص
                        </span>
                      )}
                      {insp.status === "CANCELLED" && (
                        <span className="rounded-full bg-stone-200 px-2.5 py-0.5 font-bold text-stone-700">
                          ملغى
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                      <div>الفاحص: {insp.inspectorName}</div>
                      <div>
                        نسخة المواصفات:{" "}
                        <span dir="ltr" className="font-mono font-bold">
                          {insp.specVersion}
                        </span>
                      </div>
                      <div>البداية: {formatRiyadhDateTime(insp.startedAt)}</div>
                      <div>
                        الانتهاء:{" "}
                        {insp.completedAt
                          ? formatRiyadhDateTime(insp.completedAt)
                          : "—"}
                      </div>
                    </div>

                    {/* Checklist summary chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {insp.checklist.map((item) => (
                        <span
                          key={item.checkId}
                          className={`rounded-lg px-2 py-0.5 text-[10.5px] font-bold ${
                            item.status === "PASS"
                              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                              : item.status === "FAIL"
                                ? "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                                : "bg-stone-200/70 text-stone-600 dark:bg-stone-800 dark:text-stone-400"
                          }`}
                        >
                          {item.labelAr}:{" "}
                          {item.status === "PASS"
                            ? "مطابق"
                            : item.status === "FAIL"
                              ? "غير مطابق"
                              : "لم يُفحص"}
                        </span>
                      ))}
                    </div>

                    {/* Recorded Defects */}
                    {insp.defects.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900/60 dark:bg-rose-950/20">
                        <div className="flex items-center gap-1 font-extrabold text-rose-900 dark:text-rose-200">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>العيوب المسجلة ({insp.defects.length})</span>
                        </div>
                        {insp.defects.map((d) => (
                          <div
                            key={d.defectCode}
                            className="rounded-lg bg-white/90 p-2 text-[11px] dark:bg-stone-900"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                              <span>{d.reasonDescriptionAr}</span>
                              <span dir="ltr" className="font-mono text-[10px] opacity-70">
                                {d.defectCode}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-stone-600 dark:text-stone-300">
                              <span>
                                المحطة المسؤولة:{" "}
                                <strong>{STATION_NAME_AR[d.responsibleStation]}</strong>
                              </span>
                              <span>
                                محطة العودة:{" "}
                                <strong>{STATION_NAME_AR[d.returnStation]}</strong>
                              </span>
                              {d.attributionOverrideReason && (
                                <span className="text-amber-700 dark:text-amber-300">
                                  مبرر التعديل: {d.attributionOverrideReason}
                                </span>
                              )}
                            </div>
                            {d.notesAr && (
                              <p className="mt-1 text-stone-500 dark:text-stone-400">
                                {d.notesAr}
                              </p>
                            )}
                            {d.photoMetadata && (
                              <div className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                مرفق صورة (بيانات وصفية): {d.photoMetadata.fileName}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Linked Rework Plan */}
                    {linkedPlan && (
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-extrabold text-amber-900 dark:text-amber-200">
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>
                              خطة إعادة العمل ({linkedPlan.reworkPlanCode}) —{" "}
                              {linkedPlan.status === "COMPLETED"
                                ? "مكتملة"
                                : linkedPlan.status === "APPROVED"
                                  ? "معتمدة للتنفيذ"
                                  : linkedPlan.status === "IN_PROGRESS"
                                    ? "قيد التنفيذ"
                                    : "مقترحة"}
                            </span>
                          </span>
                          {linkedPlan.approvedBy && (
                            <span className="text-stone-500">
                              اعتماد: {linkedPlan.approvedBy}
                            </span>
                          )}
                        </div>
                        <ReworkRouteVisualizer
                          targetStation={linkedPlan.targetStation}
                          routeSteps={linkedPlan.requiredOperations}
                          completedOperations={linkedPlan.completedOperations}
                          isFuturePlan={linkedPlan.status !== "COMPLETED"}
                          darkMode={darkMode}
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Manufacturing History + Quality Audit Trail */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-black">
              سجل أحداث الجودة والتدقيق ({doorEvents.length})
            </h3>
            {doorEvents.length === 0 ? (
              <p className="text-stone-500">لا توجد أحداث تدقيق مسجلة بعد.</p>
            ) : (
              <div className="space-y-1.5">
                {doorEvents.map((ev) => (
                  <div
                    key={ev.eventCode}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${softBox}`}
                  >
                    <div>
                      <span className="font-extrabold">{ev.eventLabelAr}</span>
                      <span className="mx-1.5 opacity-40">·</span>
                      <span className="text-stone-500">{ev.actorName}</span>
                    </div>
                    <span className="font-mono text-[10.5px] text-stone-500">
                      {formatRiyadhDateTime(ev.occurredAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
