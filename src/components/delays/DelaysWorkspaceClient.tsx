"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpDown,
  Bell,
  ChevronDown,
  Clock,
  ExternalLink,
  Filter,
  Flame,
  FlaskConical,
  Info,
  Layers,
  Lock,
  MessageSquarePlus,
  PauseCircle,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanDataTableFrame,
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
} from "@/components/ui";
import {
  DEFAULT_DELAYS_FILTERS,
  DELAYS_ROLES,
  DELAYS_SCREEN_DESTINATIONS,
  FOLLOW_UP_STATUS_META,
  SCREEN_17_UNAVAILABLE_NOTICE_AR,
  SEVERITY_META,
} from "@/domain/delays/config";
import {
  buildDelaysExportPayload,
  buildFilteredDelaysCsv,
  buildOrderDetailDeepLink,
  buildOverrunHeatmapWeek,
  evaluateDelayExceptions,
  filterAndSortOverrunCases,
  filterAndSortStaleCases,
  formatDurationAr,
  formatMonoDuration,
  formatRiyadhDateTimeCompact,
} from "@/domain/delays/engine";
import type {
  DelaySeverityLevel,
  DelaysFilterState,
  DelaysRoleKey,
  DelaysWorkspaceResponse,
  DelayTabKey,
} from "@/domain/delays/types";
import {
  DEFAULT_STATION_CONFIGS,
  PRODUCTION_STATIONS_ORDER,
} from "@/domain/production-board/config";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import type {
  DoorModelCode,
  ProductionLocationKind,
  ProductionStationCode,
} from "@/domain/production-board/types";
import {
  AddNoteModal,
  DelaySettingsModal,
  DelaysDemoToolsDrawer,
  SendAlertModal,
} from "./DelayActionModals";
import { DelayDoorDetailDrawer } from "./DelayDoorDetailDrawer";
import { DelaysHeatmapPanel } from "./DelaysHeatmapPanel";

interface DelaysWorkspaceClientProps {
  initialWorkspace: DelaysWorkspaceResponse;
  initialTab?: DelayTabKey;
  initialDoorId?: string | null;
  initialOrderId?: string | null;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

export function DelaysWorkspaceClient({
  initialWorkspace,
  initialTab = "overrun",
  initialDoorId = null,
  initialOrderId = null,
}: DelaysWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<DelaysWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<DelaysRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<DelayTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [busy, setBusy] = useState(false);

  // Filters & Sorting
  const [filters, setFilters] = useState<DelaysFilterState>(() => ({
    ...DEFAULT_DELAYS_FILTERS,
    orderFilter: initialOrderId ? initialOrderId.trim() : "ALL",
  }));

  // Heatmap Week Offset (0 = current week, -1 = previous week) & Optional Custom Range
  const [weekOffset, setWeekOffset] = useState(0);
  const [customRange, setCustomRange] = useState<{
    startKey: string;
    endKey: string;
  } | null>(null);

  // Active modals & drawers
  const [detailDoorCode, setDetailDoorCode] = useState<string | null>(
    initialDoorId ? initialDoorId.trim().toUpperCase() : null
  );
  const [alertDoorCode, setAlertDoorCode] = useState<string | null>(null);
  const [noteDoorCode, setNoteDoorCode] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);
  const [screen17BannerOpen, setScreen17BannerOpen] = useState(false);

  // Deterministic live clock initialized from server generatedAt (ZERO hydration mismatch!)
  // AND separate `sortAnchorMs` updated periodically (every 30s) or on user action so live 1s ticks
  // NEVER cause table rows to jump around while reading! (Section 16)
  const initialServerMs = useMemo(() => {
    const parsed = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(parsed) ? parsed : 1795400000000;
  }, [initialWorkspace.generatedAt]);

  const [nowMs, setNowMs] = useState<number>(initialServerMs);
  const [sortAnchorMs, setSortAnchorMs] = useState<number>(initialServerMs);

  useEffect(() => {
    const secTimer = window.setInterval(() => setNowMs(Date.now()), 1000);
    const sortTimer = window.setInterval(() => setSortAnchorMs(Date.now()), 30_000);
    return () => {
      window.clearInterval(secTimer);
      window.clearInterval(sortTimer);
    };
  }, []);

