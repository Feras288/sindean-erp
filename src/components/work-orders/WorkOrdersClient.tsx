"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ClipboardList,
  Download,
  Filter,
  FlaskConical,
  PackageCheck,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Upload,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanDataTableFrame,
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanToast,
  type SindeanKpiTone,
} from "@/components/ui";
import {
  formatRiyadhDate,
  WO_HOLD_META,
  WO_PRIORITY_META,
  WO_ROLE_PERMISSIONS,
  WO_STATUS_META,
} from "@/domain/work-orders/constants";
import {
  assessMaterialReadiness,
  computeUnitReadiness,
  getActiveAssignedDoorsMap,
} from "@/domain/work-orders/engine";
import {
  WO_SCHEMA_VERSION,
  type WorkOrderDto,
  type WorkOrderRoleKey,
  type WorkOrdersSnapshot,
  type WorkOrderStatusType,
} from "@/domain/work-orders/types";
import { CreateWorkOrderWizardModal } from "./CreateWorkOrderWizardModal";
import { PrintWorkOrderModal } from "./PrintWorkOrderModal";
import {
  WorkOrderDetailWorkspace,
  type DetailTabKey,
} from "./WorkOrderDetailWorkspace";

type KpiFilterKey =
  | "all"
  | "open"
  | "ready_to_release"
  | "in_progress"
  | "on_hold"
  | "material_shortage"
  | "production_complete";

interface WorkOrdersClientProps {
  initialSnapshot: WorkOrdersSnapshot;
  initialRole: WorkOrderRoleKey;
  initialDemoMode: boolean;
  initialCreateForOrderCode?: string | null;
  initialOrderCode?: string | null;
  viewerName: string;
}

