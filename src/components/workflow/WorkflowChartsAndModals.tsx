"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileJson,
  GitCommit,
  Link2,
  Lock,
  MessageSquarePlus,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import {
  WORKFLOW_BLOCKER_SCOPE_META,
  WORKFLOW_BLOCKER_SEVERITY_META,
  WORKFLOW_BLOCKER_STATUS_META,
  WORKFLOW_DEPARTMENT_META,
  WORKFLOW_PRIORITY_META,
  WORKFLOW_ROLE_PERMISSIONS,
  WORKFLOW_TASK_STATUS_META,
  WORKFLOW_TASK_TYPE_LABELS,
} from "@/domain/workflow/config";
import {
  formatDurationBidiSafe,
  formatRiyadhWorkflowDateTime,
} from "@/domain/workflow/engine";
import type {
  WorkflowActorDirectoryItem,
  WorkflowBlockerCategory,
  WorkflowBlockerDto,
  WorkflowDefinitionDto,
  WorkflowDepartmentCode,
  WorkflowDependencyDto,
  WorkflowImportValidationReport,
  WorkflowMetricsDto,
  WorkflowPriority,
  WorkflowRolePermissions,
  WorkflowTaskDto,
} from "@/domain/workflow/types";

// ============================================================================
// 1. LIGHTWEIGHT NATIVE SVG CHARTS FOR BLOCKERS & DEPARTMENT WORKLOAD (Sec 42)
// ============================================================================

