"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownCircle,
  ClipboardCheck,
  FileJson,
  GitBranch,
  History,
  Layers,
  Lock,
  Package,
  Palette,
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
} from "@/components/ui";
import {
  DEFAULT_INVENTORY_FILTERS,
  INVENTORY_ROLES,
} from "@/domain/inventory/config";
import {
  buildInventoryExportPayload,
  buildMaterialsCsv,
  buildScreen03FilmsExportPayload,
  buildUnifiedLedgerRows,
  computeAllMaterialBalances,
  computeFilmAvailabilities,
  computeInventoryAlerts,
  computeInventoryOverview,
  computeIssueOrders,
  computeReorderCandidates,
  filterAndSortMaterialBalances,
} from "@/domain/inventory/engine";
import type {
  InventoryFiltersState,
  InventoryRoleKey,
  InventoryTabKey,
  InventoryWorkspaceResponse,
  RevisionMaterialStateKind,
  StocktakeReasonCode,
  UnavailableFilmDisplayMode,
  UnifiedLedgerRow,
} from "@/domain/inventory/types";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import { FilmSwatchSvg } from "./FilmSwatchSvg";
import { IssueOrderDrawer, MaterialDetailDrawer } from "./InventoryDrawers";
import {
  ImportExportModal,
  IssueExecutionModal,
  MovementDetailModal,
  OrderLifecycleStockModal,
  StocktakeModal,
  SupplyReceiptModal,
} from "./InventoryModals";
import {
  DecorativeFilmsTab,
  InventoryLedgerTab,
  IssueOrdersTab,
  MaterialsBalanceTab,
} from "./InventoryTabsContent";

interface InventoryWorkspaceClientProps {
  initialWorkspace: InventoryWorkspaceResponse;
  initialTab?: InventoryTabKey;
  initialMaterialId?: string | null;
  initialOrderId?: string | null;
  initialIssueOrderId?: string | null;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

function triggerBrowserDownload(
  content: string,
  filename: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function InventoryWorkspaceClient({
  initialWorkspace,
  initialTab = "materials",
  initialMaterialId = null,
  initialOrderId = null,
  initialIssueOrderId = null,
}: InventoryWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<InventoryWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<InventoryRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<InventoryTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);

  // Filters & Drilldown
  const [filters, setFilters] = useState<InventoryFiltersState>(() => ({
    ...DEFAULT_INVENTORY_FILTERS,
    orderId: initialOrderId ? initialOrderId.trim() : "ALL",
  }));
  const [ledgerMaterialFilter, setLedgerMaterialFilter] = useState<string>("ALL");

  // Drawers & Modals
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(
    initialMaterialId
  );
  const [selectedIssueOrderId, setSelectedIssueOrderId] = useState<string | null>(
    initialIssueOrderId
  );
  const [supplyModalMatId, setSupplyModalMatId] = useState<string | null>(null);
  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [stocktakeModalMatId, setStocktakeModalMatId] = useState<string | null>(null);
  const [stocktakeModalOpen, setStocktakeModalOpen] = useState(false);
  const [executeIssueId, setExecuteIssueId] = useState<string | null>(null);
  const [selectedLedgerRow, setSelectedLedgerRow] =
    useState<UnifiedLedgerRow | null>(null);
  const [lifecycleModalOpen, setLifecycleModalOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);

  // Deterministic live clock initialized from server generatedAt (zero hydration mismatch)
  const initialServerMs = useMemo(() => {
    const parsed = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(parsed) ? parsed : 1795400000000;
  }, [initialWorkspace.generatedAt]);
  const [nowMs, setNowMs] = useState<number>(initialServerMs);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Fixed bottom-left toasts (zero layout shift)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback(
    (kind: "success" | "warn" | "error", text: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5200);
    },
    []
  );