export function WorkOrdersClient({
  initialSnapshot,
  initialRole,
  initialDemoMode,
  initialCreateForOrderCode = null,
  initialOrderCode = null,
  viewerName,
}: WorkOrdersClientProps) {
  const [snapshot, setSnapshot] = useState<WorkOrdersSnapshot>(initialSnapshot);
  const [role, setRole] = useState<WorkOrderRoleKey>(initialRole);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [showDemoBar, setShowDemoBar] = useState<boolean>(initialDemoMode);

  // Selected Work Order & active detail tab (honors ?orderId= or ?createFor= first!)
  const [selectedWoId, setSelectedWoId] = useState<string>(() => {
    const requested = initialOrderCode || initialCreateForOrderCode;
    if (requested) {
      const matched = initialSnapshot.workOrders.find(
        (w) =>
          w.commercialOrderCode === requested || w.workOrderNumber === requested
      );
      if (matched) return matched.id;
    }
    const wo42 = initialSnapshot.workOrders.find(
      (w) => w.workOrderNumber === "WO-2026-0042-01"
    );
    return wo42?.id ?? initialSnapshot.workOrders[0]?.id ?? "";
  });
  const [activeTab, setActiveTab] = useState<DetailTabKey>("plan");

  // Search, Filters & Sort
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [kpiFilter, setKpiFilter] = useState<KpiFilterKey>("all");
  const [statusFilter, setStatusFilter] = useState<WorkOrderStatusType | "ALL">(
    "ALL"
  );
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"priority" | "due_date" | "newest">(
    "priority"
  );

  // Modals & UI feedback (auto-open Creation Wizard when ?createFor=ORD-... has free doors!)
  const [wizardPreselectOrderCode, setWizardPreselectOrderCode] = useState<
    string | null
  >(initialCreateForOrderCode);
  const [showCreateWizard, setShowCreateWizard] = useState<boolean>(() => {
    if (!initialCreateForOrderCode || !WO_ROLE_PERMISSIONS[initialRole].canCreate) {
      return false;
    }
    const assigned = getActiveAssignedDoorsMap(initialSnapshot.workOrders);
    const target = initialSnapshot.catalogOrders.find(
      (co) =>
        co.orderCode === initialCreateForOrderCode &&
        co.approvalStatus === "APPROVED" &&
        co.doors.some((d) => !assigned.has(d.doorCode))
    );
    return Boolean(target);
  });
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const perms = WO_ROLE_PERMISSIONS[role];

  const notify = (type: "success" | "error", text: string) => {
    setToast({ type, text });
  };

  // Precompute material shortage flags per WO
  const shortageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const wo of snapshot.workOrders) {
      const m = assessMaterialReadiness(wo, snapshot.warehouseStock);
      map.set(wo.id, m.totalShortageItems);
    }
    return map;
  }, [snapshot.workOrders, snapshot.warehouseStock]);

  const filteredWorkOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = snapshot.workOrders.filter((wo) => {
      // KPI Quick Filter
      if (kpiFilter === "open") {
        if (wo.status === "CLOSED" || wo.status === "CANCELLED") return false;
      } else if (kpiFilter === "ready_to_release") {
        if (wo.status !== "READY_TO_RELEASE") return false;
      } else if (kpiFilter === "in_progress") {
        if (wo.status !== "IN_PROGRESS" && wo.status !== "RELEASED") return false;
      } else if (kpiFilter === "on_hold") {
        if (wo.holdStatus === "NONE") return false;
      } else if (kpiFilter === "material_shortage") {
        if ((shortageMap.get(wo.id) ?? 0) === 0) return false;
      } else if (kpiFilter === "production_complete") {
        if (wo.status !== "PRODUCTION_COMPLETE") return false;
      }

      if (statusFilter !== "ALL" && wo.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && wo.priority !== priorityFilter) return false;

      if (q) {
        const matchesHeader =
          wo.workOrderNumber.toLowerCase().includes(q) ||
          wo.commercialOrderCode.toLowerCase().includes(q) ||
          wo.customerName.toLowerCase().includes(q) ||
          wo.projectName.toLowerCase().includes(q);
        const matchesDoor = wo.units.some((u) =>
          u.doorCode.toLowerCase().includes(q)
        );
        if (!matchesHeader && !matchesDoor) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "priority") {
        const diff =
          WO_PRIORITY_META[b.priority].weight -
          WO_PRIORITY_META[a.priority].weight;
        if (diff !== 0) return diff;
      }
      if (sortBy === "due_date") {
        return (
          new Date(a.plannedCompletionAt).getTime() -
          new Date(b.plannedCompletionAt).getTime()
        );
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    snapshot.workOrders,
    searchQuery,
    kpiFilter,
    statusFilter,
    priorityFilter,
    sortBy,
    shortageMap,
  ]);

  const selectedWorkOrder = useMemo(() => {
    return (
      snapshot.workOrders.find((w) => w.id === selectedWoId) ??
      filteredWorkOrders[0] ??
      snapshot.workOrders[0] ??
      null
    );
  }, [snapshot.workOrders, selectedWoId, filteredWorkOrders]);

  const selectedCatalogOrder = useMemo(() => {
    if (!selectedWorkOrder) return undefined;
    return snapshot.catalogOrders.find(
      (c) => c.orderCode === selectedWorkOrder.commercialOrderCode
    );
  }, [snapshot.catalogOrders, selectedWorkOrder]);

  // Approved commercial orders that still have unassigned doors ready to become Work Orders
  const eligiblePendingCatalogOrders = useMemo(() => {
    const assigned = getActiveAssignedDoorsMap(snapshot.workOrders);
    return snapshot.catalogOrders
      .map((co) => ({
        order: co,
        freeDoorsCount: co.doors.filter((d) => !assigned.has(d.doorCode)).length,
      }))
      .filter(
        ({ order, freeDoorsCount }) =>
          order.approvalStatus === "APPROVED" && freeDoorsCount > 0
      )
      .sort((a, b) => {
        const at = a.order.approvedAt ? new Date(a.order.approvedAt).getTime() : 0;
        const bt = b.order.approvedAt ? new Date(b.order.approvedAt).getTime() : 0;
        return bt - at;
      });
  }, [snapshot.catalogOrders, snapshot.workOrders]);

  const runAction = async (
    payload: Record<string, unknown>
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await fetch("/api/work-orders/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تنفيذ الإجراء.");
        return false;
      }
      if (data.snapshot) {
        setSnapshot(data.snapshot as WorkOrdersSnapshot);
      }
      notify("success", data.messageAr ?? "تم تنفيذ الإجراء بنجاح.");
      return true;
    } catch {
      notify("error", "فشل الاتصال بالخادم.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const triggerJsonDownload = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportAllJson = () => {
    triggerJsonDownload(`sindean-work-orders-${new Date().toISOString().slice(0, 10)}.json`, {
      schemaVersion: WO_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      factory: "مصنع سنديان لأبواب WPC — الرياض",
      workOrders: snapshot.workOrders,
    });
    notify("success", "تم تصدير جميع أوامر التشغيل بصيغة JSON القياسية (v1.0.0).");
  };

  const handleExportSingleJson = (wo: WorkOrderDto) => {
    triggerJsonDownload(`${wo.workOrderNumber}.json`, {
      schemaVersion: WO_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      workOrders: [wo],
    });
    notify("success", `تم تصدير أمر التشغيل ${wo.workOrderNumber} بصيغة JSON.`);
  };

  const jumpToScenario = (woNumber: string, tab: DetailTabKey) => {
    const found = snapshot.workOrders.find((w) => w.workOrderNumber === woNumber);
    if (!found) {
      notify("error", `الأمر ${woNumber} غير موجود — جرب إعادة تعيين البيانات المرجعية.`);
      return;
    }
    setKpiFilter("all");
    setStatusFilter("ALL");
    setPriorityFilter("ALL");
    setSearchQuery("");
    setSelectedWoId(found.id);
    setActiveTab(tab);
  };

  const kpiCards: Array<{
    key: KpiFilterKey | "doors_mfg" | "doors_ready";
    labelAr: string;
    value: number;
    tone: SindeanKpiTone;
    clickable: boolean;
  }> = [
    {
      key: "open",
      labelAr: "أوامر تشغيل مفتوحة",
      value: snapshot.kpis.openWorkOrders,
      tone: "neutral",
      clickable: true,
    },
    {
      key: "ready_to_release",
      labelAr: "جاهزة للإطلاق",
      value: snapshot.kpis.readyToRelease,
      tone: "emerald",
      clickable: true,
    },
    {
      key: "in_progress",
      labelAr: "قيد التنفيذ",
      value: snapshot.kpis.inProgress,
      tone: "warning",
      clickable: true,
    },
    {
      key: "on_hold",
      labelAr: "موقوفة (جزئياً/كلياً)",
      value: snapshot.kpis.onHold,
      tone: "bronze",
      clickable: true,
    },
    {
      key: "material_shortage",
      labelAr: "ذات نقص مواد",
      value: snapshot.kpis.withMaterialShortage,
      tone: "danger",
      clickable: true,
    },
    {
      key: "doors_mfg",
      labelAr: "أبواب قيد التصنيع",
      value: snapshot.kpis.doorsInManufacturing,
      tone: "purple",
      clickable: false,
    },
    {
      key: "doors_ready",
      labelAr: "أبواب جاهزة بعد الجودة",
      value: snapshot.kpis.doorsReadyAfterQc,
      tone: "teal",
      clickable: false,
    },
    {
      key: "production_complete",
      labelAr: "مكتملة إنتاجياً",
      value: snapshot.kpis.productionComplete,
      tone: "emerald",
      clickable: true,
    },
  ];

  const panelBg = darkMode
    ? "bg-[#1B1815] border-stone-800"
    : "bg-white border-[#E3D9CB]";

  return (
    <SindeanAppShell
      activeNavId="work-orders"
      rootTestId="work-orders-shell"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      themeToggleTestId="wo-theme-toggle"
      breadcrumbs={[{ label: "أوامر التشغيل والدفعات" }]}
      headerBadge={
        snapshot.activePublishedRulesVersion ? (
          <span
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-[#0E6B4E] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            data-testid="wo-header-published-rules"
          >
            <span>القواعد المنشورة:</span>
            <span dir="ltr" className="font-mono font-black">
              {snapshot.activePublishedRulesVersion}
            </span>
          </span>
        ) : undefined
      }
      headerSubtitle={`مرحباً ${viewerName} · بوابة الإطلاق العشرية + جاهزية المواد + تتبع المحطات الخمس`}
      resolveNavHref={(item) => {
        if (!item.href) return "/dashboard";
        if (!selectedWorkOrder) return item.href;
        if (item.id === "documents") return `/documents?orderId=${encodeURIComponent(selectedWorkOrder.commercialOrderCode)}`;
        if (item.id === "revisions") return `/revisions?orderId=${encodeURIComponent(selectedWorkOrder.commercialOrderCode)}`;
        if (item.id === "approval") return `/approval?orderId=${encodeURIComponent(selectedWorkOrder.commercialOrderCode)}`;
        if (item.id === "delivery") return `/delivery?orderId=${encodeURIComponent(selectedWorkOrder.commercialOrderCode)}`;
        return item.href;
      }}
      sidebarFooterCard={
        <div className="rounded-xl border border-white/10 bg-[#221E1B] p-2.5 text-[11px] text-stone-200">
          <div className="flex items-center gap-1.5 font-bold text-[#D19A5E]">
            <Shield className="h-3.5 w-3.5" />
            <span>الدور التشغيلي النشط</span>
          </div>
          <div className="mt-1 font-bold text-white">{perms.titleAr}</div>
          <div className="text-stone-400">{perms.actorName}</div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-stone-400">
            {perms.scopeNoteAr}
          </p>
        </div>
      }
      viewerName={viewerName}
      roleSwitcher={{
        value: role,
        testId: "wo-role-select",
        ariaLabel: "تبديل الدور الوظيفي",
        onChange: (next) => setRole(next as WorkOrderRoleKey),
        options: (Object.keys(WO_ROLE_PERMISSIONS) as WorkOrderRoleKey[]).map(
          (rk) => ({
            value: rk,
            labelAr: `الدور: ${WO_ROLE_PERMISSIONS[rk].titleAr}`,
            shortLabelAr: WO_ROLE_PERMISSIONS[rk].titleAr,
            actorName: WO_ROLE_PERMISSIONS[rk].actorName,
          })
        ),
      }}
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={toast?.type === "error" ? "error" : "success"}
          testId="wo-toast"
          onClose={() => setToast(null)}
        />
      }
    >

          {/* Main Scrollable Content */}
          <main className="no-print mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
            {/* Unified Executive Page Header */}
            <SindeanPageHeader
              title="أوامر التشغيل والدفعات"
              badges={
                <SindeanStatusBadge tone="neutral">
                  {perms.titleAr} · {perms.actorName}
                </SindeanStatusBadge>
              }
              description="إدارة بوابة الإطلاق العشرية، جاهزية وحجز المواد، تقسيم الدفعات، وتتبع المحطات الإنتاجية الخمس وبوابة الجودة المستقلة."
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => setShowDemoBar((v) => !v)}
                    aria-label="أدوات السيناريوهات الاختبارية"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                      showDemoBar
                        ? "border-[#B87A3D] bg-[#B87A3D]/15 text-[#99612B] dark:text-[#E5B176]"
                        : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-[#221E1B] dark:text-stone-100"
                    }`}
                    title="أدوات السيناريوهات الاختبارية"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    <span>سيناريوهات</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportAllJson}
                    aria-label="تصدير JSON"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                    title="تصدير JSON"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>تصدير JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                    title="استيراد JSON آمن"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>استيراد</span>
                  </button>

                  {perms.canCreate && (
                    <button
                      type="button"
                      data-testid="open-create-wizard-btn"
                      onClick={() => {
                        setWizardPreselectOrderCode(null);
                        setShowCreateWizard(true);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 text-xs font-bold text-white shadow-xs transition hover:bg-[#0a553d] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>إنشاء أمر تشغيل</span>
                    </button>
                  )}
                </>
              }
            />
            {/* Optional Demo Scenarios Bar */}
            {showDemoBar && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
                  darkMode
                    ? "border-[#B87A3D]/40 bg-[#B87A3D]/15 text-stone-100"
                    : "border-[#B87A3D]/40 bg-[#B87A3D]/10 text-[#171412]"
                }`}
                data-testid="demo-tools-bar"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`font-bold ${
                      darkMode ? "text-[#D19A5E]" : "text-[#99612B]"
                    }`}
                  >
                    سيناريوهات التحقق السريعة:
                  </span>
                  {[
                    { code: "WO-2026-0042-01", tab: "execution" as DetailTabKey, label: "WO-0042 (7/12 + إعادة عمل)" },
                    { code: "WO-2026-0051-01", tab: "materials" as DetailTabKey, label: "WO-0051 (نقص 18 برواز + إطلاق جزئي)" },
                    { code: "WO-2026-0052-01", tab: "execution" as DetailTabKey, label: "WO-0052 (مراجعة R02)" },
                    { code: "WO-2026-0058-01", tab: "plan" as DetailTabKey, label: "WO-0058 (مكتمل برصيد 3,000 ر.س)" },
                    { code: "WO-2026-0059-01", tab: "plan" as DetailTabKey, label: "WO-0059 (جاهز للإطلاق 10/10)" },
                  ].map((sc) => (
                    <button
                      key={sc.code}
                      type="button"
                      onClick={() => jumpToScenario(sc.code, sc.tab)}
                      className={`rounded-md px-2.5 py-1 font-semibold shadow-2xs transition ${
                        darkMode
                          ? "bg-stone-900 text-stone-100 border border-stone-700 hover:bg-stone-800"
                          : "bg-white text-[#171412] hover:bg-stone-100"
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction({ action: "RESET_DEMO_DATA", role })
                  }
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-bold transition ${
                    darkMode
                      ? "border-[#D19A5E] text-[#D19A5E] hover:bg-[#B87A3D]/25"
                      : "border-[#99612B] text-[#99612B] hover:bg-[#B87A3D]/20"
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  إعادة تعيين البيانات
                </button>
              </div>
            )}

            {/* Ready Approved Commercial Orders Banner (1-Click Handoff from Screen 07 -> Screen 24) */}
            {perms.canCreate && eligiblePendingCatalogOrders.length > 0 && (
              <section
                data-testid="pending-approved-orders-banner"
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-xs ${
                  darkMode
                    ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-100"
                    : "border-emerald-300 bg-emerald-50 text-emerald-950"
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <CheckCircle2 className="h-4 w-4 text-[#0E6B4E]" />
                    <span>
                      طلبات تجارية معتمدة جاهزة لتحويلها إلى أوامر تشغيل (
                      {eligiblePendingCatalogOrders.length})
                    </span>
                  </div>
                  <p className="text-[11px] opacity-85">
                    اضغط مباشرة على أي طلب معتمد لفتح معالج أمر التشغيل مُحدَّداً عليه تلقائياً.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {eligiblePendingCatalogOrders.slice(0, 4).map(({ order, freeDoorsCount }) => (
                    <button
                      key={order.id}
                      type="button"
                      data-testid={`quick-create-wo-for-${order.orderCode}`}
                      onClick={() => {
                        setWizardPreselectOrderCode(order.orderCode);
                        setShowCreateWizard(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#0a553d]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span dir="ltr" className="font-mono">
                        {order.orderCode}
                      </span>
                      <span>
                        ({order.customerName} · {freeDoorsCount} باب)
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 8 Interactive Executive KPI Cards (Unified SindeanKpiCard) */}
            <section
              aria-label="مؤشرات أوامر التشغيل الرئيسية"
              className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            >
              {kpiCards.map((card) => {
                const isActive = card.clickable && kpiFilter === card.key;
                return (
                  <SindeanKpiCard
                    key={card.key}
                    compact
                    data-testid={`kpi-card-${card.key}`}
                    label={card.labelAr}
                    value={card.value}
                    tone={card.tone}
                    active={isActive}
                    onClick={
                      card.clickable
                        ? () =>
                            setKpiFilter((prev) =>
                              prev === card.key
                                ? "all"
                                : (card.key as KpiFilterKey)
                            )
                        : undefined
                    }
                  />
                );
              })}
            </section>

            {/* Filter Toolbar + Work Orders Registry Table (Unified SindeanDataTableFrame) */}
            <SindeanDataTableFrame
              title={
                <span className="inline-flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-[#B87A3D]" />
                  <span>سجل أوامر التشغيل</span>
                </span>
              }
              badge={
                <div className="flex flex-wrap items-center gap-1.5">
                  <SindeanStatusBadge tone="neutral" mono>
                    {filteredWorkOrders.length} / {snapshot.workOrders.length}
                  </SindeanStatusBadge>
                  {kpiFilter !== "all" && (
                    <button
                      type="button"
                      onClick={() => setKpiFilter("all")}
                      className="inline-flex items-center gap-1 rounded-full bg-[#B87A3D]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#99612B] cursor-pointer"
                    >
                      إلغاء تصفية المؤشر <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              }
              toolbar={
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="بحث برقم الأمر، الطلب، العميل، أو الباب (DR-)..."
                      data-testid="wo-search-input"
                      className="h-9 w-56 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] pl-3 pr-8 text-xs focus:border-[#0E6B4E] focus:outline-none sm:w-64 dark:border-stone-700 dark:bg-stone-900"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-stone-400" />
                    <select
                      aria-label="تصفية حسب الحالة"
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(
                          e.target.value as WorkOrderStatusType | "ALL"
                        )
                      }
                      className="h-9 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    >
                      <option value="ALL">كل الحالات</option>
                      {(
                        Object.keys(WO_STATUS_META) as WorkOrderStatusType[]
                      ).map((st) => (
                        <option key={st} value={st}>
                          {WO_STATUS_META[st].labelAr}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="تصفية حسب الأولوية"
                      value={priorityFilter}
                      onChange={(e) => setPriorityFilter(e.target.value)}
                      className="h-9 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    >
                      <option value="ALL">كل الأولويات</option>
                      <option value="urgent">عاجل</option>
                      <option value="high">مرتفع</option>
                      <option value="normal">عادي</option>
                      <option value="low">منخفض</option>
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        setSortBy((s) =>
                          s === "priority"
                            ? "due_date"
                            : s === "due_date"
                              ? "newest"
                              : "priority"
                        )
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5" />
                      {sortBy === "priority"
                        ? "الأولوية"
                        : sortBy === "due_date"
                          ? "موعد الإنجاز"
                          : "الأحدث"}
                    </button>
                  </div>
                </div>
              }
            >
              {/* Desktop Table (md+) */}
              <div className="hidden md:block">
                <table className="w-full min-w-[820px] text-right text-xs">
                  <thead
                    className={
                      darkMode
                        ? "bg-stone-900 text-stone-400"
                        : "bg-[#FAF8F5] text-stone-600"
                    }
                  >
                    <tr>
                      <th className="px-4 py-2.5">أمر التشغيل / الطلب</th>
                      <th className="px-3 py-2.5">العميل والمشروع</th>
                      <th className="px-3 py-2.5">الحالة والإيقاف</th>
                      <th className="px-3 py-2.5">الأولوية</th>
                      <th className="px-3 py-2.5">الأبواب / الجاهزية</th>
                      <th className="px-3 py-2.5">جاهزية المواد</th>
                      <th className="px-3 py-2.5">الإنجاز المستهدف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {filteredWorkOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-8 text-center text-stone-500"
                        >
                          لا توجد أوامر تشغيل مطابقة لمعايير التصفية الحالية.
                        </td>
                      </tr>
                    ) : (
                      filteredWorkOrders.map((wo) => {
                        const r = computeUnitReadiness(wo);
                        const shortages = shortageMap.get(wo.id) ?? 0;
                        const active = selectedWorkOrder?.id === wo.id;

                        return (
                          <tr
                            key={wo.id}
                            data-testid={`wo-row-${wo.workOrderNumber}`}
                            onClick={() => setSelectedWoId(wo.id)}
                            className={`cursor-pointer transition ${
                              active
                                ? darkMode
                                  ? "bg-[#B87A3D]/20"
                                  : "bg-[#B87A3D]/10"
                                : darkMode
                                  ? "hover:bg-stone-900/60"
                                  : "hover:bg-stone-50"
                            }`}
                          >
                            <td className="px-4 py-3">
                              <div className="font-mono font-extrabold">
                                {wo.workOrderNumber}
                              </div>
                              <div className="font-mono text-[11px] text-stone-500">
                                {wo.commercialOrderCode}
                                {wo.batches.length > 1 &&
                                  ` · ${wo.batches.length} دفعات`}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-semibold">{wo.customerName}</div>
                              <div className="text-[11px] text-stone-500">
                                {wo.projectName}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap items-center gap-1">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                    WO_STATUS_META[wo.status].badgeClass
                                  }`}
                                >
                                  {WO_STATUS_META[wo.status].labelAr}
                                </span>
                                {wo.holdStatus !== "NONE" && (
                                  <span
                                    className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                      WO_HOLD_META[wo.holdStatus].badgeClass
                                    }`}
                                  >
                                    <PauseCircle className="h-2.5 w-2.5" />
                                    {WO_HOLD_META[wo.holdStatus].labelAr}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  WO_PRIORITY_META[wo.priority].badgeClass
                                }`}
                              >
                                {WO_PRIORITY_META[wo.priority].labelAr}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold">
                                  {r.readyCount}/{r.total}
                                </span>
                                <span className="font-mono text-[10px] text-stone-500">
                                  ({r.readinessPct}%)
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                                <div
                                  className="h-full bg-[#0E6B4E]"
                                  style={{ width: `${r.readinessPct}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              {shortages > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                  <AlertTriangle className="h-3 w-3" /> نقص ({shortages})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <PackageCheck className="h-3 w-3" /> مغطاة
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px]">
                              {formatRiyadhDate(wo.plannedCompletionAt)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards (< md) — ZERO horizontal overflow at 390px */}
              <div className="divide-y divide-stone-200 md:hidden dark:divide-stone-800">
                {filteredWorkOrders.map((wo) => {
                  const r = computeUnitReadiness(wo);
                  const shortages = shortageMap.get(wo.id) ?? 0;
                  const active = selectedWorkOrder?.id === wo.id;
                  return (
                    <button
                      key={wo.id}
                      type="button"
                      onClick={() => setSelectedWoId(wo.id)}
                      className={`block w-full p-3.5 text-right text-xs transition ${
                        active ? "bg-[#B87A3D]/10" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-extrabold">
                          {wo.workOrderNumber}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            WO_STATUS_META[wo.status].badgeClass
                          }`}
                        >
                          {WO_STATUS_META[wo.status].labelAr}
                        </span>
                      </div>
                      <div className="mt-1 font-semibold">{wo.customerName}</div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                        <span className="font-mono">{wo.commercialOrderCode}</span>
                        <span>
                          جاهزية: <strong>{r.readyCount}/{r.total}</strong> ({r.readinessPct}%)
                        </span>
                        {shortages > 0 && (
                          <span className="font-bold text-rose-700">نقص مواد</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </SindeanDataTableFrame>

            {/* Integrated 5-Tab Work Order Detail Workspace */}
            {selectedWorkOrder && (
              <WorkOrderDetailWorkspace
                workOrder={selectedWorkOrder}
                catalogOrder={selectedCatalogOrder}
                allWorkOrders={snapshot.workOrders}
                warehouseStock={snapshot.warehouseStock}
                stationCapacity={snapshot.stationCapacity}
                role={role}
                darkMode={darkMode}
                busy={busy}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                onAction={runAction}
                onOpenPrint={() => setShowPrintModal(true)}
                onExportSingleJson={handleExportSingleJson}
              />
            )}
          </main>

      {/* 7-Step Create Work Order Wizard */}
      {showCreateWizard && (
        <CreateWorkOrderWizardModal
          role={role}
          catalogOrders={snapshot.catalogOrders}
          workOrders={snapshot.workOrders}
          warehouseStock={snapshot.warehouseStock}
          darkMode={darkMode}
          initialOrderCode={wizardPreselectOrderCode}
          onClose={() => {
            setShowCreateWizard(false);
            setWizardPreselectOrderCode(null);
          }}
          onCreated={(createdWo, _partialSnap, fullRes) => {
            const full = fullRes as { snapshot?: WorkOrdersSnapshot };
            if (full.snapshot) {
              setSnapshot(full.snapshot);
            }
            setSelectedWoId(createdWo.id);
            setActiveTab("plan");
            setShowCreateWizard(false);
            setWizardPreselectOrderCode(null);
            notify(
              "success",
              `تم إنشاء أمر التشغيل ${createdWo.workOrderNumber} بنجاح وحفظه بحالة «${
                WO_STATUS_META[createdWo.status].labelAr
              }» — يمكنك الآن حجز المواد ثم إطلاق الأمر لصالة الإنتاج.`
            );
          }}
        />
      )}

      {/* Printable Shop-Floor Work Order Card (Commercial-Price-Free!) */}
      {showPrintModal && selectedWorkOrder && (
        <PrintWorkOrderModal
          workOrder={selectedWorkOrder}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* Safe JSON Import Modal */}
      {showImportModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3 ${panelBg}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                استيراد أوامر التشغيل الآمن (JSON Schema v1.0.0)
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded p-1 hover:bg-stone-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-stone-500">
              يُرفض أي ملف غير صالح أو متعارض في إسناد الأبواب دون إفساد البيانات الحالية،
              ويُتجاوز أي أمر موجود مسبقاً دون تكرار الأحداث أو الأوامر.
            </p>
            <textarea
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"schemaVersion": "1.0.0", "workOrders": [...]}'
              className="w-full rounded-lg border border-stone-300 bg-transparent p-3 font-mono text-xs dark:border-stone-700"
              dir="ltr"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                إغلاق
              </button>
              <button
                type="button"
                disabled={busy || !importText.trim()}
                onClick={async () => {
                  const ok = await runAction({
                    action: "IMPORT_JSON",
                    role,
                    rawJson: importText,
                  });
                  if (ok) {
                    setImportText("");
                    setShowImportModal(false);
                  }
                }}
                className="rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                تحقق واستيراد
              </button>
            </div>
          </div>
        </div>
      )}
    </SindeanAppShell>
  );
}
