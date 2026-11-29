"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FileJson,
  FlaskConical,
  GitBranch,
  GitCommit,
  History,
  Inbox,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
  type SindeanKpiTone,
} from "@/components/ui";
import {
  WORKFLOW_BLOCKER_CATEGORY_META,
  WORKFLOW_BLOCKER_SCOPE_META,
  WORKFLOW_BLOCKER_SEVERITY_META,
  WORKFLOW_BLOCKER_STATUS_META,
  WORKFLOW_DEPARTMENT_META,
  WORKFLOW_DEPARTMENTS_ORDER,
  WORKFLOW_GOVERNANCE_NOTICE_AR,
  WORKFLOW_ORDER_STATUS_META,
  WORKFLOW_PHILOSOPHY_AR,
  WORKFLOW_PRIORITY_META,
  WORKFLOW_ROLE_PERMISSIONS,
  WORKFLOW_SIMULATION_BANNER_AR,
  WORKFLOW_STAGE_NODES,
  WORKFLOW_TASK_STATUS_META,
  WORKFLOW_TASK_TYPE_LABELS,
} from "@/domain/workflow/config";
import {
  buildWorkflowExportPayload,
  formatRiyadhWorkflowDateTime,
} from "@/domain/workflow/engine";
import type {
  WorkflowBlockerCategory,
  WorkflowBlockerScope,
  WorkflowBlockerStatus,
  WorkflowDepartmentCode,
  WorkflowImportValidationReport,
  WorkflowPriority,
  WorkflowRoleKey,
  WorkflowSimulationEventKind,
  WorkflowTabKey,
  WorkflowTaskStatus,
  WorkflowWorkspaceResponse,
} from "@/domain/workflow/types";
import type { WorkflowActionResult } from "@/lib/db/workflow-service";
import { OrderWorkflowExplorer } from "./OrderWorkflowExplorer";
import {
  WorkflowAnalyticsCharts,
  WorkflowBlockerDrawer,
  WorkflowJsonModal,
  WorkflowTaskDrawer,
  WorkflowVersionsModal,
} from "./WorkflowChartsAndModals";
import { WorkflowProcessMap } from "./WorkflowProcessMap";

interface WorkflowWorkspaceClientProps {
  initialWorkspace: WorkflowWorkspaceResponse;
  initialTab?: WorkflowTabKey;
  initialOrderCode?: string | null;
  initialDemoMode?: boolean;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

export function WorkflowWorkspaceClient({
  initialWorkspace,
  initialTab = "overview",
  initialOrderCode = "ORD-2026-0042",
  initialDemoMode = false,
}: WorkflowWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<WorkflowWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<WorkflowRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<WorkflowTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [demoPanelOpen, setDemoPanelOpen] = useState(initialDemoMode);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Global search & selected order
  const [globalSearch, setGlobalSearch] = useState("");
  const [selectedOrderCode, setSelectedOrderCode] = useState<string>(
    initialOrderCode ||
      initialWorkspace.instances[0]?.commercialOrderId ||
      "ORD-2026-0042"
  );

  // Overview filter
  const [overviewFilter, setOverviewFilter] = useState<
    "ALL" | "SMOOTH" | "INTERVENTION" | "AWAITING_RELEASE" | "DELIVERY_HOLD"
  >("ALL");

  // Tasks Center & My Work Inbox filters
  const [taskViewMode, setTaskViewMode] = useState<"all" | "my_inbox">("all");
  const [taskDeptFilter, setTaskDeptFilter] = useState<
    WorkflowDepartmentCode | "ALL"
  >("ALL");
  const [taskStatusFilter, setTaskStatusFilter] = useState<
    WorkflowTaskStatus | "OPEN" | "ALL"
  >("OPEN");
  const [taskOverdueOnly, setTaskOverdueOnly] = useState(false);
  const [taskPriorityFilter, setTaskPriorityFilter] = useState<
    WorkflowPriority | "ALL"
  >("ALL");

  // Blockers Center filters
  const [blockerCatFilter, setBlockerCatFilter] = useState<
    WorkflowBlockerCategory | "ALL"
  >("ALL");
  const [blockerScopeFilter, setBlockerScopeFilter] = useState<
    WorkflowBlockerScope | "ALL"
  >("ALL");
  const [blockerStatusFilter, setBlockerStatusFilter] = useState<
    WorkflowBlockerStatus | "ACTIVE" | "ALL"
  >("ACTIVE");

  // History filters
  const [historyOrderFilter, setHistoryOrderFilter] = useState<string>("ALL");

  // Drawers & Modals
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedBlockerId, setSelectedBlockerId] = useState<string | null>(null);
  const [versionsModalOpen, setVersionsModalOpen] = useState(false);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [lastImportReport, setLastImportReport] =
    useState<WorkflowImportValidationReport | null>(null);

  // Demo simulation order selector
  const [simTargetOrder, setSimTargetOrder] = useState<string>("ORD-2026-0042");

