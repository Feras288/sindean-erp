"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileJson,
  GitCompareArrows,
  Lock,
  RefreshCw,
  Search,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
} from "@/components/ui";
import {
  DATE_PERIOD_PRESETS,
  DEFAULT_LOCAL_FILTERS,
  PLACEHOLDER_EXPORT_MESSAGE_AR,
  RECALCULATED_NOTICE_AR,
  REPORT_SECTIONS_META,
  REPORTS_ROLES,
} from "@/domain/reports/config";
import {
  computeAnalyticsBundle,
  formatRiyadhDateTime,
  getRiyadhDatePartsFromMs,
  resolveDateWindow,
  shiftDateKeyDays,
} from "@/domain/reports/engine";
import type {
  DatePeriodPreset,
  ReportsLocalFilters,
  ReportSectionKey,
  ReportsRoleKey,
  ReportsWorkspaceResponse,
  VatDisplayMode,
} from "@/domain/reports/types";
import {
  DrillDownDrawer,
  JsonImportModal,
  type DrillDownPayload,
} from "./ReportsDrawersAndModals";
import {
  CycleTimeReportSection,
  MaterialsReportSection,
  OrdersReportSection,
  OverviewSection,
  ProductsReportSection,
  QualityReportSection,
  SalesReportSection,
  StationsReportSection,
} from "./ReportsSections";

