"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Clock,
  CreditCard,
  ExternalLink,
  Factory,
  FileWarning,
  Lock,
  Package,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  buildWorkflowTargetHref,
  DOOR_OP_STATE_LABELS_AR,
  DOOR_STATION_LABELS_AR,
  WORKFLOW_BLOCKER_CATEGORY_META,
  WORKFLOW_BLOCKER_SCOPE_META,
  WORKFLOW_DEPARTMENT_META,
  WORKFLOW_ORDER_STATUS_META,
  WORKFLOW_STAGE_NODES,
  WORKFLOW_STAGE_STATUS_META,
  WORKFLOW_TASK_STATUS_META,
} from "@/domain/workflow/config";
import {
  formatHalalaToSar,
  formatRiyadhWorkflowDateTime,
} from "@/domain/workflow/engine";
import type {
  WorkflowBlockerDto,
  WorkflowEventDto,
  WorkflowInstanceDto,
  WorkflowTaskDto,
  WorkflowTransitionValidationResult,
} from "@/domain/workflow/types";

interface OrderWorkflowExplorerProps {
  instances: WorkflowInstanceDto[];
  selectedOrder: WorkflowInstanceDto | null;
  tasks: WorkflowTaskDto[];
  blockers: WorkflowBlockerDto[];
  events: WorkflowEventDto[];
  onSelectOrder: (orderCode: string) => void;
  onOpenTask: (task: WorkflowTaskDto) => void;
  onOpenBlocker: (blocker: WorkflowBlockerDto) => void;
  onValidateTransition: (
    orderCode: string,
    target:
      | "APPROVED"
      | "WO_RELEASED"
      | "WO_IN_PROGRESS"
      | "DOOR_READY"
      | "PAYMENT_CONFIRMED"
      | "DELIVERED",
    doorCode?: string
  ) => Promise<WorkflowTransitionValidationResult | null>;
  busy: boolean;
}