export function WorkflowAnalyticsCharts({
  metrics,
  onSelectCategory,
  onSelectDepartment,
}: {
  metrics: WorkflowMetricsDto;
  onSelectCategory: (cat: WorkflowBlockerCategory) => void;
  onSelectDepartment: (dept: WorkflowDepartmentCode) => void;
}) {
  const maxBlocker = Math.max(
    1,
    ...metrics.blockersByCategory.map((b) => b.count)
  );
  const maxDept = Math.max(
    1,
    ...metrics.openTasksByDepartment.map((d) => d.openCount)
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Blockers by Category */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#171412] dark:text-stone-100">
              الموانع المفتوحة بحسب النوع
            </h3>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              انقر على أي نوع لتصفية مركز الموانع مباشرة
            </p>
          </div>
          <span className="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-xs font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-100">
            {metrics.blockersByCategory.reduce((s, x) => s + x.count, 0)} مانع
          </span>
        </div>

        {metrics.blockersByCategory.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#0E6B4E]">
            لا توجد موانع مفتوحة حالياً.
          </p>
        ) : (
          <div className="space-y-2.5">
            {metrics.blockersByCategory.map((row) => {
              const pct = Math.max(10, Math.round((row.count / maxBlocker) * 100));
              return (
                <button
                  key={row.category}
                  type="button"
                  onClick={() => onSelectCategory(row.category)}
                  className="group w-full text-right"
                >
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#171412] group-hover:text-[#B87A3D] dark:text-stone-200">
                      {row.labelAr}
                    </span>
                    <span dir="ltr" className="font-mono font-bold text-[#5C534B] dark:text-stone-300">
                      {row.count}
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 100 8"
                    preserveAspectRatio="none"
                    className="h-2.5 w-full overflow-hidden rounded-full bg-[#F2EDE6] dark:bg-stone-800"
                    aria-hidden="true"
                  >
                    <rect
                      x={100 - pct}
                      y={0}
                      width={pct}
                      height={8}
                      rx={4}
                      fill={row.accentHex}
                    />
                  </svg>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Open Tasks & Overdue Aging by Department */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#171412] dark:text-stone-100">
              توزيع المهام المفتوحة والتأخيرات على الأقسام
            </h3>
            <p className="text-xs text-[#5C534B] dark:text-stone-400">
              انقر على أي قسم لعرض مهامه المفتوحة ومتوسط عمر الانتظار
            </p>
          </div>
          <span className="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-xs font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-100">
            {metrics.openTasksCount} مفتوحة · {metrics.overdueTasksCount} متأخرة
          </span>
        </div>

        <div className="space-y-2.5">
          {metrics.openTasksByDepartment.map((row) => {
            const pct =
              row.openCount > 0
                ? Math.max(12, Math.round((row.openCount / maxDept) * 100))
                : 0;
            const overduePct =
              row.overdueCount > 0
                ? Math.round((row.overdueCount / maxDept) * 100)
                : 0;
            return (
              <button
                key={row.departmentCode}
                type="button"
                onClick={() => onSelectDepartment(row.departmentCode)}
                className="group w-full text-right"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-xs">
                  <span className="font-semibold text-[#171412] group-hover:text-[#0E6B4E] dark:text-stone-200">
                    {row.labelAr}
                  </span>
                  <div className="flex items-center gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                    <span>
                      متوسط العمر:{" "}
                      <span dir="ltr" className="font-mono font-bold">
                        {row.avgAgeHours}h
                      </span>
                    </span>
                    <span dir="ltr" className="font-mono font-bold text-[#171412] dark:text-stone-100">
                      {row.openCount}
                      {row.overdueCount > 0 ? ` (${row.overdueCount}!)` : ""}
                    </span>
                  </div>
                </div>
                <svg
                  viewBox="0 0 100 8"
                  preserveAspectRatio="none"
                  className="h-2.5 w-full overflow-hidden rounded-full bg-[#F2EDE6] dark:bg-stone-800"
                  aria-hidden="true"
                >
                  {pct > 0 && (
                    <rect
                      x={100 - pct}
                      y={0}
                      width={pct}
                      height={8}
                      rx={4}
                      fill={WORKFLOW_DEPARTMENT_META[row.departmentCode].accentHex}
                    />
                  )}
                  {overduePct > 0 && (
                    <rect
                      x={100 - overduePct}
                      y={0}
                      width={overduePct}
                      height={8}
                      rx={4}
                      fill="#BE123C"
                    />
                  )}
                </svg>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. TASK DETAILS, REASSIGN, SCHEDULE, DEPENDENCIES & ESCALATE DRAWER
// ============================================================================

export function WorkflowTaskDrawer({
  task,
  allTasks,
  dependencies,
  actors,
  permissions,
  busy,
  onClose,
  onReassign,
  onUpdateSchedule,
  onAddNote,
  onEscalate,
  onAttemptManualClose,
}: {
  task: WorkflowTaskDto | null;
  allTasks: WorkflowTaskDto[];
  dependencies: WorkflowDependencyDto[];
  actors: WorkflowActorDirectoryItem[];
  permissions: WorkflowRolePermissions;
  busy: boolean;
  onClose: () => void;
  onReassign: (params: {
    taskId: string;
    targetUserId: string;
    dueAt?: string | null;
    reasonAr: string;
  }) => Promise<void>;
  onUpdateSchedule: (params: {
    taskId: string;
    dueAt?: string | null;
    priority: WorkflowPriority;
    reasonAr: string;
  }) => Promise<void>;
  onAddNote: (taskId: string, noteText: string) => Promise<void>;
  onEscalate: (params: {
    taskId: string;
    mode: "FOLLOWUP" | "ESCALATE";
    recipientUserId?: string;
    messageAr: string;
  }) => Promise<void>;
  onAttemptManualClose: (taskId: string) => Promise<void>;
}) {
  const [targetUserId, setTargetUserId] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [schedDueDate, setSchedDueDate] = useState("");
  const [schedPriority, setSchedPriority] = useState<WorkflowPriority>("normal");
  const [schedReason, setSchedReason] = useState("");
  const [noteText, setNoteText] = useState("");
  const [escMessage, setEscMessage] = useState("");

  useEffect(() => {
    if (!task) return;
    setTargetUserId(task.assignedUserId ?? actors[0]?.userId ?? "");
    setReassignReason("");
    setSchedDueDate(task.dueAt ? task.dueAt.slice(0, 16) : "");
    setSchedPriority(task.priority);
    setSchedReason("");
    setNoteText("");
    setEscMessage("");
  }, [task, actors]);

  useEffect(() => {
    if (!task) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task, onClose]);

  if (!task) return null;

  const taskDeps = dependencies.filter((d) => d.successorTaskId === task.taskId);
  const taskMap = new Map(allTasks.map((t) => [t.taskId, t]));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل المهمة ${task.taskId}`}
    >
      <div className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl dark:bg-stone-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E6DDD1] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span dir="ltr" className="font-mono text-xs font-bold text-[#0E6B4E] dark:text-emerald-400">
                {task.taskId}
              </span>
              <span dir="ltr" className="font-mono text-xs font-bold text-[#B87A3D]">
                {task.commercialOrderId}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                  WORKFLOW_TASK_STATUS_META[task.status].badgeClass
                }`}
              >
                {WORKFLOW_TASK_STATUS_META[task.status].labelAr}
              </span>
              {task.isOverdue && (
                <span className="rounded-full border border-rose-400 bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-950">
                  متأخرة عن الموعد
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-base font-bold text-[#171412] dark:text-white">
              {task.title}
            </h3>
            <p className="mt-0.5 text-xs text-[#5C534B] dark:text-stone-400">
              {WORKFLOW_TASK_TYPE_LABELS[task.taskType]} ·{" "}
              {WORKFLOW_DEPARTMENT_META[task.departmentCode].labelAr} · الصلاحية المطلوبة:{" "}
              <span dir="ltr" className="font-mono">
                {task.requiredPermission}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق درج تفاصيل المهمة"
            className="rounded-xl p-1.5 text-[#5C534B] hover:bg-[#E6DDD1] dark:text-stone-400 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <p className="leading-relaxed text-[#221E1B] dark:text-stone-300">
            {task.description}
          </p>

          {/* Direct Target Screen CTA + Manual Bypass Guard */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <Link
              href={task.actionHref}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B563E]"
            >
              <span>{task.actionLabelAr} ({task.actionScreenCode})</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAttemptManualClose(task.taskId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-[#5C534B] hover:border-rose-400 hover:text-rose-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>اختبار منع الإغلاق اليدوي</span>
            </button>
          </div>

          {/* SLA & Aging Breakdown (Section 23 — distinctly separated from Station 11 times!) */}
          <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/50">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-100">
                <Clock className="h-4 w-4 text-[#B87A3D]" />
                <span>المهلة المستهدفة وتفصيل زمن الانتظار (SLA)</span>
              </span>
              <span className="font-semibold text-[#5C534B] dark:text-stone-300">
                {task.aging.slaLabelAr}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                <span className="text-[10px] text-[#5C534B] dark:text-stone-400">انتظار البدء</span>
                <p dir="ltr" className="font-mono font-bold text-[#171412] dark:text-stone-100">
                  {formatDurationBidiSafe(task.aging.queueWaitMinutes)}
                </p>
              </div>
              <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                <span className="text-[10px] text-[#5C534B] dark:text-stone-400">المعالجة الفعلية</span>
                <p dir="ltr" className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                  {formatDurationBidiSafe(task.aging.activeProcessingMinutes)}
                </p>
              </div>
              <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                <span className="text-[10px] text-[#5C534B] dark:text-stone-400">انتظار شرط/مانع</span>
                <p dir="ltr" className="font-mono font-bold text-amber-700 dark:text-amber-300">
                  {formatDurationBidiSafe(task.aging.waitingBlockedMinutes)}
                </p>
              </div>
              <div className="rounded-lg bg-white p-2 dark:bg-stone-900">
                <span className="text-[10px] text-[#5C534B] dark:text-stone-400">إجمالي الدورة</span>
                <p dir="ltr" className="font-mono font-bold text-[#171412] dark:text-stone-100">
                  {formatDurationBidiSafe(task.aging.totalElapsedMinutes)}
                </p>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-[#5C534B] dark:text-stone-400">
              الإنشاء: {formatRiyadhWorkflowDateTime(task.createdAt)} · الموعد المستهدف:{" "}
              {formatRiyadhWorkflowDateTime(task.dueAt)} (مستقل تماماً عن الزمن المرجعي لمحطات التصنيع في الشاشة 11).
            </p>
          </div>

          {/* Predecessor Dependencies (Section 18) */}
          <div className="rounded-xl border border-[#E6DDD1] bg-white p-3 dark:border-stone-800 dark:bg-stone-950/40">
            <h4 className="mb-2 flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-100">
              <Link2 className="h-4 w-4 text-indigo-600" />
              <span>اعتمادات المهام السابقة ({taskDeps.length})</span>
            </h4>
            {taskDeps.length === 0 ? (
              <p className="text-[#5C534B] dark:text-stone-400">
                لا توجد مهام سابقة مانعة لبدء هذه المهمة.
              </p>
            ) : (
              <div className="space-y-2">
                {taskDeps.map((dep) => {
                  const pred = taskMap.get(dep.predecessorTaskId);
                  return (
                    <div
                      key={dep.dependencyId}
                      className="rounded-lg border border-[#E6DDD1] bg-[#FAF8F5] p-2.5 dark:border-stone-800 dark:bg-stone-900"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#171412] dark:text-stone-100">
                          {pred?.title ?? dep.predecessorTaskId}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            dep.status === "SATISFIED"
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-rose-100 text-rose-900"
                          }`}
                        >
                          {dep.status === "SATISFIED" ? "مستوفى" : "مانع للتقدم"}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                        {dep.conditionAr}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Reassign Task Section (Section 16 — Scenarios 15 & 16) */}
          {permissions.canReassignTasks &&
            task.status !== "COMPLETED" &&
            task.status !== "CANCELLED" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onReassign({
                    taskId: task.taskId,
                    targetUserId,
                    reasonAr: reassignReason,
                  });
                  setReassignReason("");
                }}
                className="space-y-2.5 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40"
              >
                <h4 className="flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-100">
                  <UserCheck className="h-4 w-4 text-[#0E6B4E]" />
                  <span>إعادة إسناد المهمة (وفق الصلاحيات المعتمدة)</span>
                </h4>
                <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  المسؤول الحالي: <strong>{task.assignedUserName ?? "غير مسند"}</strong> · يجب أن يكون المستخدم الجديد نشطاً ويملك الصلاحية المطلوبة (إعادة الإسناد لا تمنح صلاحية أمنية جديدة).
                </p>
                <div className="space-y-2">
                  <select
                    aria-label="اختيار المستخدم الجديد للمهمة"
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="w-full rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    {actors.map((a) => (
                      <option key={a.userId} value={a.userId}>
                        {a.fullName} — {a.roleNameAr}
                        {a.status !== "active" ? " (معطل)" : ""}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={reassignReason}
                    onChange={(e) => setReassignReason(e.target.value)}
                    placeholder="سبب إعادة الإسناد (إلزامي للتوثيق والتدقيق)..."
                    required
                    minLength={4}
                    className="w-full rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#171412] px-4 py-2 text-xs font-bold text-white hover:bg-[#221E1B] disabled:opacity-50 dark:bg-[#B87A3D]"
                  >
                    تأكيد إعادة الإسناد وتوثيق السجل
                  </button>
                </div>
              </form>
            )}

          {/* Update Coordination Schedule & Priority (Section 17 — Scenario 18) */}
          {permissions.canEditSchedules &&
            task.status !== "COMPLETED" &&
            task.status !== "CANCELLED" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onUpdateSchedule({
                    taskId: task.taskId,
                    dueAt: schedDueDate ? new Date(schedDueDate).toISOString() : null,
                    priority: schedPriority,
                    reasonAr: schedReason,
                  });
                  setSchedReason("");
                }}
                className="space-y-2.5 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40"
              >
                <h4 className="flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-100">
                  <CalendarClock className="h-4 w-4 text-[#B87A3D]" />
                  <span>تعديل الموعد المستهدف وأولوية المتابعة</span>
                </h4>
                <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  يُحفظ التاريخ السابق في السجل ولا يُعدّل تلقائياً موعد تسليم العميل أو أزمنة المحطات المرجعية.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="datetime-local"
                    aria-label="الموعد المستهدف الجديد"
                    value={schedDueDate}
                    onChange={(e) => setSchedDueDate(e.target.value)}
                    className="rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 font-mono text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  />
                  <select
                    aria-label="أولوية المتابعة"
                    value={schedPriority}
                    onChange={(e) =>
                      setSchedPriority(e.target.value as WorkflowPriority)
                    }
                    className="rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    {(["urgent", "high", "normal", "low"] as const).map((p) => (
                      <option key={p} value={p}>
                        الأولوية: {WORKFLOW_PRIORITY_META[p].labelAr}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={schedReason}
                  onChange={(e) => setSchedReason(e.target.value)}
                  placeholder="سبب تعديل الموعد أو الأولوية (إلزامي)..."
                  required
                  minLength={4}
                  className="w-full rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[#B87A3D] px-4 py-2 text-xs font-bold text-white hover:bg-[#99612B] disabled:opacity-50"
                >
                  حفظ تعديل الموعد والأولوية
                </button>
              </form>
            )}

          {/* Escalation & Follow-Up (Section 24 — Simulated Internal Only) */}
          {permissions.canEscalate && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/20">
              <h4 className="flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200">
                <BellRing className="h-4 w-4 text-amber-700" />
                <span>المتابعة والتصعيد الداخلي (متوافق مع الشاشة 19 — دون إرسال خارجي)</span>
              </h4>
              <input
                type="text"
                value={escMessage}
                onChange={(e) => setEscMessage(e.target.value)}
                placeholder="رسالة المتابعة أو التصعيد الاختيارية..."
                className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onEscalate({
                      taskId: task.taskId,
                      mode: "FOLLOWUP",
                      messageAr: escMessage,
                    });
                    setEscMessage("");
                  }}
                  className="rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100 dark:bg-stone-900 dark:text-amber-200"
                >
                  طلب متابعة
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onEscalate({
                      taskId: task.taskId,
                      mode: "ESCALATE",
                      recipientUserId: "USR-FM-001",
                      messageAr: escMessage,
                    });
                    setEscMessage("");
                  }}
                  className="rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800"
                >
                  تصعيد للمسؤول (مدير المصنع)
                </button>
              </div>
            </div>
          )}

          {/* Coordination Notes */}
          <div className="space-y-2 rounded-xl border border-[#E6DDD1] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-950/40">
            <h4 className="flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-100">
              <MessageSquarePlus className="h-4 w-4 text-[#0E6B4E]" />
              <span>ملاحظات التنسيق ({task.coordinationNotes.length})</span>
            </h4>
            {permissions.canAddCoordinationNote && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!noteText.trim()) return;
                  await onAddNote(task.taskId, noteText);
                  setNoteText("");
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="أضف ملاحظة تنسيقية موثقة..."
                  className="flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={busy || noteText.trim().length < 3}
                  className="rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  إضافة
                </button>
              </form>
            )}
            {task.coordinationNotes.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {task.coordinationNotes.map((n) => (
                  <div
                    key={n.noteId}
                    className="rounded-lg bg-[#FAF8F5] p-2 dark:bg-stone-800/60"
                  >
                    <p className="font-semibold text-[#171412] dark:text-stone-100">
                      {n.text}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#5C534B] dark:text-stone-400">
                      {n.authorName} ({n.authorRoleAr}) ·{" "}
                      {formatRiyadhWorkflowDateTime(n.createdAt)}
                    </p>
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

// ============================================================================
// 3. BLOCKER DETAILS & VERIFIED RESOLUTION DRAWER (Sections 20-22)
// ============================================================================

export function WorkflowBlockerDrawer({
  blocker,
  permissions,
  busy,
  onClose,
  onResolveBlocker,
}: {
  blocker: WorkflowBlockerDto | null;
  permissions: WorkflowRolePermissions;
  busy: boolean;
  onClose: () => void;
  onResolveBlocker: (blockerId: string, noteAr: string) => Promise<void>;
}) {
  const [noteAr, setNoteAr] = useState("");

  useEffect(() => {
    setNoteAr("");
  }, [blocker]);

  useEffect(() => {
    if (!blocker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blocker, onClose]);

  if (!blocker) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل المانع ${blocker.blockerId}`}
    >
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl dark:bg-stone-900">
        <div className="flex items-start justify-between gap-3 border-b border-[#E6DDD1] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span dir="ltr" className="font-mono text-xs font-bold text-rose-700 dark:text-rose-400">
                {blocker.blockerId}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  WORKFLOW_BLOCKER_SCOPE_META[blocker.scope].badgeClass
                }`}
              >
                {WORKFLOW_BLOCKER_SCOPE_META[blocker.scope].labelAr}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  WORKFLOW_BLOCKER_SEVERITY_META[blocker.severity].badgeClass
                }`}
              >
                {WORKFLOW_BLOCKER_SEVERITY_META[blocker.severity].labelAr}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  WORKFLOW_BLOCKER_STATUS_META[blocker.status].badgeClass
                }`}
              >
                {WORKFLOW_BLOCKER_STATUS_META[blocker.status].labelAr}
              </span>
            </div>
            <h3 className="mt-1.5 text-base font-bold text-[#171412] dark:text-white">
              {blocker.titleAr}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق درج المانع"
            className="rounded-xl p-1.5 text-[#5C534B] hover:bg-[#E6DDD1] dark:text-stone-400 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/50">
            <p className="font-bold text-[#171412] dark:text-stone-100">
              سبب ظهور المانع وتفاصيله:
            </p>
            <p className="mt-1 leading-relaxed text-[#5C534B] dark:text-stone-300">
              {blocker.reasonAr}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[#E6DDD1] p-2.5 dark:border-stone-800">
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                الطلب / الكيان المتأثر
              </span>
              <p dir="ltr" className="mt-0.5 font-mono font-bold text-[#171412] dark:text-stone-100">
                {blocker.commercialOrderId} · {blocker.affectedEntityId}
              </p>
            </div>
            <div className="rounded-xl border border-[#E6DDD1] p-2.5 dark:border-stone-800">
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                المسؤول عن المعالجة
              </span>
              <p className="mt-0.5 font-bold text-[#171412] dark:text-stone-100">
                {blocker.responsibleUserName ??
                  WORKFLOW_ROLE_PERMISSIONS[blocker.responsibleRole].titleAr}
              </p>
            </div>
            <div className="rounded-xl border border-[#E6DDD1] p-2.5 dark:border-stone-800">
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                القاعدة أو الحدث الكاشف
              </span>
              <p className="mt-0.5 font-semibold text-[#171412] dark:text-stone-100">
                {blocker.detectedByRuleAr}
              </p>
            </div>
            <div className="rounded-xl border border-[#E6DDD1] p-2.5 dark:border-stone-800">
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                وقت الظهور / العمر
              </span>
              <p className="mt-0.5 font-semibold text-[#171412] dark:text-stone-100">
                {formatRiyadhWorkflowDateTime(blocker.createdAt)} (
                <span dir="ltr" className="font-mono">
                  {blocker.ageHours}h
                </span>
                )
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/30">
            <p className="font-bold text-amber-950 dark:text-amber-200">
              نطاق تأثير المانع:
            </p>
            <p className="mt-1 text-amber-900 dark:text-amber-300">
              {blocker.affectedUnitsSummaryAr}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <p className="font-bold text-emerald-950 dark:text-emerald-200">
              الإجراء المقترح والشاشة المسؤولة:
            </p>
            <p className="mt-1 text-emerald-900 dark:text-emerald-300">
              {blocker.proposedActionAr}
            </p>
            <Link
              href={blocker.targetHref}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B563E]"
            >
              <span>الانتقال إلى الشاشة المختصة ({blocker.targetScreenCode})</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          {blocker.status === "RESOLVED" ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/50">
              <p className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4" />
                <span>تمت معالجة المانع (التاريخ محفوظ)</span>
              </p>
              <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                {blocker.resolutionNoteAr}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                تاريخ الإنهاء: {formatRiyadhWorkflowDateTime(blocker.resolvedAt)}
              </p>
            </div>
          ) : permissions.canResolveBlockers ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onResolveBlocker(blocker.blockerId, noteAr);
              }}
              className="space-y-2 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-800/40"
            >
              <p className="font-bold text-[#171412] dark:text-stone-100">
                التحقق من إنهاء المانع (يتطلب استيفاء الشرط الحقيقي أولاً)
              </p>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                لن يقبل النظام إغلاق مانع نقص المواد بوجود توريد مرتقب غير مستلم، ولا رفع حجز السداد بوجود رصيد متبقٍ.
              </p>
              <input
                type="text"
                value={noteAr}
                onChange={(e) => setNoteAr(e.target.value)}
                placeholder="ملاحظة توثيق إنهاء المانع..."
                className="w-full rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#171412] px-4 py-2 text-xs font-bold text-white hover:bg-[#221E1B] disabled:opacity-50 dark:bg-[#B87A3D]"
              >
                التحقق وإنهاء المانع
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. WORKFLOW DEFINITION VERSION INSPECTOR MODAL (Section 32)
// ============================================================================

export function WorkflowVersionsModal({
  open,
  definitions,
  onClose,
}: {
  open: boolean;
  definitions: WorkflowDefinitionDto[];
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إصدارات تعريف سير العمل"
    >
      <div className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between border-b border-[#E6DDD1] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <GitCommit className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h3 className="text-base font-bold text-[#171412] dark:text-white">
                إصدارات تعريف سير العمل (للعرض التوثيقي فقط)
              </h3>
              <p className="text-xs text-[#5C534B] dark:text-stone-400">
                فصل تام بين تعريف العملية ومثيل كل طلب — لا تتغير الطلبات التاريخية صامتاً عند تحديث الإصدار.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الإصدارات"
            className="rounded-xl p-1.5 hover:bg-[#E6DDD1] dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[68vh] space-y-3 overflow-y-auto p-5 text-xs">
          {definitions.map((def) => (
            <div
              key={def.workflowDefinitionId}
              className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-4 dark:border-stone-800 dark:bg-stone-800/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-mono text-sm font-bold text-[#171412] dark:text-white">
                    {def.workflowDefinitionId} · v{def.version}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      def.status === "PUBLISHED"
                        ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                        : "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200"
                    }`}
                  >
                    {def.status === "PUBLISHED" ? "الإصدار المنشور النشط" : "أرشيف تاريخي"}
                  </span>
                </div>
                <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                  تاريخ السريان: {formatRiyadhWorkflowDateTime(def.effectiveAt)}
                </span>
              </div>
              <p className="mt-1.5 font-semibold text-[#171412] dark:text-stone-200">
                {def.name}
              </p>
              {def.notesAr && (
                <p className="mt-1 text-[#5C534B] dark:text-stone-400">
                  {def.notesAr}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {def.stages.map((st) => (
                  <span
                    key={st.stageCode}
                    className="rounded-lg border border-[#E3D9CB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                  >
                    {st.order}. {st.shortTitleAr}
                  </span>
                ))}
              </div>
            </div>
          ))}

          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
            <span className="text-amber-950 dark:text-amber-200">
              تعديل القواعد والمدد المرجعية ومسارات المحطات يتم حصراً بحوكمة إصدارات من الشاشة 17.
            </span>
            <Link
              href="/rules"
              className="shrink-0 font-bold text-[#0E6B4E] underline dark:text-emerald-400"
            >
              فتح القواعد (17)
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. JSON EXPORT & VALIDATED NON-DUPLICATING IMPORT MODAL (Section 44)
// ============================================================================

export function WorkflowJsonModal({
  open,
  busy,
  lastImportReport,
  onClose,
  onExport,
  onImport,
}: {
  open: boolean;
  busy: boolean;
  lastImportReport: WorkflowImportValidationReport | null;
  onClose: () => void;
  onExport: () => void;
  onImport: (rawJson: string) => Promise<void>;
}) {
  const [rawJson, setRawJson] = useState("");

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawJson(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="استيراد وتصدير بيانات سير العمل JSON"
    >
      <div className="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between border-b border-[#E6DDD1] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h3 className="text-base font-bold text-[#171412] dark:text-white">
                تصدير واستيراد بيانات سير العمل (JSON)
              </h3>
              <p className="text-xs text-[#5C534B] dark:text-stone-400">
                يتحقق من صحة المخطط، منع تكرار المهام والأحداث، وكشف التبعيات الدائرية والانتقالات غير المنطقية دون الكتابة فوق التاريخ.
              </p>
            </div>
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
              <p className="font-bold text-[#171412] dark:text-stone-100">
                تصدير بيانات سير العمل الكاملة
              </p>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                يشمل schemaVersion، التعريفات، المثيلات، المراحل، المهام، الاعتمادات، الموانع، وسجل الأحداث.
              </p>
            </div>
            <button
              type="button"
              onClick={onExport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E]"
            >
              <Download className="h-4 w-4" />
              <span>تصدير بيانات سير العمل</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="wf-import-textarea"
                className="font-bold text-[#171412] dark:text-stone-100"
              >
                استيراد بيانات سير العمل (ملف أو لصق JSON):
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
                <Upload className="h-3.5 w-3.5" />
                <span>اختيار ملف JSON</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              id="wf-import-textarea"
              rows={7}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              dir="ltr"
              placeholder='{"schemaVersion": "25.1.0", "workflowInstances": [...], "tasks": [...], "events": [...]}'
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 font-mono text-xs text-[#171412] outline-none focus:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
            />
            <button
              type="button"
              disabled={busy || !rawJson.trim()}
              onClick={() => onImport(rawJson)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2 text-xs font-bold text-white hover:bg-[#221E1B] disabled:opacity-50 dark:bg-[#B87A3D]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>التحقق واستيراد البيانات</span>
            </button>
          </div>

          {lastImportReport && (
            <div
              className={`rounded-xl border p-3.5 ${
                lastImportReport.valid
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
              }`}
            >
              <p className="font-bold">
                {lastImportReport.valid
                  ? "تقرير الاستيراد: تم التحقق بنجاح دون تكرار أو تعديل للسجل الأصلي"
                  : "تقرير الاستيراد: رُصدت أخطاء تحقق — لم تُعدّل البيانات"}
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                <span>طلبات جديدة: {lastImportReport.importedInstances}</span>
                <span>مهام جديدة: {lastImportReport.importedTasks}</span>
                <span>أحداث جديدة: {lastImportReport.importedEvents}</span>
                <span>تخطي مكرر: {lastImportReport.skippedDuplicates}</span>
                <span>تعارضات: {lastImportReport.conflicts.length}</span>
                <span>أخطاء: {lastImportReport.errors.length}</span>
              </div>
              {lastImportReport.errors.length > 0 && (
                <ul className="mt-2 list-inside list-disc space-y-1 text-rose-800 dark:text-rose-300">
                  {lastImportReport.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
              {lastImportReport.warnings.length > 0 && (
                <ul className="mt-2 list-inside list-disc space-y-1 text-amber-900 dark:text-amber-300">
                  {lastImportReport.warnings.slice(0, 4).map((w, i) => (
                    <li key={i}>{w}</li>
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
