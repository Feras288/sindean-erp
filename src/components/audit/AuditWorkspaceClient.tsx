"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  Filter,
  FlaskConical,
  GitBranch,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanDataTableFrame,
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
} from "@/components/ui";
import {
  AUDIT_CATEGORY_META,
  AUDIT_EMPTY_STATE_MESSAGES,
  AUDIT_ENTITY_TYPE_META,
  AUDIT_EVENT_TYPE_LABELS,
  AUDIT_IMMUTABILITY_BADGE_AR,
  AUDIT_OPERATION_GROUP_META,
  AUDIT_PERIOD_PRESETS,
  AUDIT_ROLE_PERMISSIONS,
  AUDIT_SOURCE_MODULE_LABELS,
  AUDIT_STATUS_META,
} from "@/domain/audit/config";
import {
  buildReadOnlyCsvExport,
  buildReadOnlyJsonExport,
  computeAuditSummaryMetrics,
  filterAuditEvents,
  formatRiyadhAuditDateTime,
  getRiyadhDatePartsFromMs,
  resolveAuditWindowSinceIso,
  shiftDateKeyDays,
} from "@/domain/audit/engine";
import type {
  AuditDemoSimulationKind,
  AuditEntityType,
  AuditEventCategory,
  AuditEventDto,
  AuditEventStatus,
  AuditFilterState,
  AuditOperationGroup,
  AuditPeriodPreset,
  AuditRoleKey,
  AuditWorkspaceResponse,
} from "@/domain/audit/types";
import {
  AuditCorrelationDrawer,
  AuditEntityHistoryDrawer,
  AuditEventDetailsDrawer,
  AuditJsonImportModal,
} from "./AuditDrawersAndModals";