  const pushToast = useCallback((kind: ToastItem["kind"], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  // Deterministic live clock initialized from server generatedAt
  const [clockIso, setClockIso] = useState(initialWorkspace.generatedAt);
  useEffect(() => {
    const timer = setInterval(() => {
      setClockIso(new Date().toISOString());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  // Close popovers on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setVersionsModalOpen(false);
        setJsonModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectedOrder = useMemo(() => {
    return (
      workspace.instances.find(
        (i) => i.commercialOrderId === selectedOrderCode
      ) ??
      workspace.instances[0] ??
      null
    );
  }, [workspace.instances, selectedOrderCode]);

  const selectedTask = useMemo(
    () =>
      selectedTaskId
        ? workspace.tasks.find((t) => t.taskId === selectedTaskId) ?? null
        : null,
    [workspace.tasks, selectedTaskId]
  );

  const selectedBlocker = useMemo(
    () =>
      selectedBlockerId
        ? workspace.blockers.find((b) => b.blockerId === selectedBlockerId) ??
          null
        : null,
    [workspace.blockers, selectedBlockerId]
  );

  // Role switching via real server GET /api/workflow?role=...
  const handleSwitchRole = async (nextRole: WorkflowRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/workflow?role=${encodeURIComponent(nextRole)}`);
      const data = (await res.json()) as WorkflowWorkspaceResponse;
      if (!res.ok) throw new Error("تعذر تبديل الدور.");
      setRole(nextRole);
      setWorkspace(data);
      setSelectedTaskId(null);
      setSelectedBlockerId(null);
      pushToast(
        "success",
        `تم تبديل العرض التشغيلي إلى دور «${WORKFLOW_ROLE_PERMISSIONS[nextRole].titleAr}».`
      );
    } catch {
      pushToast("error", "تعذر تحميل بيانات الدور المطلوب.");
    } finally {
      setBusy(false);
    }
  };

  // Generic POST /api/workflow/actions executor
  const runAction = async (
    body: Record<string, unknown>
  ): Promise<WorkflowActionResult | null> => {
    setBusy(true);
    try {
      const res = await fetch("/api/workflow/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, role }),
      });
      const data = (await res.json()) as WorkflowActionResult & {
        error?: string;
      };
      if (!res.ok) {
        pushToast("error", data.error ?? "تعذر تنفيذ الإجراء المطلوب.");
        return null;
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
      }
      if (data.messageAr) {
        pushToast(data.ok ? "success" : "warn", data.messageAr);
      }
      return data;
    } catch {
      pushToast("error", "تعذر الاتصال بخادم سير العمل.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleOpenOrder = (orderCode: string) => {
    setSelectedOrderCode(orderCode);
    setActiveTab("map");
  };

  // Filtered overview orders
  const filteredInstances = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return workspace.instances.filter((inst) => {
      if (q) {
        const hay = `${inst.commercialOrderId} ${inst.customerName} ${inst.distributorName ?? ""} ${inst.salesRepName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (overviewFilter === "SMOOTH") {
        return !inst.needsIntervention && inst.overallStatus !== "DELIVERED";
      }
      if (overviewFilter === "INTERVENTION") {
        return inst.needsIntervention;
      }
      if (overviewFilter === "AWAITING_RELEASE") {
        return inst.overallStatus === "APPROVED";
      }
      if (overviewFilter === "DELIVERY_HOLD") {
        return (
          inst.totalDoors > 0 &&
          inst.readyDoors >= inst.totalDoors &&
          !inst.deliveryEligibility.eligibleForDelivery
        );
      }
      return true;
    });
  }, [workspace.instances, globalSearch, overviewFilter]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    const myUserId = workspace.actingPermissions.defaultActorId;
    return workspace.tasks.filter((t) => {
      if (taskViewMode === "my_inbox") {
        if (t.assignedUserId !== myUserId && t.assignedRole !== role) {
          return false;
        }
      }
      if (taskDeptFilter !== "ALL" && t.departmentCode !== taskDeptFilter) {
        return false;
      }
      if (taskStatusFilter === "OPEN") {
        if (!WORKFLOW_TASK_STATUS_META[t.status].isOpen) return false;
      } else if (taskStatusFilter !== "ALL" && t.status !== taskStatusFilter) {
        return false;
      }
      if (taskOverdueOnly && !t.isOverdue) return false;
      if (taskPriorityFilter !== "ALL" && t.priority !== taskPriorityFilter) {
        return false;
      }
      if (q) {
        const hay = `${t.taskId} ${t.commercialOrderId} ${t.title} ${t.assignedUserName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    workspace.tasks,
    workspace.actingPermissions.defaultActorId,
    role,
    taskViewMode,
    taskDeptFilter,
    taskStatusFilter,
    taskOverdueOnly,
    taskPriorityFilter,
    globalSearch,
  ]);

  // My Work Inbox 5 Buckets (Section 15)
  const myInboxBuckets = useMemo(() => {
    const myUserId = workspace.actingPermissions.defaultActorId;
    const mine = workspace.tasks.filter(
      (t) => t.assignedUserId === myUserId || t.assignedRole === role
    );
    return {
      actionNow: mine.filter(
        (t) =>
          (t.status === "READY" || t.status === "NEW" || t.status === "REASSIGNED") &&
          t.canStartNow
      ),
      waitingDep: mine.filter(
        (t) => t.status === "WAITING_DEPENDENCY" || !t.canStartNow
      ),
      overdue: mine.filter(
        (t) => WORKFLOW_TASK_STATUS_META[t.status].isOpen && t.isOverdue
      ),
      inProgress: mine.filter((t) => t.status === "IN_PROGRESS"),
      recentlyCompleted: mine.filter((t) => t.status === "COMPLETED").slice(0, 5),
    };
  }, [workspace.tasks, workspace.actingPermissions.defaultActorId, role]);

  // Filtered blockers
  const filteredBlockers = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return workspace.blockers.filter((b) => {
      if (blockerCatFilter !== "ALL" && b.category !== blockerCatFilter) {
        return false;
      }
      if (blockerScopeFilter !== "ALL" && b.scope !== blockerScopeFilter) {
        return false;
      }
      if (blockerStatusFilter === "ACTIVE") {
        if (b.status === "RESOLVED") return false;
      } else if (
        blockerStatusFilter !== "ALL" &&
        b.status !== blockerStatusFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${b.blockerId} ${b.commercialOrderId} ${b.titleAr} ${b.reasonAr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    workspace.blockers,
    blockerCatFilter,
    blockerScopeFilter,
    blockerStatusFilter,
    globalSearch,
  ]);

  // Filtered events timeline
  const filteredEvents = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return workspace.events.filter((ev) => {
      if (
        historyOrderFilter !== "ALL" &&
        ev.commercialOrderId !== historyOrderFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${ev.eventId} ${ev.commercialOrderId} ${ev.titleAr} ${ev.actorNameSnapshot} ${ev.reasonAr ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workspace.events, historyOrderFilter, globalSearch]);

  // Export JSON handler (Section 44)
  const handleExportJson = () => {
    const payload = buildWorkflowExportPayload(workspace);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-workflow-25-${workspace.generatedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast("success", "تم تصدير حزمة بيانات سير العمل بصيغة JSON.");
  };

  // 10 Executive KPI Cards (Section 7 — 100% derived + clickable cross-filter!)
  const executiveKpis = useMemo(
    () => [
      {
        id: "active",
        label: "طلبات سير العمل النشط",
        value: workspace.metrics.activeWorkflowOrders,
        accent: "border-[#E3D9CB] bg-white dark:border-stone-800 dark:bg-stone-900",
        valClass: "text-[#171412] dark:text-white",
        onClick: () => {
          setOverviewFilter("ALL");
          setActiveTab("overview");
        },
      },
      {
        id: "smooth",
        label: "تسير بصورة طبيعية",
        value: workspace.metrics.smoothFlowOrders,
        accent: "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20",
        valClass: "text-[#0E6B4E] dark:text-emerald-400",
        onClick: () => {
          setOverviewFilter("SMOOTH");
          setActiveTab("overview");
        },
      },
      {
        id: "intervention",
        label: "طلبات تحتاج تدخلاً",
        value: workspace.metrics.interventionNeededOrders,
        accent: "border-rose-200 bg-rose-50/50 dark:border-rose-900/50 dark:bg-rose-950/20",
        valClass: "text-rose-700 dark:text-rose-400",
        onClick: () => {
          setOverviewFilter("INTERVENTION");
          setActiveTab("overview");
        },
      },
      {
        id: "open_tasks",
        label: "المهام المفتوحة",
        value: workspace.metrics.openTasksCount,
        accent: "border-sky-200 bg-sky-50/50 dark:border-sky-900/50 dark:bg-sky-950/20",
        valClass: "text-sky-900 dark:text-sky-300",
        onClick: () => {
          setTaskViewMode("all");
          setTaskStatusFilter("OPEN");
          setTaskOverdueOnly(false);
          setTaskDeptFilter("ALL");
          setActiveTab("tasks");
        },
      },
      {
        id: "overdue_tasks",
        label: "المهام المتأخرة",
        value: workspace.metrics.overdueTasksCount,
        accent: "border-orange-300 bg-orange-50/60 dark:border-orange-900/60 dark:bg-orange-950/30",
        valClass: "text-orange-800 dark:text-orange-300",
        onClick: () => {
          setTaskViewMode("all");
          setTaskStatusFilter("OPEN");
          setTaskOverdueOnly(true);
          setTaskDeptFilter("ALL");
          setActiveTab("tasks");
        },
      },
      {
        id: "pending_approvals",
        label: "الموافقات المعلقة",
        value: workspace.metrics.pendingApprovalsCount,
        accent: "border-amber-300 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20",
        valClass: "text-amber-900 dark:text-amber-300",
        onClick: () => {
          setTaskViewMode("all");
          setTaskDeptFilter("FACTORY_MANAGEMENT");
          setTaskStatusFilter("OPEN");
          setTaskOverdueOnly(false);
          setActiveTab("tasks");
        },
      },
      {
        id: "awaiting_release",
        label: "بانتظار إطلاق الإنتاج",
        value: workspace.metrics.awaitingProductionReleaseCount,
        accent: "border-indigo-200 bg-indigo-50/50 dark:border-indigo-900/50 dark:bg-indigo-950/20",
        valClass: "text-indigo-900 dark:text-indigo-300",
        onClick: () => {
          setOverviewFilter("AWAITING_RELEASE");
          setActiveTab("overview");
        },
      },
      {
        id: "material_stopped",
        label: "متوقفة بسبب المواد",
        value: workspace.metrics.materialShortageStoppedCount,
        accent: "border-teal-300 bg-teal-50/60 dark:border-teal-900/50 dark:bg-teal-950/20",
        valClass: "text-teal-900 dark:text-teal-300",
        onClick: () => {
          setBlockerCatFilter("MATERIAL_SHORTAGE");
          setBlockerStatusFilter("ACTIVE");
          setActiveTab("blockers");
        },
      },
      {
        id: "quality_rework",
        label: "جودة أو إعادة عمل معلقة",
        value: workspace.metrics.qualityOrReworkPendingCount,
        accent: "border-purple-200 bg-purple-50/50 dark:border-purple-900/50 dark:bg-purple-950/20",
        valClass: "text-purple-900 dark:text-purple-300",
        onClick: () => {
          setTaskViewMode("all");
          setTaskDeptFilter("QUALITY");
          setTaskStatusFilter("OPEN");
          setActiveTab("tasks");
        },
      },
      {
        id: "ready_awaiting_delivery",
        label: "جاهزة بانتظار شروط التسليم",
        value: workspace.metrics.readyAwaitingDeliveryTermsCount,
        accent: "border-rose-300 bg-rose-50/60 dark:border-rose-900/50 dark:bg-rose-950/25",
        valClass: "text-rose-900 dark:text-rose-300",
        onClick: () => {
          setBlockerCatFilter("PAYMENT_HOLD");
          setBlockerStatusFilter("ACTIVE");
          setActiveTab("blockers");
        },
      },
    ],
    [workspace.metrics]
  );

  const perms = workspace.actingPermissions;

  return (
    <SindeanAppShell
      activeNavId="workflow"
      breadcrumbs={[{ label: "سير العمل والمهام" }]}
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      headerBadge={
        <span
          data-testid="workflow-live-bridge-badge"
          className="hidden items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900 sm:inline-flex dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
          مزامنة حية
          {workspace.instances.filter((i) => i.source === "LIVE").length > 0 && (
            <span dir="ltr" className="font-mono">
              +{workspace.instances.filter((i) => i.source === "LIVE").length}
            </span>
          )}
        </span>
      }
      headerSearch={
        <div className="relative hidden xl:block">
          <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-[#5C534B]" />
          <input
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="بحث برقم الطلب، المهمة، المانع..."
            aria-label="البحث الشامل في سير العمل"
            className="h-9 w-52 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] pr-8 pl-3 text-xs text-[#171412] outline-none focus:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
          />
        </div>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        ariaLabel: "تبديل دور المستخدم الحالي",
        onChange: (next) => handleSwitchRole(next as WorkflowRoleKey),
        options: (Object.keys(WORKFLOW_ROLE_PERMISSIONS) as WorkflowRoleKey[]).map(
          (rk) => ({
            value: rk,
            labelAr: `${WORKFLOW_ROLE_PERMISSIONS[rk].titleAr} — ${WORKFLOW_ROLE_PERMISSIONS[rk].defaultActorName}`,
            shortLabelAr: WORKFLOW_ROLE_PERMISSIONS[rk].titleAr,
            actorName: WORKFLOW_ROLE_PERMISSIONS[rk].defaultActorName,
          })
        ),
      }}
      notifications={{
        localTitleAr: "تنبيهات سير العمل",
        scopeRole: role,
        localBadgeCount: workspace.internalNotifications.length,
        emptyLocalTextAr: "لا توجد تنبيهات نشطة.",
        localAlerts: workspace.internalNotifications.map((n) => ({
          id: n.id,
          titleAr: n.titleAr,
          subtitleAr: n.messageAr,
          severity: "warning" as const,
        })),
      }}
    >
      {/* Main Workspace Container */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-4 p-4 sm:p-5">
            {/* Screen Header & Primary Actions (Section 5) */}
            <SindeanPageHeader
              title="إدارة ومراقبة سير العمل"
              description="تابع انتقال الطلبات بين الأقسام، واعرف المهام المعلقة والموانع والمسؤوليات والإجراءات المطلوبة."
              notice={`«${WORKFLOW_PHILOSOPHY_AR}» — ${WORKFLOW_GOVERNANCE_NOTICE_AR}`}
              badges={
                <>
                  <SindeanStatusBadge tone="emerald">
                    {perms.titleAr}: {perms.defaultActorName}
                  </SindeanStatusBadge>
                  {workspace.historyWindow &&
                  workspace.historyWindow.archivedClosedInstances > 0 ? (
                    <span data-testid="workflow-archived-badge">
                      <SindeanStatusBadge tone="neutral">
                        أُرشف{" "}
                        <span className="font-mono" dir="ltr">
                          {workspace.historyWindow.archivedClosedInstances}
                        </span>{" "}
                        طلباً مغلقاً منذ أكثر من{" "}
                        <span className="font-mono" dir="ltr">
                          {workspace.historyWindow.terminalRetentionDays}
                        </span>{" "}
                        يوماً (متاح في سجل التدقيق والتقارير)
                      </SindeanStatusBadge>
                    </span>
                  ) : null}
                </>
              }
              actions={
                perms.canViewControlCenter ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab("map")}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                    >
                      <GitBranch className="h-3.5 w-3.5 text-[#0E6B4E]" />
                      <span>عرض خريطة العمليات</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTaskViewMode("my_inbox");
                        setActiveTab("tasks");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                    >
                      <Inbox className="h-3.5 w-3.5 text-[#B87A3D]" />
                      <span>مهامي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTaskViewMode("all");
                        setTaskOverdueOnly(true);
                        setTaskStatusFilter("OPEN");
                        setActiveTab("tasks");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>المهام المتأخرة ({workspace.metrics.overdueTasksCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("blockers")}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-bold text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>الموانع</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("history")}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>سجل الأحداث</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVersionsModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                    >
                      <GitCommit className="h-3.5 w-3.5" />
                      <span>v{workspace.activeDefinition.version}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction({ action: "REFRESH_LIVE_SYNC" })}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-bold hover:border-[#B87A3D] disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                      <span>تحديث</span>
                    </button>
                    {perms.canImportExportJson && (
                      <button
                        type="button"
                        onClick={() => setJsonModalOpen(true)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                      >
                        <FileJson className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        <span>استيراد/تصدير JSON</span>
                      </button>
                    )}
                    {perms.canRunDemoSimulation && (
                      <button
                        type="button"
                        onClick={() => setDemoPanelOpen((p) => !p)}
                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold transition cursor-pointer ${
                          demoPanelOpen
                            ? "bg-[#171412] text-white dark:bg-[#B87A3D]"
                            : "border border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
                        }`}
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        <span>أدوات المحاكاة</span>
                      </button>
                    )}
                  </>
                ) : undefined
              }
            />

            {/* STRICT SERVER-SIDE RBAC RESTRICTED ACCESS SCREEN (Station Worker / Distributor / Customer) */}
            {!perms.canViewControlCenter ? (
              <section className="rounded-2xl border border-rose-300 bg-white p-8 text-center shadow-xs dark:border-rose-900 dark:bg-stone-900">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  <Lock className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-lg font-extrabold text-[#171412] dark:text-white">
                  مركز إدارة سير العمل الداخلي غير متاح لدور «{perms.titleAr}»
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-sm text-[#5C534B] dark:text-stone-300">
                  {perms.scopeSummaryAr}
                </p>
                <p className="mt-2 text-xs text-[#5C534B] dark:text-stone-400">
                  تم التحقق من الصلاحيات على الخادم وحجب كافة بيانات الطلبات والمهام والموانع الداخلية بالكامل.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  {role === "station_worker" ? (
                    <Link
                      href="/station"
                      className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E]"
                    >
                      الانتقال إلى شاشة المحطة (11-station)
                    </Link>
                  ) : (
                    <>
                      <Link
                        href="/portal"
                        className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E]"
                      >
                        فتح بوابة الموزع والعميل (20-portal)
                      </Link>
                      <Link
                        href="/track?t=DEMO-VALID-0042&demo=1"
                        className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-4 py-2 text-xs font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        صفحة التتبع العامة (21-tracking)
                      </Link>
                    </>
                  )}
                </div>
              </section>
            ) : (
              <>
                {/* DEMO SIMULATION STUDIO PANEL (Section 43 — visible when ?demo=1 or toggled) */}
                {demoPanelOpen && perms.canRunDemoSimulation && (
                  <section className="rounded-2xl border-2 border-indigo-300 bg-indigo-50/70 p-4 shadow-xs dark:border-indigo-800 dark:bg-indigo-950/30">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <FlaskConical className="h-4 w-4 text-indigo-700 dark:text-indigo-300" />
                          <h2 className="text-sm font-extrabold text-indigo-950 dark:text-indigo-100">
                            لوحة أدوات المحاكاة التجريبية (Demo Scenario Controller)
                          </h2>
                        </div>
                        <p className="mt-1 text-xs text-indigo-900 dark:text-indigo-200">
                          {WORKFLOW_SIMULATION_BANNER_AR}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="الطلب المستهدف للمحاكاة"
                          value={simTargetOrder}
                          onChange={(e) => setSimTargetOrder(e.target.value)}
                          className="rounded-xl border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#171412] dark:border-indigo-700 dark:bg-stone-900 dark:text-stone-100"
                        >
                          {workspace.instances.map((i) => (
                            <option key={i.commercialOrderId} value={i.commercialOrderId}>
                              {i.commercialOrderId} ({WORKFLOW_ORDER_STATUS_META[i.overallStatus].labelAr})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction({ action: "RESET_DEMO_DATA" })}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-stone-900 dark:text-rose-300"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>إعادة ضبط بيانات المحاكاة</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(
                        [
                          {
                            kind: "COMPLETE_CORRECTION",
                            label: "محاكاة استكمال تصحيح (ORD-0039 → مراجعة)",
                            defaultOrd: "ORD-2026-0039",
                          },
                          {
                            kind: "RECORD_APPROVAL",
                            label: "محاكاة حدث اعتماد (ORD-0064 → معتمد)",
                            defaultOrd: "ORD-2026-0064",
                          },
                          {
                            kind: "CREATE_WORK_ORDER",
                            label: "محاكاة إنشاء أمر تشغيل (غير مطلق)",
                            defaultOrd: simTargetOrder,
                          },
                          {
                            kind: "SIMULATE_MATERIAL_SHORTAGE",
                            label: "محاكاة ظهور مانع مواد جزئي",
                            defaultOrd: "ORD-2026-0061",
                          },
                          {
                            kind: "SIMULATE_MATERIAL_RECEIPT_AND_RESOLVE",
                            label: "محاكاة استلام مواد وإنهاء مانع ORD-0051",
                            defaultOrd: "ORD-2026-0051",
                          },
                          {
                            kind: "SIMULATE_QC_PASS",
                            label: "محاكاة اجتياز جودة لباب (ORD-0042)",
                            defaultOrd: "ORD-2026-0042",
                          },
                          {
                            kind: "SIMULATE_QC_FAIL_REWORK",
                            label: "محاكاة فشل جودة وفتح إعادة عمل (ORD-0069)",
                            defaultOrd: "ORD-2026-0069",
                          },
                          {
                            kind: "SIMULATE_PAYMENT_PENDING",
                            label: "محاكاة دفعة معلقة (لا ترفع الحجز)",
                            defaultOrd: "ORD-2026-0058",
                          },
                          {
                            kind: "SIMULATE_PAYMENT_CONFIRMED",
                            label: "محاكاة تأكيد سداد ORD-0058 (رفع الحجز)",
                            defaultOrd: "ORD-2026-0058",
                          },
                        ] as Array<{
                          kind: WorkflowSimulationEventKind;
                          label: string;
                          defaultOrd: string;
                        }>
                      ).map((sim) => (
                        <button
                          key={sim.kind}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction({
                              action: "SIMULATE_EVENT",
                              simulationKind: sim.kind,
                              orderCode: sim.defaultOrd,
                            })
                          }
                          className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-950 hover:border-indigo-500 disabled:opacity-50 dark:border-indigo-800 dark:bg-stone-900 dark:text-indigo-200"
                        >
                          {sim.label}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* 10 DERIVED INTERACTIVE EXECUTIVE OVERVIEW KPIS (Section 7) */}
                <section
                  aria-label="مؤشرات النظرة العامة التنفيذية لسير العمل"
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
                >
                  {executiveKpis.map((kpi) => {
                    const toneMap: Record<string, SindeanKpiTone> = {
                      active: "neutral",
                      smooth: "emerald",
                      intervention: "danger",
                      open_tasks: "info",
                      overdue_tasks: "warning",
                      pending_approvals: "bronze",
                      awaiting_release: "info",
                      material_stopped: "teal",
                      quality_rework: "purple",
                      ready_awaiting_delivery: "danger",
                    };
                    return (
                      <SindeanKpiCard
                        key={kpi.id}
                        compact
                        label={kpi.label}
                        value={kpi.value}
                        tone={toneMap[kpi.id] ?? "neutral"}
                        onClick={kpi.onClick}
                      />
                    );
                  })}
                </section>

                {/* 5 INTERCONNECTED MAIN TABS (Single-Row Non-Wrapping Rail — Section 6) */}
                <SindeanTabsBar<WorkflowTabKey>
                  ariaLabel="تبويبات مركز سير العمل"
                  variant="emerald"
                  activeKey={activeTab}
                  onChange={setActiveTab}
                  items={[
                    {
                      key: "overview",
                      label: "1. النظرة العامة",
                      icon: <Activity className="h-4 w-4" />,
                    },
                    {
                      key: "map",
                      label: "2. خريطة سير العمل",
                      icon: <GitBranch className="h-4 w-4" />,
                    },
                    {
                      key: "tasks",
                      label: "3. مركز المهام",
                      badge: workspace.metrics.openTasksCount,
                      icon: <ClipboardList className="h-4 w-4" />,
                    },
                    {
                      key: "blockers",
                      label: "4. الموانع والتأخيرات",
                      badge: workspace.blockers.filter(
                        (b) => b.status !== "RESOLVED"
                      ).length,
                      badgeTone: "danger",
                      icon: <AlertOctagon className="h-4 w-4" />,
                    },
                    {
                      key: "history",
                      label: "5. سجل الانتقالات",
                      badge: workspace.events.length,
                      icon: <History className="h-4 w-4" />,
                    },
                  ]}
                />

                {/* TAB 1: EXECUTIVE OVERVIEW */}
                {activeTab === "overview" && (
                  <div className="space-y-4">
                    {/* Workflow SLA Performance Strip (Section 41) */}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      <SindeanKpiCard
                        compact
                        label="متوسط انتظار الموافقات"
                        value={
                          workspace.metrics.avgApprovalWaitHours !== null
                            ? `${workspace.metrics.avgApprovalWaitHours}h`
                            : "بيانات غير كافية"
                        }
                        monoValue={workspace.metrics.avgApprovalWaitHours !== null}
                      />
                      <SindeanKpiCard
                        compact
                        tone="emerald"
                        label="متوسط مدة المهام المكتملة"
                        value={
                          workspace.metrics.avgCompletedTaskHours !== null
                            ? `${workspace.metrics.avgCompletedTaskHours}h`
                            : "بيانات غير كافية"
                        }
                        monoValue={workspace.metrics.avgCompletedTaskHours !== null}
                      />
                      <SindeanKpiCard
                        compact
                        tone="bronze"
                        label="متوسط الانتقال بين المراحل"
                        value={
                          workspace.metrics.avgStageTransitionHours !== null
                            ? `${workspace.metrics.avgStageTransitionHours}h`
                            : "بيانات غير كافية"
                        }
                        monoValue={
                          workspace.metrics.avgStageTransitionHours !== null
                        }
                      />
                      <div className="flex flex-col justify-between rounded-2xl border border-[#E3D9CB] bg-white p-3 dark:border-[#2F2924] dark:bg-[#1B1815]">
                        <p className="text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                          أكثر قسم لديه مهام معلقة
                        </p>
                        <div className="mt-1.5 flex items-start justify-between gap-2">
                          <p className="text-xs font-extrabold leading-snug text-[#171412] sm:text-[13px] dark:text-white">
                            {workspace.metrics.topPendingDepartment
                              ? workspace.metrics.topPendingDepartment.labelAr
                              : "لا يوجد"}
                          </p>
                          {workspace.metrics.topPendingDepartment && (
                            <SindeanStatusBadge tone="bronze" size="xs" mono>
                              {workspace.metrics.topPendingDepartment.openCount}
                            </SindeanStatusBadge>
                          )}
                        </div>
                      </div>
                      <SindeanKpiCard
                        compact
                        label="إعادة الإسناد / التصعيدات"
                        value={`${workspace.metrics.reassignedTasksCount} / ${workspace.metrics.escalationsCount}`}
                      />
                    </div>

                    {/* Visual Analytics Charts (Section 42) */}
                    <WorkflowAnalyticsCharts
                      metrics={workspace.metrics}
                      onSelectCategory={(cat) => {
                        setBlockerCatFilter(cat);
                        setBlockerStatusFilter("ACTIVE");
                        setActiveTab("blockers");
                      }}
                      onSelectDepartment={(dept) => {
                        setTaskViewMode("all");
                        setTaskDeptFilter(dept);
                        setTaskStatusFilter("OPEN");
                        setTaskOverdueOnly(false);
                        setActiveTab("tasks");
                      }}
                    />

                    {/* Active Orders Monitoring Table */}
                    <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-[#171412] dark:text-white">
                            مراقبة جميع الطلبات ومراحلها والمسؤول عن الخطوة القادمة ({filteredInstances.length})
                          </h2>
                          <p className="text-xs text-[#5C534B] dark:text-stone-400">
                            انقر على أي طلب لفتح خريطته التفصيلية وفحص حالته العامة مقابل التنفيذ المتوازي.
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {(
                            [
                              { key: "ALL", label: "الكل" },
                              { key: "INTERVENTION", label: "تحتاج تدخلاً" },
                              { key: "SMOOTH", label: "طبيعية" },
                              { key: "AWAITING_RELEASE", label: "بانتظار الإطلاق" },
                              { key: "DELIVERY_HOLD", label: "مانع تسليم" },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.key}
                              type="button"
                              onClick={() => setOverviewFilter(f.key)}
                              className={`rounded-lg px-2.5 py-1 font-bold ${
                                overviewFilter === f.key
                                  ? "bg-[#171412] text-white dark:bg-[#B87A3D]"
                                  : "bg-[#F2EDE6] text-[#171412] dark:bg-stone-800 dark:text-stone-300"
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[780px] border-collapse text-right text-xs">
                          <thead>
                            <tr className="border-b border-[#E6DDD1] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/60 dark:text-stone-300">
                              <th className="px-3 py-2.5 font-bold">الطلب والعميل</th>
                              <th className="px-3 py-2.5 font-bold">المرحلة العامة والحالة</th>
                              <th className="px-3 py-2.5 font-bold">تقدم الأبواب</th>
                              <th className="px-3 py-2.5 font-bold">المسؤول عن الخطوة القادمة</th>
                              <th className="px-3 py-2.5 font-bold">الموانع / المهام</th>
                              <th className="px-3 py-2.5 font-bold">إجراء</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
                            {filteredInstances.map((inst) => {
                              const stageDef = WORKFLOW_STAGE_NODES.find(
                                (s) => s.stageCode === inst.currentMajorStage
                              );
                              const nextActor = inst.nextResponsibleActors[0];
                              return (
                                <tr
                                  key={inst.workflowInstanceId}
                                  className="hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40"
                                >
                                  <td className="px-3 py-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenOrder(inst.commercialOrderId)
                                      }
                                      dir="ltr"
                                      className="font-mono font-extrabold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                                    >
                                      {inst.commercialOrderId}
                                    </button>
                                    <p className="font-semibold text-[#171412] dark:text-stone-100">
                                      {inst.customerName}
                                    </p>
                                    <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                                      إصدار المسار v{inst.workflowDefinitionVersion}
                                    </p>
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <span
                                      className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                                        WORKFLOW_ORDER_STATUS_META[inst.overallStatus]
                                          .badgeClass
                                      }`}
                                    >
                                      {WORKFLOW_ORDER_STATUS_META[inst.overallStatus].labelAr}
                                    </span>
                                    <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                                      المرحلة: {stageDef?.titleAr}
                                    </p>
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <span dir="ltr" className="font-mono font-bold">
                                      {inst.readyDoors}/{inst.totalDoors}
                                    </span>
                                    {inst.reworkDoors > 0 && (
                                      <p className="text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                                        {inst.reworkDoors} إعادة عمل
                                      </p>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5">
                                    {nextActor ? (
                                      <div>
                                        <p className="font-bold text-[#171412] dark:text-stone-100">
                                          {nextActor.userName ?? nextActor.roleLabelAr}
                                        </p>
                                        <p className="line-clamp-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                                          {nextActor.nextActionAr}
                                        </p>
                                      </div>
                                    ) : (
                                      <span className="text-[#0E6B4E] dark:text-emerald-400">
                                        مكتمل
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <div className="flex flex-wrap gap-1">
                                      {inst.openBlockerCount > 0 && (
                                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                                          {inst.openBlockerCount} مانع
                                        </span>
                                      )}
                                      {inst.overdueTaskCount > 0 && (
                                        <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-900 dark:bg-orange-950/60 dark:text-orange-200">
                                          {inst.overdueTaskCount} متأخرة
                                        </span>
                                      )}
                                      {!inst.needsIntervention && (
                                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                                          طبيعي
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenOrder(inst.commercialOrderId)
                                      }
                                      className="rounded-lg bg-[#171412] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#B87A3D] dark:bg-[#B87A3D]"
                                    >
                                      استعراض المسار
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: INTERACTIVE PROCESS MAP + SWIMLANES + INTEGRATED ORDER WORKFLOW EXPLORER */}
                {activeTab === "map" && (
                  <div className="space-y-4">
                    <WorkflowProcessMap
                      definition={workspace.activeDefinition}
                      instances={workspace.instances}
                      tasks={workspace.tasks}
                      blockers={workspace.blockers}
                      selectedOrder={selectedOrder}
                      onSelectOrder={(code) => setSelectedOrderCode(code)}
                      onOpenTask={(t) => setSelectedTaskId(t.taskId)}
                      onFilterByDepartment={(dept) => {
                        setTaskViewMode("all");
                        setTaskDeptFilter(dept);
                        setTaskStatusFilter("OPEN");
                        setActiveTab("tasks");
                      }}
                    />

                    <OrderWorkflowExplorer
                      instances={workspace.instances}
                      selectedOrder={selectedOrder}
                      tasks={workspace.tasks}
                      blockers={workspace.blockers}
                      events={workspace.events}
                      onSelectOrder={(code) => setSelectedOrderCode(code)}
                      onOpenTask={(t) => setSelectedTaskId(t.taskId)}
                      onOpenBlocker={(b) => setSelectedBlockerId(b.blockerId)}
                      onValidateTransition={async (orderCode, target, doorCode) => {
                        const res = await runAction({
                          action: "VALIDATE_TRANSITION",
                          orderCode,
                          requestedTarget: target,
                          targetDoorCode: doorCode,
                        });
                        return res?.transitionValidation ?? null;
                      }}
                      busy={busy}
                    />
                  </div>
                )}

                {/* TAB 3: TASKS CENTER & MY WORK INBOX (Sections 13-18) */}
                {activeTab === "tasks" && (
                  <div className="space-y-4">
                    {/* Task Center Controls & My Inbox Toggle */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-3.5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTaskViewMode("all")}
                          className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                            taskViewMode === "all"
                              ? "bg-[#171412] text-white dark:bg-[#B87A3D]"
                              : "bg-[#F2EDE6] text-[#171412] dark:bg-stone-800 dark:text-stone-200"
                          }`}
                        >
                          جميع المهام ({workspace.tasks.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaskViewMode("my_inbox")}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                            taskViewMode === "my_inbox"
                              ? "bg-[#0E6B4E] text-white"
                              : "bg-[#F2EDE6] text-[#171412] dark:bg-stone-800 dark:text-stone-200"
                          }`}
                        >
                          <Inbox className="h-3.5 w-3.5" />
                          <span>صندوق مهامي ({perms.defaultActorName})</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          aria-label="تصفية حسب القسم"
                          value={taskDeptFilter}
                          onChange={(e) =>
                            setTaskDeptFilter(
                              e.target.value as WorkflowDepartmentCode | "ALL"
                            )
                          }
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="ALL">كل الأقسام</option>
                          {WORKFLOW_DEPARTMENTS_ORDER.map((d) => (
                            <option key={d} value={d}>
                              {WORKFLOW_DEPARTMENT_META[d].labelAr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="تصفية حسب حالة المهمة"
                          value={taskStatusFilter}
                          onChange={(e) =>
                            setTaskStatusFilter(
                              e.target.value as WorkflowTaskStatus | "OPEN" | "ALL"
                            )
                          }
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="OPEN">المهام المفتوحة</option>
                          <option value="ALL">جميع الحالات</option>
                          {(
                            Object.keys(
                              WORKFLOW_TASK_STATUS_META
                            ) as WorkflowTaskStatus[]
                          ).map((st) => (
                            <option key={st} value={st}>
                              {WORKFLOW_TASK_STATUS_META[st].labelAr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="تصفية حسب الأولوية"
                          value={taskPriorityFilter}
                          onChange={(e) =>
                            setTaskPriorityFilter(
                              e.target.value as WorkflowPriority | "ALL"
                            )
                          }
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="ALL">كل الأولويات</option>
                          {(["urgent", "high", "normal", "low"] as const).map(
                            (p) => (
                              <option key={p} value={p}>
                                {WORKFLOW_PRIORITY_META[p].labelAr}
                              </option>
                            )
                          )}
                        </select>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                          <input
                            type="checkbox"
                            checked={taskOverdueOnly}
                            onChange={(e) => setTaskOverdueOnly(e.target.checked)}
                          />
                          <span>المتأخرة فقط</span>
                        </label>
                      </div>
                    </div>

                    {/* My Work Inbox 5-Section Summary (Section 15) */}
                    {taskViewMode === "my_inbox" && (
                      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                        {[
                          { label: "تحتاج إجراءً الآن", count: myInboxBuckets.actionNow.length, cls: "border-emerald-300 bg-emerald-50/60 text-emerald-950" },
                          { label: "تنتظر إجراءً سابقاً", count: myInboxBuckets.waitingDep.length, cls: "border-indigo-300 bg-indigo-50/60 text-indigo-950" },
                          { label: "متأخرة", count: myInboxBuckets.overdue.length, cls: "border-rose-300 bg-rose-50/60 text-rose-950" },
                          { label: "قيد المعالجة", count: myInboxBuckets.inProgress.length, cls: "border-amber-300 bg-amber-50/60 text-amber-950" },
                          { label: "مكتملة مؤخراً", count: myInboxBuckets.recentlyCompleted.length, cls: "border-stone-300 bg-stone-100 text-stone-800" },
                        ].map((b) => (
                          <div
                            key={b.label}
                            className={`rounded-xl border p-3 ${b.cls} dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100`}
                          >
                            <p className="text-xs font-semibold">{b.label}</p>
                            <p dir="ltr" className="mt-1 font-mono text-xl font-extrabold">
                              {b.count}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Task Cards Grid */}
                    {filteredTasks.length === 0 ? (
                      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-8 text-center text-sm text-[#5C534B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
                        لا توجد مهام مطابقة للفلاتر المختارة حالياً.
                      </div>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {filteredTasks.map((task) => (
                          <article
                            key={task.taskId}
                            className="flex flex-col justify-between rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs transition hover:border-[#B87A3D] dark:border-stone-800 dark:bg-stone-900"
                          >
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenOrder(task.commercialOrderId)
                                    }
                                    dir="ltr"
                                    className="font-mono text-xs font-extrabold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                                  >
                                    {task.commercialOrderId}
                                  </button>
                                  <span dir="ltr" className="font-mono text-[11px] text-[#5C534B] dark:text-stone-400">
                                    {task.taskId}
                                  </span>
                                </div>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                    WORKFLOW_PRIORITY_META[task.priority].badgeClass
                                  }`}
                                >
                                  {WORKFLOW_PRIORITY_META[task.priority].labelAr}
                                </span>
                              </div>

                              <h3 className="mt-2 text-sm font-bold text-[#171412] dark:text-white">
                                {task.title}
                              </h3>
                              <p className="mt-1 line-clamp-2 text-xs text-[#5C534B] dark:text-stone-400">
                                {task.description}
                              </p>

                              {/* Primary status + separate derived Overdue indicator (NEVER erases primary status!) */}
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                                    WORKFLOW_TASK_STATUS_META[task.status].badgeClass
                                  }`}
                                >
                                  {WORKFLOW_TASK_STATUS_META[task.status].labelAr}
                                </span>
                                {task.isOverdue && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-400 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                                    <Clock className="h-3 w-3" />
                                    متأخرة عن الموعد المستهدف
                                  </span>
                                )}
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    WORKFLOW_DEPARTMENT_META[task.departmentCode]
                                      .badgeClass
                                  }`}
                                >
                                  {WORKFLOW_DEPARTMENT_META[task.departmentCode].shortLabelAr}
                                </span>
                              </div>

                              {task.unmetDependencyTitlesAr.length > 0 && (
                                <p className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                                  بانتظار اعتماد سابق: {task.unmetDependencyTitlesAr[0]}
                                </p>
                              )}
                            </div>

                            <div className="mt-3 border-t border-[#E6DDD1] pt-3 text-xs dark:border-stone-800">
                              <div className="flex items-center justify-between text-[11px] text-[#5C534B] dark:text-stone-400">
                                <span>
                                  المسؤول:{" "}
                                  <strong className="text-[#171412] dark:text-stone-200">
                                    {task.assignedUserName ?? "غير مسند"}
                                  </strong>
                                </span>
                                <span>{WORKFLOW_TASK_TYPE_LABELS[task.taskType]}</span>
                              </div>
                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTaskId(task.taskId)}
                                  className="rounded-xl bg-[#171412] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#B87A3D] dark:bg-[#B87A3D]"
                                >
                                  فتح المهمة والإسناد
                                </button>
                                <Link
                                  href={task.actionHref}
                                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                                >
                                  <span>{task.actionLabelAr}</span>
                                  <ExternalLink className="h-3 w-3" />
                                </Link>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: BLOCKERS & DELAYS CENTER (Sections 20-23, 42) */}
                {activeTab === "blockers" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-3.5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                      <div>
                        <h2 className="text-base font-bold text-[#171412] dark:text-white">
                          مركز الموانع والتأخيرات ({filteredBlockers.length})
                        </h2>
                        <p className="text-xs text-[#5C534B] dark:text-stone-400">
                          يميز بدقة بين المانع العام على الطلب، والمانع الجزئي على دفعة أو أبواب محددة، ومانع التسليم فقط.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          aria-label="تصفية نوع المانع"
                          value={blockerCatFilter}
                          onChange={(e) =>
                            setBlockerCatFilter(
                              e.target.value as WorkflowBlockerCategory | "ALL"
                            )
                          }
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="ALL">كل أنواع الموانع</option>
                          {(
                            Object.keys(
                              WORKFLOW_BLOCKER_CATEGORY_META
                            ) as WorkflowBlockerCategory[]
                          ).map((cat) => (
                            <option key={cat} value={cat}>
                              {WORKFLOW_BLOCKER_CATEGORY_META[cat].labelAr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="تصفية نطاق المانع"
                          value={blockerScopeFilter}
                          onChange={(e) =>
                            setBlockerScopeFilter(
                              e.target.value as WorkflowBlockerScope | "ALL"
                            )
                          }
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="ALL">كل النطاقات</option>
                          {(
                            Object.keys(
                              WORKFLOW_BLOCKER_SCOPE_META
                            ) as WorkflowBlockerScope[]
                          ).map((sc) => (
                            <option key={sc} value={sc}>
                              {WORKFLOW_BLOCKER_SCOPE_META[sc].labelAr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="تصفية حالة المانع"
                          value={blockerStatusFilter}
                          onChange={(e) =>
                            setBlockerStatusFilter(
                              e.target.value as WorkflowBlockerStatus | "ACTIVE" | "ALL"
                            )
                          }
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="ACTIVE">المفتوحة وقيد المعالجة</option>
                          <option value="ALL">الكل (بما فيه المؤرشفة)</option>
                          <option value="RESOLVED">المعالَجة (تاريخ محفوظ)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      {filteredBlockers.map((blk) => (
                        <article
                          key={blk.blockerId}
                          className="flex flex-col justify-between rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs transition hover:border-rose-400 dark:border-stone-800 dark:bg-stone-900"
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenOrder(blk.commercialOrderId)
                                  }
                                  dir="ltr"
                                  className="font-mono text-xs font-extrabold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                                >
                                  {blk.commercialOrderId}
                                </button>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                    WORKFLOW_BLOCKER_SCOPE_META[blk.scope].badgeClass
                                  }`}
                                >
                                  {WORKFLOW_BLOCKER_SCOPE_META[blk.scope].labelAr}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                    WORKFLOW_BLOCKER_CATEGORY_META[blk.category]
                                      .badgeClass
                                  }`}
                                >
                                  {WORKFLOW_BLOCKER_CATEGORY_META[blk.category].labelAr}
                                </span>
                              </div>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  WORKFLOW_BLOCKER_SEVERITY_META[blk.severity]
                                    .badgeClass
                                }`}
                              >
                                {WORKFLOW_BLOCKER_SEVERITY_META[blk.severity].labelAr}
                              </span>
                            </div>

                            <h3 className="mt-2 text-sm font-bold text-[#171412] dark:text-white">
                              {blk.titleAr}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-[#5C534B] dark:text-stone-300">
                              {blk.reasonAr}
                            </p>
                            <p className="mt-2 rounded-lg bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#171412] dark:bg-stone-800/70 dark:text-stone-200">
                              نطاق التأثير: {blk.affectedUnitsSummaryAr}
                            </p>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E6DDD1] pt-3 text-xs dark:border-stone-800">
                            <div className="flex items-center gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                              <span
                                className={`rounded border px-1.5 py-0.5 font-bold ${
                                  WORKFLOW_BLOCKER_STATUS_META[blk.status].badgeClass
                                }`}
                              >
                                {WORKFLOW_BLOCKER_STATUS_META[blk.status].labelAr}
                              </span>
                              <span>
                                المسؤول: {blk.responsibleUserName ?? blk.responsibleRole}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedBlockerId(blk.blockerId)}
                                className="rounded-xl bg-[#171412] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#B87A3D] dark:bg-[#B87A3D]"
                              >
                                درج التفاصيل والمعالجة
                              </button>
                              <Link
                                href={blk.targetHref}
                                className="inline-flex items-center gap-1 font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                              >
                                <span>الشاشة ({blk.targetScreenCode})</span>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 5: WORKFLOW TRANSITION & EVENTS TIMELINE (Sections 33 & 34) */}
                {activeTab === "history" && (
                  <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
                      <div>
                        <h2 className="text-base font-bold text-[#171412] dark:text-white">
                          سجل الانتقالات والأحداث الزمني ({filteredEvents.length})
                        </h2>
                        <p className="text-xs text-[#5C534B] dark:text-stone-400">
                          سجل تاريخي محفوظ لا يُمحى عند إعادة الإسناد أو تعديل المواعيد — متكامل مع سجل التدقيق المركزي (23-audit).
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          aria-label="تصفية سجل الأحداث حسب الطلب"
                          value={historyOrderFilter}
                          onChange={(e) => setHistoryOrderFilter(e.target.value)}
                          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
                        >
                          <option value="ALL">جميع الطلبات</option>
                          {workspace.instances.map((i) => (
                            <option key={i.commercialOrderId} value={i.commercialOrderId}>
                              {i.commercialOrderId} — {i.customerName}
                            </option>
                          ))}
                        </select>
                        <Link
                          href="/audit"
                          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 font-bold text-[#0E6B4E] hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-800 dark:text-emerald-400"
                        >
                          <span>فتح سجل التدقيق المركزي (23)</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {filteredEvents.map((ev) => (
                        <div
                          key={ev.eventId}
                          className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span dir="ltr" className="font-mono text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-400">
                                {ev.commercialOrderId}
                              </span>
                              <span dir="ltr" className="font-mono text-[10px] text-[#5C534B] dark:text-stone-400">
                                {ev.eventId}
                              </span>
                              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5C534B] dark:bg-stone-900 dark:text-stone-300">
                                {ev.sourceModule}
                              </span>
                              {ev.isSimulation && (
                                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200">
                                  محاكاة تجريبية
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                              {formatRiyadhWorkflowDateTime(ev.occurredAt)}
                            </span>
                          </div>

                          <p className="mt-1.5 font-bold text-[#171412] dark:text-stone-100">
                            {ev.titleAr}
                          </p>
                          {ev.reasonAr && (
                            <p className="mt-0.5 text-[#5C534B] dark:text-stone-300">
                              {ev.reasonAr}
                            </p>
                          )}

                          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#5C534B] dark:text-stone-400">
                            <span>
                              المنفذ:{" "}
                              <strong className="text-[#171412] dark:text-stone-200">
                                {ev.actorNameSnapshot}
                              </strong>{" "}
                              ({ev.actorRoleLabelAr})
                            </span>
                            {(ev.previousState || ev.nextState) && (
                              <span dir="ltr" className="font-mono">
                                {ev.previousState ?? "—"} → {ev.nextState ?? "—"}
                              </span>
                            )}
                            {ev.correlationId && (
                              <span dir="ltr" className="font-mono text-[10px]">
                                {ev.correlationId}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Subtle footer clock */}
                <footer className="flex flex-wrap items-center justify-between gap-2 pb-4 text-[11px] text-[#5C534B] dark:text-stone-500">
                  <span>
                    منصة سنديان لإدارة مصنع أبواب WPC — الرياض · الشاشة 25 (مركز إدارة ومراقبة سير العمل)
                  </span>
                  <span>
                    آخر تحديث مرجعي: {formatRiyadhWorkflowDateTime(clockIso)}
                  </span>
                </footer>
              </>
            )}
          </main>

      {/* Slide-Over Drawers & Modals */}
      <WorkflowTaskDrawer
        task={selectedTask}
        allTasks={workspace.tasks}
        dependencies={workspace.dependencies}
        actors={workspace.actors}
        permissions={perms}
        busy={busy}
        onClose={() => setSelectedTaskId(null)}
        onReassign={async (params) => {
          await runAction({ action: "REASSIGN_TASK", ...params });
        }}
        onUpdateSchedule={async (params) => {
          await runAction({ action: "UPDATE_TASK_SCHEDULE", ...params });
        }}
        onAddNote={async (taskId, noteText) => {
          await runAction({ action: "ADD_COORDINATION_NOTE", taskId, noteText });
        }}
        onEscalate={async (params) => {
          await runAction({ action: "ESCALATE_OR_FOLLOWUP", ...params });
        }}
        onAttemptManualClose={async (taskId) => {
          await runAction({ action: "ATTEMPT_CLOSE_TASK_MANUAL", taskId });
        }}
      />

      <WorkflowBlockerDrawer
        blocker={selectedBlocker}
        permissions={perms}
        busy={busy}
        onClose={() => setSelectedBlockerId(null)}
        onResolveBlocker={async (blockerId, resolutionNoteAr) => {
          const res = await runAction({
            action: "RESOLVE_BLOCKER_VERIFIED",
            blockerId,
            resolutionNoteAr,
          });
          if (res?.ok) setSelectedBlockerId(null);
        }}
      />

      <WorkflowVersionsModal
        open={versionsModalOpen}
        definitions={workspace.definitions}
        onClose={() => setVersionsModalOpen(false)}
      />

      <WorkflowJsonModal
        open={jsonModalOpen}
        busy={busy}
        lastImportReport={lastImportReport}
        onClose={() => setJsonModalOpen(false)}
        onExport={handleExportJson}
        onImport={async (rawJson) => {
          const res = await runAction({ action: "IMPORT_JSON", rawJson });
          if (res?.importReport) {
            setLastImportReport(res.importReport);
          }
        }}
      />

      {/* Fixed Bottom-Corner Toasts (Zero Layout Shift!) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
              t.kind === "success"
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : t.kind === "warn"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-rose-400 bg-rose-50 text-rose-950"
            }`}
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
