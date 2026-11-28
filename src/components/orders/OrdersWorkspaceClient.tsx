"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  Download,
  Filter,
  FlaskConical,
  Kanban,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Shield,
  Table2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
  SindeanToast,
} from "@/components/ui";
import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  BLANK_ORDERS_FILTER,
  formatRiyadhShortDate,
  ORDER_STATUS_LIST,
  ORDER_STATUS_META,
  ORDERS_ROLE_CONFIG,
} from "@/domain/orders/constants";
import {
  buildOrdersCsv,
  computeSummaryCounters,
  enrichOrders,
  parseImportedScreen04OrderJson,
  queryOrders,
} from "@/domain/orders/engine";
import type {
  EnrichedManagedOrder,
  KanbanDropResult,
  ManagedOrderDto,
  OrdersDatePreset,
  OrdersFilterState,
  OrdersRoleKey,
  OrdersSortField,
  OrdersViewMode,
  OrdersWorkspaceSnapshot,
  SavedOrderViewDto,
} from "@/domain/orders/types";
import { OrderQuickPreviewDrawer } from "./OrderQuickPreviewDrawer";
import { OrdersCalendarView } from "./OrdersCalendarView";
import { OrdersKanbanView } from "./OrdersKanbanView";
import { OrdersTableView } from "./OrdersTableView";

interface OrdersWorkspaceClientProps {
  initialSnapshot: OrdersWorkspaceSnapshot;
  initialDemoMode: boolean;
  initialPreviewOrderCode?: string | null;
}

const VIEW_PREF_STORAGE_KEY = "sindean_orders_view_mode_v1";