interface AuditWorkspaceClientProps {
  initialWorkspace: AuditWorkspaceResponse;
  initialPeriod?: AuditPeriodPreset;
  initialSearch?: string;
  initialEntityId?: string | null;
  initialEntityType?: AuditEntityType;
  initialEventId?: string | null;
  initialDemoMode?: boolean;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

const PAGE_SIZE = 15;

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark
        key={i}
        className="rounded bg-amber-200/80 px-0.5 text-[#171412] dark:bg-amber-700/70 dark:text-white"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function AuditWorkspaceClient({
  initialWorkspace,
  initialPeriod = "last_30d",
  initialSearch = "",
  initialEntityId = null,
  initialEntityType,
  initialEventId = null,
  initialDemoMode = false,
}: AuditWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<AuditWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<AuditRoleKey>(initialWorkspace.role);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(true);
  const [demoPanelOpen, setDemoPanelOpen] = useState(initialDemoMode);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [page, setPage] = useState(1);

  // Deterministic Riyadh reference date from server `generatedAt` (Zero Hydration Mismatch!)
  const defaultTodayKey = useMemo(() => {
    const ms = Date.parse(initialWorkspace.generatedAt);
    return getRiyadhDatePartsFromMs(Number.isFinite(ms) ? ms : 1795580000000)
      .dateKey;
  }, [initialWorkspace.generatedAt]);

  const [clockIso, setClockIso] = useState(initialWorkspace.generatedAt);
  useEffect(() => {
    const timer = setInterval(() => {
      setClockIso(new Date().toISOString());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  // Filter State
  const [filters, setFilters] = useState<AuditFilterState>(() => ({
    searchQuery: initialSearch,
    actorId: "ALL",
    operationGroup: "ALL",
    eventType: "ALL",
    category: "ALL",
    entityType: "ALL",
    status: "ALL",
    period: initialPeriod,
    customStartDate: shiftDateKeyDays(defaultTodayKey, -29),
    customEndDate: defaultTodayKey,
    sortDir: "desc",
  }));

  // Entity Quick Lookup bar
  const [entityLookupOpen, setEntityLookupOpen] = useState(false);
  const [entityLookupType, setEntityLookupType] = useState<AuditEntityType>(
    initialEntityType ?? "ORDER"
  );
  const [entityLookupId, setEntityLookupId] = useState(
    initialEntityId ?? "ORD-2026-0042"
  );

  // Drawers & Modals
  const [selectedEvent, setSelectedEvent] = useState<AuditEventDto | null>(() =>
    initialEventId
      ? initialWorkspace.events.find((e) => e.eventId === initialEventId) ??
        null
      : null
  );
  const [entityHistoryTarget, setEntityHistoryTarget] = useState<{
    entityType: AuditEntityType;
    entityId: string;
  } | null>(() =>
    initialEntityId
      ? {
          entityType: initialEntityType ?? "ORDER",
          entityId: initialEntityId,
        }
      : null
  );
  const [entityHistoryStack, setEntityHistoryStack] = useState<
    Array<{ entityType: AuditEntityType; entityId: string }>
  >([]);
  const [correlationTarget, setCorrelationTarget] = useState<string | null>(
    null
  );
  const [importModalOpen, setImportModalOpen] = useState(false);

  const pushToast = useCallback((kind: ToastItem["kind"], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Distinct actors appearing in visible events (includes historically disabled accounts!)
  const actorOptions = useMemo(() => {
    const map = new Map<
      string,
      { actorId: string; name: string; disabled: boolean }
    >();
    for (const ev of workspace.events) {
      if (!map.has(ev.actorId)) {
        const profile = workspace.actorProfiles[ev.actorId];
        map.set(ev.actorId, {
          actorId: ev.actorId,
          name: ev.actorDisplayNameSnapshot,
          disabled: profile?.accountStatus === "DISABLED",
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "ar")
    );
  }, [workspace.events, workspace.actorProfiles]);

  // Distinct granular event types in current dataset
  const eventTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ev of workspace.events) {
      if (
        filters.operationGroup === "ALL" ||
        ev.operationGroup === filters.operationGroup
      ) {
        set.add(ev.eventType);
      }
    }
    return Array.from(set).sort();
  }, [workspace.events, filters.operationGroup]);

  // Filtered Events + Derived KPIs (Single Source of Truth — Section 6 & 49)
  const filterResult = useMemo(
    () => filterAuditEvents(workspace.events, filters, workspace.generatedAt),
    [workspace.events, filters, workspace.generatedAt]
  );

  const summary = useMemo(
    () => computeAuditSummaryMetrics(filterResult.events),
    [filterResult.events]
  );

  // Reset to page 1 when filters change
  const totalPages = Math.max(
    1,
    Math.ceil(filterResult.events.length / PAGE_SIZE)
  );
  const safePage = Math.min(page, totalPages);
  const paginatedEvents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filterResult.events.slice(start, start + PAGE_SIZE);
  }, [filterResult.events, safePage]);

  const updateFilter = useCallback(
    <K extends keyof AuditFilterState>(key: K, value: AuditFilterState[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
      setPage(1);
    },
    []
  );

  const resetAllFilters = useCallback(() => {
    setFilters({
      searchQuery: "",
      actorId: "ALL",
      operationGroup: "ALL",
      eventType: "ALL",
      category: "ALL",
      entityType: "ALL",
      status: "ALL",
      period: "last_30d",
      customStartDate: shiftDateKeyDays(defaultTodayKey, -29),
      customEndDate: defaultTodayKey,
      sortDir: "desc",
    });
    setPage(1);
    pushToast("success", "تمت إعادة ضبط جميع الفلاتر إلى الإعداد الافتراضي.");
  }, [defaultTodayKey, pushToast]);

  // -------------------------------------------------------------------------
  // P1: bounded server window of the append-only ledger
  // -------------------------------------------------------------------------
  const loadedWindow = workspace.window ?? null;
  const [windowBusy, setWindowBusy] = useState(false);

  const buildWindowQuery = useCallback(
    (params: { role: AuditRoleKey; sinceIso: string | null; orderId: string | null; before?: string | null }) => {
      const q = new URLSearchParams({ role: params.role });
      if (params.sinceIso) q.set("since", params.sinceIso);
      if (params.orderId) q.set("orderId", params.orderId);
      if (params.before) q.set("before", params.before);
      return `/api/audit?${q.toString()}`;
    },
    []
  );

  const requiredSinceIso = useMemo(
    () =>
      resolveAuditWindowSinceIso({
        preset: filters.period,
        referenceNowIso: workspace.generatedAt,
        customStartDate: filters.customStartDate,
        customEndDate: filters.customEndDate,
      }),
    [filters.period, filters.customStartDate, filters.customEndDate, workspace.generatedAt]
  );

  const reloadWindow = useCallback(
    async (sinceIso: string | null, orderId: string | null) => {
      setWindowBusy(true);
      try {
        const res = await fetch(buildWindowQuery({ role, sinceIso, orderId }), {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("window");
        setWorkspace((await res.json()) as AuditWorkspaceResponse);
        setPage(1);
      } catch {
        pushToast("error", "تعذر تحميل نطاق السجل المطلوب من الخادم.");
      } finally {
        setWindowBusy(false);
      }
    },
    [buildWindowQuery, role, pushToast]
  );

  // Widen the server window when the period filter reaches further back than what is loaded.
  useEffect(() => {
    if (!loadedWindow || loadedWindow.relatedOrderId || windowBusy) return;
    const loadedSinceMs = loadedWindow.sinceIso ? Date.parse(loadedWindow.sinceIso) : null;
    if (loadedSinceMs === null) return; // already unbounded in time
    const neededMs = requiredSinceIso ? Date.parse(requiredSinceIso) : null;
    if (neededMs === null || neededMs < loadedSinceMs) {
      void reloadWindow(requiredSinceIso, null);
    }
  }, [loadedWindow, requiredSinceIso, reloadWindow, windowBusy]);

  const loadOlderEvents = useCallback(async () => {
    if (!loadedWindow?.olderCursor) return;
    setWindowBusy(true);
    try {
      const res = await fetch(
        buildWindowQuery({
          role,
          sinceIso: loadedWindow.sinceIso,
          orderId: loadedWindow.relatedOrderId,
          before: loadedWindow.olderCursor,
        }),
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("older");
      const older = (await res.json()) as AuditWorkspaceResponse;
      setWorkspace((prev) => {
        const seen = new Set(prev.events.map((e) => e.eventId));
        const merged = [...prev.events, ...older.events.filter((e) => !seen.has(e.eventId))];
        return {
          ...prev,
          events: merged,
          liveSyncMeta: { ...older.liveSyncMeta, visibleEventsCount: merged.length },
          window: older.window
            ? { ...older.window, loadedCount: merged.length }
            : prev.window,
        };
      });
    } catch {
      pushToast("error", "تعذر تحميل الأحداث الأقدم حالياً.");
    } finally {
      setWindowBusy(false);
    }
  }, [buildWindowQuery, loadedWindow, role, pushToast]);

  // Switch Role (live server RBAC query!)
  const handleRoleChange = async (nextRole: AuditRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(
        buildWindowQuery({
          role: nextRole,
          sinceIso: loadedWindow?.sinceIso ?? null,
          orderId: loadedWindow?.relatedOrderId ?? null,
        }),
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("فشل تحميل صلاحيات الدور");
      const nextWs = (await res.json()) as AuditWorkspaceResponse;
      setWorkspace(nextWs);
      setRole(nextRole);
      setSelectedEvent(null);
      setEntityHistoryTarget(null);
      setCorrelationTarget(null);
      setPage(1);
      pushToast(
        "success",
        `تم التبديل إلى دور «${nextWs.permissions.titleAr}» وتطبيق نطاق الصلاحيات على الخادم.`
      );
    } catch {
      pushToast("error", "تعذر التبديل بين الأدوار حالياً.");
    } finally {
      setBusy(false);
    }
  };

  // Refresh live cross-screen sync
  const handleRefreshSync = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/audit/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REFRESH_LIVE_SYNC", role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "تعذر التحديث");
      setWorkspace(data.workspace);
      pushToast("success", data.messageAr);
    } catch (e) {
      pushToast(
        "error",
        e instanceof Error ? e.message : "تعذر تحديث السجل."
      );
    } finally {
      setBusy(false);
    }
  };

  // Import JSON (append-only, conflict-safe)
  const handleImportJson = async (rawJson: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/audit/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "IMPORT_JSON", role, rawJson }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "تعذر استيراد الملف");
      setWorkspace(data.workspace);
      setImportModalOpen(false);
      pushToast("success", data.messageAr);
    } catch (e) {
      pushToast(
        "error",
        e instanceof Error ? e.message : "تعذر استيراد بيانات التدقيق."
      );
    } finally {
      setBusy(false);
    }
  };

  // Demo simulation tools
  const handleRunSimulation = async (
    simulationKind: AuditDemoSimulationKind
  ) => {
    setBusy(true);
    try {
      const res = await fetch("/api/audit/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPEND_DEMO_SIMULATION",
          role,
          simulationKind,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "تعذر تنفيذ المحاكاة");
      setWorkspace(data.workspace);
      pushToast("success", data.messageAr);
    } catch (e) {
      pushToast(
        "error",
        e instanceof Error ? e.message : "تعذر إضافة حدث المحاكاة."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemoSimulation = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/audit/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_DEMO_SIMULATION", role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "تعذر إعادة تهيئة المحاكاة");
      setWorkspace(data.workspace);
      setSelectedEvent(null);
      setPage(1);
      pushToast("warn", data.messageAr);
    } catch (e) {
      pushToast(
        "error",
        e instanceof Error ? e.message : "تعذر إعادة تهيئة بيانات العرض."
      );
    } finally {
      setBusy(false);
    }
  };

  // Read-only JSON / CSV export (Section 43 — does NOT alter log!)
  const handleExport = (format: "json" | "csv") => {
    if (!workspace.permissions.canExportReadOnly) {
      pushToast("error", "صلاحية التصدير غير متاحة لدورك الحالي.");
      return;
    }
    const content =
      format === "json"
        ? buildReadOnlyJsonExport({
            events: filterResult.events,
            role,
            periodLabelAr: filterResult.periodLabelAr,
            exportedAtIso: new Date().toISOString(),
          })
        : buildReadOnlyCsvExport(filterResult.events);

    const blob = new Blob([content], {
      type:
        format === "json"
          ? "application/json;charset=utf-8"
          : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-audit-${defaultTodayKey}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast(
      "success",
      `تم تصدير ${filterResult.events.length} حدثاً بصيغة ${format.toUpperCase()} للقراءة فقط دون تعديل السجل.`
    );
  };

  // Entity history navigation preserving return stack
  const openEntityHistory = (entityType: AuditEntityType, entityId: string) => {
    setSelectedEvent(null);
    setCorrelationTarget(null);
    if (entityHistoryTarget && entityHistoryTarget.entityId !== entityId) {
      setEntityHistoryStack((prev) => [...prev, entityHistoryTarget]);
    }
    setEntityHistoryTarget({ entityType, entityId });
  };

  const popEntityHistory = () => {
    if (entityHistoryStack.length === 0) return;
    const prev = entityHistoryStack[entityHistoryStack.length - 1];
    setEntityHistoryStack((s) => s.slice(0, -1));
    if (prev) setEntityHistoryTarget(prev);
  };

  // Security & rejected alerts for topbar bell
  const recentAlerts = useMemo(
    () =>
      workspace.events
        .filter(
          (e) => e.eventStatus === "REJECTED" || e.eventStatus === "FAILED"
        )
        .slice(0, 6),
    [workspace.events]
  );

  const activeFilterCount =
    (filters.searchQuery.trim() ? 1 : 0) +
    (filters.actorId !== "ALL" ? 1 : 0) +
    (filters.operationGroup !== "ALL" ? 1 : 0) +
    (filters.eventType !== "ALL" ? 1 : 0) +
    (filters.category !== "ALL" ? 1 : 0) +
    (filters.entityType !== "ALL" ? 1 : 0) +
    (filters.status !== "ALL" ? 1 : 0) +
    (filters.period !== "last_30d" ? 1 : 0);

  return (
    <SindeanAppShell
      activeNavId="audit"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "سجل التدقيق المركزي" }]}
      headerSubtitle={
        <>
          توقيت المصنع (الرياض):{" "}
          <span className="font-mono font-medium" dir="ltr">
            {formatRiyadhAuditDateTime(clockIso)}
          </span>
        </>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        ariaLabel: "تبديل الدور الحالي",
        onChange: (next) => handleRoleChange(next as AuditRoleKey),
        options: (Object.keys(AUDIT_ROLE_PERMISSIONS) as AuditRoleKey[]).map(
          (rk) => ({
            value: rk,
            labelAr: `${AUDIT_ROLE_PERMISSIONS[rk].actorName} (${AUDIT_ROLE_PERMISSIONS[rk].titleAr})`,
            shortLabelAr: AUDIT_ROLE_PERMISSIONS[rk].titleAr,
            actorName: AUDIT_ROLE_PERMISSIONS[rk].actorName,
          })
        ),
      }}
      showLiveNotifications={!workspace.accessDenied}
      notifications={
        !workspace.accessDenied
          ? {
              localTitleAr: "تنبيهات التدقيق",
              scopeRole: role,
              localBadgeCount: recentAlerts.length,
              emptyLocalTextAr: "لا توجد تنبيهات حرجة ضمن نطاقك.",
              localAlerts: recentAlerts.map((al) => ({
                id: al.eventId,
                titleAr: al.operation,
                subtitleAr: al.summary,
                severity: "critical" as const,
                onClick: () => setSelectedEvent(al),
              })),
            }
          : undefined
      }
    >
      {/* MAIN CONTENT BODY */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-3 py-5 sm:px-6">
            {/* ACCESS DENIED STATE FOR EXTERNAL ROLES (Section 39) */}
            {workspace.accessDenied ? (
              <section className="mx-auto max-w-xl rounded-2xl border border-rose-300 bg-white p-8 text-center shadow-sm dark:border-rose-900 dark:bg-stone-900">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <h1 className="text-xl font-bold text-[#171412] dark:text-stone-100">
                  غير مخول بالاطلاع على سجل التدقيق الداخلي
                </h1>
                <p className="mt-2 text-sm text-[#5C534B] dark:text-stone-400">
                  {workspace.accessDeniedMessageAr}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Link
                    href="/portal"
                    className="rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0b563e]"
                  >
                    الانتقال إلى بوابة الموزع والعميل
                  </Link>
                  <Link
                    href="/track?t=DEMO-VALID-0042&demo=1"
                    className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    صفحة التتبع العامة
                  </Link>
                </div>
              </section>
            ) : (
              <>
                {/* CONTENT HEADER (Unified SindeanPageHeader) */}
                <SindeanPageHeader
                  title="سجل التدقيق"
                  badges={
                    <SindeanStatusBadge tone="neutral">
                      {workspace.permissions.titleAr}
                    </SindeanStatusBadge>
                  }
                  description="استعرض تاريخ العمليات والتغييرات، وتعرف على منفذيها وأثرها على بيانات المصنع."
                  actions={
                    <>
                      <button
                        type="button"
                        onClick={() => setEntityLookupOpen((v) => !v)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      >
                        <History className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        <span>عرض سجل كيان محدد</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAdvancedFiltersOpen((v) => !v)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      >
                        <Filter className="h-3.5 w-3.5 text-[#B87A3D]" />
                        <span>
                          {advancedFiltersOpen
                            ? "إخفاء الفلاتر"
                            : "إظهار الفلاتر المتقدمة"}
                        </span>
                        {activeFilterCount > 0 && (
                          <span className="rounded-full bg-[#0E6B4E] px-1.5 py-0.5 font-mono text-[10px] leading-none text-white">
                            {activeFilterCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleRefreshSync}
                        disabled={busy}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 text-[#0E6B4E] ${
                            busy ? "animate-spin" : ""
                          }`}
                        />
                        <span>مزامنة حيّة</span>
                      </button>

                      {workspace.permissions.canImportJson && (
                        <button
                          type="button"
                          onClick={() => setImportModalOpen(true)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0b563e] cursor-pointer"
                        >
                          <FileJson className="h-3.5 w-3.5" />
                          <span>استيراد JSON</span>
                        </button>
                      )}

                      {workspace.permissions.canExportReadOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleExport("json")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5 text-[#5C534B]" />
                            <span>تصدير النتائج JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExport("csv")}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 text-[#0E6B4E]" />
                            <span>CSV</span>
                          </button>
                        </>
                      )}

                      {workspace.permissions.canUseDemoTools && (
                        <button
                          type="button"
                          onClick={() => setDemoPanelOpen((v) => !v)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                            demoPanelOpen
                              ? "border-sky-500 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-200"
                              : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] hover:border-sky-400 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                          }`}
                        >
                          <FlaskConical className="h-3.5 w-3.5" />
                          <span>أدوات المحاكاة</span>
                        </button>
                      )}
                    </>
                  }
                />

                {/* ============================================================
                    MANDATORY IMMUTABILITY BANNER (Section 5 — EXACT LITERAL TEXT)
                ============================================================ */}
                <section
                  aria-label="حماية وسلامة سجل التدقيق"
                  className="flex flex-col gap-2 rounded-xl border border-[#0E6B4E]/35 bg-gradient-to-l from-[#0E6B4E]/10 via-white to-[#FAF8F5] px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/60 dark:from-emerald-950/40 dark:via-stone-900 dark:to-stone-900"
                >
                  <div className="flex items-start gap-2.5 sm:items-center">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E6B4E] text-white">
                      <Lock className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-2.5 py-0.5 text-xs font-bold text-[#0E6B4E] dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {AUDIT_IMMUTABILITY_BADGE_AR}
                        </span>
                        <span className="text-xs font-medium text-[#171412] dark:text-stone-200">
                          سجل إلحاق فقط (Append-Only) محمي على مستوى الخادم
                          وقاعدة البيانات
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                        تُحفظ هوية المنفذ ودوره التاريخي ولقطات قبل/بعد دون
                        تعديل أو حذف. الأحداث التجريبية المضافة محلياً موسومة
                        بوضوح ولا تعدل ملفات المصنع الأخرى.
                      </p>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                    نطاق الرؤية:{" "}
                    <strong className="text-[#171412] dark:text-stone-200">
                      {workspace.liveSyncMeta.visibleEventsCount}
                    </strong>{" "}
                    حدث متاح
                  </div>
                </section>

                {/* QUICK ENTITY LOOKUP BAR */}
                {entityLookupOpen && (
                  <section className="flex flex-wrap items-end gap-3 rounded-xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                        نوع الكيان
                      </label>
                      <select
                        value={entityLookupType}
                        onChange={(e) =>
                          setEntityLookupType(e.target.value as AuditEntityType)
                        }
                        className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-medium dark:border-stone-700 dark:bg-stone-800"
                      >
                        {(
                          Object.keys(
                            AUDIT_ENTITY_TYPE_META
                          ) as AuditEntityType[]
                        ).map((k) => (
                          <option key={k} value={k}>
                            {AUDIT_ENTITY_TYPE_META[k].labelAr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-[200px] flex-1">
                      <label className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                        معرف الكيان (مثال: ORD-2026-0042 أو DR-000488 أو R-CMP-01)
                      </label>
                      <input
                        dir="ltr"
                        type="text"
                        value={entityLookupId}
                        onChange={(e) => setEntityLookupId(e.target.value)}
                        className="w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (entityLookupId.trim()) {
                          openEntityHistory(
                            entityLookupType,
                            entityLookupId.trim()
                          );
                        }
                      }}
                      className="rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0b563e]"
                    >
                      فتح الخط الزمني للكيان
                    </button>
                    <div className="flex w-full flex-wrap items-center gap-1.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                      <span>وصول سريع:</span>
                      {[
                        { t: "ORDER" as const, id: "ORD-2026-0042" },
                        { t: "DOOR" as const, id: "DR-000488" },
                        { t: "ORDER" as const, id: "ORD-2026-0052" },
                        { t: "ORDER" as const, id: "ORD-2026-0058" },
                        { t: "USER" as const, id: "USR-WKR-AHMED" },
                        { t: "MODEL" as const, id: "FLAT" },
                      ].map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => openEntityHistory(q.t, q.id)}
                          className="rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-0.5 font-mono text-[11px] font-medium text-[#171412] hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                          dir="ltr"
                        >
                          {q.id}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* DEMO SIMULATION PANEL (?demo=1 or toggled — Section 45) */}
                {demoPanelOpen && workspace.permissions.canUseDemoTools && (
                  <section
                    aria-label="أدوات المحاكاة التجريبية"
                    className="rounded-xl border border-sky-300 bg-sky-50/70 p-4 dark:border-sky-900 dark:bg-sky-950/30"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FlaskConical className="h-4 w-4 text-sky-700 dark:text-sky-300" />
                        <h2 className="text-xs font-bold text-sky-950 dark:text-sky-200">
                          لوحة العرض التجريبي والمحاكاة المحلية (تُوسم جميع
                          أحداثها بـ «محاكاة محلية»)
                        </h2>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleResetDemoSimulation}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-700 dark:bg-stone-900 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>إعادة تهيئة بيانات العرض التجريبي</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          {
                            kind: "SIMULATE_ORDER_APPROVAL_AND_RESERVATION",
                            label: "محاكاة اعتماد طلب + حجز مواد",
                          },
                          {
                            kind: "SIMULATE_USER_ROLE_CHANGE",
                            label:
                              "محاكاة تغيير دور خالد العتيبي (تأكيد ثبات التاريخ)",
                          },
                          {
                            kind: "SIMULATE_STATION_DURATION_CHANGE",
                            label: "محاكاة تعديل مدة محطة",
                          },
                          {
                            kind: "SIMULATE_PENDING_PAYMENT",
                            label: "محاكاة تسجيل دفعة معلقة",
                          },
                          {
                            kind: "SIMULATE_CONFIRM_PAYMENT",
                            label: "محاكاة تأكيد دفعة",
                          },
                          {
                            kind: "SIMULATE_REJECTED_UNAUTHORIZED_ATTEMPT",
                            label: "محاكاة محاولة مرفوضة",
                          },
                          {
                            kind: "SIMULATE_WHATSAPP_TEST",
                            label: "محاكاة إرسال واتساب",
                          },
                        ] as Array<{
                          kind: AuditDemoSimulationKind;
                          label: string;
                        }>
                      ).map((btn) => (
                        <button
                          key={btn.kind}
                          type="button"
                          disabled={busy}
                          onClick={() => handleRunSimulation(btn.kind)}
                          className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-medium text-sky-950 transition hover:border-sky-500 hover:bg-sky-50 disabled:opacity-50 dark:border-sky-800 dark:bg-stone-900 dark:text-sky-200"
                        >
                          + {btn.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const flatPriceEv = workspace.events.find(
                            (e) => e.eventId === "AUD-2026-0052"
                          );
                          if (flatPriceEv) setSelectedEvent(flatPriceEv);
                        }}
                        className="rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                      >
                        فتح مقارنة سعر FLAT (850 ← 950 ر.س)
                      </button>
                    </div>
                  </section>
                )}

                {/* ============================================================
                    6 DERIVED CLICKABLE KPI CARDS (Unified SindeanKpiCard)
                ============================================================ */}
                <section
                  aria-label="ملخص مؤشرات سجل التدقيق"
                  className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
                >
                  <SindeanKpiCard
                    compact
                    label="إجمالي الأحداث بالفترة"
                    tone="neutral"
                    active={
                      filters.status === "ALL" && filters.category === "ALL"
                    }
                    value={summary.totalInPeriod}
                    sublabel={`منها ${summary.simulationCount} محاكاة تجريبية`}
                    onClick={() => {
                      updateFilter("status", "ALL");
                      updateFilter("category", "ALL");
                    }}
                  />

                  <SindeanKpiCard
                    compact
                    label="العمليات الناجحة"
                    tone="emerald"
                    active={filters.status === "SUCCESS"}
                    value={summary.successfulCount}
                    sublabel="لا تشمل المرفوض أو المحاكاة"
                    onClick={() =>
                      updateFilter(
                        "status",
                        filters.status === "SUCCESS" ? "ALL" : "SUCCESS"
                      )
                    }
                  />

                  <SindeanKpiCard
                    compact
                    label="المحاولات المرفوضة"
                    tone="danger"
                    active={filters.status === "REJECTED"}
                    value={summary.rejectedCount}
                    sublabel={`+${summary.failedCount} فشل تقني موثق`}
                    onClick={() =>
                      updateFilter(
                        "status",
                        filters.status === "REJECTED" ? "ALL" : "REJECTED"
                      )
                    }
                  />

                  <SindeanKpiCard
                    compact
                    label="الأحداث المالية"
                    tone="teal"
                    active={filters.category === "FINANCE"}
                    value={summary.financialCount}
                    sublabel="تحصيل، تأكيد، رفض، عكس"
                    onClick={() =>
                      updateFilter(
                        "category",
                        filters.category === "FINANCE" ? "ALL" : "FINANCE"
                      )
                    }
                  />

                  <SindeanKpiCard
                    compact
                    label="الأحداث التشغيلية"
                    tone="info"
                    active={filters.category === "PRODUCTION"}
                    value={summary.operationalCount}
                    sublabel="إنتاج، جودة، مخزون، تسليم"
                    onClick={() =>
                      updateFilter(
                        "category",
                        filters.category === "PRODUCTION" ? "ALL" : "PRODUCTION"
                      )
                    }
                  />

                  <SindeanKpiCard
                    compact
                    label="الصلاحيات والإعدادات"
                    tone="purple"
                    active={filters.category === "USERS_SECURITY"}
                    value={summary.securityAndSettingsCount}
                    sublabel="مستخدمون، كتالوج، قواعد"
                    onClick={() =>
                      updateFilter(
                        "category",
                        filters.category === "USERS_SECURITY"
                          ? "ALL"
                          : "USERS_SECURITY"
                      )
                    }
                  />
                </section>

                {/* ============================================================
                    SEARCH & ADVANCED FILTERS BAR (Sections 19, 20, 21)
                ============================================================ */}
                <section
                  aria-label="البحث والتصفية المتقدمة"
                  className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
                >
                  {/* Row 1: Search + Period Presets + Sort + Reset */}
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#5C534B]" />
                      <input
                        type="search"
                        aria-label="البحث في سجل التدقيق"
                        value={filters.searchQuery}
                        onChange={(e) =>
                          updateFilter("searchQuery", e.target.value)
                        }
                        placeholder="ابحث برقم الطلب (ORD-2026-0042) أو الباب (DR-000488) أو القاعدة (R-CMP-01) أو المستخدم أو الملخص..."
                        className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-2.5 pr-9 pl-9 text-xs text-[#171412] placeholder:text-[#5C534B]/70 focus:border-[#0E6B4E] focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      />
                      {filters.searchQuery && (
                        <button
                          type="button"
                          aria-label="مسح البحث"
                          onClick={() => updateFilter("searchQuery", "")}
                          className="absolute top-1/2 left-2.5 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Period Presets */}
                      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-1 dark:border-stone-700 dark:bg-stone-800">
                        <Calendar className="mr-1.5 h-3.5 w-3.5 text-[#B87A3D]" />
                        {AUDIT_PERIOD_PRESETS.map((p) => (
                          <button
                            key={p.key}
                            type="button"
                            onClick={() => updateFilter("period", p.key)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              filters.period === p.key
                                ? "bg-[#171412] text-white dark:bg-emerald-700"
                                : "text-[#5C534B] hover:bg-white dark:text-stone-300 dark:hover:bg-stone-700"
                            }`}
                          >
                            {p.labelAr}
                          </button>
                        ))}
                      </div>

                      {/* Sort Order Toggle */}
                      <button
                        type="button"
                        onClick={() =>
                          updateFilter(
                            "sortDir",
                            filters.sortDir === "desc" ? "asc" : "desc"
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5 text-[#B87A3D]" />
                        <span>
                          {filters.sortDir === "desc"
                            ? "الأحدث أولاً"
                            : "الأقدم أولاً"}
                        </span>
                      </button>

                      {activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={resetAllFilters}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>إعادة ضبط</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Custom Date Range Inputs */}
                  {filters.period === "custom" && (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] px-3.5 py-2.5 dark:border-stone-700 dark:bg-stone-800/70">
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <span>من تاريخ:</span>
                        <input
                          type="date"
                          dir="ltr"
                          value={filters.customStartDate}
                          onChange={(e) =>
                            updateFilter("customStartDate", e.target.value)
                          }
                          className="rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <span>إلى تاريخ:</span>
                        <input
                          type="date"
                          dir="ltr"
                          value={filters.customEndDate}
                          onChange={(e) =>
                            updateFilter("customEndDate", e.target.value)
                          }
                          className="rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                        />
                      </label>
                      {!filterResult.periodValid && filterResult.periodErrorAr && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {filterResult.periodErrorAr}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Row 2: 5 Structured Dropdown Filters */}
                  {advancedFiltersOpen && (
                    <div className="grid grid-cols-1 gap-2.5 border-t border-[#E6DDD1] pt-3 sm:grid-cols-2 lg:grid-cols-5 dark:border-stone-800">
                      {/* 1. Actor Filter (including historically disabled accounts) */}
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                          المستخدم (منفذ العملية)
                        </span>
                        <select
                          aria-label="تصفية حسب المستخدم"
                          value={filters.actorId}
                          onChange={(e) =>
                            updateFilter("actorId", e.target.value)
                          }
                          className="w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 text-xs font-medium text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                        >
                          <option value="ALL">جميع المستخدمين</option>
                          {actorOptions.map((a) => (
                            <option key={a.actorId} value={a.actorId}>
                              {a.name}
                              {a.disabled ? " (معطل حالياً)" : ""}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* 2. Operation Group Filter */}
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                          مجموعة العملية
                        </span>
                        <select
                          aria-label="تصفية حسب العملية"
                          value={filters.operationGroup}
                          onChange={(e) => {
                            const nextVal = e.target.value as
                              | AuditOperationGroup
                              | "ALL";
                            setFilters((prev) => ({
                              ...prev,
                              operationGroup: nextVal,
                              eventType: "ALL",
                            }));
                            setPage(1);
                          }}
                          className="w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 text-xs font-medium text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                        >
                          <option value="ALL">جميع العمليات</option>
                          {(
                            Object.keys(
                              AUDIT_OPERATION_GROUP_META
                            ) as AuditOperationGroup[]
                          ).map((k) => (
                            <option key={k} value={k}>
                              {AUDIT_OPERATION_GROUP_META[k].labelAr}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* 3. Granular Event Type Filter */}
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                          نوع الحدث الدقيق
                        </span>
                        <select
                          aria-label="تصفية حسب نوع الحدث الدقيق"
                          value={filters.eventType}
                          onChange={(e) =>
                            updateFilter("eventType", e.target.value)
                          }
                          className="w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 text-xs font-medium text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                        >
                          <option value="ALL">كافة أنواع الأحداث</option>
                          {eventTypeOptions.map((et) => (
                            <option key={et} value={et}>
                              {AUDIT_EVENT_TYPE_LABELS[et] ?? et}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* 4. Entity Type Filter */}
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                          الكيان المتأثر
                        </span>
                        <select
                          aria-label="تصفية حسب الكيان"
                          value={filters.entityType}
                          onChange={(e) =>
                            updateFilter(
                              "entityType",
                              e.target.value as AuditEntityType | "ALL"
                            )
                          }
                          className="w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 text-xs font-medium text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                        >
                          <option value="ALL">جميع الكيانات</option>
                          {(
                            Object.keys(
                              AUDIT_ENTITY_TYPE_META
                            ) as AuditEntityType[]
                          ).map((k) => (
                            <option key={k} value={k}>
                              {AUDIT_ENTITY_TYPE_META[k].labelAr}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* 5. Execution Status Filter */}
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                          حالة التنفيذ
                        </span>
                        <select
                          aria-label="تصفية حسب حالة التنفيذ"
                          value={filters.status}
                          onChange={(e) =>
                            updateFilter(
                              "status",
                              e.target.value as AuditEventStatus | "ALL"
                            )
                          }
                          className="w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 text-xs font-medium text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                        >
                          <option value="ALL">كل الحالات</option>
                          {(
                            Object.keys(AUDIT_STATUS_META) as AuditEventStatus[]
                          ).map((s) => (
                            <option key={s} value={s}>
                              {AUDIT_STATUS_META[s].symbol}{" "}
                              {AUDIT_STATUS_META[s].labelAr}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {/* Row 3: Category Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E6DDD1] pt-2.5 dark:border-stone-800">
                    <button
                      type="button"
                      onClick={() => updateFilter("category", "ALL")}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        filters.category === "ALL"
                          ? "border-[#171412] bg-[#171412] text-white dark:border-emerald-600 dark:bg-emerald-700"
                          : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                      }`}
                    >
                      كل الأقسام
                    </button>
                    {workspace.permissions.allowedCategories.map(
                      (cat: AuditEventCategory) => {
                        const meta = AUDIT_CATEGORY_META[cat];
                        const active = filters.category === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() =>
                              updateFilter("category", active ? "ALL" : cat)
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                              active
                                ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                                : "border-[#E3D9CB] bg-white text-[#5C534B] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                            }`}
                          >
                            {meta.labelAr}
                          </button>
                        );
                      }
                    )}
                  </div>
                </section>

                {/* ============================================================
                    CENTRAL AUDIT EVENTS REGISTRY (Section 7 & 46)
                ============================================================ */}
                <section
                  aria-label="الجدول الزمني المركزي لأحداث التدقيق"
                  className="overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900"
                >
                  {/* Registry Top Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3 dark:border-stone-800 dark:bg-stone-900/80">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-[#171412] dark:text-stone-100">
                        السجل الزمني للعمليات
                      </span>
                      <span className="rounded-full bg-[#F2EDE6] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#5C534B] dark:bg-stone-800 dark:text-stone-300">
                        {filterResult.events.length} حدث
                      </span>
                      <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                        · {filterResult.periodLabelAr}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                      اضغط على أي صف لفتح التفاصيل ومقارنة قبل/بعد
                    </div>
                  </div>

                  {/* EMPTY STATES (Section 44) */}
                  {workspace.events.length === 0 ? (
                    <div className="p-12 text-center">
                      <p className="text-sm font-semibold text-[#171412] dark:text-stone-200">
                        {AUDIT_EMPTY_STATE_MESSAGES.NO_EVENTS}
                      </p>
                    </div>
                  ) : filterResult.events.length === 0 ? (
                    <div className="p-12 text-center">
                      <p className="text-sm font-semibold text-[#171412] dark:text-stone-200">
                        {filterResult.periodErrorAr ??
                          AUDIT_EMPTY_STATE_MESSAGES.NO_FILTER_MATCHES}
                      </p>
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="mt-3 rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0b563e]"
                      >
                        إعادة ضبط جميع الفلاتر
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* DESKTOP & TABLET TABLE (Unified SindeanDataTableFrame) */}
                      <SindeanDataTableFrame className="hidden md:block rounded-t-none border-x-0 border-b-0 shadow-none">
                        <table className="w-full min-w-[960px] border-collapse text-right text-xs">
                          <thead className="border-b border-[#E3D9CB] bg-[#F2EDE6]/70 text-[11px] font-bold text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/80 dark:text-stone-300">
                            <tr>
                              <th className="px-4 py-3">الوقت</th>
                              <th className="px-3 py-3">المستخدم</th>
                              <th className="px-3 py-3">الدور</th>
                              <th className="px-3 py-3">العملية</th>
                              <th className="px-3 py-3">الكيان</th>
                              <th className="px-3 py-3">ملخص التغيير</th>
                              <th className="px-3 py-3">الحالة والمصدر</th>
                              <th className="px-3 py-3 text-center">التفاصيل</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
                            {paginatedEvents.map((ev) => {
                              const statusMeta = AUDIT_STATUS_META[ev.eventStatus];
                              const catMeta =
                                AUDIT_CATEGORY_META[ev.eventCategory];
                              const entMeta =
                                AUDIT_ENTITY_TYPE_META[ev.entityType];
                              const profile = workspace.actorProfiles[ev.actorId];
                              const hasDiff =
                                ev.changes.length > 0 ||
                                Boolean(ev.before || ev.after);

                              return (
                                <tr
                                  key={ev.eventId}
                                  onClick={() => setSelectedEvent(ev)}
                                  className="cursor-pointer transition hover:bg-[#FAF8F5] dark:hover:bg-stone-800/60"
                                >
                                  {/* 1. Time */}
                                  <td className="whitespace-nowrap px-4 py-3 align-top">
                                    <div className="font-medium text-[#171412] dark:text-stone-100">
                                      {formatRiyadhAuditDateTime(ev.occurredAt)}
                                    </div>
                                    <div
                                      className="mt-0.5 font-mono text-[10px] text-[#5C534B] dark:text-stone-400"
                                      dir="ltr"
                                    >
                                      {highlightMatch(
                                        ev.eventId,
                                        filters.searchQuery
                                      )}
                                    </div>
                                  </td>

                                  {/* 2. Actor (Historical snapshot!) */}
                                  <td className="whitespace-nowrap px-3 py-3 align-top">
                                    <div className="font-semibold text-[#171412] dark:text-stone-100">
                                      {highlightMatch(
                                        ev.actorDisplayNameSnapshot,
                                        filters.searchQuery
                                      )}
                                    </div>
                                    {profile?.accountStatus === "DISABLED" && (
                                      <span className="mt-0.5 inline-block rounded bg-rose-100 px-1.5 py-0.2 text-[10px] font-medium text-rose-800 dark:bg-rose-950/70 dark:text-rose-200">
                                        معطل حالياً
                                      </span>
                                    )}
                                  </td>

                                  {/* 3. Role at execution time */}
                                  <td className="whitespace-nowrap px-3 py-3 align-top">
                                    <div className="font-medium text-[#221E1B] dark:text-stone-200">
                                      {ev.actorRoleLabelArSnapshot}
                                    </div>
                                    {ev.actorScopeSnapshot && (
                                      <div className="mt-0.5 text-[10px] text-[#5C534B] dark:text-stone-400">
                                        {ev.actorScopeSnapshot}
                                      </div>
                                    )}
                                  </td>

                                  {/* 4. Operation */}
                                  <td className="px-3 py-3 align-top">
                                    <div className="font-bold text-[#171412] dark:text-stone-100">
                                      {highlightMatch(
                                        ev.operation,
                                        filters.searchQuery
                                      )}
                                    </div>
                                    <span
                                      className={`mt-1 inline-flex items-center rounded-full border px-2 py-0.2 text-[10px] font-medium ${catMeta.badgeClass}`}
                                    >
                                      {catMeta.shortAr}
                                    </span>
                                  </td>

                                  {/* 5. Entity */}
                                  <td className="whitespace-nowrap px-3 py-3 align-top">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEntityHistory(
                                          ev.entityType,
                                          ev.entityId
                                        );
                                      }}
                                      title="عرض سجل هذا الكيان"
                                      className="inline-flex items-center gap-1 rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0E6B4E] hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-800 dark:text-emerald-400"
                                      dir="ltr"
                                    >
                                      {highlightMatch(
                                        ev.entityId,
                                        filters.searchQuery
                                      )}
                                    </button>
                                    <div className="mt-0.5 text-[10px] text-[#5C534B] dark:text-stone-400">
                                      {entMeta.labelAr}
                                    </div>
                                  </td>

                                  {/* 6. Summary */}
                                  <td className="max-w-sm px-3 py-3 align-top">
                                    <p className="leading-relaxed text-[#221E1B] dark:text-stone-200">
                                      {highlightMatch(
                                        ev.summary,
                                        filters.searchQuery
                                      )}
                                    </p>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                      {hasDiff && (
                                        <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                                          مقارنة قبل/بعد
                                        </span>
                                      )}
                                      {ev.correlationId && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setCorrelationTarget(
                                              ev.correlationId
                                            );
                                          }}
                                          className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-200"
                                        >
                                          <GitBranch className="h-3 w-3" />
                                          <span>أحداث مرتبطة</span>
                                        </button>
                                      )}
                                    </div>
                                  </td>

                                  {/* 7. Status & Source */}
                                  <td className="whitespace-nowrap px-3 py-3 align-top">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                                    >
                                      <span aria-hidden="true">
                                        {statusMeta.symbol}
                                      </span>
                                      {statusMeta.shortAr}
                                    </span>
                                    <div className="mt-1 text-[10px] text-[#5C534B] dark:text-stone-400">
                                      {AUDIT_SOURCE_MODULE_LABELS[
                                        ev.sourceModule
                                      ] ?? ev.sourceModule}
                                    </div>
                                  </td>

                                  {/* 8. Read-only Details Trigger */}
                                  <td className="whitespace-nowrap px-3 py-3 text-center align-top">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedEvent(ev);
                                      }}
                                      className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] font-semibold text-[#171412] transition hover:border-[#0E6B4E] hover:bg-[#0E6B4E] hover:text-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                                    >
                                      عرض التفاصيل
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </SindeanDataTableFrame>

                      {/* MOBILE TIMELINE CARDS (390px — Zero Horizontal Overflow! Section 46) */}
                      <div className="divide-y divide-[#E6DDD1] md:hidden dark:divide-stone-800">
                        {paginatedEvents.map((ev) => {
                          const statusMeta = AUDIT_STATUS_META[ev.eventStatus];
                          const catMeta = AUDIT_CATEGORY_META[ev.eventCategory];
                          const entMeta = AUDIT_ENTITY_TYPE_META[ev.entityType];

                          return (
                            <article
                              key={ev.eventId}
                              className="space-y-2.5 p-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-[#5C534B] dark:text-stone-400">
                                  {formatRiyadhAuditDateTime(ev.occurredAt)}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.symbol} {statusMeta.shortAr}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-bold text-[#171412] dark:text-stone-100">
                                  {ev.operation}
                                </h3>
                                <span
                                  className={`rounded-full border px-2 py-0.2 text-[10px] font-medium ${catMeta.badgeClass}`}
                                >
                                  {catMeta.shortAr}
                                </span>
                              </div>

                              <p className="text-xs leading-relaxed text-[#221E1B] dark:text-stone-300">
                                {ev.summary}
                              </p>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                                <span>
                                  المنفذ:{" "}
                                  <strong className="text-[#171412] dark:text-stone-100">
                                    {ev.actorDisplayNameSnapshot}
                                  </strong>{" "}
                                  ({ev.actorRoleLabelArSnapshot})
                                </span>
                                <span>
                                  {entMeta.labelAr}:{" "}
                                  <strong
                                    className="font-mono text-[#0E6B4E] dark:text-emerald-400"
                                    dir="ltr"
                                  >
                                    {ev.entityId}
                                  </strong>
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEvent(ev)}
                                  className="flex-1 rounded-lg bg-[#0E6B4E] px-3 py-2 text-center text-xs font-semibold text-white"
                                >
                                  عرض التفاصيل والمقارنة
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openEntityHistory(ev.entityType, ev.entityId)
                                  }
                                  className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                                >
                                  سجل الكيان
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>

                      {/* PAGINATION BAR */}
                      {totalPages > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3 text-xs dark:border-stone-800 dark:bg-stone-900">
                          <span className="text-[#5C534B] dark:text-stone-400">
                            عرض {(safePage - 1) * PAGE_SIZE + 1}–
                            {Math.min(
                              safePage * PAGE_SIZE,
                              filterResult.events.length
                            )}{" "}
                            من أصل {filterResult.events.length} حدثاً
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={safePage <= 1}
                              onClick={() => setPage((p) => Math.max(1, p - 1))}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-semibold disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                              <span>السابق</span>
                            </button>
                            <span
                              className="px-2 font-mono text-xs font-bold"
                              dir="ltr"
                            >
                              {safePage} / {totalPages}
                            </span>
                            <button
                              type="button"
                              disabled={safePage >= totalPages}
                              onClick={() =>
                                setPage((p) => Math.min(totalPages, p + 1))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-semibold disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800"
                            >
                              <span>التالي</span>
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* P1: bounded server window bar (loaded slice of the append-only ledger) */}
                  {loadedWindow && (
                    <div
                      data-testid="audit-window-bar"
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-white px-4 py-3 text-xs text-[#5C534B] dark:border-stone-800 dark:bg-stone-950 dark:text-stone-400"
                    >
                      <span>
                        {loadedWindow.relatedOrderId ? (
                          <>
                            معروض: السجل الكامل للطلب{" "}
                            <span className="font-mono font-bold text-[#171412] dark:text-stone-100" dir="ltr">
                              {loadedWindow.relatedOrderId}
                            </span>{" "}
                            —{" "}
                          </>
                        ) : null}
                        تم تحميل{" "}
                        <span className="font-mono font-bold" dir="ltr">
                          {loadedWindow.loadedCount.toLocaleString("en-US")}
                        </span>{" "}
                        حدثاً من أصل{" "}
                        <span className="font-mono font-bold" dir="ltr">
                          {workspace.liveSyncMeta.totalStoredEvents.toLocaleString("en-US")}
                        </span>{" "}
                        في السجل
                      </span>
                      <div className="flex items-center gap-1.5">
                        {loadedWindow.relatedOrderId && (
                          <button
                            type="button"
                            disabled={windowBusy}
                            onClick={() => void reloadWindow(requiredSinceIso, null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-semibold disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800"
                            data-testid="audit-window-all-orders"
                          >
                            عرض سجل كل الطلبات
                          </button>
                        )}
                        {loadedWindow.hasMore && (
                          <button
                            type="button"
                            disabled={windowBusy}
                            onClick={() => void loadOlderEvents()}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-3 py-1.5 font-bold text-white disabled:opacity-40"
                            data-testid="audit-window-load-older"
                          >
                            <History className="h-3.5 w-3.5" />
                            تحميل أحداث أقدم
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}
          </main>

        {/* ================================================================
            DRAWERS & MODALS
        ================================================================ */}
        <AuditEventDetailsDrawer
          event={selectedEvent}
          role={role}
          actorProfiles={workspace.actorProfiles}
          allVisibleEvents={workspace.events}
          onClose={() => setSelectedEvent(null)}
          onOpenEntityHistory={openEntityHistory}
          onOpenCorrelation={(corrId) => {
            setSelectedEvent(null);
            setCorrelationTarget(corrId);
          }}
          onCopySuccess={(id) =>
            pushToast("success", `تم نسخ معرف الحدث ${id} بنجاح.`)
          }
        />

        <AuditEntityHistoryDrawer
          target={entityHistoryTarget}
          allVisibleEvents={workspace.events}
          onClose={() => {
            setEntityHistoryTarget(null);
            setEntityHistoryStack([]);
          }}
          onSelectEntity={openEntityHistory}
          onSelectEvent={(ev) => {
            setEntityHistoryTarget(null);
            setSelectedEvent(ev);
          }}
          historyStack={entityHistoryStack}
          onPopHistory={popEntityHistory}
        />

        <AuditCorrelationDrawer
          correlationId={correlationTarget}
          allVisibleEvents={workspace.events}
          onClose={() => setCorrelationTarget(null)}
          onSelectEvent={(ev) => {
            setCorrelationTarget(null);
            setSelectedEvent(ev);
          }}
        />

        <AuditJsonImportModal
          open={importModalOpen}
          existingEvents={workspace.events}
          busy={busy}
          onClose={() => setImportModalOpen(false)}
          onConfirmImport={handleImportJson}
        />

        {/* ================================================================
            FIXED BOTTOM-CORNER TOASTS (Rule 2 — Zero Layout Shift)
        ================================================================ */}
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-4 left-4 z-[60] flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
                t.kind === "success"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : t.kind === "warn"
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-rose-300 bg-rose-50 text-rose-950"
              }`}
            >
              {t.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
    </SindeanAppShell>
  );
}