export function OrderWorkflowExplorer({
  instances,
  selectedOrder,
  tasks,
  blockers,
  events,
  onSelectOrder,
  onOpenTask,
  onOpenBlocker,
  onValidateTransition,
  busy,
}: OrderWorkflowExplorerProps) {
  const [orderSearch, setOrderSearch] = useState("");
  const [transitionResult, setTransitionResult] =
    useState<WorkflowTransitionValidationResult | null>(null);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return instances;
    return instances.filter(
      (i) =>
        i.commercialOrderId.toLowerCase().includes(q) ||
        i.customerName.toLowerCase().includes(q) ||
        (i.distributorName ?? "").toLowerCase().includes(q)
    );
  }, [instances, orderSearch]);

  const orderTasks = useMemo(
    () =>
      selectedOrder
        ? tasks.filter(
            (t) => t.workflowInstanceId === selectedOrder.workflowInstanceId
          )
        : [],
    [selectedOrder, tasks]
  );

  const orderBlockers = useMemo(
    () =>
      selectedOrder
        ? blockers.filter(
            (b) => b.workflowInstanceId === selectedOrder.workflowInstanceId
          )
        : [],
    [selectedOrder, blockers]
  );

  const orderEvents = useMemo(
    () =>
      selectedOrder
        ? events.filter(
            (e) => e.workflowInstanceId === selectedOrder.workflowInstanceId
          )
        : [],
    [selectedOrder, events]
  );

  const handleTestTransition = async (
    target:
      | "APPROVED"
      | "WO_RELEASED"
      | "WO_IN_PROGRESS"
      | "DOOR_READY"
      | "PAYMENT_CONFIRMED"
      | "DELIVERED"
  ) => {
    if (!selectedOrder) return;
    const firstNonReadyDoor = selectedOrder.doorBreakdown.find((d) => !d.isReady);
    const res = await onValidateTransition(
      selectedOrder.commercialOrderId,
      target,
      firstNonReadyDoor?.doorCode
    );
    if (res) setTransitionResult(res);
  };

  if (!selectedOrder) {
    return (
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-6 text-center dark:border-stone-800 dark:bg-stone-900">
        <p className="text-sm font-semibold text-[#5C534B] dark:text-stone-400">
          اختر طلباً لاستعراض مثيل سير العمل الخاص به ومهامه وموانعه.
        </p>
      </div>
    );
  }

  const readyPct =
    selectedOrder.totalDoors > 0
      ? Number(
          ((selectedOrder.readyDoors / selectedOrder.totalDoors) * 100).toFixed(1)
        )
      : 0;
  const openBlockers = orderBlockers.filter((b) => b.status !== "RESOLVED");

  return (
    <div className="space-y-4 rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
      {/* Explorer Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD1] pb-3.5 dark:border-stone-800">
        <div>
          <h3 className="text-base font-bold text-[#171412] dark:text-stone-100">
            سير عمل طلب محدد (Order Workflow Instance)
          </h3>
          <p className="text-xs text-[#5C534B] dark:text-stone-400">
            يعرض المرحلة العامة للطلب منفصلة عن حالات التنفيذ المتوازية للأبواب والدفعات والموانع الجزئية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={orderSearch}
            onChange={(e) => setOrderSearch(e.target.value)}
            placeholder="بحث برقم الطلب أو العميل..."
            aria-label="بحث عن طلب محدد"
            className="w-48 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 text-xs text-[#171412] outline-none focus:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
          />
          <select
            aria-label="اختيار طلب لاستعراض سير عمله"
            value={selectedOrder.commercialOrderId}
            onChange={(e) => {
              setTransitionResult(null);
              onSelectOrder(e.target.value);
            }}
            className="rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-bold text-[#171412] outline-none focus:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
          >
            {filteredOrders.map((ord) => (
              <option key={ord.commercialOrderId} value={ord.commercialOrderId}>
                {ord.commercialOrderId} — {ord.customerName} ({WORKFLOW_ORDER_STATUS_META[ord.overallStatus].labelAr})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Order Summary Header Card */}
      <div className="rounded-2xl border border-[#E6DDD1] bg-[#FAF8F5] p-4 dark:border-stone-800 dark:bg-stone-800/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="font-mono text-lg font-extrabold text-[#171412] dark:text-white"
              >
                {selectedOrder.commercialOrderId}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                  WORKFLOW_ORDER_STATUS_META[selectedOrder.overallStatus]
                    .badgeClass
                }`}
              >
                {WORKFLOW_ORDER_STATUS_META[selectedOrder.overallStatus].labelAr}
              </span>
              <span className="rounded-full border border-[#E3D9CB] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5C534B] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
                إصدار المسار:{" "}
                <span dir="ltr" className="font-mono font-bold">
                  v{selectedOrder.workflowDefinitionVersion}
                </span>
              </span>
              <span className="rounded-full border border-[#E3D9CB] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5C534B] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
                {selectedOrder.specVersion}
              </span>
            </div>
            <p className="text-sm font-bold text-[#171412] dark:text-stone-100">
              {selectedOrder.customerName}
              {selectedOrder.distributorName
                ? ` · الموزع: ${selectedOrder.distributorName}`
                : ""}
              {` · المندوب: ${selectedOrder.salesRepName}`}
            </p>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              آخر حدث: {selectedOrder.latestEventSummaryAr} (منذ{" "}
              <span dir="ltr" className="font-mono font-semibold">
                {selectedOrder.hoursSinceLastProgress}h
              </span>
              )
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={buildWorkflowTargetHref(
                "06-order-detail",
                selectedOrder.commercialOrderId
              )}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <span>تفاصيل الطلب (06)</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href={buildWorkflowTargetHref(
                "24-work-orders",
                selectedOrder.commercialOrderId
              )}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <span>أوامر التشغيل (24)</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href={buildWorkflowTargetHref(
                "09-documents",
                selectedOrder.commercialOrderId
              )}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            >
              <span>المستندات (09)</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* 6-Stage Horizontal/Responsive Progress Bar for this Specific Order */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {selectedOrder.stages.map((st, idx) => {
            const def = WORKFLOW_STAGE_NODES[idx]!;
            const meta = WORKFLOW_STAGE_STATUS_META[st.status];
            return (
              <div
                key={st.stageInstanceId}
                className={`rounded-xl border p-2.5 ${meta.badgeClass}`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span>
                    {def.order}. {def.shortTitleAr}
                  </span>
                  <span>{meta.labelAr}</span>
                </div>
                {st.substageSummaryAr && (
                  <p className="mt-1 truncate text-[10px] opacity-85">
                    {st.substageSummaryAr}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Next Responsible Actors Row */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E6DDD1] pt-3 dark:border-stone-700">
          <span className="text-xs font-bold text-[#171412] dark:text-stone-200">
            المسؤول عن الخطوة القادمة:
          </span>
          {selectedOrder.nextResponsibleActors.length === 0 ? (
            <span className="text-xs text-[#0E6B4E] dark:text-emerald-400">
              لا توجد إجراءات معلقة — اكتمل مسار الطلب.
            </span>
          ) : (
            selectedOrder.nextResponsibleActors.map((actor, idx) => (
              <Link
                key={idx}
                href={actor.targetHref}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 text-xs font-semibold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
              >
                <span className="font-bold text-[#0E6B4E] dark:text-emerald-400">
                  {actor.userName ?? actor.roleLabelAr}
                </span>
                <span className="text-[#5C534B] dark:text-stone-400">
                  — {actor.nextActionAr}
                </span>
              </Link>
            ))
          )}
        </div>
      </div>

      {/* Parallel Execution & Context Cards Grid (Sections 12, 22, 27, 29) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left/Main 7 cols: Parallel Door Progress & Exception Context */}
        <div className="space-y-3 lg:col-span-7">
          {/* Overall vs Parallel Production Progress */}
          <div className="rounded-xl border border-[#E6DDD1] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-950/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Factory className="h-4 w-4 text-[#B87A3D]" />
                <h4 className="text-sm font-bold text-[#171412] dark:text-stone-100">
                  تقدم الأبواب والتنفيذ المتوازي (المرحلة العامة ≠ موقع كل باب)
                </h4>
              </div>
              <span
                dir="ltr"
                className="rounded-full bg-[#F2EDE6] px-2.5 py-0.5 font-mono text-xs font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-100"
              >
                {selectedOrder.readyDoors}/{selectedOrder.totalDoors} ({readyPct}%)
              </span>
            </div>

            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#F2EDE6] dark:bg-stone-800">
              <div
                className="h-full rounded-full bg-[#0E6B4E] transition-all"
                style={{ width: `${Math.min(100, readyPct)}%` }}
              />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
              <span className="rounded-lg bg-emerald-50 px-2 py-1 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                جاهز بعد الجودة: {selectedOrder.readyDoors}
              </span>
              <span className="rounded-lg bg-amber-50 px-2 py-1 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                في المحطات: {selectedOrder.inProductionDoors}
              </span>
              <span className="rounded-lg bg-violet-50 px-2 py-1 font-semibold text-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
                بوابة الجودة: {selectedOrder.inQualityDoors}
              </span>
              <span className="rounded-lg bg-purple-50 px-2 py-1 font-semibold text-purple-900 dark:bg-purple-950/50 dark:text-purple-200">
                إعادة عمل: {selectedOrder.reworkDoors}
              </span>
              {selectedOrder.workOrderIds.length > 0 && (
                <span className="rounded-lg bg-indigo-50 px-2 py-1 font-semibold text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
                  أوامر التشغيل:{" "}
                  <span dir="ltr" className="font-mono">
                    {selectedOrder.workOrderIds.join(", ")}
                  </span>
                </span>
              )}
            </div>

            {selectedOrder.doorBreakdown.length > 0 ? (
              <div className="mt-3 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                {selectedOrder.doorBreakdown.map((door) => {
                  const opMeta =
                    DOOR_OP_STATE_LABELS_AR[door.operationalState] ??
                    DOOR_OP_STATE_LABELS_AR.QUEUED!;
                  return (
                    <div
                      key={door.doorCode}
                      className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-2.5 text-xs dark:border-stone-800 dark:bg-stone-900"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          dir="ltr"
                          className="font-mono font-bold text-[#171412] dark:text-stone-100"
                        >
                          {door.doorCode}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${opMeta.badgeClass}`}
                        >
                          {opMeta.labelAr}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                        {DOOR_STATION_LABELS_AR[door.currentStation] ?? door.currentStation}{" "}
                        · {door.modelCode} ({door.colorNameAr})
                      </p>
                      {door.noteAr && (
                        <p className="mt-1 text-[11px] font-medium text-[#171412] dark:text-stone-300">
                          {door.noteAr}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-[#FAF8F5] p-2.5 text-xs text-[#5C534B] dark:bg-stone-800/60 dark:text-stone-400">
                لم تُولَّد وحدات تصنيع لهذا الطلب بعد لأنه ما زال قبل مرحلة الاعتماد (لا تُختلق تواريخ تصنيع لطلب تجاري لم يُعتمد).
              </p>
            )}
          </div>

          {/* Material Shortage Special Panel (ORD-2026-0051) */}
          {selectedOrder.materialSnapshot && (
            <div className="rounded-xl border border-teal-300 bg-teal-50/70 p-3.5 dark:border-teal-800 dark:bg-teal-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-teal-800 dark:text-teal-300" />
                  <h4 className="text-sm font-bold text-teal-950 dark:text-teal-100">
                    موقف المواد والمستودع — {selectedOrder.materialSnapshot.materialNameAr}
                  </h4>
                </div>
                <Link
                  href={buildWorkflowTargetHref("14-inventory", selectedOrder.commercialOrderId)}
                  className="text-xs font-bold text-teal-900 underline dark:text-teal-300"
                >
                  فتح المخزون (14)
                </Link>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                  <span className="text-[#5C534B] dark:text-stone-400">الاحتياج (BOM)</span>
                  <p dir="ltr" className="font-mono text-sm font-bold text-[#171412] dark:text-white">
                    {selectedOrder.materialSnapshot.requiredQty}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                  <span className="text-[#5C534B] dark:text-stone-400">المتاح الفعلي</span>
                  <p dir="ltr" className="font-mono text-sm font-bold text-[#0E6B4E] dark:text-emerald-400">
                    {selectedOrder.materialSnapshot.availableQty}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                  <span className="text-[#5C534B] dark:text-stone-400">النقص الحالي</span>
                  <p dir="ltr" className="font-mono text-sm font-bold text-rose-700 dark:text-rose-400">
                    {selectedOrder.materialSnapshot.shortageQty}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                  <span className="text-[#5C534B] dark:text-stone-400">توريد مرتقب</span>
                  <p dir="ltr" className="font-mono text-sm font-bold text-amber-700 dark:text-amber-300">
                    {selectedOrder.materialSnapshot.incomingQty}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs text-teal-950 dark:text-teal-200">
                {selectedOrder.materialSnapshot.incomingEtaAr ?? ""}{" "}
                — المتاح يكفي لإطلاق{" "}
                <strong>{selectedOrder.materialSnapshot.partialEligibleDoorsCount}</strong>{" "}
                باباً مؤهلاً دون إيقافها قسراً.
              </p>
            </div>
          )}

          {/* Post-Approval Spec Revision Special Panel (ORD-2026-0052) */}
          {selectedOrder.revisionSnapshot && (
            <div className="rounded-xl border border-orange-300 bg-orange-50/70 p-3.5 dark:border-orange-800 dark:bg-orange-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileWarning className="h-4 w-4 text-orange-800 dark:text-orange-300" />
                  <h4 className="text-sm font-bold text-orange-950 dark:text-orange-100">
                    مراجعة مواصفات ما بعد الاعتماد ({selectedOrder.revisionSnapshot.revisionCode})
                  </h4>
                </div>
                <Link
                  href={buildWorkflowTargetHref("08-revision", selectedOrder.commercialOrderId)}
                  className="text-xs font-bold text-orange-900 underline dark:text-orange-300"
                >
                  فتح المراجعات (08)
                </Link>
              </div>
              <p className="mt-1.5 text-xs text-orange-950 dark:text-orange-200">
                {selectedOrder.revisionSnapshot.summaryAr}
              </p>
              <p className="mt-1.5 text-[11px] font-semibold text-orange-900 dark:text-orange-300">
                الوحدات المتأثرة فقط:{" "}
                <span dir="ltr" className="font-mono">
                  {selectedOrder.revisionSnapshot.affectedDoorCodes.join(", ")}
                </span>{" "}
                · المواصفة المعتمدة السارية: {selectedOrder.revisionSnapshot.approvedSpecVersion}
              </p>
            </div>
          )}

          {/* Transition Validator Sandbox (Section 31) */}
          <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#171412] dark:text-amber-400" />
              <h4 className="text-sm font-bold text-[#171412] dark:text-stone-100">
                محرك التحقق من قانونية الانتقالات (Transition Validator)
              </h4>
            </div>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
              اختبر محاولة انتقال هذا الطلب للتأكد من منع أي تجاوز لقواعد الاعتماد أو الجودة أو السداد أو التسليم:
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(
                [
                  { key: "APPROVED", label: "انتقال إلى «معتمد»" },
                  { key: "WO_RELEASED", label: "إطلاق أمر تشغيل" },
                  { key: "DOOR_READY", label: "تحويل باب إلى «جاهز»" },
                  { key: "PAYMENT_CONFIRMED", label: "تأكيد دفعة معلقة" },
                  { key: "DELIVERED", label: "انتقال إلى «تم التسليم»" },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  disabled={busy}
                  onClick={() => handleTestTransition(btn.key)}
                  className="rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171412] transition hover:border-[#B87A3D] disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {transitionResult && (
              <div
                className={`mt-3 rounded-xl border p-3 text-xs ${
                  transitionResult.allowed
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                    : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span>
                    {transitionResult.allowed
                      ? "الانتقال مسموح وفق الشروط"
                      : "تم منع الانتقال غير القانوني"}
                  </span>
                  <span dir="ltr" className="font-mono text-[11px]">
                    {transitionResult.currentState} → {transitionResult.requestedState}
                  </span>
                </div>
                <p className="mt-1">{transitionResult.reasonAr}</p>
                {transitionResult.unmetConditionAr && (
                  <p className="mt-1 font-semibold">
                    الشرط غير المستوفى: {transitionResult.unmetConditionAr}
                  </p>
                )}
                <Link
                  href={transitionResult.targetHref}
                  className="mt-2 inline-flex items-center gap-1 font-bold underline"
                >
                  <span>الإجراء المقترح: {transitionResult.suggestedActionAr}</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 cols: Delivery Gate + Financial Separation + Order Blockers + Order Tasks */}
        <div className="space-y-3 lg:col-span-5">
          {/* Financial & Delivery Eligibility Separation Card (Section 29) */}
          <div className="rounded-xl border border-[#E6DDD1] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-950/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#0E6B4E]" />
                <h4 className="text-sm font-bold text-[#171412] dark:text-stone-100">
                  شروط التسليم والسداد (فصل الإنتاج عن التحصيل)
                </h4>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  selectedOrder.deliveryEligibility.eligibleForDelivery
                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                    : "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                }`}
              >
                {selectedOrder.deliveryEligibility.eligibleForDelivery
                  ? "مؤهل للتسليم"
                  : "التسليم غير مؤهل"}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-[#FAF8F5] p-2 dark:bg-stone-900">
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  المؤكد سداده
                </span>
                <p dir="ltr" className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                  {formatHalalaToSar(
                    selectedOrder.financialSnapshot.confirmedPaidHalala
                  )}
                </p>
              </div>
              <div className="rounded-lg bg-[#FAF8F5] p-2 dark:bg-stone-900">
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  دفعة معلقة
                </span>
                <p dir="ltr" className="font-mono font-bold text-amber-700 dark:text-amber-300">
                  {formatHalalaToSar(
                    selectedOrder.financialSnapshot.pendingPaidHalala
                  )}
                </p>
              </div>
              <div className="rounded-lg bg-[#FAF8F5] p-2 dark:bg-stone-900">
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  الرصيد المتبقي
                </span>
                <p
                  dir="ltr"
                  className={`font-mono font-bold ${
                    selectedOrder.financialSnapshot.unpaidBalanceHalala > 0
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-[#0E6B4E] dark:text-emerald-400"
                  }`}
                >
                  {formatHalalaToSar(
                    selectedOrder.financialSnapshot.unpaidBalanceHalala
                  )}
                </p>
              </div>
            </div>

            <p className="mt-2 text-[11px] text-[#5C534B] dark:text-stone-400">
              {selectedOrder.financialSnapshot.policyNoteAr}
            </p>

            {selectedOrder.deliveryEligibility.unmetReasonsAr.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-rose-800 dark:text-rose-300">
                {selectedOrder.deliveryEligibility.unmetReasonsAr.map((r, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link
                href={buildWorkflowTargetHref("15-payments", selectedOrder.commercialOrderId)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                <span>فتح المدفوعات (15)</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
              <Link
                href={buildWorkflowTargetHref("16-delivery", selectedOrder.commercialOrderId)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              >
                <span>إذن التسليم (16)</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </div>

          {/* Active Blockers on This Order */}
          <div className="rounded-xl border border-[#E6DDD1] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-950/40">
            <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#171412] dark:text-stone-100">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              <span>الموانع النشطة على الطلب ({openBlockers.length})</span>
            </h4>
            {openBlockers.length === 0 ? (
              <p className="text-xs text-[#0E6B4E] dark:text-emerald-400">
                لا توجد موانع مفتوحة على هذا الطلب.
              </p>
            ) : (
              <div className="space-y-2">
                {openBlockers.map((blk) => (
                  <button
                    key={blk.blockerId}
                    type="button"
                    onClick={() => onOpenBlocker(blk)}
                    className="w-full rounded-xl border border-rose-200 bg-rose-50/50 p-2.5 text-right transition hover:border-rose-400 dark:border-rose-900/60 dark:bg-rose-950/30"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          WORKFLOW_BLOCKER_SCOPE_META[blk.scope].badgeClass
                        }`}
                      >
                        {WORKFLOW_BLOCKER_SCOPE_META[blk.scope].labelAr}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          WORKFLOW_BLOCKER_CATEGORY_META[blk.category].badgeClass
                        }`}
                      >
                        {WORKFLOW_BLOCKER_CATEGORY_META[blk.category].labelAr}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-[#171412] dark:text-stone-100">
                      {blk.titleAr}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                      {blk.affectedUnitsSummaryAr}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Order Tasks List */}
          <div className="rounded-xl border border-[#E6DDD1] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-950/40">
            <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#171412] dark:text-stone-100">
              <Wrench className="h-4 w-4 text-[#B87A3D]" />
              <span>مهام هذا الطلب ({orderTasks.length})</span>
            </h4>
            <div className="space-y-2">
              {orderTasks.map((task) => (
                <div
                  key={task.taskId}
                  className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-2.5 text-xs dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                        WORKFLOW_TASK_STATUS_META[task.status].badgeClass
                      }`}
                    >
                      {WORKFLOW_TASK_STATUS_META[task.status].labelAr}
                    </span>
                    {task.isOverdue && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-900 dark:bg-rose-950/70 dark:text-rose-200">
                        <Clock className="h-3 w-3" />
                        متأخرة
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-bold text-[#171412] dark:text-stone-100">
                    {task.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                    {WORKFLOW_DEPARTMENT_META[task.departmentCode].shortLabelAr} ·{" "}
                    {task.assignedUserName ?? "غير مسند"}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTask(task)}
                      className="font-bold text-[#171412] underline hover:text-[#B87A3D] dark:text-stone-200"
                    >
                      تفاصيل وإسناد
                    </button>
                    <Link
                      href={task.actionHref}
                      className="inline-flex items-center gap-1 font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                    >
                      <span>{task.actionLabelAr}</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Order Scoped Event Mini-Timeline */}
      <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40">
        <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#171412] dark:text-stone-200">
          <Sparkles className="h-3.5 w-3.5 text-[#B87A3D]" />
          <span>سجل أحداث الطلب ({orderEvents.length})</span>
        </h4>
        <div className="space-y-2">
          {orderEvents.slice(0, 6).map((ev) => (
            <div
              key={ev.eventId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DDD1] bg-white px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-900"
            >
              <div>
                <p className="font-bold text-[#171412] dark:text-stone-100">
                  {ev.titleAr}
                </p>
                <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  {ev.actorNameSnapshot} ({ev.actorRoleLabelAr}) · {ev.sourceModule}
                  {ev.reasonAr ? ` — ${ev.reasonAr}` : ""}
                </p>
              </div>
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                {formatRiyadhWorkflowDateTime(ev.occurredAt)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