interface ReportsWorkspaceClientProps {
  initialWorkspace: ReportsWorkspaceResponse;
  initialSection?: ReportSectionKey;
  initialPeriod?: DatePeriodPreset;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

export function ReportsWorkspaceClient({
  initialWorkspace,
  initialSection,
  initialPeriod = "last_30d",
}: ReportsWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<ReportsWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<ReportsRoleKey>(initialWorkspace.role);

  const resolveInitialSection = (
    ws: ReportsWorkspaceResponse,
    preferred?: ReportSectionKey
  ): ReportSectionKey => {
    if (preferred && ws.permissions.allowedSections.includes(preferred)) {
      return preferred;
    }
    return ws.permissions.defaultSection;
  };

  const [activeSection, setActiveSection] = useState<ReportSectionKey>(() =>
    resolveInitialSection(initialWorkspace, initialSection)
  );
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Global Date Period & Comparison State (preserved across all report switches!)
  const defaultTodayKey = useMemo(() => {
    const ms = Date.parse(initialWorkspace.generatedAt);
    return getRiyadhDatePartsFromMs(Number.isFinite(ms) ? ms : 1795580000000)
      .dateKey;
  }, [initialWorkspace.generatedAt]);

  const [periodPreset, setPeriodPreset] =
    useState<DatePeriodPreset>(initialPeriod);
  const [customStartDraft, setCustomStartDraft] = useState<string>(() =>
    shiftDateKeyDays(defaultTodayKey, -29)
  );
  const [customEndDraft, setCustomEndDraft] = useState<string>(defaultTodayKey);
  const [appliedCustomRange, setAppliedCustomRange] = useState<{
    start: string;
    end: string;
  }>(() => ({
    start: shiftDateKeyDays(defaultTodayKey, -29),
    end: defaultTodayKey,
  }));
  const [dateErrorAr, setDateErrorAr] = useState<string | null>(null);
  const [comparisonEnabled, setComparisonEnabled] = useState(true);
  const [vatMode, setVatMode] = useState<VatDisplayMode>("INCL_VAT");
  const [localFilters, setLocalFilters] = useState<ReportsLocalFilters>(() => ({
    ...DEFAULT_LOCAL_FILTERS,
  }));

  // Drawers & Modals
  const [drillDown, setDrillDown] = useState<DrillDownPayload | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [lastRecalcAt, setLastRecalcAt] = useState<string>(
    initialWorkspace.liveSyncMeta.lastRecalculatedAt
  );

  // Deterministic live clock initialized from server generatedAt (Rule 4 — zero hydration mismatch!)
  const [clockDisplay, setClockDisplay] = useState<string>(() =>
    formatRiyadhDateTime(initialWorkspace.generatedAt)
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockDisplay(formatRiyadhDateTime(new Date().toISOString()));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const notify = useCallback(
    (kind: ToastItem["kind"], text: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  // Resolve Global Date Window strictly in Asia/Riyadh
  const resolvedWindow = useMemo(() => {
    const res = resolveDateWindow({
      preset: periodPreset,
      customStart: appliedCustomRange.start,
      customEnd: appliedCustomRange.end,
      nowIso: workspace.generatedAt,
    });
    if (res.window) return res.window;
    // Fallback to last_30d if invalid
    return resolveDateWindow({
      preset: "last_30d",
      nowIso: workspace.generatedAt,
    }).window!;
  }, [periodPreset, appliedCustomRange, workspace.generatedAt]);

  // Single Central Analytics Engine Output (shared by Overview, all 7 Reports, Charts, Tables, & Drill-downs!)
  const bundle = useMemo(
    () =>
      computeAnalyticsBundle({
        workspace,
        dateWindow: resolvedWindow,
        comparisonEnabled,
        vatMode,
        localFilters,
      }),
    [workspace, resolvedWindow, comparisonEnabled, vatMode, localFilters]
  );

  // Handlers
  const handleApplyCustomRange = () => {
    const check = resolveDateWindow({
      preset: "custom",
      customStart: customStartDraft,
      customEnd: customEndDraft,
      nowIso: workspace.generatedAt,
    });
    if (!check.window) {
      setDateErrorAr(check.errorAr ?? "تاريخ غير صالح.");
      return;
    }
    setDateErrorAr(null);
    setAppliedCustomRange({ start: customStartDraft, end: customEndDraft });
    setPeriodPreset("custom");
    notify(
      "success",
      `تم تطبيق الفترة المخصصة (${customStartDraft} إلى ${customEndDraft}).`
    );
  };

  const handleResetPeriod = () => {
    const start = shiftDateKeyDays(defaultTodayKey, -29);
    setCustomStartDraft(start);
    setCustomEndDraft(defaultTodayKey);
    setAppliedCustomRange({ start, end: defaultTodayKey });
    setDateErrorAr(null);
    setPeriodPreset("last_30d");
    notify("success", "تمت إعادة ضبط الفترة الزمنية إلى آخر 30 يوماً.");
  };

  const handleRoleSwitch = async (nextRole: ReportsRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/reports?role=${encodeURIComponent(nextRole)}`
      );
      const data = (await res.json()) as ReportsWorkspaceResponse & {
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تبديل الدور.");
        return;
      }
      setRole(nextRole);
      setWorkspace(data);
      setActiveSection((prev) =>
        data.permissions.allowedSections.includes(prev)
          ? prev
          : data.permissions.defaultSection
      );
      setDrillDown(null);
      setImportModalOpen(false);
      notify(
        "success",
        `تم التبديل إلى دور «${REPORTS_ROLES[nextRole].titleAr}» (${REPORTS_ROLES[nextRole].actorName}).`
      );
    } catch {
      notify("error", "تعذر الاتصال بالخادم لتبديل الدور.");
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshReports = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/reports/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "REFRESH_SNAPSHOT", role }),
      });
      const data = (await res.json()) as {
        workspace?: ReportsWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تحديث التحليلات.");
        return;
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
        setLastRecalcAt(data.workspace.generatedAt);
      }
      notify("success", data.messageAr ?? RECALCULATED_NOTICE_AR);
    } catch {
      notify("error", "تعذر الاتصال لإعادة حساب التقارير.");
    } finally {
      setBusy(false);
    }
  };

  const handleCommitImport = async (rawJson: string): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await fetch("/api/reports/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "IMPORT_JSON", role, rawJson }),
      });
      const data = (await res.json()) as {
        workspace?: ReportsWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "فشل استيراد بيانات JSON.");
        return false;
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
        setLastRecalcAt(data.workspace.generatedAt);
      }
      notify("success", data.messageAr ?? "تم استيراد البيانات وإعادة حساب التقارير.");
      return true;
    } catch {
      notify("error", "حدث خطأ في الاتصال أثناء الاستيراد.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemo = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/reports/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_DEMO_DATA", role }),
      });
      const data = (await res.json()) as {
        workspace?: ReportsWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر إعادة ضبط البيانات.");
        return;
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
        setLastRecalcAt(data.workspace.generatedAt);
      }
      setImportModalOpen(false);
      notify("success", data.messageAr ?? "تمت إعادة تهيئة البيانات المرجعية.");
    } catch {
      notify("error", "تعذر الاتصال لإعادة الضبط.");
    } finally {
      setBusy(false);
    }
  };

  // Formal Placeholder Export Handler (Section 39 & Scenario 24 — HONEST, NEVER claims file created!)
  const handleExportPlaceholder = useCallback(
    (sectionTitleAr: string) => {
      notify("warn", `${sectionTitleAr}: ${PLACEHOLDER_EXPORT_MESSAGE_AR}`);
    },
    [notify]
  );

  // Quick Global Search across Orders
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || workspace.accessDenied) return [];
    return workspace.orders
      .filter(
        (o) =>
          o.orderId.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          (o.distributorName ?? "").toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, workspace]);

  // Executive Notifications Popover Items
  const executiveAlerts = useMemo(() => {
    if (workspace.accessDenied) return [];
    const list: Array<{
      id: string;
      titleAr: string;
      subAr: string;
      section: ReportSectionKey;
    }> = [];
    const worstSt = [...bundle.stations.stations]
      .filter((s) => (s.deviationPct ?? 0) > 10)
      .sort((a, b) => (b.deviationPct ?? 0) - (a.deviationPct ?? 0))[0];
    if (worstSt && workspace.permissions.allowedSections.includes("stations")) {
      list.push({
        id: "st-overrun",
        titleAr: `تجاوز زمني في محطة ${worstSt.stationNameAr} (+${worstSt.deviationPct}%)`,
        subAr: `${worstSt.overrunCount} عملية تجاوزت المرجع التاريخي خلال ${bundle.dateWindow.labelAr}.`,
        section: "stations",
      });
    }
    if (
      bundle.materials.highestWasteMaterial &&
      (bundle.materials.highestWasteMaterial.wasteVariancePctPoints ?? 0) > 0 &&
      workspace.permissions.allowedSections.includes("materials")
    ) {
      const m = bundle.materials.highestWasteMaterial;
      list.push({
        id: "waste-high",
        titleAr: `فاقد فعلي أعلى من المعيار في «${m.materialNameAr}»`,
        subAr: `الفعلي الموثق ${m.actualWastePct}% مقابل معياري ${m.bomStandardWastePct}%.`,
        section: "materials",
      });
    }
    if (
      bundle.cycleTime.openInProgressCount > 0 &&
      workspace.permissions.allowedSections.includes("cycle_time")
    ) {
      list.push({
        id: "open-orders",
        titleAr: `${bundle.cycleTime.openInProgressCount} طلبات مفتوحة قيد الإنجاز`,
        subAr: `تشمل ORD-2026-0042 (${workspace.liveSyncMeta.canonicalOrder42ReadyDoors}/${workspace.liveSyncMeta.canonicalOrder42TotalDoors} باب جاهز).`,
        section: "cycle_time",
      });
    }
    return list;
  }, [bundle, workspace]);

  const visibleSectionsMeta = useMemo(
    () =>
      REPORT_SECTIONS_META.filter((m) =>
        workspace.permissions.allowedSections.includes(m.key)
      ),
    [workspace.permissions.allowedSections]
  );

  const sharedSectionProps = {
    workspace,
    bundle,
    localFilters,
    setLocalFilters,
    vatMode,
    setVatMode,
    onNavigateSection: (sec: ReportSectionKey) => {
      if (workspace.permissions.allowedSections.includes(sec)) {
        setActiveSection(sec);
      }
    },
    onExportPlaceholder: handleExportPlaceholder,
    onOpenDrillDown: (payload: DrillDownPayload) => setDrillDown(payload),
  };

  return (
    <SindeanAppShell
      activeNavId="reports"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "التقارير والتحليلات" }]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-medium">
            {clockDisplay}
          </span>
        </>
      }
      headerSearch={
        !workspace.accessDenied ? (
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-[#5C534B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم الطلب أو العميل..."
              aria-label="بحث سريع في الطلبات"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-1.5 pr-8 pl-3 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
            />
            {searchMatches.length > 0 && (
              <div className="absolute left-0 right-0 top-10 z-40 rounded-xl border border-[#E3D9CB] bg-white p-1.5 shadow-xl dark:border-stone-700 dark:bg-stone-900">
                {searchMatches.map((o) => (
                  <button
                    key={o.orderId}
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setDrillDown({
                        kind: "ORDERS",
                        titleAr: `تفاصيل الطلب ${o.orderId}`,
                        subtitleAr: o.customerName,
                        orders: [o],
                        canViewCommercialValues:
                          workspace.permissions.canViewCommercialValues,
                      });
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-right text-xs hover:bg-[#FAF8F5] dark:hover:bg-stone-800"
                  >
                    <span className="truncate font-semibold">
                      {o.customerName}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono text-[11px] font-bold text-[#0E6B4E]"
                    >
                      {o.orderId}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : undefined
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "reports-role-switcher",
        ariaLabel: "تبديل الدور الوظيفي",
        onChange: (next) => handleRoleSwitch(next as ReportsRoleKey),
        options: (Object.keys(REPORTS_ROLES) as ReportsRoleKey[]).map((rk) => ({
          value: rk,
          labelAr: `${REPORTS_ROLES[rk].titleAr} — ${REPORTS_ROLES[rk].actorName}`,
          shortLabelAr: REPORTS_ROLES[rk].titleAr,
          actorName: REPORTS_ROLES[rk].actorName,
        })),
      }}
      showLiveNotifications={!workspace.accessDenied}
      notifications={
        !workspace.accessDenied
          ? {
              localTitleAr: "إشارات الأداء",
              scopeRole: role,
              localBadgeCount: executiveAlerts.length,
              emptyLocalTextAr: "لا توجد تنبيهات حرجة في الفترة المختارة.",
              localAlerts: executiveAlerts.map((al) => ({
                id: al.id,
                titleAr: al.titleAr,
                subtitleAr: al.subAr,
                severity: "warning" as const,
                onClick: () => setActiveSection(al.section),
              })),
            }
          : undefined
      }
    >
      {/* Main Scrollable Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 p-4 lg:p-6">
            {/* Page Hero Header (Unified SindeanPageHeader) */}
            <SindeanPageHeader
              title="التقارير والتحليلات"
              badges={
                <SindeanStatusBadge tone="emerald">
                  {workspace.permissions.titleAr}
                </SindeanStatusBadge>
              }
              description="راقب أداء الطلبات والإنتاج والجودة والمبيعات والمخزون، وقارن النتائج بالفترات السابقة."
              notice={workspace.permissions.scopeNoteAr}
              actions={
                !workspace.accessDenied ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRefreshReports}
                      data-testid="refresh-reports-btn"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B553E] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`}
                      />
                      <span>تحديث التقارير</span>
                    </button>

                    {workspace.permissions.canImportJson && (
                      <button
                        type="button"
                        onClick={() => setImportModalOpen(true)}
                        data-testid="open-json-import-btn"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                      >
                        <FileJson className="h-3.5 w-3.5 text-[#B87A3D]" />
                        <span>استيراد JSON تجريبي</span>
                      </button>
                    )}
                  </>
                ) : undefined
              }
            />

            {/* Server-Side RBAC Blocked View (Section 51: sales_rep, distributor, customer) */}
            {workspace.accessDenied ? (
              <div
                data-testid="reports-access-denied"
                className="mx-auto max-w-2xl rounded-2xl border border-rose-300 bg-white p-8 text-center shadow-xs dark:border-rose-800 dark:bg-stone-900"
              >
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  <Lock className="h-6 w-6" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#171412] dark:text-stone-100">
                  الوصول إلى مركز التقارير الإداري غير مصرح به لهذا الدور
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#5C534B] dark:text-stone-400">
                  {workspace.accessDeniedMessageAr}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <Link
                    href="/portal"
                    className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
                  >
                    الانتقال إلى بوابة الموزع والعميل
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRoleSwitch("factory_manager")}
                    className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-bold text-[#171412] hover:bg-[#FAF8F5] dark:border-stone-700 dark:text-stone-200"
                  >
                    العودة إلى وضع مدير المصنع
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* GLOBAL DATE RANGE FILTER & PREVIOUS PERIOD COMPARISON BAR (Sections 6 & 7) */}
                <section
                  aria-label="مرشح الفترة الزمنية العام والمقارنة"
                  className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-2xs dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="ml-1 inline-flex items-center gap-1 text-xs font-bold text-[#5C534B] dark:text-stone-300">
                        <Calendar className="h-4 w-4 text-[#B87A3D]" />
                        الفترة العامة:
                      </span>
                      {DATE_PERIOD_PRESETS.map((pr) => (
                        <button
                          key={pr.key}
                          type="button"
                          data-testid={`period-btn-${pr.key}`}
                          onClick={() => {
                            setDateErrorAr(null);
                            setPeriodPreset(pr.key);
                          }}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                            periodPreset === pr.key
                              ? "bg-[#171412] text-white dark:bg-[#0E6B4E]"
                              : "bg-[#FAF8F5] text-[#221E1B] hover:bg-[#F2EDE6] dark:bg-stone-800 dark:text-stone-200"
                          }`}
                        >
                          {pr.labelAr}
                        </button>
                      ))}
                    </div>

                    {/* Previous Period Comparison Toggle (ON by default) */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={comparisonEnabled}
                      data-testid="comparison-toggle"
                      onClick={() => setComparisonEnabled((v) => !v)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        comparisonEnabled
                          ? "border-[#0E6B4E] bg-emerald-50 text-[#0E6B4E] dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400"
                      }`}
                    >
                      <GitCompareArrows className="h-4 w-4" />
                      <span>مقارنة بالفترة السابقة</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#171412] dark:bg-stone-900 dark:text-stone-100">
                        {comparisonEnabled ? "مفعّلة" : "معطّلة"}
                      </span>
                    </button>
                  </div>

                  {/* Custom Date Range Controls */}
                  {periodPreset === "custom" && (
                    <div className="flex flex-wrap items-end gap-2.5 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-950/60">
                      <div>
                        <label
                          htmlFor="custom-start-date"
                          className="mb-1 block font-bold text-[#5C534B]"
                        >
                          تاريخ البداية
                        </label>
                        <input
                          id="custom-start-date"
                          type="date"
                          dir="ltr"
                          value={customStartDraft}
                          onChange={(e) => setCustomStartDraft(e.target.value)}
                          className="rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="custom-end-date"
                          className="mb-1 block font-bold text-[#5C534B]"
                        >
                          تاريخ النهاية
                        </label>
                        <input
                          id="custom-end-date"
                          type="date"
                          dir="ltr"
                          value={customEndDraft}
                          onChange={(e) => setCustomEndDraft(e.target.value)}
                          className="rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyCustomRange}
                        data-testid="apply-custom-period-btn"
                        className="rounded-lg bg-[#0E6B4E] px-3.5 py-2 font-bold text-white hover:bg-[#0B553E]"
                      >
                        تطبيق
                      </button>
                      <button
                        type="button"
                        onClick={handleResetPeriod}
                        className="rounded-lg border border-[#E3D9CB] bg-white px-3 py-2 font-bold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                      >
                        إعادة ضبط
                      </button>
                    </div>
                  )}

                  {dateErrorAr && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{dateErrorAr}</span>
                    </div>
                  )}

                  {/* Active Window & Fair Comparison Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6DDD1]/80 pt-2.5 text-[11px] text-[#5C534B] dark:border-stone-800 dark:text-stone-400">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        النطاق النشط (Asia/Riyadh):{" "}
                        <strong
                          dir="ltr"
                          className="font-mono text-[#171412] dark:text-stone-200"
                        >
                          {bundle.dateWindow.startDateKey} →{" "}
                          {bundle.dateWindow.endDateKey}
                        </strong>{" "}
                        ({bundle.dateWindow.dayCount} يوماً)
                      </span>
                      {comparisonEnabled && (
                        <span>
                          · المقارنة:{" "}
                          <strong className="text-[#0E6B4E] dark:text-emerald-400">
                            {bundle.previousWindow.methodNoteAr}
                          </strong>
                        </span>
                      )}
                      {comparisonEnabled &&
                        bundle.previousWindow.dayCountDifferenceNoteAr && (
                          <span className="text-amber-700 dark:text-amber-400">
                            · {bundle.previousWindow.dayCountDifferenceNoteAr}
                          </span>
                        )}
                    </div>
                    <span className="font-mono text-[10px]">
                      آخر إعادة حساب: {formatRiyadhDateTime(lastRecalcAt)}
                    </span>
                  </div>
                </section>

                {/* REPORT NAVIGATION TABS (Unified Single-Row SindeanTabsBar — Scoped by RBAC) */}
                <SindeanTabsBar
                  ariaLabel="أقسام التقارير والتحليلات"
                  activeKey={activeSection}
                  onChange={setActiveSection}
                  items={visibleSectionsMeta.map((sec) => ({
                    key: sec.key,
                    label: sec.shortLabelAr,
                    testId: `report-tab-${sec.key}`,
                  }))}
                />

                {/* ACTIVE REPORT SECTION */}
                {activeSection === "overview" && (
                  <OverviewSection {...sharedSectionProps} />
                )}
                {activeSection === "orders" && (
                  <OrdersReportSection {...sharedSectionProps} />
                )}
                {activeSection === "cycle_time" && (
                  <CycleTimeReportSection {...sharedSectionProps} />
                )}
                {activeSection === "stations" && (
                  <StationsReportSection {...sharedSectionProps} />
                )}
                {activeSection === "quality" && (
                  <QualityReportSection {...sharedSectionProps} />
                )}
                {activeSection === "sales" && (
                  <SalesReportSection {...sharedSectionProps} />
                )}
                {activeSection === "materials" && (
                  <MaterialsReportSection {...sharedSectionProps} />
                )}
                {activeSection === "products" && (
                  <ProductsReportSection {...sharedSectionProps} />
                )}
              </>
            )}
          </main>

        {/* Drill-Down Slide-Over Drawer */}
        <DrillDownDrawer
          payload={drillDown}
          onClose={() => setDrillDown(null)}
        />

        {/* JSON Import & Validation Modal */}
        <JsonImportModal
          open={importModalOpen}
          workspace={workspace}
          busy={busy}
          onClose={() => setImportModalOpen(false)}
          onCommitImport={handleCommitImport}
          onResetDemo={handleResetDemo}
        />

        {/* Zero-Layout-Shift Fixed Toast Stack */}
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className="fixed bottom-4 left-4 z-50 flex max-w-md flex-col gap-2"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                role="status"
                data-testid="reports-toast"
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold shadow-lg ${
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
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                )}
                <span>{t.text}</span>
              </div>
            ))}
          </div>
        )}
    </SindeanAppShell>
  );
}