  const perms = INVENTORY_ROLES[role] ?? INVENTORY_ROLES.warehouse_manager;
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  // ============================================================================
  // SINGLE-SOURCE DERIVED ENGINE (ZERO INDEPENDENT / HARDCODED BALANCES!)
  // ============================================================================
  const { balances, balanceById, reservationsByOrderMaterial } = useMemo(
    () =>
      computeAllMaterialBalances({
        materials: workspace.materials,
        stockMovements: workspace.stockMovements,
        reservationEvents: workspace.reservationEvents,
      }),
    [workspace.materials, workspace.stockMovements, workspace.reservationEvents]
  );

  const films = useMemo(() => computeFilmAvailabilities(balances), [balances]);

  const computedIssueOrders = useMemo(
    () =>
      computeIssueOrders({
        issueOrders: workspace.issueOrders,
        balanceById,
        reservationsByOrderMaterial,
      }),
    [workspace.issueOrders, balanceById, reservationsByOrderMaterial]
  );

  const alerts = useMemo(
    () =>
      computeInventoryAlerts({
        balances,
        films,
        computedIssueOrders,
      }),
    [balances, films, computedIssueOrders]
  );

  const overview = useMemo(
    () =>
      computeInventoryOverview({
        balances,
        films,
        computedIssueOrders,
      }),
    [balances, films, computedIssueOrders]
  );

  const reorderCandidates = useMemo(
    () => computeReorderCandidates(balances),
    [balances]
  );

  const ledgerRows = useMemo(
    () =>
      buildUnifiedLedgerRows({
        materials: workspace.materials,
        stockMovements: workspace.stockMovements,
        reservationEvents: workspace.reservationEvents,
      }),
    [workspace.materials, workspace.stockMovements, workspace.reservationEvents]
  );

  const filteredBalances = useMemo(
    () => filterAndSortMaterialBalances(balances, filters),
    [balances, filters]
  );