  // Fixed bottom-corner toasts (ZERO layout shift!)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback(
    (kind: "success" | "warn" | "error", text: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  const roleMeta = DELAYS_ROLES[role] ?? DELAYS_ROLES.production_manager;
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  // 1. Live single-source evaluation (updates live durations smoothly every 1s!)
  const liveEval = useMemo(
    () =>
      evaluateDelayExceptions({
        doors: workspace.doors,
        scanEvents: workspace.scanEvents,
        overrunIncidents: workspace.overrunIncidents,
        staleIncidents: workspace.staleIncidents,
        alerts: workspace.alerts,
        notes: workspace.notes,
        config: workspace.config,
        nowMs,
      }),
    [workspace, nowMs]
  );

  // 2. Stable ordering evaluation anchored on `sortAnchorMs` so rows don't jump mid-read!
  const stableOrderMap = useMemo(() => {
    const anchored = evaluateDelayExceptions({
      doors: workspace.doors,
      scanEvents: workspace.scanEvents,
      overrunIncidents: workspace.overrunIncidents,
      staleIncidents: workspace.staleIncidents,
      alerts: workspace.alerts,
      notes: workspace.notes,
      config: workspace.config,
      nowMs: sortAnchorMs,
    });
    const ovrOrder = new Map<string, number>();
    filterAndSortOverrunCases(anchored.overrunCases, filters).forEach((c, idx) =>
      ovrOrder.set(c.door.doorCode, idx)
    );
    const stlOrder = new Map<string, number>();
    filterAndSortStaleCases(anchored.staleCases, filters).forEach((c, idx) =>
      stlOrder.set(c.door.doorCode, idx)
    );
    return { ovrOrder, stlOrder };
  }, [workspace, sortAnchorMs, filters]);

  const filteredOverrunCases = useMemo(() => {
    const list = filterAndSortOverrunCases(liveEval.overrunCases, filters);
    return [...list].sort((a, b) => {
      const ia = stableOrderMap.ovrOrder.get(a.door.doorCode) ?? 9999;
      const ib = stableOrderMap.ovrOrder.get(b.door.doorCode) ?? 9999;
      return ia - ib;
    });
  }, [liveEval.overrunCases, filters, stableOrderMap.ovrOrder]);

  const filteredStaleCases = useMemo(() => {
    const list = filterAndSortStaleCases(liveEval.staleCases, filters);
    return [...list].sort((a, b) => {
      const ia = stableOrderMap.stlOrder.get(a.door.doorCode) ?? 9999;
      const ib = stableOrderMap.stlOrder.get(b.door.doorCode) ?? 9999;
      return ia - ib;
    });
  }, [liveEval.staleCases, filters, stableOrderMap.stlOrder]);

  const heatmap = useMemo(
    () =>
      buildOverrunHeatmapWeek({
        incidents: workspace.overrunIncidents,
        alerts: workspace.alerts,
        staleCases: liveEval.staleCases,
        nowMs,
        weekOffset,
        customRange,
      }),
    [
      workspace.overrunIncidents,
      workspace.alerts,
      liveEval.staleCases,
      nowMs,
      weekOffset,
      customRange,
    ]
  );

  // Distinct worker options for filter dropdown
  const availableOperators = useMemo(() => {
    const set = new Set<string>();
    for (const c of liveEval.overrunCases) set.add(c.operatorName);
    for (const c of liveEval.staleCases) set.add(c.operatorName);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [liveEval.overrunCases, liveEval.staleCases]);

  // Active filter chips
  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; labelAr: string; onRemove: () => void }> = [];
    if (filters.searchQuery.trim()) {
      chips.push({
        key: "search",
        labelAr: `بحث: ${filters.searchQuery.trim()}`,
        onRemove: () => setFilters((f) => ({ ...f, searchQuery: "" })),
      });
    }
    if (filters.stationFilter !== "ALL") {
      chips.push({
        key: "station",
        labelAr: `المحطة: ${DEFAULT_STATION_CONFIGS[filters.stationFilter].nameAr}`,
        onRemove: () => setFilters((f) => ({ ...f, stationFilter: "ALL" })),
      });
    }
    if (filters.locationKindFilter !== "ALL") {
      const locMap: Record<ProductionLocationKind, string> = {
        station: "داخل محطة",
        interstation_queue: "طابور بين محطتين",
        quality_queue: "بانتظار فحص الجودة",
        quality_hold: "حجز جودة",
        preproduction_queue: "بانتظار بدء الإنتاج",
        ready: "جاهز",
        delivered: "تم التسليم",
      };
      chips.push({
        key: "location",
        labelAr: `الموقع: ${locMap[filters.locationKindFilter]}`,
        onRemove: () => setFilters((f) => ({ ...f, locationKindFilter: "ALL" })),
      });
    }
    if (filters.modelFilter !== "ALL") {
      chips.push({
        key: "model",
        labelAr: `الموديل: ${filters.modelFilter}`,
        onRemove: () => setFilters((f) => ({ ...f, modelFilter: "ALL" })),
      });
    }
    if (filters.doorStateFilter !== "ALL") {
      const stMap: Record<string, string> = {
        RUNNING: "قيد التشغيل",
        QUEUED: "منتظر",
        STOPPED: "متوقف",
        REWORK: "إعادة عمل",
        QUALITY_WAIT: "بانتظار الجودة",
      };
      chips.push({
        key: "state",
        labelAr: `الحالة: ${stMap[filters.doorStateFilter] ?? filters.doorStateFilter}`,
        onRemove: () => setFilters((f) => ({ ...f, doorStateFilter: "ALL" })),
      });
    }
    if (filters.severityFilter !== "ALL") {
      chips.push({
        key: "severity",
        labelAr: `الخطورة: ${SEVERITY_META[filters.severityFilter].shortLabelAr}`,
        onRemove: () => setFilters((f) => ({ ...f, severityFilter: "ALL" })),
      });
    }
    if (filters.operatorFilter !== "ALL") {
      chips.push({
        key: "operator",
        labelAr: `العامل: ${filters.operatorFilter}`,
        onRemove: () => setFilters((f) => ({ ...f, operatorFilter: "ALL" })),
      });
    }
    if (filters.orderFilter !== "ALL") {
      chips.push({
        key: "order",
        labelAr: `الطلب: ${filters.orderFilter}`,
        onRemove: () => setFilters((f) => ({ ...f, orderFilter: "ALL" })),
      });
    }
    if (filters.problemTypeFilter !== "ALL") {
      const pMap = {
        OVERRUN_ONLY: "تأخر تشغيلي فقط",
        STALE_ONLY: "ركود فقط",
        BOTH: "متأخر وراكد معاً",
      };
      chips.push({
        key: "problem",
        labelAr: `نوع المشكلة: ${pMap[filters.problemTypeFilter]}`,
        onRemove: () => setFilters((f) => ({ ...f, problemTypeFilter: "ALL" })),
      });
    }
    if (filters.unalertedOnly) {
      chips.push({
        key: "unalerted",
        labelAr: "لم يُرسل تنبيه بعد",
        onRemove: () => setFilters((f) => ({ ...f, unalertedOnly: false })),
      });
    }
    return chips;
  }, [filters]);

  const hasActiveFilters = activeFilterChips.length > 0;

  // API helpers
  const reloadWorkspace = useCallback(
    async (nextRole: DelaysRoleKey = role) => {
      setBusy(true);
      try {
        const res = await fetch(`/api/delays?role=${encodeURIComponent(nextRole)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("تعذر تحديث البيانات.");
        const data = (await res.json()) as DelaysWorkspaceResponse;
        setWorkspace(data);
        setSortAnchorMs(Date.now());
      } catch (err) {
        notify(
          "error",
          err instanceof Error ? err.message : "تعذر تحديث بيانات مركز المتأخرات."
        );
      } finally {
        setBusy(false);
      }
    },
    [role, notify]
  );

  const postAction = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      try {
        const res = await fetch("/api/delays/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, role }),
        });
        const data = (await res.json()) as {
          workspace?: DelaysWorkspaceResponse;
          messageAr?: string;
          error?: string;
        };
        if (!res.ok) {
          notify("error", data.error ?? "تعذر تنفيذ الإجراء المطلوب.");
          return false;
        }
        if (data.workspace) {
          setWorkspace(data.workspace);
          setSortAnchorMs(Date.now());
        }
        if (data.messageAr) notify("success", data.messageAr);
        return true;
      } catch {
        notify("error", "تعذر الاتصال بالخادم لتنفيذ الإجراء.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [role, notify]
  );

  // Selected door lookups for drawers & modals
  const findDoor = useCallback(
    (code: string | null) =>
      code ? workspace.doors.find((d) => d.doorCode === code) ?? null : null,
    [workspace.doors]
  );
  const findOverrun = useCallback(
    (code: string | null) =>
      code
        ? liveEval.overrunCases.find((c) => c.door.doorCode === code) ?? null
        : null,
    [liveEval.overrunCases]
  );
  const findStale = useCallback(
    (code: string | null) =>
      code
        ? liveEval.staleCases.find((c) => c.door.doorCode === code) ?? null
        : null,
    [liveEval.staleCases]
  );

  const detailDoor = findDoor(detailDoorCode);
  const alertDoor = findDoor(alertDoorCode);
  const noteDoor = findDoor(noteDoorCode);

  const handleCopyDoorCode = useCallback(
    (code: string) => {
      try {
        if (navigator.clipboard) {
          void navigator.clipboard.writeText(code);
        }
      } catch {
        // fallback ignored
      }
      notify("success", `تم نسخ رقم الباب ${code}`);
    },
    [notify]
  );

  const handleExportJson = useCallback(() => {
    const payload = buildDelaysExportPayload(workspace, nowMs);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-delays-exceptions-${new Date(nowMs).toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("success", "تم تصدير تقرير الاستثناءات بصيغة JSON.");
  }, [workspace, nowMs, notify]);

  const handleExportCsv = useCallback(() => {
    const csv = buildFilteredDelaysCsv(
      activeTab,
      filteredOverrunCases,
      filteredStaleCases
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-delays-${activeTab}-${new Date(nowMs).toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("success", "تم تصدير النتائج المصفاة بصيغة CSV.");
  }, [activeTab, filteredOverrunCases, filteredStaleCases, nowMs, notify]);

  // Theme classes
  const surfaceCls = darkMode
    ? "bg-[#1A1614] border-[#2E2823]"
    : "bg-white border-[#E3D9CB]";
  const warmSurfaceCls = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#F2EDE6] border-[#E3D9CB]";
  const mutedCls = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";

  const sortLabels: Record<DelaysFilterState["sortBy"], string> = {
    severity: "الأعلى خطورة (الافتراضي)",
    exceeded: "أطول مدة تجاوز",
    oldest_scan: "أقدم آخر مسح",
    order: "رقم الطلب",
    station: "المحطة",
  };

  return (
    <SindeanAppShell
      activeNavId="delays"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[
        { label: "الإنتاج", href: "/production-board" },
        { label: "مركز المتأخرات والركود" },
      ]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-semibold">
            {riyadhClock.timeAr}
          </span>
        </>
      }
      roleSwitcher={{
        value: role,
        ariaLabel: "دور المستخدم الحالي",
        onChange: (next) => {
          const nextRole = next as DelaysRoleKey;
          setRole(nextRole);
          void reloadWorkspace(nextRole);
        },
        options: (Object.keys(DELAYS_ROLES) as DelaysRoleKey[]).map((rk) => ({
          value: rk,
          labelAr: `${DELAYS_ROLES[rk].titleAr} — ${DELAYS_ROLES[rk].actorName}`,
          shortLabelAr: DELAYS_ROLES[rk].titleAr,
          actorName: DELAYS_ROLES[rk].actorName,
        })),
      }}
      showLiveNotifications={!workspace.restrictedExternalRole}
      notifications={
        !workspace.restrictedExternalRole
          ? {
              localTitleAr: "تنبيهات المتأخرات",
              scopeRole: role,
              localBadgeCount: liveEval.kpis.criticalCasesCount,
              localAlerts: workspace.alerts.slice(0, 6).map((a) => ({
                id: a.alertCode,
                titleAr: a.targetRecipientLabelAr,
                subtitleAr: `${a.doorCode} · ${formatRiyadhDateTimeCompact(a.createdAt)}`,
                badgeAr: a.doorCode,
                severity: "critical" as const,
                onClick: () => setDetailDoorCode(a.doorCode),
              })),
            }
          : undefined
      }
    >
      {/* Main Workspace Body */}
      <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1680px] w-full mx-auto">
          {/* STRICT SERVER-SIDE RBAC BLOCK FOR EXTERNAL ROLES */}
          {workspace.restrictedExternalRole ? (
            <section
              data-testid="restricted-role-view"
              className={`rounded-2xl border p-8 text-center max-w-xl mx-auto my-10 space-y-4 ${surfaceCls}`}
            >
              <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                <Lock className="h-7 w-7" />
              </div>
              <h2 className="text-lg font-extrabold">
                وصول مقيد — شاشة تشغيلية داخلية لمصنع سنديان
              </h2>
              <p className={`text-sm leading-relaxed ${mutedCls}`}>
                {roleMeta.scopeNoticeAr}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <Link
                  href="/track"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0B563F]"
                >
                  <span>الانتقال إلى صفحة تتبع الطلبات (/track)</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    setRole("production_manager");
                    await reloadWorkspace("production_manager");
                  }}
                  className="rounded-xl border border-[#E6DDD1] px-4 py-2.5 text-xs font-bold hover:bg-[#F2EDE6]"
                >
                  العودة بدور مدير الإنتاج
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* 0. Unified Executive Page Header */}
              <SindeanPageHeader
                title="مركز المتأخرات والركود"
                badges={
                  <SindeanStatusBadge tone="neutral">
                    {roleMeta.titleAr} · {roleMeta.actorName}
                  </SindeanStatusBadge>
                }
                description="متابعة حية للأبواب المتجاوزة للمدد المرجعية في المحطات والأبواب الراكدة دون مسح QR، مع خريطة حرارية أسبوعية وإجراءات تنبيه إشرافية."
                actions={
                  <>
                    {DELAYS_SCREEN_DESTINATIONS.stationSettingsScreen17.implemented &&
                    DELAYS_SCREEN_DESTINATIONS.stationSettingsScreen17.href ? (
                      <Link
                        href={DELAYS_SCREEN_DESTINATIONS.stationSettingsScreen17.href}
                        data-testid="screen-17-settings-link"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      >
                        <Settings className="h-3.5 w-3.5 text-[#99612B]" />
                        <span>{DELAYS_SCREEN_DESTINATIONS.stationSettingsScreen17.labelAr}</span>
                      </Link>
                    ) : (
                      <button
                        type="button"
                        data-testid="screen-17-settings-link"
                        onClick={() => {
                          setScreen17BannerOpen(true);
                          notify("warn", SCREEN_17_UNAVAILABLE_NOTICE_AR);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      >
                        <Settings className="h-3.5 w-3.5 text-[#99612B]" />
                        <span>{DELAYS_SCREEN_DESTINATIONS.stationSettingsScreen17.labelAr}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => reloadWorkspace(role)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`}
                      />
                      <span>تحديث</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDemoToolsOpen(true)}
                      aria-label="أدوات العرض وJSON"
                      title="أدوات العرض وJSON"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      <FlaskConical className="h-3.5 w-3.5 text-[#B87A3D]" />
                      <span>أدوات العرض وJSON</span>
                    </button>
                  </>
                }
                footer={
                  <div
                    aria-label="شريط قاعدة الركود"
                    data-testid="stale-policy-bar"
                    className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between"
                  >
                    <div className="flex items-start sm:items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#B87A3D] text-white">
                        <QrCode className="h-3.5 w-3.5" />
                      </span>
                      <div className="text-xs">
                        <div className="font-extrabold flex flex-wrap items-center gap-2">
                          <span>
                            يُعتبر الباب راكداً بعد{" "}
                            <span dir="ltr" className="font-mono text-[#99612B] dark:text-[#F0B97A]">
                              {workspace.config.staleThresholdHours}
                            </span>{" "}
                            ساعات دون مسح —
                          </span>
                          <button
                            type="button"
                            disabled={!roleMeta.canEditSettings}
                            onClick={() => setSettingsOpen(true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-2.5 py-0.5 text-xs font-bold text-white hover:bg-[#2F2A26] disabled:opacity-45 transition cursor-pointer"
                          >
                            <span>تعديل</span>
                          </button>
                        </div>
                        <p className={`text-[11px] mt-0.5 ${mutedCls}`}>
                          الساعات متصلة (24/7) ومشتقة من آخر مسح فعلي (
                          <span dir="ltr" className="font-mono">
                            lastScanAt
                          </span>
                          ) — غياب المسح لا يعني بالضرورة توقف العامل.
                          {workspace.config.productionBoardStaleThresholdHours !==
                            workspace.config.staleThresholdHours && (
                            <span className="mr-1.5 font-semibold text-[#99612B] dark:text-[#F0B97A]">
                              · ملاحظة اتساق: لوحة الإنتاج (10) تعتمد حالياً{" "}
                              {workspace.config.productionBoardStaleThresholdHours} ساعة.
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                }
              />

              {/* Inline Screen 17 Graceful Notice if clicked (Section 12) */}
              {screen17BannerOpen && (
                <div
                  data-testid="screen-17-notice"
                  className="rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-amber-950 dark:text-amber-100"
                >
                  <div className="flex items-center gap-2">
                    <Info className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <span>
                      {SCREEN_17_UNAVAILABLE_NOTICE_AR} يمكنك تعديل عتبة الركود والمدد المرجعية محلياً الآن عبر زر «تعديل».
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="إغلاق التنبيه"
                    onClick={() => setScreen17BannerOpen(false)}
                    className="p-1"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* 2. Exception KPIs Strip (Unified SindeanKpiCard — Deduplicated, Transparent Overlap!) */}
              <section
                aria-label="مؤشرات الاستثناءات التشغيلية"
                className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3"
              >
                <SindeanKpiCard
                  label="أبواب متأخرة تشغيلياً"
                  tone="danger"
                  active={activeTab === "overrun"}
                  icon={<Clock className="h-4 w-4 text-rose-600" />}
                  value={liveEval.kpis.overrunDoorsCount}
                  valueTestId="kpi-overrun-count"
                  sublabel={
                    hasActiveFilters && activeTab === "overrun"
                      ? `الظاهر: ${filteredOverrunCases.length} · تجاوزت الزمن المرجعي`
                      : "عمليات تجاوزت الزمن المرجعي"
                  }
                  onClick={() => setActiveTab("overrun")}
                />

                <SindeanKpiCard
                  label="أبواب راكدة (دون مسح)"
                  tone="warning"
                  active={activeTab === "stale"}
                  icon={<QrCode className="h-4 w-4 text-amber-600" />}
                  value={liveEval.kpis.staleDoorsCount}
                  valueTestId="kpi-stale-count"
                  sublabel={
                    hasActiveFilters && activeTab === "stale"
                      ? `الظاهر: ${filteredStaleCases.length} · تجاوزت ${workspace.config.staleThresholdHours} ساعات`
                      : `تجاوزت عتبة ${workspace.config.staleThresholdHours} ساعات`
                  }
                  onClick={() => setActiveTab("stale")}
                />

                <SindeanKpiCard
                  label="حالات حرجة (فريدة)"
                  tone="danger"
                  active={filters.severityFilter === "critical"}
                  icon={<Flame className="h-4 w-4 text-rose-700" />}
                  value={liveEval.kpis.criticalCasesCount}
                  valueTestId="kpi-critical-count"
                  sublabel="تحتاج تدخلاً إشرافياً أولاً"
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      severityFilter:
                        f.severityFilter === "critical" ? "ALL" : "critical",
                    }))
                  }
                />

                <SindeanKpiCard
                  label="أبواب تحمل المؤشرين معاً"
                  tone="bronze"
                  active={filters.problemTypeFilter === "BOTH"}
                  icon={<Layers className="h-4 w-4 text-[#B87A3D]" />}
                  value={liveEval.kpis.dualExceptionDoorsCount}
                  valueTestId="kpi-dual-count"
                  sublabel={`من ${liveEval.kpis.totalUniqueExceptionDoorsCount} باب فريد · متأخر وراكد`}
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      problemTypeFilter:
                        f.problemTypeFilter === "BOTH" ? "ALL" : "BOTH",
                    }))
                  }
                />

                <SindeanKpiCard
                  className="col-span-2 md:col-span-1"
                  label="أقدم حالة مفتوحة"
                  tone="emerald"
                  icon={<ShieldAlert className="h-4 w-4 text-[#0E6B4E]" />}
                  value={
                    liveEval.kpis.oldestOpenCase
                      ? liveEval.kpis.oldestOpenCase.doorCode
                      : "لا توجد"
                  }
                  monoValue={Boolean(liveEval.kpis.oldestOpenCase)}
                  sublabel={
                    liveEval.kpis.oldestOpenCase
                      ? liveEval.kpis.oldestOpenCase.labelAr
                      : "لا توجد حالات مفتوحة حالياً"
                  }
                  onClick={
                    liveEval.kpis.oldestOpenCase
                      ? () =>
                          setDetailDoorCode(
                            liveEval.kpis.oldestOpenCase!.doorCode
                          )
                      : undefined
                  }
                />
              </section>

              {/* 2.5 Unified Single-Row Exception Classification Tabs */}
              <SindeanTabsBar
                ariaLabel="تصنيف الاستثناءات التشغيلية"
                variant="charcoal"
                activeKey={activeTab}
                onChange={setActiveTab}
                items={[
                  {
                    key: "overrun",
                    label: "متأخر تشغيلياً (تجاوز زمن المحطة)",
                    icon: <Clock className="h-4 w-4" />,
                    badge: liveEval.overrunCases.length,
                    badgeTone: "danger",
                    testId: "tab-overrun",
                  },
                  {
                    key: "stale",
                    label: `راكد دون مسح (${workspace.config.staleThresholdHours}س+)`,
                    icon: <QrCode className="h-4 w-4" />,
                    badge: liveEval.staleCases.length,
                    badgeTone: "warning",
                    testId: "tab-stale",
                  },
                ]}
                endSlot={
                  <span className="hidden text-[11px] font-medium text-[#5C534B] xl:inline dark:text-stone-400">
                    التأخر التشغيلي يخص زمن المحطة فقط ويُفصل عن موعد التسليم
                  </span>
                }
              />

              {/* 3. Main Exception Control Panel (Filters + Table/Cards) */}
              <section className={`rounded-2xl border shadow-xs ${surfaceCls}`}>

                {/* Search, Filter & Sort Controls (Section 17) */}
                <div className="p-4 border-b border-[#E6DDD1]/80 dark:border-[#2E2823] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-1 min-w-[220px] items-center relative">
                      <Search className={`h-4 w-4 absolute right-3 ${mutedCls}`} />
                      <input
                        type="search"
                        data-testid="delays-search-input"
                        placeholder="ابحث برقم الباب، رقم الطلب، اسم العميل، أو العامل..."
                        value={filters.searchQuery}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            searchQuery: e.target.value,
                          }))
                        }
                        className={`w-full rounded-xl border pr-9 pl-3 py-2 text-xs ${warmSurfaceCls} focus:outline-none focus:ring-2 focus:ring-[#0E6B4E]`}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Unalerted Toggle Filter */}
                      <button
                        type="button"
                        data-testid="filter-unalerted-btn"
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            unalertedOnly: !f.unalertedOnly,
                          }))
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          filters.unalertedOnly
                            ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                            : `${warmSurfaceCls} hover:border-[#0E6B4E]`
                        }`}
                      >
                        <Bell className="h-3.5 w-3.5" />
                        <span>لم يُرسل تنبيه بعد</span>
                      </button>

                      {/* Sort Selector */}
                      <div className="flex items-center gap-1.5">
                        <ArrowUpDown className={`h-3.5 w-3.5 ${mutedCls}`} />
                        <label htmlFor="delays-sort-select" className="sr-only">
                          ترتيب الحالات
                        </label>
                        <select
                          id="delays-sort-select"
                          value={filters.sortBy}
                          onChange={(e) => {
                            setFilters((f) => ({
                              ...f,
                              sortBy: e.target.value as DelaysFilterState["sortBy"],
                            }));
                            setSortAnchorMs(Date.now());
                          }}
                          className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${warmSurfaceCls}`}
                        >
                          {(
                            Object.keys(sortLabels) as Array<
                              DelaysFilterState["sortBy"]
                            >
                          ).map((k) => (
                            <option key={k} value={k}>
                              فرز: {sortLabels[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Collapsible Filters Toggle */}
                      <button
                        type="button"
                        onClick={() => setFiltersExpanded((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${warmSurfaceCls}`}
                      >
                        <Filter className="h-3.5 w-3.5" />
                        <span>فلاتر متقدمة</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition ${
                            filtersExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Multi-Filter Grid */}
                  {filtersExpanded && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 pt-1">
                      <select
                        aria-label="تصفية حسب المحطة"
                        data-testid="filter-station"
                        value={filters.stationFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            stationFilter: e.target.value as ProductionStationCode | "ALL",
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل المحطات</option>
                        {PRODUCTION_STATIONS_ORDER.map((st) => (
                          <option key={st} value={st}>
                            {DEFAULT_STATION_CONFIGS[st].nameAr}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="تصفية حسب الموقع التشغيلي"
                        value={filters.locationKindFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            locationKindFilter: e.target.value as
                              | ProductionLocationKind
                              | "ALL",
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل المواقع</option>
                        <option value="station">داخل محطة</option>
                        <option value="interstation_queue">بين محطتين (طابور)</option>
                        <option value="quality_queue">بانتظار فحص الجودة</option>
                        <option value="quality_hold">حجز جودة</option>
                      </select>

                      <select
                        aria-label="تصفية حسب الموديل"
                        value={filters.modelFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            modelFilter: e.target.value as DoorModelCode | "ALL",
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل الموديلات</option>
                        <option value="FLAT">FLAT سادة</option>
                        <option value="LINE-H">LINE-H خطوط</option>
                        <option value="GLASS-S">GLASS-S زجاج</option>
                      </select>

                      <select
                        aria-label="تصفية حسب حالة الباب"
                        value={filters.doorStateFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            doorStateFilter: e.target.value as DelaysFilterState["doorStateFilter"],
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل الحالات</option>
                        <option value="RUNNING">قيد التشغيل</option>
                        <option value="STOPPED">متوقف</option>
                        <option value="QUEUED">منتظر بطابور</option>
                        <option value="REWORK">إعادة عمل</option>
                        <option value="QUALITY_WAIT">بانتظار الجودة</option>
                      </select>

                      <select
                        aria-label="تصفية حسب مستوى الخطورة"
                        data-testid="filter-severity"
                        value={filters.severityFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            severityFilter: e.target.value as
                              | DelaySeverityLevel
                              | "ALL",
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل مستويات الخطورة</option>
                        <option value="critical">حرج</option>
                        <option value="high">مرتفع</option>
                        <option value="watch">يحتاج متابعة</option>
                      </select>

                      <select
                        aria-label="تصفية حسب العامل"
                        value={filters.operatorFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            operatorFilter: e.target.value,
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل العاملين</option>
                        {availableOperators.map((op) => (
                          <option key={op} value={op}>
                            {op}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="تصفية حسب الطلب"
                        data-testid="filter-order"
                        value={filters.orderFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            orderFilter: e.target.value,
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل الطلبات</option>
                        {workspace.availableOrders.map((o) => (
                          <option key={o.orderCode} value={o.orderCode}>
                            {o.orderCode}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="تصفية حسب نوع المشكلة"
                        value={filters.problemTypeFilter}
                        onChange={(e) =>
                          setFilters((f) => ({
                            ...f,
                            problemTypeFilter: e.target
                              .value as DelaysFilterState["problemTypeFilter"],
                          }))
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${warmSurfaceCls}`}
                      >
                        <option value="ALL">كل أنواع الاستثناء</option>
                        <option value="BOTH">متأخر وراكد معاً</option>
                        <option value="OVERRUN_ONLY">متأخر فقط</option>
                        <option value="STALE_ONLY">راكد فقط</option>
                      </select>
                    </div>
                  )}

                  {/* Active Filter Chips + Clear All + Result Summary */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeFilterChips.map((chip) => (
                        <span
                          key={chip.key}
                          className="inline-flex items-center gap-1 rounded-full border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#7B4C1F] dark:text-[#F0B97A]"
                        >
                          <span>{chip.labelAr}</span>
                          <button
                            type="button"
                            aria-label={`إزالة فلتر ${chip.labelAr}`}
                            onClick={chip.onRemove}
                            className="hover:text-rose-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={() => setFilters({ ...DEFAULT_DELAYS_FILTERS })}
                          className="text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:underline px-1.5"
                        >
                          مسح جميع الفلاتر
                        </button>
                      )}
                    </div>

                    <div className={`text-[11px] font-semibold ${mutedCls}`}>
                      {activeTab === "overrun" ? (
                        <span>
                          عرض <strong>{filteredOverrunCases.length}</strong> من أصل{" "}
                          <strong>{liveEval.overrunCases.length}</strong> باب متأخر تشغيلياً · الفرز:{" "}
                          <strong>{sortLabels[filters.sortBy]}</strong>
                        </span>
                      ) : (
                        <span>
                          عرض <strong>{filteredStaleCases.length}</strong> من أصل{" "}
                          <strong>{liveEval.staleCases.length}</strong> باب راكد · الفرز:{" "}
                          <strong>{sortLabels[filters.sortBy]}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* ============================================================
                    TAB 1: OPERATIONAL OVERRUN — DESKTOP TABLE + MOBILE CARDS
                   ============================================================ */}
                {activeTab === "overrun" && (
                  <>
                    {filteredOverrunCases.length === 0 ? (
                      <div className="p-10 text-center space-y-2">
                        <div className="text-sm font-bold">
                          لا توجد أبواب متأخرة تشغيلياً ضمن نطاق التصفية الحالي
                        </div>
                        <p className={`text-xs ${mutedCls}`}>
                          الأبواب التي لم تتجاوز مدتها المرجعية والأبواب المنتظرة أو الجاهزة لا تُدرج في هذا التبويب.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Desktop/Tablet Table (Unified SindeanDataTableFrame) */}
                        <SindeanDataTableFrame className="hidden md:block rounded-t-none border-x-0 border-b-0 shadow-none">
                          <table
                            data-testid="overrun-table"
                            className="w-full min-w-[920px] text-right text-[11px] border-collapse"
                          >
                            <thead>
                              <tr
                                className={`border-b text-[11px] font-bold ${
                                  darkMode
                                    ? "bg-[#221D1A] border-[#332C26] text-[#C5B9AC]"
                                    : "bg-[#FAF8F5] border-[#E6DDD1] text-[#5C534B]"
                                }`}
                              >
                                <th className="py-2.5 px-1.5 whitespace-nowrap">رقم الباب</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">رقم الطلب</th>
                                <th className="py-2.5 px-1.5">العميل</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">المكان الحالي</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">مدة التجاوز</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">آخر مسح</th>
                                <th className="py-2.5 px-1.5">العامل</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">حالة الباب</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">الخطورة</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">الإجراءات</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EAE2D7]/70 dark:divide-[#2E2823]">
                              {filteredOverrunCases.map((c) => {
                                const sev = SEVERITY_META[c.severity.level];
                                const fup = FOLLOW_UP_STATUS_META[c.followUpStatus];
                                return (
                                  <tr
                                    key={c.door.doorCode}
                                    data-testid={`overrun-row-${c.door.doorCode}`}
                                    className="hover:bg-[#FAF8F5]/90 dark:hover:bg-[#221D1A]/70 transition cursor-pointer"
                                    onClick={() => setDetailDoorCode(c.door.doorCode)}
                                  >
                                    {/* 1. Door ID */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <button
                                        type="button"
                                        dir="ltr"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setDetailDoorCode(c.door.doorCode);
                                        }}
                                        className="font-mono text-[11px] font-extrabold text-[#0E6B4E] dark:text-[#34D399] hover:underline whitespace-nowrap"
                                      >
                                        {c.door.doorCode}
                                      </button>
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {c.isAlsoStale && (
                                          <span className="inline-flex rounded-md bg-amber-100 text-amber-950 px-1.5 py-0.5 text-[10px] font-bold">
                                            + راكد
                                          </span>
                                        )}
                                        {c.isDeliveryLate && (
                                          <span className="inline-flex rounded-md bg-purple-100 text-purple-900 px-1.5 py-0.5 text-[10px] font-bold">
                                            تسليم متأخر
                                          </span>
                                        )}
                                      </div>
                                    </td>

                                    {/* 2. Order ID */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <span dir="ltr" className="font-mono text-[11px] font-bold whitespace-nowrap">
                                        {c.door.orderCode}
                                      </span>
                                      <div className={`text-[10px] mt-0.5 max-w-[105px] truncate ${mutedCls}`}>
                                        {c.door.modelCode} · {c.door.colorNameAr}
                                      </div>
                                    </td>

                                    {/* 3. Customer */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[106px]">
                                      <div className="font-semibold truncate" title={c.door.customerName}>
                                        {c.door.customerName}
                                      </div>
                                      <span
                                        className={`mt-1 inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                                          darkMode ? fup.darkBadgeClass : fup.badgeClass
                                        }`}
                                      >
                                        {fup.labelAr}
                                      </span>
                                    </td>

                                    {/* 4. Location */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[114px]">
                                      <div className="font-bold truncate" title={c.locationLabelAr}>
                                        {c.locationLabelAr}
                                      </div>
                                      <div className={`text-[10px] mt-0.5 whitespace-nowrap ${mutedCls}`}>
                                        بدأت:{" "}
                                        <span dir="ltr" className="font-mono">
                                          {formatRiyadhDateTimeCompact(c.startedAt)}
                                        </span>
                                      </div>
                                    </td>

                                    {/* 5. Overrun Duration (Exact active vs ref + %) */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <div
                                        dir="ltr"
                                        className="font-mono text-[11px] font-extrabold text-rose-700 dark:text-rose-300 text-right"
                                      >
                                        +{formatMonoDuration(c.overrunMs)}{" "}
                                        <span className="text-[10px]">
                                          ({c.overrunPct}%)
                                        </span>
                                      </div>
                                      <div className={`text-[10px] mt-0.5 ${mutedCls}`}>
                                        فعلي{" "}
                                        <span dir="ltr" className="font-mono font-bold">
                                          {formatMonoDuration(c.activeProcessingMs)}
                                        </span>{" "}
                                        /{" "}
                                        <span dir="ltr" className="font-mono">
                                          {Math.round(c.expectedDurationMs / 60_000)}m
                                        </span>
                                      </div>
                                      {c.isStopped && (
                                        <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300 mt-0.5">
                                          مجمد · توقف{" "}
                                          <span dir="ltr" className="font-mono">
                                            {formatMonoDuration(c.stopDurationMs)}
                                          </span>
                                        </div>
                                      )}
                                    </td>

                                    {/* 6. Last Scan */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <div dir="ltr" className="font-mono text-[10px] font-semibold text-right whitespace-nowrap">
                                        {c.lastScanAt
                                          ? formatRiyadhDateTimeCompact(c.lastScanAt)
                                          : "لم يُسجل مسح"}
                                      </div>
                                    </td>

                                    {/* 7. Operator */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[96px]">
                                      <div className="flex items-center gap-1 font-semibold">
                                        <User className="h-3 w-3 text-[#B87A3D] shrink-0" />
                                        <span className="truncate" title={c.operatorName}>
                                          {c.operatorName}
                                        </span>
                                      </div>
                                      {c.alertsCount > 0 && (
                                        <div className="text-[10px] text-[#0E6B4E] dark:text-[#34D399] font-semibold mt-0.5">
                                          نُبّه ({c.alertsCount})
                                        </div>
                                      )}
                                    </td>

                                    {/* 8. Door State */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                                          c.isStopped
                                            ? "border-rose-300 bg-rose-50 text-rose-800"
                                            : c.isRework
                                              ? "border-amber-400 bg-amber-50 text-amber-900"
                                              : "border-emerald-300 bg-emerald-50 text-emerald-900"
                                        }`}
                                      >
                                        {c.isStopped && (
                                          <PauseCircle className="h-3 w-3 shrink-0" />
                                        )}
                                        {c.isRework && (
                                          <RotateCcw className="h-3 w-3 shrink-0" />
                                        )}
                                        <span>{c.doorStateLabelAr}</span>
                                      </span>
                                    </td>

                                    {/* 9. Severity */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <span
                                        title={c.severity.reasonAr}
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${
                                          darkMode ? sev.darkBadgeClass : sev.badgeClass
                                        }`}
                                      >
                                        <span
                                          className={`h-1.5 w-1.5 rounded-full ${sev.dotClass}`}
                                        />
                                        <span>{sev.shortLabelAr}</span>
                                      </span>
                                      <div className={`text-[10px] mt-1 max-w-[92px] truncate ${mutedCls}`} title={c.severity.reasonAr}>
                                        {c.severity.reasonAr}
                                      </div>
                                    </td>

                                    {/* 10. Actions */}
                                    <td
                                      className="py-2.5 px-1.5 align-top whitespace-nowrap"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={!roleMeta.canSendAlert}
                                          onClick={() =>
                                            setAlertDoorCode(c.door.doorCode)
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-1.5 py-1 text-[10px] font-bold text-white hover:bg-[#0B563F] disabled:opacity-40 whitespace-nowrap"
                                          title="تنبيه المحطة"
                                        >
                                          <Bell className="h-3 w-3 shrink-0" />
                                          <span>تنبيه</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!roleMeta.canAddNote}
                                          onClick={() =>
                                            setNoteDoorCode(c.door.doorCode)
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D] px-1.5 py-1 text-[10px] font-bold text-[#7B4C1F] dark:text-[#E6C093] hover:bg-[#B87A3D]/15 disabled:opacity-40 whitespace-nowrap"
                                          title="إضافة ملاحظة"
                                        >
                                          <MessageSquarePlus className="h-3 w-3 shrink-0" />
                                          <span>ملاحظة</span>
                                        </button>
                                        <Link
                                          href={buildOrderDetailDeepLink({
                                            orderCode: c.door.orderCode,
                                            doorCode: c.door.doorCode,
                                            role,
                                          })}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD1] dark:border-[#332C26] px-1.5 py-1 text-[10px] font-bold hover:border-[#171412] whitespace-nowrap"
                                          title="فتح الطلب (الشاشة 06)"
                                        >
                                          <ExternalLink className="h-3 w-3 shrink-0" />
                                          <span>الطلب</span>
                                        </Link>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </SindeanDataTableFrame>

                        {/* Mobile Exception Cards (< 768px — Section 38) */}
                        <div className="md:hidden divide-y divide-[#EAE2D7] dark:divide-[#2E2823]">
                          {filteredOverrunCases.map((c) => {
                            const sev = SEVERITY_META[c.severity.level];
                            return (
                              <div
                                key={c.door.doorCode}
                                className="p-4 space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span
                                        dir="ltr"
                                        className="font-mono text-sm font-extrabold text-[#0E6B4E] dark:text-[#34D399]"
                                      >
                                        {c.door.doorCode}
                                      </span>
                                      <span
                                        dir="ltr"
                                        className={`font-mono text-xs ${mutedCls}`}
                                      >
                                        {c.door.orderCode}
                                      </span>
                                    </div>
                                    <div className="text-xs font-semibold mt-0.5">
                                      {c.locationLabelAr} · {c.door.customerName}
                                    </div>
                                  </div>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                                      darkMode ? sev.darkBadgeClass : sev.badgeClass
                                    }`}
                                  >
                                    <span className={`h-2 w-2 rounded-full ${sev.dotClass}`} />
                                    <span>{sev.shortLabelAr}</span>
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAF8F5] dark:bg-[#221D1A] p-2.5 text-xs">
                                  <div>
                                    <div className={`text-[10px] ${mutedCls}`}>
                                      تجاوز التشغيل
                                    </div>
                                    <div
                                      dir="ltr"
                                      className="font-mono font-extrabold text-rose-700 dark:text-rose-300 text-right"
                                    >
                                      +{formatMonoDuration(c.overrunMs)} ({c.overrunPct}%)
                                    </div>
                                  </div>
                                  <div>
                                    <div className={`text-[10px] ${mutedCls}`}>
                                      آخر مسح
                                    </div>
                                    <div dir="ltr" className="font-mono font-semibold text-right">
                                      {c.lastScanAt
                                        ? formatRiyadhDateTimeCompact(c.lastScanAt)
                                        : "بلا مسح"}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => setDetailDoorCode(c.door.doorCode)}
                                    className="flex-1 rounded-xl bg-[#171412] px-3 py-2 text-xs font-bold text-white"
                                  >
                                    عرض التفاصيل
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!roleMeta.canSendAlert}
                                    onClick={() => setAlertDoorCode(c.door.doorCode)}
                                    className="rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-bold text-white disabled:opacity-45"
                                  >
                                    تنبيه
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!roleMeta.canAddNote}
                                    onClick={() => setNoteDoorCode(c.door.doorCode)}
                                    className="rounded-xl border border-[#B87A3D] px-3 py-2 text-xs font-bold text-[#7B4C1F] dark:text-[#E6C093] disabled:opacity-45"
                                  >
                                    ملاحظة
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* ============================================================
                    TAB 2: SCAN INACTIVITY (STALE) — DESKTOP TABLE + MOBILE CARDS
                   ============================================================ */}
                {activeTab === "stale" && (
                  <>
                    {filteredStaleCases.length === 0 ? (
                      <div className="p-10 text-center space-y-2">
                        <div className="text-sm font-bold">
                          لا توجد أبواب راكدة تتجاوز عتبة {workspace.config.staleThresholdHours} ساعات ضمن التصفية الحالية
                        </div>
                        <p className={`text-xs ${mutedCls}`}>
                          تُستثنى الأبواب الجاهزة والمسلّمة من قوائم الركود.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Desktop/Tablet Table (Unified SindeanDataTableFrame) */}
                        <SindeanDataTableFrame className="hidden md:block rounded-t-none border-x-0 border-b-0 shadow-none">
                          <table
                            data-testid="stale-table"
                            className="w-full min-w-[920px] text-right text-[11px] border-collapse"
                          >
                            <thead>
                              <tr
                                className={`border-b text-[11px] font-bold ${
                                  darkMode
                                    ? "bg-[#221D1A] border-[#332C26] text-[#C5B9AC]"
                                    : "bg-[#FAF8F5] border-[#E6DDD1] text-[#5C534B]"
                                }`}
                              >
                                <th className="py-2.5 px-1.5 whitespace-nowrap">رقم الباب</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">رقم الطلب</th>
                                <th className="py-2.5 px-1.5">العميل</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">المكان الحالي</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">تجاوز الركود</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">آخر مسح فعلي</th>
                                <th className="py-2.5 px-1.5">العامل</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">حالة الباب</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">الخطورة</th>
                                <th className="py-2.5 px-1.5 whitespace-nowrap">الإجراءات</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EAE2D7]/70 dark:divide-[#2E2823]">
                              {filteredStaleCases.map((c) => {
                                const sev = SEVERITY_META[c.severity.level];
                                const fup = FOLLOW_UP_STATUS_META[c.followUpStatus];
                                return (
                                  <tr
                                    key={c.door.doorCode}
                                    data-testid={`stale-row-${c.door.doorCode}`}
                                    className="hover:bg-[#FAF8F5]/90 dark:hover:bg-[#221D1A]/70 transition cursor-pointer"
                                    onClick={() => setDetailDoorCode(c.door.doorCode)}
                                  >
                                    {/* 1. Door ID */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <button
                                        type="button"
                                        dir="ltr"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setDetailDoorCode(c.door.doorCode);
                                        }}
                                        className="font-mono text-[11px] font-extrabold text-[#0E6B4E] dark:text-[#34D399] hover:underline whitespace-nowrap"
                                      >
                                        {c.door.doorCode}
                                      </button>
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {c.isAlsoOverrun && (
                                          <span className="inline-flex rounded-md bg-rose-100 text-rose-900 px-1.5 py-0.5 text-[10px] font-bold">
                                            + متأخر تشغيلياً
                                          </span>
                                        )}
                                        {c.isDeliveryLate && (
                                          <span className="inline-flex rounded-md bg-purple-100 text-purple-900 px-1.5 py-0.5 text-[10px] font-bold">
                                            تسليم متأخر
                                          </span>
                                        )}
                                      </div>
                                    </td>

                                    {/* 2. Order ID */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <span dir="ltr" className="font-mono text-[11px] font-bold whitespace-nowrap">
                                        {c.door.orderCode}
                                      </span>
                                      <div className={`text-[10px] mt-0.5 max-w-[105px] truncate ${mutedCls}`}>
                                        {c.door.modelCode} · {c.door.colorNameAr}
                                      </div>
                                    </td>

                                    {/* 3. Customer */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[106px]">
                                      <div className="font-semibold truncate" title={c.door.customerName}>
                                        {c.door.customerName}
                                      </div>
                                      <span
                                        className={`mt-1 inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                                          darkMode ? fup.darkBadgeClass : fup.badgeClass
                                        }`}
                                      >
                                        {fup.labelAr}
                                      </span>
                                    </td>

                                    {/* 4. Location */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[114px]">
                                      <div className="font-bold truncate" title={c.locationLabelAr}>
                                        {c.locationLabelAr}
                                      </div>
                                      {c.hasDistinctProgress && (
                                        <div className={`text-[10px] mt-0.5 whitespace-nowrap ${mutedCls}`}>
                                          تقدم:{" "}
                                          <span dir="ltr" className="font-mono">
                                            {formatRiyadhDateTimeCompact(c.lastProgressAt)}
                                          </span>
                                        </div>
                                      )}
                                    </td>

                                    {/* 5. Exceeded Threshold + Total Inactivity (Section 8) */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <div className="font-extrabold text-amber-800 dark:text-amber-300">
                                        +{formatDurationAr(c.exceededByMs)}
                                      </div>
                                      <div className={`text-[10px] mt-0.5 ${mutedCls}`}>
                                        عدم مسح{" "}
                                        <strong dir="ltr" className="font-mono">
                                          {formatMonoDuration(c.inactivityMs)}
                                        </strong>{" "}
                                        ({workspace.config.staleThresholdHours}س)
                                      </div>
                                    </td>

                                    {/* 6. Last Scan OR Declared Fallback (Section 9) */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[138px]">
                                      {c.scanBasis === "ACTUAL_SCAN" && c.lastScanAt ? (
                                        <div
                                          dir="ltr"
                                          className="font-mono text-[10px] font-semibold text-right whitespace-nowrap"
                                        >
                                          {formatRiyadhDateTimeCompact(c.lastScanAt)}
                                        </div>
                                      ) : (
                                        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-1 text-[10px] font-bold text-amber-950 dark:text-amber-200 leading-snug">
                                          {c.scanBasisNoticeAr}
                                        </div>
                                      )}
                                    </td>

                                    {/* 7. Worker */}
                                    <td className="py-2.5 px-1.5 align-top max-w-[96px]">
                                      <div className="flex items-center gap-1 font-semibold">
                                        <User className="h-3 w-3 text-[#B87A3D] shrink-0" />
                                        <span className="truncate" title={c.operatorName}>
                                          {c.operatorName}
                                        </span>
                                      </div>
                                      {c.alertsCount > 0 && (
                                        <div className="text-[10px] text-[#0E6B4E] dark:text-[#34D399] font-semibold mt-0.5">
                                          نُبّه ({c.alertsCount})
                                        </div>
                                      )}
                                    </td>

                                    {/* 8. Door State */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                                          c.isStopped
                                            ? "border-rose-300 bg-rose-50 text-rose-800"
                                            : c.doorStateTag === "QUALITY_WAIT"
                                              ? "border-sky-300 bg-sky-50 text-sky-900"
                                              : "border-stone-300 bg-stone-100 text-stone-800"
                                        }`}
                                      >
                                        <span>{c.doorStateLabelAr}</span>
                                      </span>
                                    </td>

                                    {/* 9. Severity */}
                                    <td className="py-2.5 px-1.5 align-top whitespace-nowrap">
                                      <span
                                        title={c.severity.reasonAr}
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${
                                          darkMode ? sev.darkBadgeClass : sev.badgeClass
                                        }`}
                                      >
                                        <span
                                          className={`h-1.5 w-1.5 rounded-full ${sev.dotClass}`}
                                        />
                                        <span>{sev.shortLabelAr}</span>
                                      </span>
                                      <div className={`text-[10px] mt-1 max-w-[92px] truncate ${mutedCls}`} title={c.severity.reasonAr}>
                                        {c.severity.reasonAr}
                                      </div>
                                    </td>

                                    {/* 10. Actions */}
                                    <td
                                      className="py-2.5 px-1.5 align-top whitespace-nowrap"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={!roleMeta.canSendAlert}
                                          onClick={() =>
                                            setAlertDoorCode(c.door.doorCode)
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-1.5 py-1 text-[10px] font-bold text-white hover:bg-[#0B563F] disabled:opacity-40 whitespace-nowrap"
                                          title="تنبيه المحطة"
                                        >
                                          <Bell className="h-3 w-3 shrink-0" />
                                          <span>تنبيه</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!roleMeta.canAddNote}
                                          onClick={() =>
                                            setNoteDoorCode(c.door.doorCode)
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D] px-1.5 py-1 text-[10px] font-bold text-[#7B4C1F] dark:text-[#E6C093] hover:bg-[#B87A3D]/15 disabled:opacity-40 whitespace-nowrap"
                                          title="إضافة ملاحظة"
                                        >
                                          <MessageSquarePlus className="h-3 w-3 shrink-0" />
                                          <span>ملاحظة</span>
                                        </button>
                                        <Link
                                          href={buildOrderDetailDeepLink({
                                            orderCode: c.door.orderCode,
                                            doorCode: c.door.doorCode,
                                            role,
                                          })}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD1] dark:border-[#332C26] px-1.5 py-1 text-[10px] font-bold hover:border-[#171412] whitespace-nowrap"
                                          title="فتح الطلب (الشاشة 06)"
                                        >
                                          <ExternalLink className="h-3 w-3 shrink-0" />
                                          <span>الطلب</span>
                                        </Link>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </SindeanDataTableFrame>

                        {/* Mobile Stale Cards (< 768px — Section 38) */}
                        <div className="md:hidden divide-y divide-[#EAE2D7] dark:divide-[#2E2823]">
                          {filteredStaleCases.map((c) => {
                            const sev = SEVERITY_META[c.severity.level];
                            return (
                              <div
                                key={c.door.doorCode}
                                className="p-4 space-y-2.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span
                                        dir="ltr"
                                        className="font-mono text-sm font-extrabold text-[#0E6B4E] dark:text-[#34D399]"
                                      >
                                        {c.door.doorCode}
                                      </span>
                                      <span
                                        dir="ltr"
                                        className={`font-mono text-xs ${mutedCls}`}
                                      >
                                        {c.door.orderCode}
                                      </span>
                                    </div>
                                    <div className="text-xs font-semibold mt-0.5">
                                      {c.locationLabelAr} · {c.door.customerName}
                                    </div>
                                  </div>
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                                      darkMode ? sev.darkBadgeClass : sev.badgeClass
                                    }`}
                                  >
                                    <span className={`h-2 w-2 rounded-full ${sev.dotClass}`} />
                                    <span>{sev.shortLabelAr}</span>
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#FAF8F5] dark:bg-[#221D1A] p-2.5 text-xs">
                                  <div>
                                    <div className={`text-[10px] ${mutedCls}`}>
                                      تجاوز العتبة
                                    </div>
                                    <div className="font-extrabold text-amber-800 dark:text-amber-300">
                                      +{formatDurationAr(c.exceededByMs)}
                                    </div>
                                  </div>
                                  <div>
                                    <div className={`text-[10px] ${mutedCls}`}>
                                      آخر مسح
                                    </div>
                                    <div className="font-semibold text-[11px]">
                                      {c.scanBasis === "ACTUAL_SCAN" && c.lastScanAt
                                        ? formatRiyadhDateTimeCompact(c.lastScanAt)
                                        : "بلا مسح (منذ الدخول)"}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => setDetailDoorCode(c.door.doorCode)}
                                    className="flex-1 rounded-xl bg-[#171412] px-3 py-2 text-xs font-bold text-white"
                                  >
                                    عرض التفاصيل
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!roleMeta.canSendAlert}
                                    onClick={() => setAlertDoorCode(c.door.doorCode)}
                                    className="rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-bold text-white disabled:opacity-45"
                                  >
                                    تنبيه
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!roleMeta.canAddNote}
                                    onClick={() => setNoteDoorCode(c.door.doorCode)}
                                    className="rounded-xl border border-[#B87A3D] px-3 py-2 text-xs font-bold text-[#7B4C1F] dark:text-[#E6C093] disabled:opacity-45"
                                  >
                                    ملاحظة
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </>
                )}
              </section>

              {/* 4. Interactive 5×7 Overrun Heatmap & Supporting Analytics (Sections 23-27) */}
              <DelaysHeatmapPanel
                heatmap={heatmap}
                weekOffset={weekOffset}
                customRange={customRange}
                onWeekOffsetChange={setWeekOffset}
                onCustomRangeChange={setCustomRange}
                onSelectDoor={(code) => setDetailDoorCode(code)}
                darkMode={darkMode}
              />
            </>
          )}
        </main>

      {/* Drawers & Modals */}
      <DelayDoorDetailDrawer
        door={detailDoor}
        overrunCase={findOverrun(detailDoorCode)}
        staleCase={findStale(detailDoorCode)}
        scanEvents={
          detailDoorCode
            ? workspace.scanEvents.filter((s) => s.doorCode === detailDoorCode)
            : []
        }
        alerts={
          detailDoorCode
            ? workspace.alerts.filter((a) => a.doorCode === detailDoorCode)
            : []
        }
        notes={
          detailDoorCode
            ? workspace.notes.filter((n) => n.doorCode === detailDoorCode)
            : []
        }
        incidents={
          detailDoorCode
            ? workspace.overrunIncidents.filter(
                (i) => i.doorCode === detailDoorCode
              )
            : []
        }
        staleIncidents={
          detailDoorCode
            ? workspace.staleIncidents.filter(
                (s) => s.doorCode === detailDoorCode
              )
            : []
        }
        role={role}
        canMutate={roleMeta.canSendAlert}
        darkMode={darkMode}
        onClose={() => setDetailDoorCode(null)}
        onOpenAlertModal={(code) => setAlertDoorCode(code)}
        onOpenNoteModal={(code) => setNoteDoorCode(code)}
        onUpdateFollowUpStatus={async (
          doorCode,
          incidentKind,
          incidentCode,
          followUpStatus
        ) => {
          await postAction({
            action: "UPDATE_FOLLOW_UP_STATUS",
            doorCode,
            incidentKind,
            incidentCode,
            followUpStatus,
          });
        }}
        onCopyDoorCode={handleCopyDoorCode}
      />

      <SendAlertModal
        door={alertDoor}
        overrunCase={findOverrun(alertDoorCode)}
        staleCase={findStale(alertDoorCode)}
        alerts={workspace.alerts}
        config={workspace.config}
        nowMs={nowMs}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setAlertDoorCode(null)}
        onSubmit={async (payload) => {
          const ok = await postAction({
            action: "SEND_STATION_ALERT",
            ...payload,
          });
          if (ok) setAlertDoorCode(null);
        }}
      />

      <AddNoteModal
        door={noteDoor}
        overrunCase={findOverrun(noteDoorCode)}
        staleCase={findStale(noteDoorCode)}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setNoteDoorCode(null)}
        onSubmit={async (payload) => {
          const ok = await postAction({
            action: "ADD_FOLLOW_UP_NOTE",
            ...payload,
          });
          if (ok) setNoteDoorCode(null);
        }}
      />

      <DelaySettingsModal
        open={settingsOpen}
        config={workspace.config}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setSettingsOpen(false)}
        onSave={async (payload) => {
          const ok = await postAction({
            action: "UPDATE_SETTINGS",
            ...payload,
          });
          if (ok) setSettingsOpen(false);
        }}
      />

      <DelaysDemoToolsDrawer
        open={demoToolsOpen}
        overrunCases={liveEval.overrunCases}
        staleCases={liveEval.staleCases}
        auditEvents={workspace.auditEvents}
        canRunSim={roleMeta.canRunSimTools}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setDemoToolsOpen(false)}
        onSimRecordScan={async (doorCode) => {
          await postAction({ action: "SIM_RECORD_SCAN", doorCode });
        }}
        onSimCompleteOverrun={async (doorCode) => {
          await postAction({ action: "SIM_COMPLETE_OVERRUN_OP", doorCode });
        }}
        onSimToggleStop={async (doorCode) => {
          await postAction({ action: "SIM_TOGGLE_STOP_DOOR", doorCode });
        }}
        onExportJson={handleExportJson}
        onExportCsv={handleExportCsv}
        onImportJson={async (rawJson) => {
          await postAction({ action: "IMPORT_JSON", rawJson });
        }}
        onResetDemo={async () => {
          await postAction({ action: "RESET_DEMO_DATA" });
        }}
      />

      {/* Fixed Bottom-Corner Toasts (ZERO layout shift!) */}
      <div
        aria-live="polite"
        className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border px-4 py-3 text-xs font-bold shadow-xl flex items-start gap-2 ${
              t.kind === "error"
                ? "border-rose-300 bg-rose-50 text-rose-900"
                : t.kind === "warn"
                  ? "border-amber-400 bg-amber-50 text-amber-950"
                  : "border-emerald-300 bg-emerald-50 text-emerald-950"
            }`}
          >
            {t.kind === "error" ? (
              <AlertOctagon className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            ) : t.kind === "warn" ? (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