export function OrdersWorkspaceClient({
  initialSnapshot,
  initialDemoMode,
  initialPreviewOrderCode,
}: OrdersWorkspaceClientProps) {
  const [snapshot, setSnapshot] = useState<OrdersWorkspaceSnapshot>(initialSnapshot);
  const [role, setRole] = useState<OrdersRoleKey>(initialSnapshot.role);
  const [viewMode, setViewMode] = useState<OrdersViewMode>("table");
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [showDemoBar, setShowDemoBar] = useState<boolean>(initialDemoMode);

  // Filters, Search, Sorting & Pagination
  const [filters, setFilters] = useState<OrdersFilterState>(BLANK_ORDERS_FILTER);
  const [activeViewCode, setActiveViewCode] = useState<string | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<OrdersSortField>("orderCreatedAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  // Bulk Selection, Preview Drawer & Modals
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(() => {
    if (!initialPreviewOrderCode) return null;
    const found = initialSnapshot.orders.find(
      (o) => o.orderCode === initialPreviewOrderCode
    );
    return found?.id ?? null;
  });
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Saved Views Management
  const [showSaveViewModal, setShowSaveViewModal] = useState<boolean>(false);
  const [newViewName, setNewViewName] = useState<string>("");
  const [renamingViewId, setRenamingViewId] = useState<string | null>(null);
  const [renameViewText, setRenameViewText] = useState<string>("");

  // Import JSON Modal
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>("");
  const [importReplaceDup, setImportReplaceDup] = useState<boolean>(false);

  // Command Palette (Ctrl+K) & Notifications
  const [cmdOpen, setCmdOpen] = useState<boolean>(false);
  const [cmdQuery, setCmdQuery] = useState<string>("");

  const [busy, setBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<{
    type: "success" | "error" | "warning";
    text: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const roleCfg = ORDERS_ROLE_CONFIG[role];

  const notify = (type: "success" | "error" | "warning", text: string) => {
    setToast({ type, text });
  };

  // Load saved view preference safely from localStorage when available
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_PREF_STORAGE_KEY);
      if (saved === "table" || saved === "kanban" || saved === "calendar") {
        setViewMode(saved);
      }
    } catch {
      // Gracefully continue without storage
    }
  }, []);

  const changeViewMode = (mode: OrdersViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_PREF_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  // Global keyboard shortcuts: Ctrl+K / Cmd+K and Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        if (cmdOpen) setCmdOpen(false);
        else if (showImportModal) setShowImportModal(false);
        else if (showSaveViewModal) setShowSaveViewModal(false);
        else if (previewOrderId) setPreviewOrderId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen, showImportModal, showSaveViewModal, previewOrderId]);

  // Enrich scoped orders ONCE -> Single Source of Truth for ALL 3 Views, Counters, Print & CSV!
  const enrichedScopedOrders = useMemo(
    () => enrichOrders(snapshot.orders),
    [snapshot.orders]
  );

  const summaryCounters = useMemo(
    () => computeSummaryCounters(enrichedScopedOrders),
    [enrichedScopedOrders]
  );

  const filteredOrders = useMemo(
    () =>
      queryOrders({
        scopedOrders: enrichedScopedOrders,
        filters,
        sortBy,
        sortDir,
        role,
        activeRepId: snapshot.activeRepId,
      }),
    [enrichedScopedOrders, filters, sortBy, sortDir, role, snapshot.activeRepId]
  );

  // Prune selection so bulk actions NEVER operate on orders hidden by active filters!
  const visibleSelectedOrders = useMemo(() => {
    const filteredIds = new Set(filteredOrders.map((o) => o.id));
    return filteredOrders.filter(
      (o) => selectedIds.has(o.id) && filteredIds.has(o.id)
    );
  }, [filteredOrders, selectedIds]);

  const previewOrder = useMemo(
    () => enrichedScopedOrders.find((o) => o.id === previewOrderId) ?? null,
    [enrichedScopedOrders, previewOrderId]
  );

  // Live preview of imported JSON before committing
  const importPreview = useMemo(() => {
    if (!importText.trim()) return null;
    const existingCodes = new Set(snapshot.orders.map((o) => o.orderCode));
    return parseImportedScreen04OrderJson(importText, existingCodes);
  }, [importText, snapshot.orders]);

  // Switch User Role with REAL server-side scope fetch!
  const handleRoleSwitch = async (nextRole: OrdersRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/orders?role=${encodeURIComponent(nextRole)}`);
      if (!res.ok) throw new Error("Failed");
      const nextSnap = (await res.json()) as OrdersWorkspaceSnapshot;
      setRole(nextRole);
      setSnapshot(nextSnap);
      setSelectedIds(new Set());
      setPreviewOrderId(null);
      setPage(1);
      // Clear salesRep filter if switching into sales_rep scope
      if (nextRole === "sales_rep") {
        setFilters((prev) => ({ ...prev, salesRepId: "ALL" }));
      }
      notify(
        "success",
        nextRole === "sales_rep"
          ? `تم التبديل إلى دور مندوب المبيعات (${ORDERS_ROLE_CONFIG.sales_rep.actorName}) — تعرض طلباتك فقط.`
          : `تم التبديل إلى دور ${ORDERS_ROLE_CONFIG[nextRole].titleAr}.`
      );
    } catch {
      notify("error", "تعذر تحميل نطاق الدور المختار من الخادم.");
    } finally {
      setBusy(false);
    }
  };

  const applySavedView = (view: SavedOrderViewDto) => {
    setActiveViewCode(view.viewCode);
    setFilters({
      ...BLANK_ORDERS_FILTER,
      ...view.filters,
    });
    setSortBy(view.sortBy);
    setSortDir(view.sortDir);
    changeViewMode(view.viewMode);
    setPage(1);
    notify("success", `تم تطبيق العرض المحفوظ: «${view.nameAr}».`);
  };

  const resetAllFilters = () => {
    setFilters(BLANK_ORDERS_FILTER);
    setActiveViewCode(null);
    setPage(1);
  };

  const handleSortChange = (field: OrdersSortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir(field === "deliveryDate" ? "asc" : "desc");
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllVisible = (visibleIds: string[]) => {
    const allChecked =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const handleCopyCode = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
      setCopiedCode(code);
      notify("success", `تم نسخ رقم الطلب ${code}.`);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      notify("warning", `رقم الطلب: ${code}`);
    }
  };

  const handleExportCsv = (targetOrders: EnrichedManagedOrder[], label: string) => {
    if (targetOrders.length === 0) {
      notify("warning", "لا توجد طلبات محددة أو ظاهرة للتصدير.");
      return;
    }
    const csv = buildOrdersCsv(targetOrders);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(
      "success",
      `تم تصدير ${targetOrders.length} طلب (${label}) بصيغة CSV متوافقة مع Excel العربي.`
    );
  };

  const handleExportSingleJson = (order: ManagedOrderDto) => {
    const blob = new Blob([JSON.stringify(order, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${order.orderCode}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify("success", `تم تصدير بيانات الطلب ${order.orderCode} بصيغة JSON.`);
  };

  const handlePrintSelected = () => {
    if (visibleSelectedOrders.length === 0) {
      notify("warning", "يرجى تحديد طلب واحد على الأقل للطباعة الجماعية.");
      return;
    }
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const handleKanbanDropRejected = (result: KanbanDropResult) => {
    notify(result.isWorkflowViolation ? "error" : "warning", result.messageAr);
  };

  const handleSaveCustomView = async () => {
    if (newViewName.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await fetch("/api/orders/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nameAr: newViewName.trim(),
          ownerRole: role,
          viewMode,
          filters,
          sortBy,
          sortDir,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("error", data.error ?? "تعذر حفظ العرض المخصص.");
        return;
      }
      const saved = data.view as SavedOrderViewDto;
      setSnapshot((prev) => ({
        ...prev,
        savedViews: [...prev.savedViews, saved],
      }));
      setActiveViewCode(saved.viewCode);
      setNewViewName("");
      setShowSaveViewModal(false);
      notify("success", data.messageAr);
    } catch {
      notify("error", "فشل الاتصال أثناء حفظ العرض المخصص.");
    } finally {
      setBusy(false);
    }
  };

  const handleRenameCustomView = async (id: string) => {
    if (renameViewText.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await fetch("/api/orders/views", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, nameAr: renameViewText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("error", data.error ?? "تعذر إعادة التسمية.");
        return;
      }
      const updated = data.view as SavedOrderViewDto;
      setSnapshot((prev) => ({
        ...prev,
        savedViews: prev.savedViews.map((v) => (v.id === id ? updated : v)),
      }));
      setRenamingViewId(null);
      notify("success", data.messageAr);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustomView = async (view: SavedOrderViewDto) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/views?id=${encodeURIComponent(view.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        notify("error", data.error ?? "تعذر حذف العرض.");
        return;
      }
      setSnapshot((prev) => ({
        ...prev,
        savedViews: prev.savedViews.filter((v) => v.id !== view.id),
      }));
      if (activeViewCode === view.viewCode) setActiveViewCode(null);
      notify("success", `تم حذف العرض «${view.nameAr}».`);
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/orders/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_defaults" }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.views)) {
        setSnapshot((prev) => ({ ...prev, savedViews: data.views }));
        resetAllFilters();
        notify("success", data.messageAr);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImportOrderConfirm = async () => {
    if (!importText.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawJson: importText,
          role,
          repId: snapshot.activeRepId,
          replaceDuplicate: importReplaceDup,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("error", data.error ?? "فشل استيراد الطلب.");
        return;
      }
      if (data.snapshot) {
        setSnapshot(data.snapshot as OrdersWorkspaceSnapshot);
      }
      setImportText("");
      setImportReplaceDup(false);
      setShowImportModal(false);
      notify("success", data.messageAr);
    } catch {
      notify("error", "تعذر الاتصال بالخادم أثناء استيراد الطلب.");
    } finally {
      setBusy(false);
    }
  };

  // Active Filter Chips
  const activeChips: Array<{ id: string; labelAr: string; onRemove: () => void }> = [];
  if (filters.search.trim()) {
    activeChips.push({
      id: "search",
      labelAr: `بحث: «${filters.search.trim()}»`,
      onRemove: () => setFilters((p) => ({ ...p, search: "" })),
    });
  }
  for (const st of filters.statuses) {
    activeChips.push({
      id: `st-${st}`,
      labelAr: `الحالة: ${ORDER_STATUS_META[st].labelAr}`,
      onRemove: () =>
        setFilters((p) => ({
          ...p,
          statuses: p.statuses.filter((x) => x !== st),
        })),
    });
  }
  if (filters.distributor !== "ALL") {
    activeChips.push({
      id: "dist",
      labelAr: `الموزع: ${filters.distributor}`,
      onRemove: () => setFilters((p) => ({ ...p, distributor: "ALL" })),
    });
  }
  if (filters.salesRepId !== "ALL") {
    const repLabel =
      snapshot.salesReps.find((r) => r.id === filters.salesRepId)?.nameAr ??
      filters.salesRepId;
    activeChips.push({
      id: "rep",
      labelAr: `المندوب: ${repLabel}`,
      onRemove: () => setFilters((p) => ({ ...p, salesRepId: "ALL" })),
    });
  }
  if (filters.datePreset !== "all") {
    const presetLabels: Record<OrdersDatePreset, string> = {
      all: "",
      today: "تاريخ الإنشاء: اليوم",
      last_7d: "تاريخ الإنشاء: آخر 7 أيام",
      last_30d: "تاريخ الإنشاء: آخر 30 يوماً",
      custom: `فترة الإنشاء: ${filters.customDateFrom || "…"} ← ${filters.customDateTo || "…"}`,
    };
    activeChips.push({
      id: "date",
      labelAr: presetLabels[filters.datePreset],
      onRemove: () =>
        setFilters((p) => ({
          ...p,
          datePreset: "all",
          customDateFrom: "",
          customDateTo: "",
        })),
    });
  }
  if (filters.onlyWithProblem) {
    activeChips.push({
      id: "prob",
      labelAr: "فيه مشكلة",
      onRemove: () => setFilters((p) => ({ ...p, onlyWithProblem: false })),
    });
  }
  if (filters.onlyOverdue) {
    activeChips.push({
      id: "over",
      labelAr: "المتأخرة فقط",
      onRemove: () => setFilters((p) => ({ ...p, onlyOverdue: false })),
    });
  }
  if (filters.onlyPaymentDue) {
    activeChips.push({
      id: "paydue",
      labelAr: "المستحقة الدفع (قاعدة استحقاق)",
      onRemove: () => setFilters((p) => ({ ...p, onlyPaymentDue: false })),
    });
  }
  if (filters.onlyMyOrders) {
    activeChips.push({
      id: "mine",
      labelAr: "طلباتي",
      onRemove: () => setFilters((p) => ({ ...p, onlyMyOrders: false })),
    });
  }

  const cardBg = darkMode
    ? "border-stone-800 bg-[#1B1815]"
    : "border-[#E3D9CB] bg-white";

  const printOrdersList =
    visibleSelectedOrders.length > 0 ? visibleSelectedOrders : filteredOrders;

  return (
    <SindeanAppShell
      activeNavId="orders"
      rootTestId="orders-workspace-shell"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      themeToggleTestId="orders-theme-toggle"
      onOpenCommandPalette={() => setCmdOpen(true)}
      breadcrumbs={[{ label: "قائمة الطلبات" }]}
      getNavBadge={(item) =>
        item.id === "orders"
          ? { text: String(summaryCounters.totalInScope), tone: "bronze" }
          : null
      }
      sidebarFooterCard={
        <div className="rounded-xl border border-white/10 bg-[#221E1B] p-2.5 text-[11px] text-stone-200">
          <div className="flex items-center gap-1.5 font-bold text-[#D19A5E]">
            <Shield className="h-3.5 w-3.5" />
            <span>نطاق المستخدم الحالي</span>
          </div>
          <div className="mt-1 font-extrabold text-white">{roleCfg.titleAr}</div>
          <div className="text-stone-400">{roleCfg.actorName}</div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-stone-400">
            {roleCfg.scopeSummaryAr}
          </p>
        </div>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "orders-role-select",
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => void handleRoleSwitch(next as OrdersRoleKey),
        options: [
          {
            value: "factory_manager",
            labelAr: "مدير المصنع (جميع الطلبات)",
            shortLabelAr: "مدير المصنع",
            actorName: "م. عبدالكريم السديري",
          },
          {
            value: "coordinator",
            labelAr: "منسق الطلبات",
            shortLabelAr: "منسق الطلبات",
            actorName: "أ. ريم الشهري",
          },
          {
            value: "sales_rep",
            labelAr: "مندوب المبيعات (خالد العتيبي)",
            shortLabelAr: "مندوب المبيعات",
            actorName: "خالد العتيبي",
          },
        ],
      }}
      notifications={{
        localTitleAr: "تنبيهات الطلبات",
        scopeRole: role,
        localBadgeCount: summaryCounters.overdue,
        localAlerts: [
          ...(summaryCounters.overdue > 0
            ? [
                {
                  id: "ord-overdue",
                  titleAr: `${summaryCounters.overdue} طلبات متأخرة عن موعد التسليم`,
                  severity: "critical" as const,
                  onClick: () =>
                    setFilters((p) => ({ ...p, onlyOverdue: true })),
                },
              ]
            : []),
          ...(summaryCounters.awaitingApproval > 0
            ? [
                {
                  id: "ord-approval",
                  titleAr: `${summaryCounters.awaitingApproval} طلبات بانتظار الاعتماد`,
                  severity: "warning" as const,
                  href: "/approval",
                },
              ]
            : []),
          ...(summaryCounters.withProblem > 0
            ? [
                {
                  id: "ord-problem",
                  titleAr: `${summaryCounters.withProblem} طلبات تحتوي على استثناء للمتابعة`,
                  severity: "warning" as const,
                  onClick: () =>
                    setFilters((p) => ({ ...p, onlyWithProblem: true })),
                },
              ]
            : []),
        ],
      }}
      headerActions={
        <button
          type="button"
          onClick={() => setShowDemoBar((v) => !v)}
          aria-label="إظهار أو إخفاء شريط السيناريوهات التجريبية"
          title="سيناريوهات تجريبية"
          className={`inline-flex h-9 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
            showDemoBar
              ? "border-[#B87A3D] bg-[#B87A3D]/15 text-[#99612B] dark:text-[#E5B176]"
              : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] dark:border-stone-700 dark:bg-[#221E1B] dark:text-stone-200"
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">سيناريوهات</span>
        </button>
      }
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={
            toast?.type === "error"
              ? "error"
              : toast?.type === "warning"
                ? "warn"
                : "success"
          }
          testId="orders-toast"
          onClose={() => setToast(null)}
        />
      }
    >
      {/* ================================================================== */}
      {/* DEDICATED PRINT-ONLY SHEET (prints ONLY selected orders cleanly!)   */}
      {/* ================================================================== */}
      <div className="print-work-order-sheet hidden p-6 text-right" dir="rtl">
        <div className="border-b-2 border-[#171412] pb-3">
          <div className="text-xs font-bold text-[#99612B]">
            مصنع سنديان لأبواب WPC — الرياض | كشف متابعة الطلبات
          </div>
          <h1 className="mt-1 text-xl font-black">
            تقرير الطلبات المحددة ({printOrdersList.length} طلب)
          </h1>
          <div className="text-xs text-stone-600">
            النطاق: {roleCfg.titleAr} ({roleCfg.actorName}) · تاريخ الطباعة:{" "}
            {formatRiyadhShortDate(new Date().toISOString())}
          </div>
        </div>
        <table className="mt-4 w-full border-collapse text-right text-xs">
          <thead>
            <tr className="border-b border-stone-400 bg-stone-100">
              <th className="p-2">رقم الطلب</th>
              <th className="p-2">العميل</th>
              <th className="p-2">الحالة</th>
              <th className="p-2">الأبواب</th>
              <th className="p-2">الإجمالي</th>
              <th className="p-2">المتبقي المؤكد</th>
              <th className="p-2">موعد التسليم</th>
            </tr>
          </thead>
          <tbody>
            {printOrdersList.map((o) => (
              <tr key={o.id} className="border-b border-stone-200">
                <td className="p-2 font-mono font-bold">{o.orderCode}</td>
                <td className="p-2">{o.customerName}</td>
                <td className="p-2">{ORDER_STATUS_META[o.status].labelAr}</td>
                <td className="p-2 font-mono">
                  {o.metrics.readyDoors}/{o.totalDoors}
                </td>
                <td className="p-2 font-mono">
                  {formatSarFromHalala(o.totalHalala)}
                </td>
                <td className="p-2 font-mono">
                  {formatSarFromHalala(o.metrics.outstandingBalanceHalala)}
                </td>
                <td className="p-2">{formatRiyadhShortDate(o.deliveryDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* MAIN WORKSPACE CONTENT */}
      <main className="no-print mx-auto w-full max-w-[1600px] flex-1 space-y-4 p-4 sm:p-6">
            {/* Sales Rep Mode Banner (Prompt 05 Section 13 Mandatory!) */}
            {role === "sales_rep" && (
              <div
                data-testid="sales-rep-scope-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs text-sky-950"
              >
                <div className="flex items-center gap-2 font-extrabold">
                  <Shield className="h-4 w-4 text-sky-700" />
                  <span>
                    تعرض طلباتك فقط. — تعرض الطلبات المرتبطة بالمندوب{" "}
                    <strong>{snapshot.activeRepName ?? "خالد العتيبي"}</strong> في جميع طرق
                    العرض والبحث والطباعة والتصدير.
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold text-sky-800">
                  نطاقك: {summaryCounters.totalInScope} طلب
                </span>
              </div>
            )}

            {/* Out-of-Scope URL Guard Alert */}
            {snapshot.outOfScopeRequestedOrder && (
              <div
                role="alert"
                data-testid="out-of-scope-alert"
                className="flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-950"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
                <span>
                  هذا الطلب ({snapshot.outOfScopeRequestedOrder}) غير متاح ضمن نطاق العرض
                  الحالي.
                </span>
              </div>
            )}

            {/* Optional Demo Scenarios Quick Walkthrough Bar */}
            {showDemoBar && (
              <div
                data-testid="orders-demo-bar"
                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
                  darkMode
                    ? "border-[#B87A3D]/40 bg-[#1C1917] text-stone-200"
                    : "border-[#B87A3D]/40 bg-[#FBF7F0] text-[#171412]"
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-extrabold text-[#99612B] dark:text-[#D19A5E]">
                    تجربة السيناريوهات:
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRoleSwitch("factory_manager")}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    1. مدير المصنع
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRoleSwitch("sales_rep")}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    2. مندوب (خالد)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ord42 = enrichedScopedOrders.find(
                        (o) => o.orderCode === "ORD-2026-0042"
                      );
                      if (ord42) setPreviewOrderId(ord42.id);
                    }}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    3. ORD-2026-0042
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetAllFilters();
                      setFilters((p) => ({ ...p, search: "ORD-2026-0047" }));
                    }}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    4. متأخر + راكد (0047)
                  </button>
                  <button
                    type="button"
                    onClick={() => changeViewMode("kanban")}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    5. كانبان للعرض فقط
                  </button>
                  <button
                    type="button"
                    onClick={() => changeViewMode("calendar")}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-bold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    6. التقويم التشغيلي
                  </button>
                </div>
              </div>
            )}

            {/* TITLE + SUMMARY COUNTERS + PRIMARY ACTIONS */}
            <SindeanPageHeader
              title="الطلبات"
              description="تابع طلبات العملاء، وراقب تقدم الإنتاج، واكتشف الطلبات التي تحتاج إلى اهتمامك."
              badges={
                <SindeanStatusBadge
                  tone="charcoal"
                  mono
                  data-testid="orders-count-badge"
                >
                  {filteredOrders.length} / {summaryCounters.totalInScope}
                </SindeanStatusBadge>
              }
              actions={
                <>
                  <Link
                    href={`/configurator?role=${role === "sales_rep" ? "sales_rep" : "coordinator"}`}
                    data-testid="new-order-link"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 font-extrabold text-white shadow-xs hover:bg-[#0a553d]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>طلب جديد</span>
                  </Link>

                  <button
                    type="button"
                    data-testid="open-import-order-btn"
                    onClick={() => setShowImportModal(true)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-bold ${cardBg} hover:border-[#B87A3D] cursor-pointer`}
                  >
                    <Upload className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>استيراد طلب JSON</span>
                  </button>

                  <button
                    type="button"
                    data-testid="export-filtered-csv-btn"
                    onClick={() =>
                      handleExportCsv(
                        visibleSelectedOrders.length > 0
                          ? visibleSelectedOrders
                          : filteredOrders,
                        visibleSelectedOrders.length > 0
                          ? "الطلبات المحددة"
                          : "نتائج التصفية الحالية"
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-bold ${cardBg} hover:border-[#B87A3D] cursor-pointer`}
                  >
                    <Download className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>تصدير CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSaveViewModal(true)}
                    data-testid="open-save-view-btn"
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-bold ${cardBg} hover:border-[#B87A3D] cursor-pointer`}
                  >
                    <Save className="h-3.5 w-3.5 text-[#0E6B4E]" />
                    <span>حفظ العرض</span>
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-advanced-filters-btn"
                    onClick={() => setShowAdvancedFilters((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-bold transition cursor-pointer ${
                      showAdvancedFilters
                        ? "border-[#171412] bg-[#171412] text-white dark:bg-[#B87A3D] dark:border-[#B87A3D]"
                        : `${cardBg} hover:border-[#B87A3D]`
                    }`}
                  >
                    <Filter className="h-3.5 w-3.5" />
                    <span>تصفية متقدمة</span>
                  </button>
                </>
              }
            />

            {/* LIVE DERIVED SUMMARY MINI-CARDS */}
            <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(
                [
                  {
                    key: "awaiting",
                    label: "بانتظار الاعتماد",
                    count: summaryCounters.awaitingApproval,
                    tone: "warning" as const,
                    onClick: () =>
                      setFilters({
                        ...BLANK_ORDERS_FILTER,
                        statuses: ["AWAITING_APPROVAL"],
                      }),
                  },
                  {
                    key: "in_prod",
                    label: "قيد الإنتاج",
                    count: summaryCounters.inProduction,
                    tone: "info" as const,
                    onClick: () =>
                      setFilters({
                        ...BLANK_ORDERS_FILTER,
                        statuses: ["IN_PRODUCTION"],
                      }),
                  },
                  {
                    key: "overdue",
                    label: "متأخرة",
                    count: summaryCounters.overdue,
                    tone: "danger" as const,
                    onClick: () =>
                      setFilters({
                        ...BLANK_ORDERS_FILTER,
                        onlyOverdue: true,
                      }),
                  },
                  {
                    key: "problem",
                    label: "تحتوي على مشكلة",
                    count: summaryCounters.withProblem,
                    tone: "bronze" as const,
                    onClick: () =>
                      setFilters({
                        ...BLANK_ORDERS_FILTER,
                        onlyWithProblem: true,
                      }),
                  },
                ] as const
              ).map((stat) => (
                <SindeanKpiCard
                  key={stat.key}
                  compact
                  data-testid={`summary-stat-${stat.key}`}
                  label={stat.label}
                  value={stat.count}
                  tone={stat.tone}
                  onClick={() => {
                    stat.onClick();
                    setActiveViewCode(null);
                    setPage(1);
                  }}
                />
              ))}
            </section>

            {/* SAVED VIEWS BAR */}
            <section
              aria-label="العروض المحفوظة"
              className={`rounded-2xl border p-3.5 ${cardBg}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 pl-1 font-black text-[#99612B] dark:text-[#D19A5E]">
                    <Bookmark className="h-3.5 w-3.5" />
                    العروض المحفوظة:
                  </span>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className={`rounded-xl border px-3 py-1 font-bold transition ${
                      activeViewCode === null && activeChips.length === 0
                        ? "border-[#171412] bg-[#171412] text-white"
                        : "border-stone-300 dark:border-stone-700"
                    }`}
                  >
                    الكل ({summaryCounters.totalInScope})
                  </button>

                  {snapshot.savedViews.map((v) => {
                    const isActive = activeViewCode === v.viewCode;
                    return (
                      <div
                        key={v.id}
                        className="inline-flex items-center gap-1"
                      >
                        {renamingViewId === v.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={renameViewText}
                              onChange={(e) => setRenameViewText(e.target.value)}
                              className="w-28 rounded-lg border border-[#B87A3D] px-2 py-0.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => void handleRenameCustomView(v.id)}
                              className="rounded bg-[#0E6B4E] px-2 py-0.5 text-[10px] font-bold text-white"
                            >
                              حفظ
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid={`saved-view-${v.viewCode}`}
                            onClick={() => applySavedView(v)}
                            className={`rounded-xl border px-3 py-1 font-bold transition ${
                              isActive
                                ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                                : darkMode
                                  ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                                  : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                            }`}
                          >
                            {v.nameAr}
                          </button>
                        )}
                        {!v.isDefault && renamingViewId !== v.id && (
                          <>
                            <button
                              type="button"
                              aria-label={`إعادة تسمية ${v.nameAr}`}
                              onClick={() => {
                                setRenamingViewId(v.id);
                                setRenameViewText(v.nameAr);
                              }}
                              className="rounded p-1 text-stone-400 hover:text-[#B87A3D]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`حذف ${v.nameAr}`}
                              onClick={() => void handleDeleteCustomView(v)}
                              className="rounded p-1 text-stone-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => void handleRestoreDefaults()}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-500 hover:text-[#B87A3D]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>استعادة الافتراضية</span>
                </button>
              </div>
            </section>

            {/* SEARCH + 3-VIEW SWITCHER BAR */}
            <section className="flex flex-wrap items-center justify-between gap-3">
              {/* Live Search */}
              <div className="relative min-w-[240px] flex-1 max-w-md">
                <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-stone-400" />
                <input
                  ref={searchInputRef}
                  type="search"
                  data-testid="orders-search-input"
                  value={filters.search}
                  onChange={(e) => {
                    setFilters((p) => ({ ...p, search: e.target.value }));
                    setPage(1);
                  }}
                  placeholder="بحث برقم الطلب، العميل، الموزع، المندوب، أو الباب (DR-)..."
                  className={`w-full rounded-xl border py-2 pl-3 pr-9 text-xs focus:border-[#B87A3D] focus:outline-none ${cardBg}`}
                />
              </div>

              {/* 3-Mode View Switcher: الجدول | الكانبان | التقويم */}
              <SindeanTabsBar<OrdersViewMode>
                ariaLabel="أنماط عرض الطلبات"
                variant="charcoal"
                activeKey={viewMode}
                onChange={changeViewMode}
                items={[
                  {
                    key: "table",
                    label: "الجدول",
                    icon: <Table2 className="h-3.5 w-3.5" />,
                    testId: "view-switch-table",
                  },
                  {
                    key: "kanban",
                    label: "الكانبان",
                    icon: <Kanban className="h-3.5 w-3.5" />,
                    testId: "view-switch-kanban",
                  },
                  {
                    key: "calendar",
                    label: "التقويم",
                    icon: <Calendar className="h-3.5 w-3.5" />,
                    testId: "view-switch-calendar",
                  },
                ]}
              />
            </section>

            {/* ADVANCED FILTERS PANEL */}
            {showAdvancedFilters && (
              <section
                data-testid="advanced-filters-panel"
                className={`rounded-2xl border p-4 text-xs space-y-3.5 ${cardBg}`}
              >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Distributor Filter */}
                  <div>
                    <label className="mb-1 block font-bold text-stone-500">الموزع</label>
                    <select
                      value={filters.distributor}
                      onChange={(e) => {
                        setFilters((p) => ({ ...p, distributor: e.target.value }));
                        setPage(1);
                      }}
                      className={`w-full rounded-xl border px-3 py-2 text-xs ${cardBg}`}
                    >
                      <option value="ALL">جميع الموزعين</option>
                      {snapshot.distributors.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Sales Rep Filter (Locked when in Sales Rep scope!) */}
                  <div>
                    <label className="mb-1 block font-bold text-stone-500">المندوب</label>
                    <select
                      data-testid="filter-sales-rep-select"
                      disabled={role === "sales_rep"}
                      value={role === "sales_rep" ? (snapshot.activeRepId ?? "ALL") : filters.salesRepId}
                      onChange={(e) => {
                        setFilters((p) => ({ ...p, salesRepId: e.target.value }));
                        setPage(1);
                      }}
                      className={`w-full rounded-xl border px-3 py-2 text-xs disabled:opacity-60 ${cardBg}`}
                    >
                      {role !== "sales_rep" && <option value="ALL">جميع المندوبين</option>}
                      {snapshot.salesReps.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nameAr}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Created Date Range Preset */}
                  <div>
                    <label className="mb-1 block font-bold text-stone-500">
                      فترة تاريخ إنشاء الطلب
                    </label>
                    <select
                      value={filters.datePreset}
                      onChange={(e) => {
                        setFilters((p) => ({
                          ...p,
                          datePreset: e.target.value as OrdersDatePreset,
                        }));
                        setPage(1);
                      }}
                      className={`w-full rounded-xl border px-3 py-2 text-xs ${cardBg}`}
                    >
                      <option value="all">كل الفترات</option>
                      <option value="today">اليوم</option>
                      <option value="last_7d">آخر 7 أيام</option>
                      <option value="last_30d">آخر 30 يوماً</option>
                      <option value="custom">فترة مخصصة</option>
                    </select>
                  </div>

                  {/* Problem & Overdue Toggles */}
                  <div className="flex flex-col justify-end gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-bold">
                      <input
                        type="checkbox"
                        checked={filters.onlyWithProblem}
                        onChange={(e) => {
                          setFilters((p) => ({
                            ...p,
                            onlyWithProblem: e.target.checked,
                          }));
                          setPage(1);
                        }}
                        className="h-4 w-4 accent-rose-600"
                      />
                      <span>فيه مشكلة فقط (متأخر / راكد / متوقف / إعادة عمل)</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 font-bold">
                      <input
                        type="checkbox"
                        checked={filters.onlyPaymentDue}
                        onChange={(e) => {
                          setFilters((p) => ({
                            ...p,
                            onlyPaymentDue: e.target.checked,
                          }));
                          setPage(1);
                        }}
                        className="h-4 w-4 accent-[#0E6B4E]"
                      />
                      <span>مستحق الدفع الآن فقط</span>
                    </label>
                  </div>
                </div>

                {filters.datePreset === "custom" && (
                  <div className="flex flex-wrap items-center gap-3">
                    <div>
                      <label className="ml-1.5 font-bold text-stone-500">من:</label>
                      <input
                        type="date"
                        dir="ltr"
                        value={filters.customDateFrom}
                        onChange={(e) =>
                          setFilters((p) => ({ ...p, customDateFrom: e.target.value }))
                        }
                        className={`rounded-lg border px-2 py-1 font-mono ${cardBg}`}
                      />
                    </div>
                    <div>
                      <label className="ml-1.5 font-bold text-stone-500">إلى:</label>
                      <input
                        type="date"
                        dir="ltr"
                        value={filters.customDateTo}
                        onChange={(e) =>
                          setFilters((p) => ({ ...p, customDateTo: e.target.value }))
                        }
                        className={`rounded-lg border px-2 py-1 font-mono ${cardBg}`}
                      />
                    </div>
                  </div>
                )}

                {/* Multi-Status Checkboxes (OR inside Status) */}
                <div>
                  <div className="mb-1.5 font-bold text-stone-500">
                    تصفية متعددة حسب حالة الطلب (اختيار أكثر من حالة يعمل بمنطق OR):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ORDER_STATUS_LIST.map((st) => {
                      const active = filters.statuses.includes(st.code);
                      return (
                        <button
                          key={st.code}
                          type="button"
                          data-testid={`filter-status-${st.code}`}
                          onClick={() => {
                            setFilters((p) => ({
                              ...p,
                              statuses: active
                                ? p.statuses.filter((x) => x !== st.code)
                                : [...p.statuses, st.code],
                            }));
                            setPage(1);
                          }}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                            active
                              ? "border-[#171412] bg-[#171412] text-white"
                              : `${st.badgeClass} opacity-80 hover:opacity-100`
                          }`}
                        >
                          {st.labelAr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* ACTIVE FILTER CHIPS STRIP */}
            {activeChips.length > 0 && (
              <div
                data-testid="active-filter-chips"
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <span className="font-bold text-stone-500">
                  الفلاتر النشطة ({filteredOrders.length} نتيجة):
                </span>
                {activeChips.map((chip) => (
                  <span
                    key={chip.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#B87A3D]/40 bg-[#B87A3D]/15 px-3 py-1 font-bold text-[#99612B] dark:text-[#F2C78C]"
                  >
                    <span>{chip.labelAr}</span>
                    <button
                      type="button"
                      aria-label={`إزالة فلتر ${chip.labelAr}`}
                      onClick={() => {
                        chip.onRemove();
                        setActiveViewCode(null);
                      }}
                      className="rounded-full p-0.5 hover:bg-black/10"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  data-testid="clear-all-filters-btn"
                  onClick={resetAllFilters}
                  className="text-xs font-extrabold text-rose-700 hover:underline dark:text-rose-400"
                >
                  مسح جميع الفلاتر
                </button>
              </div>
            )}

            {/* CONTEXTUAL BULK ACTIONS BAR (only operates on visible selected rows!) */}
            {visibleSelectedOrders.length > 0 && (
              <div
                data-testid="bulk-actions-bar"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0E6B4E] bg-[#171412] px-4 py-3 text-xs text-white shadow-md"
              >
                <div className="font-extrabold">
                  تم تحديد{" "}
                  <span
                    data-testid="bulk-selected-count"
                    className="rounded-md bg-[#0E6B4E] px-2 py-0.5 font-mono"
                  >
                    {visibleSelectedOrders.length}
                  </span>{" "}
                  طلب من النتائج الظاهرة
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="bulk-print-btn"
                    onClick={handlePrintSelected}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-bold hover:bg-white/25"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#F2C78C]" />
                    <span>طباعة المحدد</span>
                  </button>
                  <button
                    type="button"
                    data-testid="bulk-export-csv-btn"
                    onClick={() =>
                      handleExportCsv(visibleSelectedOrders, "الطلبات المحددة")
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-1.5 font-bold hover:bg-[#0a553d]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>تصدير المحدد CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="rounded-xl border border-white/20 px-3 py-1.5 font-bold hover:bg-white/10"
                  >
                    إلغاء التحديد
                  </button>
                </div>
              </div>
            )}

            {/* ACTIVE VIEW CONTENT (Table | Kanban | Calendar — SINGLE DATA SOURCE!) */}
            {viewMode === "table" && (
              <OrdersTableView
                orders={filteredOrders}
                totalFilteredCount={filteredOrders.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                sortBy={sortBy}
                sortDir={sortDir}
                onSortChange={handleSortChange}
                selectedIds={selectedIds}
                onToggleSelect={handleToggleSelect}
                onToggleSelectAllVisible={handleToggleSelectAllVisible}
                onOpenPreview={(o) => setPreviewOrderId(o.id)}
                onCopyOrderCode={(c) => void handleCopyCode(c)}
                copiedCode={copiedCode}
                darkMode={darkMode}
              />
            )}

            {viewMode === "kanban" && (
              <OrdersKanbanView
                orders={filteredOrders}
                onOpenPreview={(o) => setPreviewOrderId(o.id)}
                onKanbanDropRejected={handleKanbanDropRejected}
                darkMode={darkMode}
              />
            )}

            {viewMode === "calendar" && (
              <OrdersCalendarView
                orders={filteredOrders}
                onOpenPreview={(o) => setPreviewOrderId(o.id)}
                darkMode={darkMode}
              />
            )}
          </main>

      {/* QUICK PREVIEW SLIDE-OVER DRAWER */}
      <OrderQuickPreviewDrawer
        order={previewOrder}
        role={role}
        darkMode={darkMode}
        copiedCode={copiedCode}
        onClose={() => setPreviewOrderId(null)}
        onCopyOrderCode={(c) => void handleCopyCode(c)}
        onExportSingleJson={handleExportSingleJson}
        onNotify={(type, text) => notify(type, text)}
      />

      {/* MODAL: SAVE CUSTOM VIEW */}
      {showSaveViewModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="save-view-modal"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-3.5 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">حفظ عرض مخصص جديد</h3>
              <button
                type="button"
                onClick={() => setShowSaveViewModal(false)}
                className="rounded p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-stone-500">
              سيحفظ هذا العرض الفلاتر النشطة وطريقة العرض الحالية (
              <strong>
                {viewMode === "table"
                  ? "الجدول"
                  : viewMode === "kanban"
                    ? "الكانبان"
                    : "التقويم"}
              </strong>
              ) والترتيب، ضمن نطاق صلاحياتك فقط.
            </p>
            <input
              type="text"
              data-testid="new-view-name-input"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder="مثال: طلبات جدة المتأخرة"
              className={`w-full rounded-xl border px-3 py-2 text-xs ${cardBg}`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveViewModal(false)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || newViewName.trim().length < 2}
                data-testid="confirm-save-view-btn"
                onClick={() => void handleSaveCustomView()}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
              >
                حفظ العرض
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: IMPORT ORDER JSON FROM SCREEN 04 */}
      {showImportModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="import-order-modal"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3.5 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">استيراد طلب JSON (من الشاشة 04)</h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-stone-500">
              اختر ملف JSON صادر من شاشة مراجعة الطلب وإرساله (04) أو الصق محتواه أدناه
              لمعاينته قبل الإضافة.
            </p>
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setImportText(String(reader.result ?? ""));
                reader.readAsText(file);
                e.target.value = "";
              }}
              className="block w-full text-xs file:ml-3 file:rounded-lg file:border-0 file:bg-[#171412] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
            />
            <textarea
              rows={5}
              dir="ltr"
              data-testid="import-order-textarea"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"orderId": "ORD-2026-9001", "customer": {"name": "..."}, "lines": [...]}'
              className={`w-full rounded-xl border p-3 font-mono text-xs ${cardBg}`}
            />

            {/* Structured Preview Before Adding */}
            {importPreview && (
              importPreview.ok ? (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950 space-y-1">
                  <div className="font-extrabold">
                    معاينة قبل الإضافة: {importPreview.order.orderCode}
                  </div>
                  <div>
                    العميل: <strong>{importPreview.order.customerName}</strong> · الأبواب:{" "}
                    <strong className="font-mono">{importPreview.order.totalDoors}</strong> ·
                    الإجمالي:{" "}
                    <strong dir="ltr" className="font-mono">
                      {formatSarFromHalala(importPreview.order.totalHalala)}
                    </strong>
                  </div>
                  {importPreview.isDuplicate && (
                    <label className="mt-1 flex items-center gap-2 font-bold text-amber-900">
                      <input
                        type="checkbox"
                        checked={importReplaceDup}
                        onChange={(e) => setImportReplaceDup(e.target.checked)}
                      />
                      <span>هذا الرقم موجود مسبقاً — تأكيد تحديث الطلب الموجود</span>
                    </label>
                  )}
                </div>
              ) : (
                <div
                  data-testid="import-order-error"
                  className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-900"
                >
                  {importPreview.errorAr}
                </div>
              )
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  !importPreview ||
                  !importPreview.ok ||
                  (importPreview.isDuplicate && !importReplaceDup)
                }
                data-testid="confirm-import-order-btn"
                onClick={() => void handleImportOrderConfirm()}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
              >
                إضافة الطلب للقائمة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMMAND PALETTE (Ctrl+K / Cmd+K) */}
      {cmdOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20"
          role="dialog"
          aria-modal="true"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className={`w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl ${cardBg}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3 dark:border-stone-800">
              <Search className="h-4 w-4 text-stone-400" />
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="ابحث عن طلب داخل نطاقك أو انتقل لطريقة عرض..."
                className="flex-1 bg-transparent text-xs focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="rounded p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 text-xs">
              {enrichedScopedOrders
                .filter((o) => {
                  const q = cmdQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    o.orderCode.toLowerCase().includes(q) ||
                    o.customerName.toLowerCase().includes(q)
                  );
                })
                .slice(0, 8)
                .map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setCmdOpen(false);
                      setCmdQuery("");
                      setPreviewOrderId(o.id);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-right hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <div>
                      <span dir="ltr" className="font-mono font-black">
                        {o.orderCode}
                      </span>{" "}
                      — {o.customerName}
                    </div>
                    <span className="text-[10px] text-stone-500">
                      {ORDER_STATUS_META[o.status].labelAr}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </SindeanAppShell>
  );
}