  const availableOrderIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of balances) {
      for (const oid of b.linkedOrderIds) set.add(oid);
    }
    for (const io of workspace.issueOrders) set.add(io.orderId);
    return Array.from(set).sort();
  }, [balances, workspace.issueOrders]);

  const existingMovementIds = useMemo(
    () => new Set(workspace.stockMovements.map((m) => m.movementId)),
    [workspace.stockMovements]
  );

  const selectedMaterialBalance = selectedMaterialId
    ? balanceById.get(selectedMaterialId) ?? null
    : null;
  const selectedComputedIssue = selectedIssueOrderId
    ? computedIssueOrders.find(
        (io) => io.order.issueOrderId === selectedIssueOrderId
      ) ?? null
    : null;
  const executeComputedIssue = executeIssueId
    ? computedIssueOrders.find((io) => io.order.issueOrderId === executeIssueId) ??
      null
    : null;

  // ============================================================================
  // SERVER ACTION DISPATCHERS
  // ============================================================================
  const handleRoleSwitch = async (nextRole: InventoryRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/inventory?role=${encodeURIComponent(nextRole)}`);
      if (!res.ok) throw new Error("تعذر تبديل الدور.");
      const data = (await res.json()) as InventoryWorkspaceResponse;
      setWorkspace(data);
      setRole(nextRole);
      setSelectedMaterialId(null);
      setSelectedIssueOrderId(null);
      notify(
        "success",
        `تم التبديل إلى دور «${INVENTORY_ROLES[nextRole].titleAr}» وتطبيق صلاحيات الخادم.`
      );
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "فشل تحميل الصلاحيات للدور المختار."
      );
    } finally {
      setBusy(false);
    }
  };

  const dispatchAction = async (
    body: Record<string, unknown>
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await fetch("/api/inventory/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, role }),
      });
      const json = (await res.json()) as {
        workspace?: InventoryWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", json.error ?? "تعذر تنفيذ العملية المخزنية.");
        return false;
      }
      if (json.workspace) {
        setWorkspace(json.workspace);
      }
      notify("success", json.messageAr ?? "تم تنفيذ العملية المخزنية بنجاح.");
      return true;
    } catch {
      notify("error", "تعذر الاتصال بالخادم لتنفيذ العملية.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Exports
  const handleExportFullJson = () => {
    const payload = buildInventoryExportPayload(workspace);
    triggerBrowserDownload(
      JSON.stringify(payload, null, 2),
      `sindean-inventory-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json;charset=utf-8"
    );
    notify("success", "تم تصدير ملف بيانات المخزون الكامل بصيغة JSON.");
  };

  const handleExportFilmsJson = () => {
    const payload = buildScreen03FilmsExportPayload(films, workspace.config);
    triggerBrowserDownload(
      JSON.stringify(payload, null, 2),
      `sindean-films-availability-03-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json;charset=utf-8"
    );
    notify("success", "تم تصدير ملف توفر أفلام الألوان الجاهز لاختبار شاشة 03.");
  };

  const handleExportMaterialsCsv = () => {
    const csv = buildMaterialsCsv(filteredBalances);
    triggerBrowserDownload(
      csv,
      `sindean-materials-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8"
    );
    notify("success", "تم تصدير جدول المواد بصيغة CSV آمنة ومتوافقة مع العربية.");
  };

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    notify("success", `تم نسخ رمز المادة ${code}.`);
  };

  // Interactive KPI click handlers (Section 5 — NEVER decorative!)
  const applyKpiFilter = (
    kind: "ALL" | "BELOW_REORDER" | "ZERO" | "RESERVED" | "PENDING_ISSUES" | "SHORTAGE_ORDERS"
  ) => {
    if (kind === "PENDING_ISSUES") {
      setActiveTab("issues");
      return;
    }
    setActiveTab("materials");
    if (kind === "ALL") {
      setFilters(DEFAULT_INVENTORY_FILTERS);
    } else if (kind === "BELOW_REORDER") {
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, onlyBelowReorder: true });
    } else if (kind === "ZERO") {
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, onlyZeroAvailable: true });
    } else if (kind === "RESERVED") {
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, onlyWithReservations: true });
    } else if (kind === "SHORTAGE_ORDERS") {
      const firstOrd = overview.affectedOrderCodes[0] ?? "ALL";
      setFilters({ ...DEFAULT_INVENTORY_FILTERS, orderId: firstOrd });
    }
  };

  return (
    <SindeanAppShell
      activeNavId="inventory"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "إدارة المخزون والمواد" }]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-semibold">
            {riyadhClock.timeAr}
          </span>
        </>
      }
      headerSearch={
        !workspace.restrictedExternalRole ? (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5C534B]" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => {
                setFilters((prev) => ({ ...prev, search: e.target.value }));
                if (activeTab !== "materials") setActiveTab("materials");
              }}
              placeholder="بحث سريع عن مادة..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-1.5 pr-8 pl-2.5 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
        ) : undefined
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "role-switcher-select",
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => handleRoleSwitch(next as InventoryRoleKey),
        options: (Object.keys(INVENTORY_ROLES) as InventoryRoleKey[]).map(
          (rk) => ({
            value: rk,
            labelAr: INVENTORY_ROLES[rk].titleAr,
            shortLabelAr: INVENTORY_ROLES[rk].titleAr,
            actorName: INVENTORY_ROLES[rk].actorName,
          })
        ),
      }}
      showLiveNotifications={!workspace.restrictedExternalRole}
      notifications={
        !workspace.restrictedExternalRole
          ? {
              localTitleAr: "تنبيهات المستودع",
              scopeRole: role,
              localBadgeCount: alerts.length,
              localAlerts: alerts.slice(0, 6).map((a) => ({
                id: a.alertId,
                titleAr: a.kindLabelAr,
                subtitleAr: `${a.materialNameAr} · ${a.relevantQtyLabelAr}`,
                severity: "warning" as const,
                onClick: () => {
                  if (a.issueOrderId) {
                    setSelectedIssueOrderId(a.issueOrderId);
                  } else {
                    setSelectedMaterialId(a.materialId);
                  }
                },
              })),
            }
          : undefined
      }
    >

          {/* Main Workspace Container */}
          <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 space-y-5 p-4 lg:p-6">
            {/* External Role Restricted View (Server-Side Enforced RBAC — Section 34) */}
            {workspace.restrictedExternalRole ? (
              <div className="space-y-5" data-testid="restricted-external-view">
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/50">
                  <div className="flex items-start gap-3">
                    <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#99612B] dark:text-amber-400" />
                    <div className="space-y-1">
                      <h1 className="font-display text-lg font-bold text-[#171412] dark:text-stone-100">
                        دليل إتاحة ألوان التشطيب (وضع {perms.titleAr})
                      </h1>
                      <p className="text-xs leading-relaxed text-[#5C534B] dark:text-stone-300">
                        {perms.scopeNoteAr} تم حجب الأرصدة الداخلية وسجل الحركات وأوامر الصرف على مستوى الخادم.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {workspace.publicFilmAvailability.map((film) => (
                    <div
                      key={film.finishCode}
                      className="overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
                    >
                      <FilmSwatchSvg
                        pattern={film.visualPattern}
                        finishNameAr={film.finishNameAr}
                        finishSku={film.finishSku}
                        className="h-32 w-full"
                      />
                      <div className="space-y-2 p-4 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-sm font-bold">
                            {film.finishNameAr}
                          </h2>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              film.availableForNewOrders
                                ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                                : "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200"
                            }`}
                          >
                            {film.statusLabelAr}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                          {film.finishTypeAr} ·{" "}
                          <span dir="ltr" className="font-mono">
                            {film.finishSku}
                          </span>
                        </div>
                        {film.incompatibilityNoteAr && (
                          <div className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-950 dark:bg-amber-950/50 dark:text-amber-200">
                            {film.incompatibilityNoteAr}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              /* Full Internal Factory Inventory Workspace */
              <>
                {/* Hero Header + Primary Actions */}
                <SindeanPageHeader
                  title="إدارة المخزون"
                  description="تابع المواد والأرصدة والحجوزات وحركات المستودع واحتياجات التوريد."
                  eyebrow={
                    <>
                      <SindeanStatusBadge tone="emerald" size="xs">
                        مركز التحكم المخزني
                      </SindeanStatusBadge>
                      <span className="text-[11px] font-medium text-[#5C534B] dark:text-stone-400">
                        {perms.actorName} ({perms.titleAr})
                      </span>
                    </>
                  }
                  actions={
                    <>
                      {perms.canRecordSupply && (
                        <button
                          type="button"
                          onClick={() => {
                            setSupplyModalMatId(null);
                            setSupplyModalOpen(true);
                          }}
                          data-testid="btn-open-supply"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B553E] cursor-pointer"
                        >
                          <ArrowDownCircle className="h-4 w-4" />
                          توريد مواد
                        </button>
                      )}

                      {perms.canPerformStocktake && (
                        <button
                          type="button"
                          onClick={() => {
                            setStocktakeModalMatId("MAT-LOCK-001");
                            setStocktakeModalOpen(true);
                          }}
                          data-testid="btn-open-stocktake"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#99612B] cursor-pointer"
                        >
                          <ClipboardCheck className="h-4 w-4" />
                          تسوية جرد
                        </button>
                      )}

                      {perms.canManageReservations && (
                        <button
                          type="button"
                          onClick={() => setLifecycleModalOpen(true)}
                          data-testid="btn-open-lifecycle"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2.5 text-xs font-bold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100 cursor-pointer"
                        >
                          <GitBranch className="h-4 w-4 text-[#0E6B4E]" />
                          حجز / إلغاء / مراجعة
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setImportExportOpen(true)}
                        data-testid="btn-open-import-export"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-3.5 py-2.5 text-xs font-bold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      >
                        <FileJson className="h-4 w-4 text-[#B87A3D]" />
                        تصدير / استيراد
                      </button>
                    </>
                  }
                />

                {/* Inventory Overview — 6 Interactive Derived KPI Cards (Section 5) */}
                <section
                  aria-label="ملخص المخزون"
                  className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
                  data-testid="inventory-kpi-grid"
                >
                  <SindeanKpiCard
                    label="الأصناف النشطة"
                    value={overview.activeMaterialsCount}
                    valueTestId="kpi-active-materials"
                    sublabel="انقر لعرض الكل"
                    tone="neutral"
                    onClick={() => applyKpiFilter("ALL")}
                  />

                  <SindeanKpiCard
                    label="تحت حد إعادة الطلب"
                    value={overview.belowReorderCount}
                    data-testid="kpi-card-below-reorder"
                    valueTestId="kpi-below-reorder"
                    sublabel="تصفية الأصناف المنخفضة"
                    tone="warning"
                    onClick={() => applyKpiFilter("BELOW_REORDER")}
                  />

                  <SindeanKpiCard
                    label="رصيد متاح صفري"
                    value={overview.zeroAvailableCount}
                    data-testid="kpi-card-zero-available"
                    valueTestId="kpi-zero-available"
                    sublabel="غير قابل لتخصيص جديد"
                    tone="danger"
                    onClick={() => applyKpiFilter("ZERO")}
                  />

                  <SindeanKpiCard
                    label="أصناف لديها حجوزات"
                    value={overview.materialsWithReservationsCount}
                    valueTestId="kpi-with-reservations"
                    sublabel="مخصصة لطلبات معتمدة"
                    tone="info"
                    onClick={() => applyKpiFilter("RESERVED")}
                  />

                  <SindeanKpiCard
                    label="أوامر صرف معلّقة"
                    value={overview.pendingIssueOrdersCount}
                    valueTestId="kpi-pending-issues"
                    sublabel="انتقال لأوامر الصرف ←"
                    tone="emerald"
                    onClick={() => applyKpiFilter("PENDING_ISSUES")}
                  />

                  <SindeanKpiCard
                    label="طلبات متأثرة بنقص"
                    value={overview.ordersAffectedByShortageCount}
                    valueTestId="kpi-shortage-orders"
                    sublabel={
                      <span dir="ltr" className="block truncate font-mono">
                        {overview.affectedOrderCodes.length > 0
                          ? overview.affectedOrderCodes.join("، ")
                          : "لا توجد طلبات متأثرة"}
                      </span>
                    }
                    tone="danger"
                    onClick={() => applyKpiFilter("SHORTAGE_ORDERS")}
                  />
                </section>

                {/* Mandatory Dynamic Shortage & Stock Alerts Banner (Section 6) */}
                {alerts.length > 0 && (
                  <section
                    aria-label="تنبيهات النقص ومستوى المخزون"
                    data-testid="shortage-alerts-banner"
                    className="space-y-2.5 rounded-2xl border border-rose-300/80 bg-white p-4 shadow-xs dark:border-rose-900/70 dark:bg-stone-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                        <h2 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
                          تنبيهات النقص والحالة المخزنية ({alerts.length})
                        </h2>
                      </div>
                      <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                        مشتقة لحظياً من السجل — لا تختفي إلا بمعالجة التوريد أو الصرف أو التسوية
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                      {alerts.slice(0, 6).map((alert) => {
                        const isCrit = alert.severity === "critical";
                        const isHigh = alert.severity === "high";
                        return (
                          <div
                            key={alert.alertId}
                            data-testid={`alert-card-${alert.kind}-${alert.materialId}`}
                            className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
                              isCrit
                                ? "border-rose-400 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/40"
                                : isHigh
                                  ? "border-orange-300 bg-orange-50/60 dark:border-orange-800 dark:bg-orange-950/35"
                                  : "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/35"
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 font-bold ${
                                    isCrit
                                      ? "text-rose-900 dark:text-rose-200"
                                      : isHigh
                                        ? "text-orange-900 dark:text-orange-200"
                                        : "text-amber-950 dark:text-amber-200"
                                  }`}
                                >
                                  {isCrit ? (
                                    <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  {alert.kindLabelAr}
                                </span>
                                <span
                                  dir="ltr"
                                  className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#171412] dark:bg-stone-900/80 dark:text-stone-200"
                                >
                                  {alert.materialCode}
                                </span>
                              </div>
                              <div className="font-bold text-[#171412] dark:text-stone-100">
                                {alert.materialNameAr}
                              </div>
                              <div className="text-[11px] font-semibold text-[#5C534B] dark:text-stone-300">
                                {alert.relevantQtyLabelAr}
                                {alert.affectedOrders.length > 0 &&
                                  ` · الطلبات المتأثرة: ${alert.affectedOrders.length} (${alert.affectedOrders.join("، ")})`}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setSelectedMaterialId(alert.materialId)}
                                className="font-bold text-[#171412] underline hover:text-[#0E6B4E] dark:text-stone-200"
                              >
                                عرض التفاصيل
                              </button>

                              {alert.recommendedAction === "COVER_SHORTAGE" &&
                              alert.issueOrderId &&
                              perms.canManageReservations ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    dispatchAction({
                                      action: "COVER_ORDER_SHORTAGE",
                                      issueOrderId: alert.issueOrderId,
                                      materialId: alert.materialId,
                                    })
                                  }
                                  className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E]"
                                >
                                  {alert.recommendedActionLabelAr}
                                </button>
                              ) : alert.recommendedAction === "OPEN_ISSUE" &&
                                alert.issueOrderId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedIssueOrderId(alert.issueOrderId)
                                  }
                                  className="rounded-lg bg-[#171412] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#221E1B]"
                                >
                                  فتح أمر الصرف
                                </button>
                              ) : alert.recommendedAction === "OPEN_FILM" ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab("films")}
                                  className="rounded-lg bg-[#B87A3D] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#99612B]"
                                >
                                  إعدادات اللون
                                </button>
                              ) : perms.canRecordSupply ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSupplyModalMatId(alert.materialId);
                                    setSupplyModalOpen(true);
                                  }}
                                  className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E]"
                                >
                                  تسجيل توريد
                                </button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 4 Instant-Switch Main Tabs */}
                <SindeanTabsBar<InventoryTabKey>
                  ariaLabel="أقسام إدارة المخزون"
                  variant="emerald"
                  activeKey={activeTab}
                  onChange={setActiveTab}
                  items={[
                    {
                      key: "materials",
                      label: "المواد والأرصدة",
                      badge: balances.length,
                      icon: <Package className="h-4 w-4" />,
                      testId: "inventory-tab-materials",
                    },
                    {
                      key: "films",
                      label: "أفلام الألوان",
                      badge: films.length,
                      icon: <Palette className="h-4 w-4" />,
                      testId: "inventory-tab-films",
                    },
                    {
                      key: "ledger",
                      label: "سجل الحركات",
                      badge: ledgerRows.length,
                      icon: <History className="h-4 w-4" />,
                      testId: "inventory-tab-ledger",
                    },
                    {
                      key: "issues",
                      label: "أوامر الصرف",
                      badge: computedIssueOrders.length,
                      icon: <Layers className="h-4 w-4" />,
                      testId: "inventory-tab-issues",
                    },
                  ]}
                />

                {/* Tab Panel Content */}
                {activeTab === "materials" && (
                  <MaterialsBalanceTab
                    filteredBalances={filteredBalances}
                    totalCount={balances.length}
                    reorderCandidates={reorderCandidates}
                    availableOrderIds={availableOrderIds}
                    filters={filters}
                    perms={perms}
                    onFiltersChange={setFilters}
                    onSelectMaterial={(id) => setSelectedMaterialId(id)}
                    onOpenSupply={(id) => {
                      setSupplyModalMatId(id);
                      setSupplyModalOpen(true);
                    }}
                    onOpenStocktake={(id) => {
                      setStocktakeModalMatId(id);
                      setStocktakeModalOpen(true);
                    }}
                    onFilterLedgerByMaterial={(id) => {
                      setLedgerMaterialFilter(id);
                      setActiveTab("ledger");
                    }}
                  />
                )}

                {activeTab === "films" && (
                  <DecorativeFilmsTab
                    films={films}
                    config={workspace.config}
                    perms={perms}
                    busy={busy}
                    onUpdateFilmSettings={async (p) => {
                      await dispatchAction({
                        action: "UPDATE_FILM_SETTINGS",
                        ...p,
                      });
                    }}
                    onUpdateDisplayMode={async (mode: UnavailableFilmDisplayMode) => {
                      await dispatchAction({
                        action: "UPDATE_SYSTEM_CONFIG",
                        unavailableFilmDisplayMode: mode,
                      });
                    }}
                    onExportFilmsJson={handleExportFilmsJson}
                    onOpenSupply={(id) => {
                      setSupplyModalMatId(id);
                      setSupplyModalOpen(true);
                    }}
                    onSelectMaterial={(id) => setSelectedMaterialId(id)}
                  />
                )}

                {activeTab === "ledger" && (
                  <InventoryLedgerTab
                    ledgerRows={ledgerRows}
                    auditEvents={workspace.auditEvents}
                    materials={workspace.materials.map((m) => ({
                      materialId: m.materialId,
                      code: m.code,
                      nameAr: m.nameAr,
                    }))}
                    materialFilter={ledgerMaterialFilter}
                    onMaterialFilterChange={setLedgerMaterialFilter}
                    onSelectLedgerRow={(row) => setSelectedLedgerRow(row)}
                  />
                )}

                {activeTab === "issues" && (
                  <IssueOrdersTab
                    computedIssues={computedIssueOrders}
                    perms={perms}
                    busy={busy}
                    onSelectIssue={(id) => setSelectedIssueOrderId(id)}
                    onOpenExecuteIssue={(id) => setExecuteIssueId(id)}
                    onCoverShortage={async (issueOrderId) => {
                      await dispatchAction({
                        action: "COVER_ORDER_SHORTAGE",
                        issueOrderId,
                      });
                    }}
                  />
                )}
              </>
            )}
          </main>

        {/* Drawers */}
        <MaterialDetailDrawer
          balance={selectedMaterialBalance}
          ledgerRows={ledgerRows}
          perms={perms}
          busy={busy}
          onClose={() => setSelectedMaterialId(null)}
          onOpenSupply={(id) => {
            setSupplyModalMatId(id);
            setSupplyModalOpen(true);
          }}
          onOpenStocktake={(id) => {
            setStocktakeModalMatId(id);
            setStocktakeModalOpen(true);
          }}
          onFilterLedgerByMaterial={(id) => {
            setLedgerMaterialFilter(id);
            setActiveTab("ledger");
          }}
          onOpenIssueOrder={(ioId) => {
            setSelectedMaterialId(null);
            setSelectedIssueOrderId(ioId);
          }}
          onUpdatePolicy={async (p) => {
            await dispatchAction({ action: "UPDATE_MATERIAL_POLICY", ...p });
          }}
          onCopyCode={handleCopyCode}
        />

        <IssueOrderDrawer
          computedIssue={selectedComputedIssue}
          perms={perms}
          busy={busy}
          onClose={() => setSelectedIssueOrderId(null)}
          onOpenExecuteIssue={(id) => setExecuteIssueId(id)}
          onCoverShortage={async (issueOrderId, materialId) => {
            await dispatchAction({
              action: "COVER_ORDER_SHORTAGE",
              issueOrderId,
              materialId,
            });
          }}
          onOpenSupply={(id) => {
            setSupplyModalMatId(id);
            setSupplyModalOpen(true);
          }}
        />

        {/* Modals */}
        <SupplyReceiptModal
          open={supplyModalOpen}
          initialMaterialId={supplyModalMatId}
          balances={balances}
          perms={perms}
          busy={busy}
          onClose={() => setSupplyModalOpen(false)}
          onSubmit={(payload) =>
            dispatchAction({ action: "RECORD_SUPPLY_RECEIPT", ...payload })
          }
        />

        <StocktakeModal
          open={stocktakeModalOpen}
          initialMaterialId={stocktakeModalMatId}
          balances={balances}
          perms={perms}
          busy={busy}
          onClose={() => setStocktakeModalOpen(false)}
          onSubmit={(payload: {
            idempotencyKey: string;
            materialId: string;
            countedQuantity: number;
            reasonCode: StocktakeReasonCode;
            reasonDetailAr?: string;
            notesAr?: string;
            confirmReservationConflictOverride?: boolean;
            conflictResolutionAr?: string;
          }) =>
            dispatchAction({ action: "RECORD_STOCKTAKE_ADJUSTMENT", ...payload })
          }
        />

        <IssueExecutionModal
          computedIssue={executeComputedIssue}
          perms={perms}
          busy={busy}
          onClose={() => setExecuteIssueId(null)}
          onSubmit={(payload) =>
            dispatchAction({ action: "EXECUTE_MATERIAL_ISSUE", ...payload })
          }
        />

        <MovementDetailModal
          row={selectedLedgerRow}
          perms={perms}
          busy={busy}
          onClose={() => setSelectedLedgerRow(null)}
          onReverse={(payload) =>
            dispatchAction({ action: "RECORD_MOVEMENT_REVERSAL", ...payload })
          }
        />

        <OrderLifecycleStockModal
          open={lifecycleModalOpen}
          balances={balances}
          issueOrders={computedIssueOrders}
          perms={perms}
          busy={busy}
          onClose={() => setLifecycleModalOpen(false)}
          onAllocate={(payload) =>
            dispatchAction({ action: "ALLOCATE_ORDER_RESERVATION", ...payload })
          }
          onCancelOrder={(payload) =>
            dispatchAction({ action: "CANCEL_ORDER_RESERVATIONS", ...payload })
          }
          onRecordReturn={(payload) =>
            dispatchAction({ action: "RECORD_MATERIAL_RETURN", ...payload })
          }
          onApplyRevision={(payload: {
            idempotencyKey: string;
            orderId: string;
            revisionCode: string;
            materialId: string;
            oldRequiredQty: number;
            newRequiredQty: number;
            materialState: RevisionMaterialStateKind;
            reasonAr: string;
          }) => dispatchAction({ action: "APPLY_REVISION_IMPACT", ...payload })}
        />

        <ImportExportModal
          open={importExportOpen}
          existingMovementIds={existingMovementIds}
          perms={perms}
          busy={busy}
          onClose={() => setImportExportOpen(false)}
          onExportFullJson={handleExportFullJson}
          onExportFilmsJson={handleExportFilmsJson}
          onExportMaterialsCsv={handleExportMaterialsCsv}
          onImportJson={(rawJson, confirmReplace) =>
            dispatchAction({
              action: "IMPORT_JSON",
              rawJson,
              confirmReplace,
            })
          }
          onResetDemo={async () => {
            await dispatchAction({ action: "RESET_DEMO_DATA" });
          }}
        />

        {/* Fixed Bottom-Corner Toasts (ZERO layout shift!) */}
        <div
          aria-live="polite"
          className="no-print pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              data-testid={`toast-${t.kind}`}
              className={`pointer-events-auto rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg backdrop-blur-md ${
                t.kind === "success"
                  ? "border-emerald-400 bg-emerald-950/95 text-emerald-50"
                  : t.kind === "warn"
                    ? "border-amber-400 bg-amber-950/95 text-amber-50"
                    : "border-rose-400 bg-rose-950/95 text-rose-50"
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
    </SindeanAppShell>
  );
}
