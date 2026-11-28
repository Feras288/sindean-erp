"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  Factory,
  FileJson,
  FlaskConical,
  GitCompare,
  History,
  Info,
  Lock,
  Pencil,
  PlayCircle,
  Plus,
  Power,
  Rocket,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
} from "@/components/ui";
import type { SandboxDoorConfig } from "@/domain/catalog-studio/types";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import {
  CANONICAL_RULES_STATIONS,
  RULE_SCOPE_LABELS_AR,
  RULE_SEVERITY_META,
  RULE_TYPE_META,
  RULES_SANDBOX_PRESETS,
  RULES_STUDIO_ROLES,
  RULES_STUDIO_TABS,
  STATION_CODE_TO_NAME_AR,
} from "@/domain/rules-studio/config";
import {
  computeRulesOverviewKpis,
  describeConditionGroupArabic,
  detectRuleConflictsAndValidationErrors,
  evaluatePublishGate,
  getRulePublishStatus,
} from "@/domain/rules-studio/engine";
import type {
  BusinessRule,
  BusinessRuleSeverity,
  BusinessRuleType,
  QualityDefectReasonConfig,
  RulePublishStatus,
  RulesStudioRoleKey,
  RulesStudioTabKey,
  RulesStudioWorkspaceResponse,
  RuleTestCase,
  RuleTestRun,
  StaleThresholdPolicy,
  StationConfiguration,
} from "@/domain/rules-studio/types";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";
import { RuleSandboxAndTestsPanel } from "./RuleSandboxAndTestsPanel";
import {
  AuditTrailModal,
  PublishRulesModal,
  RulesImportExportModal,
  VersionCompareModal,
} from "./RulesVersionAndIoModals";
import { StationsStudioPanel } from "./StationsStudioPanel";
import {
  createBlankRuleDraft,
  VisualRuleBuilderModal,
} from "./VisualRuleBuilderModal";

interface RulesStudioClientProps {
  initialWorkspace: RulesStudioWorkspaceResponse;
  initialTab?: RulesStudioTabKey;
}

interface ToastItem {
  id: number;
  kind: "success" | "error";
  text: string;
}

export function RulesStudioClient({
  initialWorkspace,
  initialTab = "rules",
}: RulesStudioClientProps) {
  const [workspace, setWorkspace] =
    useState<RulesStudioWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<RulesStudioRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<RulesStudioTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);

  // Registry Search, 8 Filters & 5 Sort Options (Section 7)
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<BusinessRuleType | "ALL">("ALL");
  const [severityFilter, setSeverityFilter] = useState<BusinessRuleSeverity | "ALL">("ALL");
  const [activationFilter, setActivationFilter] = useState<"ALL" | "ENABLED" | "DISABLED">("ALL");
  const [publishFilter, setPublishFilter] = useState<RulePublishStatus | "ALL">("ALL");
  const [modelFilter, setModelFilter] = useState<string>("ALL");
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [unpublishedOnly, setUnpublishedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<
    "priority" | "code" | "name" | "severity" | "lastModified"
  >("priority");

  // Sandbox config state
  const [sandboxConfig, setSandboxConfig] = useState<SandboxDoorConfig>(
    RULES_SANDBOX_PRESETS[0]!.config
  );
  const [singleTestPreview, setSingleTestPreview] = useState<RuleTestRun | null>(null);

  // Modals
  const [builderModal, setBuilderModal] = useState<{
    open: boolean;
    rule: BusinessRule | null;
    isNew: boolean;
    readOnly: boolean;
  }>({ open: false, rule: null, isNew: false, readOnly: false });
  const [compareOpen, setCompareOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [usageRule, setUsageRule] = useState<BusinessRule | null>(null);

  // Deterministic live Riyadh clock initialized from server generatedAt
  const initialMs = useMemo(() => {
    const t = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(t) ? t : 1795400000000;
  }, [initialWorkspace.generatedAt]);
  const [nowMs, setNowMs] = useState(initialMs);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Fixed-corner Toasts (ZERO layout shift!)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback((kind: "success" | "error", text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const roleMeta = RULES_STUDIO_ROLES[role];

  const reloadWorkspace = useCallback(
    async (targetRole: RulesStudioRoleKey) => {
      setBusy(true);
      try {
        const res = await fetch(`/api/rules-studio?role=${targetRole}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("فشل تحميل استوديو القواعد");
        const data = (await res.json()) as RulesStudioWorkspaceResponse;
        setWorkspace(data);
        setRole(targetRole);
      } catch (err) {
        notify("error", err instanceof Error ? err.message : "تعذر التحديث");
      } finally {
        setBusy(false);
      }
    },
    [notify]
  );

  const postAction = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      try {
        const res = await fetch("/api/rules-studio/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role, ...body }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          messageAr?: string;
          testRun?: RuleTestRun;
          workspace?: RulesStudioWorkspaceResponse;
        };
        if (!res.ok || !data.ok) {
          notify("error", data.error ?? "تعذر تنفيذ الإجراء.");
          return null;
        }
        if (data.workspace) setWorkspace(data.workspace);
        if (data.messageAr) notify("success", data.messageAr);
        return data;
      } catch {
        notify("error", "حدث خطأ في الاتصال بالخادم.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [role, notify]
  );

  // Derived conflicts, KPIs, and Publish Gate
  const allConflicts = useMemo(
    () =>
      detectRuleConflictsAndValidationErrors(
        workspace.draftSnapshot,
        workspace.catalogRef
      ),
    [workspace.draftSnapshot, workspace.catalogRef]
  );

  const blockingConflicts = useMemo(
    () => allConflicts.filter((c) => c.severity === "BLOCKING"),
    [allConflicts]
  );

  const ruleErrorCodesSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of allConflicts) {
      c.relatedRuleCodes.forEach((code) => s.add(code));
    }
    return s;
  }, [allConflicts]);

  const kpis = useMemo(
    () =>
      computeRulesOverviewKpis({
        publishedSnapshot: workspace.publishedSnapshot,
        draftSnapshot: workspace.draftSnapshot,
        draftRevision: workspace.draftRevision,
        testCases: workspace.testCases,
        lastTestRun: workspace.lastTestRun,
        catalogRef: workspace.catalogRef,
      }),
    [workspace]
  );

  const publishGate = useMemo(
    () =>
      evaluatePublishGate({
        publishedSnapshot: workspace.publishedSnapshot,
        draftSnapshot: workspace.draftSnapshot,
        draftRevision: workspace.draftRevision,
        lastTestRun: workspace.lastTestRun,
        testCases: workspace.testCases,
        catalogRef: workspace.catalogRef,
        role,
      }),
    [workspace, role]
  );

  // Filtered & sorted rules (never mutates source rules!)
  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = workspace.draftSnapshot.rules.filter((r) => {
      if (q) {
        const hay = `${r.ruleCode} ${r.nameAr} ${r.descriptionAr} ${r.userMessageAr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (typeFilter !== "ALL" && r.ruleType !== typeFilter) return false;
      if (severityFilter !== "ALL" && r.severity !== severityFilter) return false;
      if (activationFilter === "ENABLED" && !r.enabled) return false;
      if (activationFilter === "DISABLED" && r.enabled) return false;
      const pubSt = getRulePublishStatus(r, workspace.publishedSnapshot);
      if (publishFilter !== "ALL" && pubSt !== publishFilter) return false;
      if (modelFilter !== "ALL" && !r.relatedModelCodes.includes(modelFilter)) {
        return false;
      }
      if (
        stationFilter !== "ALL" &&
        !r.relatedStationCodes.includes(stationFilter as never)
      ) {
        return false;
      }
      if (errorsOnly && !ruleErrorCodesSet.has(r.ruleCode)) return false;
      if (unpublishedOnly && pubSt === "PUBLISHED") return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "code") return a.ruleCode.localeCompare(b.ruleCode);
      if (sortBy === "name") return a.nameAr.localeCompare(b.nameAr, "ar");
      if (sortBy === "severity") {
        return (
          RULE_SEVERITY_META[b.severity].rank - RULE_SEVERITY_META[a.severity].rank
        );
      }
      if (sortBy === "lastModified") {
        return Date.parse(b.lastModifiedAt) - Date.parse(a.lastModifiedAt);
      }
      return a.priority - b.priority || a.ruleCode.localeCompare(b.ruleCode);
    });
  }, [
    workspace.draftSnapshot.rules,
    workspace.publishedSnapshot,
    searchQuery,
    typeFilter,
    severityFilter,
    activationFilter,
    publishFilter,
    modelFilter,
    stationFilter,
    errorsOnly,
    unpublishedOnly,
    sortBy,
    ruleErrorCodesSet,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    typeFilter !== "ALL" ||
    severityFilter !== "ALL" ||
    activationFilter !== "ALL" ||
    publishFilter !== "ALL" ||
    modelFilter !== "ALL" ||
    stationFilter !== "ALL" ||
    errorsOnly ||
    unpublishedOnly;

  const clearFilters = () => {
    setSearchQuery("");
    setTypeFilter("ALL");
    setSeverityFilter("ALL");
    setActivationFilter("ALL");
    setPublishFilter("ALL");
    setModelFilter("ALL");
    setStationFilter("ALL");
    setErrorsOnly(false);
    setUnpublishedOnly(false);
  };

  const openRuleByCode = (ruleCode: string) => {
    const found = workspace.draftSnapshot.rules.find((r) => r.ruleCode === ruleCode);
    setActiveTab("rules");
    if (found) {
      setBuilderModal({
        open: true,
        rule: found,
        isNew: false,
        readOnly: !roleMeta.canEditDraftRules,
      });
    }
  };

  const handleTestRuleInSandbox = (r: BusinessRule) => {
    const baseCfg = { ...RULES_SANDBOX_PRESETS[0]!.config };
    if (r.ruleCode === "R-CMP-01") {
      baseCfg.modelCode = "GLASS-S";
      baseCfg.finishCode = "dark_walnut";
    } else if (r.ruleCode === "R-RNG-01") {
      baseCfg.widthMm = 1300;
    } else if (r.ruleType === "MATERIAL_BOM") {
      baseCfg.doorCount = 20;
    }
    setSandboxConfig(baseCfg);
    setActiveTab("sandbox_tests");
  };

  const cardCls = darkMode
    ? "bg-[#1C1815] border-[#383029]"
    : "bg-white border-[#E3D9CB]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const inputCls = darkMode
    ? "bg-[#161311] border-[#423830] text-[#F5EFE8]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <SindeanAppShell
      activeNavId="rules-studio"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[
        {
          label: `الكتالوج (${workspace.catalogRef.catalogVersion})`,
          href: "/catalog-studio",
        },
        { label: "القواعد والمحطات" },
      ]}
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "role-switcher-select",
        ariaLabel: "تبديل الدور",
        onChange: (next) => reloadWorkspace(next as RulesStudioRoleKey),
        options: Object.values(RULES_STUDIO_ROLES).map((rm) => ({
          value: rm.key,
          labelAr: `${rm.titleAr} (${rm.actorName})`,
          shortLabelAr: rm.titleAr,
          actorName: rm.actorName,
        })),
      }}
      showLiveNotifications={!workspace.restrictedExternalRole}
      notifications={
        !workspace.restrictedExternalRole
          ? {
              localTitleAr: "تنبيهات الحوكمة",
              scopeRole: role,
              localBadgeCount:
                blockingConflicts.length + (kpis.testRunIsStale ? 1 : 0),
              emptyLocalTextAr:
                "لا توجد تعارضات مانعة وجميع الاختبارات محدثة.",
              localAlerts: [
                ...(kpis.testRunIsStale
                  ? [
                      {
                        id: "rules-stale-test",
                        titleAr: "تغيرت المسودة بعد آخر اختبار",
                        subtitleAr:
                          "يلزم إعادة تشغيل الاختبارات قبل النشر.",
                        severity: "warning" as const,
                      },
                    ]
                  : []),
                ...blockingConflicts.slice(0, 3).map((c) => ({
                  id: c.issueId,
                  titleAr: c.titleAr,
                  subtitleAr: c.explanationAr,
                  severity: "critical" as const,
                })),
              ],
            }
          : undefined
      }
    >
      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6 space-y-5">
            {/* Strict Server-Side RBAC Restriction View for External / Worker Roles */}
            {workspace.restrictedExternalRole ? (
              <section
                data-testid="restricted-role-view"
                className={`mx-auto max-w-2xl rounded-2xl border p-8 text-center space-y-4 ${cardCls}`}
              >
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  <Lock className="h-7 w-7" />
                </div>
                <h1 className="font-display text-xl font-bold">
                  وصول مقيد — محرر القواعد والسياسات الصناعية
                </h1>
                <p className="text-sm text-[#5C534B] dark:text-[#B5A99B]">
                  {roleMeta.scopeSummaryAr}
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <Link
                    href="/configurator"
                    className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
                  >
                    فتح معالج تكوين الأبواب (03)
                  </Link>
                  <button
                    type="button"
                    onClick={() => reloadWorkspace("factory_manager")}
                    className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    العودة بدور مدير المصنع
                  </button>
                </div>
              </section>
            ) : (
              <>
                {/* Content Header & Main Actions (Unified SindeanPageHeader) */}
                <SindeanPageHeader
                  eyebrow={
                    <>
                      <SindeanStatusBadge tone="emerald" mono>
                        {workspace.currentPublishedVersion}
                      </SindeanStatusBadge>
                      <SindeanStatusBadge tone="bronze" mono>
                        Draft: {workspace.activeDraftCode} (#{workspace.draftRevision})
                      </SindeanStatusBadge>
                      <SindeanStatusBadge tone="neutral" mono>
                        Catalog: {workspace.catalogRef.catalogVersion}
                      </SindeanStatusBadge>
                      <SindeanStatusBadge tone="neutral" mono>
                        {formatRiyadhClock(nowMs).timeAr} KSA
                      </SindeanStatusBadge>
                    </>
                  }
                  title="محرر القواعد والمحطات"
                  description="تحكم في سياسات تكوين الأبواب والتسعير والتصنيع، واختبر التعديلات قبل نشرها."
                  notice={
                    role !== "factory_manager"
                      ? `نطاق دور «${roleMeta.titleAr}»: ${roleMeta.scopeSummaryAr}`
                      : undefined
                  }
                  actions={
                    <>
                      {roleMeta.canEditDraftRules && (
                        <button
                          type="button"
                          data-testid="add-new-rule-btn"
                          onClick={() =>
                            setBuilderModal({
                              open: true,
                              rule: createBlankRuleDraft(
                                workspace.draftSnapshot.rules,
                                "COMPATIBILITY",
                                workspace.catalogRef
                              ),
                              isNew: true,
                              readOnly: false,
                            })
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B573F] cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          إضافة قاعدة
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setActiveTab("sandbox_tests")}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#0E6B4E] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                      >
                        <FlaskConical className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        تجربة القواعد
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        data-testid="header-run-all-tests-btn"
                        onClick={async () => {
                          const res = await postAction({
                            action: "RUN_TEST_CASES",
                            target: "draft",
                          });
                          if (res) setSingleTestPreview(null);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#0E6B4E] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                      >
                        <PlayCircle className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        تشغيل جميع الاختبارات
                      </button>

                      {roleMeta.canViewAuditAndVersions && (
                        <>
                          <button
                            type="button"
                            data-testid="open-compare-versions-btn"
                            onClick={() => setCompareOpen(true)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                          >
                            <GitCompare className="h-3.5 w-3.5 text-[#B87A3D]" />
                            مقارنة الإصدارات
                          </button>
                          <button
                            type="button"
                            data-testid="open-audit-trail-btn"
                            onClick={() => setAuditOpen(true)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                          >
                            <History className="h-3.5 w-3.5 text-[#B87A3D]" />
                            سجل التغييرات
                          </button>
                        </>
                      )}

                      {roleMeta.canImportExport && (
                        <button
                          type="button"
                          data-testid="open-import-export-btn"
                          onClick={() => setImportExportOpen(true)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#0E6B4E] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                        >
                          <FileJson className="h-3.5 w-3.5 text-[#0E6B4E]" />
                          JSON
                        </button>
                      )}

                      {roleMeta.canPublishVersion && (
                        <button
                          type="button"
                          data-testid="open-publish-modal-btn"
                          onClick={() => setPublishOpen(true)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold shadow-xs transition cursor-pointer ${
                            publishGate.canPublish
                              ? "bg-[#171412] text-white hover:bg-[#2A2420] dark:bg-[#B87A3D]"
                              : "border border-rose-400 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                          }`}
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          {publishGate.canPublish
                            ? "نشر إصدار"
                            : `نشر مقيد (${publishGate.blockingReasonsAr.length})`}
                        </button>
                      )}
                    </>
                  }
                />

                {/* 7 Quick KPI Indicators (Unified SindeanKpiCard) */}
                <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
                  <SindeanKpiCard
                    compact
                    label="القواعد المنشورة"
                    value={kpis.publishedRulesCount}
                    valueTestId="kpi-published-count"
                    tone="neutral"
                  />
                  <SindeanKpiCard
                    compact
                    label="النشطة (المسودة)"
                    value={kpis.activeDraftRulesCount}
                    tone="emerald"
                  />
                  <SindeanKpiCard
                    compact
                    label="المعطّلة"
                    value={kpis.disabledDraftRulesCount}
                    tone="neutral"
                  />
                  <SindeanKpiCard
                    compact
                    label="المعدلة في المسودة"
                    value={kpis.modifiedInDraftCount}
                    valueTestId="kpi-draft-modified"
                    tone="bronze"
                  />
                  <SindeanKpiCard
                    compact
                    label="الاختبارات الإلزامية"
                    value={kpis.mandatoryTestsCount}
                    tone="neutral"
                  />
                  <SindeanKpiCard
                    compact
                    label="آخر تشغيل اختبارات"
                    value={kpis.lastTestSummaryAr}
                    valueTestId="kpi-last-test-status"
                    monoValue={false}
                    tone={
                      kpis.testRunIsStale
                        ? "warning"
                        : kpis.lastTestAllPassed
                          ? "emerald"
                          : "danger"
                    }
                  />
                  <SindeanKpiCard
                    compact
                    label="الإصدار المنشور"
                    value={kpis.currentPublishedVersion}
                    valueTestId="kpi-published-version"
                    tone="emerald"
                  />
                </section>

                {/* Active Conflict & Cross-Screen Consistency Alert Banner */}
                {blockingConflicts.length > 0 && (
                  <section
                    data-testid="global-conflicts-banner"
                    className="rounded-2xl border border-rose-400 bg-rose-50 dark:bg-rose-950/50 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-rose-950 dark:text-rose-100">
                        <ShieldAlert className="h-4 w-4 text-rose-600" />
                        تم اكتشاف {blockingConflicts.length} تعارض / خطأ مانع في المسودة (يمنع النشر حتى المعالجة):
                      </div>
                      <span className="text-[10px] font-semibold text-rose-800 dark:text-rose-200">
                        نطاق الفحص الآلي: المدى الرقمي · التوافق والكتالوج 16 · التسعير · BOM · المسارات · المحطات
                      </span>
                    </div>
                    <div className="space-y-1">
                      {blockingConflicts.slice(0, 4).map((c) => (
                        <div
                          key={c.issueId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-black/25 px-3 py-1.5 text-xs text-rose-900 dark:text-rose-200"
                        >
                          <span>
                            <strong>{c.titleAr}:</strong> {c.explanationAr}
                          </span>
                          {c.relatedRuleCodes[0] && (
                            <button
                              type="button"
                              onClick={() => openRuleByCode(c.relatedRuleCodes[0]!)}
                              className="font-bold text-[#0E6B4E] dark:text-emerald-300 hover:underline shrink-0"
                            >
                              تحرير {c.relatedRuleCodes[0]}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 3 Instant Main Tabs (Section 5) */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="tablist"
                    aria-label="أقسام محرر القواعد والمحطات"
                    className={`inline-flex flex-wrap gap-1.5 rounded-2xl border p-1.5 ${cardCls}`}
                  >
                    {RULES_STUDIO_TABS.filter((t) =>
                      t.key === "stations" ? roleMeta.canViewStationsAndQuality : true
                    ).map((tab) => {
                      const active = activeTab === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-testid={`tab-${tab.key}`}
                          onClick={() => setActiveTab(tab.key)}
                          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                            active
                              ? "bg-[#0E6B4E] text-white shadow-xs"
                              : darkMode
                                ? "text-[#C5B9AB] hover:bg-white/5"
                                : "text-[#4D443C] hover:bg-[#F2EDE6]"
                          }`}
                        >
                          {tab.key === "rules" ? (
                            <Workflow className="h-4 w-4" />
                          ) : tab.key === "sandbox_tests" ? (
                            <FlaskConical className="h-4 w-4" />
                          ) : (
                            <Factory className="h-4 w-4" />
                          )}
                          <span>{tab.labelAr}</span>
                        </button>
                      );
                    })}
                  </div>

                  {roleMeta.canEditDraftRules && (
                    <div className="flex items-center gap-2">
                      {publishGate.hasUnpublishedChanges && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            postAction({
                              action: "DISCARD_DRAFT_CHANGES",
                              reasonAr: "إلغاء التعديلات غير المنشورة من الشريط الرئيسي",
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-3 py-1.5 text-xs font-bold hover:border-rose-400"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          تجاهل تعديلات المسودة
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* ============================================================ */}
                {/* TAB 1: BUSINESS RULES REGISTRY                               */}
                {/* ============================================================ */}
                {activeTab === "rules" && (
                  <section
                    className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}
                    data-testid="rules-registry-tab"
                  >
                    {/* Search + 8 Filters + 5 Sorts Bar */}
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                        <div className="relative md:col-span-4">
                          <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-[#5C534B]" />
                          <input
                            type="text"
                            data-testid="rules-search-input"
                            placeholder="بحث بالرمز (R-CMP-01) أو الاسم أو الوصف العربي..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className={`w-full rounded-xl border py-2 pe-3 ps-9 text-xs font-semibold outline-none ${inputCls}`}
                          />
                        </div>

                        <select
                          aria-label="تصفية حسب نوع القاعدة"
                          data-testid="filter-rule-type"
                          value={typeFilter}
                          onChange={(e) =>
                            setTypeFilter(e.target.value as BusinessRuleType | "ALL")
                          }
                          className={`md:col-span-2 rounded-xl border px-2.5 py-2 text-xs font-bold outline-none ${inputCls}`}
                        >
                          <option value="ALL">جميع الأنواع (5)</option>
                          {Object.values(RULE_TYPE_META).map((m) => (
                            <option key={m.key} value={m.key}>
                              {m.labelAr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="تصفية حسب المستوى"
                          data-testid="filter-rule-severity"
                          value={severityFilter}
                          onChange={(e) =>
                            setSeverityFilter(
                              e.target.value as BusinessRuleSeverity | "ALL"
                            )
                          }
                          className={`md:col-span-2 rounded-xl border px-2.5 py-2 text-xs font-bold outline-none ${inputCls}`}
                        >
                          <option value="ALL">جميع المستويات</option>
                          <option value="BLOCKER">⛔ مانع</option>
                          <option value="WARNING">⚠ تحذير</option>
                          <option value="INFO">ℹ معلومة</option>
                        </select>

                        <select
                          aria-label="تصفية حسب حالة التفعيل"
                          value={activationFilter}
                          onChange={(e) =>
                            setActivationFilter(
                              e.target.value as "ALL" | "ENABLED" | "DISABLED"
                            )
                          }
                          className={`md:col-span-2 rounded-xl border px-2.5 py-2 text-xs font-bold outline-none ${inputCls}`}
                        >
                          <option value="ALL">التفعيل: الكل</option>
                          <option value="ENABLED">نشطة فقط</option>
                          <option value="DISABLED">معطّلة فقط</option>
                        </select>

                        <select
                          aria-label="ترتيب القائمة"
                          value={sortBy}
                          onChange={(e) =>
                            setSortBy(
                              e.target.value as
                                | "priority"
                                | "code"
                                | "name"
                                | "severity"
                                | "lastModified"
                            )
                          }
                          className={`md:col-span-2 rounded-xl border px-2.5 py-2 text-xs font-bold outline-none ${inputCls}`}
                        >
                          <option value="priority">فرز: الأولوية</option>
                          <option value="code">فرز: الرمز</option>
                          <option value="name">فرز: الاسم</option>
                          <option value="severity">فرز: المستوى</option>
                          <option value="lastModified">فرز: آخر تعديل</option>
                        </select>
                      </div>

                      {/* Secondary Filters Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label="حالة النشر"
                            value={publishFilter}
                            onChange={(e) =>
                              setPublishFilter(
                                e.target.value as RulePublishStatus | "ALL"
                              )
                            }
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none ${inputCls}`}
                          >
                            <option value="ALL">حالة النشر: الكل</option>
                            <option value="PUBLISHED">منشورة</option>
                            <option value="DRAFT_NEW">مسودة جديدة</option>
                            <option value="UNPUBLISHED_MODIFIED">تعديل غير منشور</option>
                          </select>

                          <select
                            aria-label="الموديل المرتبط"
                            value={modelFilter}
                            onChange={(e) => setModelFilter(e.target.value)}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none ${inputCls}`}
                          >
                            <option value="ALL">الموديل: الكل</option>
                            {workspace.catalogRef.models.map((m) => (
                              <option key={m.code} value={m.code}>
                                {m.nameAr} ({m.code})
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="المحطة المرتبطة"
                            value={stationFilter}
                            onChange={(e) => setStationFilter(e.target.value)}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none ${inputCls}`}
                          >
                            <option value="ALL">المحطة: الكل</option>
                            {CANONICAL_RULES_STATIONS.map((s) => (
                              <option key={s.stationCode} value={s.stationCode}>
                                {s.stationNameAr}
                              </option>
                            ))}
                          </select>

                          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9CEBE] dark:border-[#423830] px-2.5 py-1.5 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={errorsOnly}
                              onChange={(e) => setErrorsOnly(e.target.checked)}
                            />
                            بها أخطاء تحقق
                          </label>

                          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9CEBE] dark:border-[#423830] px-2.5 py-1.5 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={unpublishedOnly}
                              onChange={(e) => setUnpublishedOnly(e.target.checked)}
                            />
                            تعديلات غير منشورة
                          </label>

                          {hasActiveFilters && (
                            <button
                              type="button"
                              onClick={clearFilters}
                              className="rounded-lg bg-stone-200 dark:bg-stone-800 px-2.5 py-1.5 font-bold hover:opacity-80"
                            >
                              مسح الفلاتر
                            </button>
                          )}
                        </div>

                        <div className="font-bold text-[#5C534B] dark:text-[#B5A99B]" data-testid="rules-result-count">
                          عدد النتائج: {filteredRules.length} من {workspace.draftSnapshot.rules.length}
                        </div>
                      </div>
                    </div>

                    {/* Desktop Table View */}
                    <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E3D9CB] dark:border-[#383029]">
                      <table className="w-full min-w-[980px] text-right text-xs">
                        <thead
                          className={
                            darkMode
                              ? "bg-[#241F1B] text-[#C5B9AB]"
                              : "bg-[#F5F1EA] text-[#5C534B]"
                          }
                        >
                          <tr>
                            <th className="px-3 py-3 font-bold">الرمز</th>
                            <th className="px-3 py-3 font-bold">الاسم والوصف العربي</th>
                            <th className="px-3 py-3 font-bold">النوع</th>
                            <th className="px-3 py-3 font-bold">المستوى</th>
                            <th className="px-3 py-3 font-bold">التفعيل / النشر</th>
                            <th className="px-3 py-3 font-bold">الأولوية</th>
                            <th className="px-3 py-3 font-bold">آخر تعديل</th>
                            <th className="px-3 py-3 font-bold">الإجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6DDD1] dark:divide-[#342C26]">
                          {filteredRules.map((r) => {
                            const typeMeta = RULE_TYPE_META[r.ruleType];
                            const sevMeta = RULE_SEVERITY_META[r.severity];
                            const pubStatus = getRulePublishStatus(
                              r,
                              workspace.publishedSnapshot
                            );
                            const hasErr = ruleErrorCodesSet.has(r.ruleCode);

                            return (
                              <tr
                                key={r.ruleId}
                                data-testid={`rule-row-${r.ruleCode}`}
                                className={`transition hover:bg-black/[0.02] dark:hover:bg-white/[0.02] ${
                                  hasErr ? "bg-rose-50/40 dark:bg-rose-950/20" : ""
                                }`}
                              >
                                <td className="px-3 py-3 align-top">
                                  <div className="font-mono font-extrabold text-[#171412] dark:text-white" dir="ltr">
                                    {r.ruleCode}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[10px] text-[#99612B]" dir="ltr">
                                    {r.version}
                                  </div>
                                </td>
                                <td className="px-3 py-3 align-top max-w-[340px]">
                                  <div className="flex items-center gap-1.5 font-bold">
                                    {hasErr && (
                                      <AlertOctagon className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                                    )}
                                    <span>{r.nameAr}</span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-[#B5A99B] line-clamp-2">
                                    {r.descriptionAr ||
                                      describeConditionGroupArabic(
                                        r.conditionTree,
                                        workspace.catalogRef
                                      )}
                                  </p>
                                </td>
                                <td className="px-3 py-3 align-top">
                                  <span
                                    className={`inline-block rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                                      darkMode ? typeMeta.darkBadgeClass : typeMeta.badgeClass
                                    }`}
                                  >
                                    {typeMeta.labelAr}
                                  </span>
                                </td>
                                <td className="px-3 py-3 align-top">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                                      darkMode ? sevMeta.darkBadgeClass : sevMeta.badgeClass
                                    }`}
                                  >
                                    <span>{sevMeta.symbol}</span>
                                    <span>{sevMeta.labelAr}</span>
                                  </span>
                                </td>
                                <td className="px-3 py-3 align-top space-y-1">
                                  {/* Strictly separate Activation State from Publish State! */}
                                  <div>
                                    <span
                                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        r.enabled
                                          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                                          : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                                      }`}
                                    >
                                      {r.enabled ? "نشطة" : "معطّلة"}
                                    </span>
                                  </div>
                                  <div>
                                    <span
                                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        pubStatus === "PUBLISHED"
                                          ? "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                                          : pubStatus === "DRAFT_NEW"
                                            ? "bg-purple-100 text-purple-900 dark:bg-purple-950/60 dark:text-purple-200"
                                            : "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                                      }`}
                                    >
                                      {pubStatus === "PUBLISHED"
                                        ? "منشورة"
                                        : pubStatus === "DRAFT_NEW"
                                          ? "مسودة جديدة"
                                          : "تعديل غير منشور"}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-3 align-top font-mono font-bold" dir="ltr">
                                  {r.priority}
                                </td>
                                <td className="px-3 py-3 align-top text-[11px]">
                                  <div className="font-semibold">{r.lastModifiedBy}</div>
                                  <div className="text-[#5C534B] dark:text-[#B5A99B]">
                                    {formatRiyadhDateTime(r.lastModifiedAt)}
                                  </div>
                                </td>
                                <td className="px-3 py-3 align-top">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      title="عرض / تحرير في المحرر البصري"
                                      data-testid={`edit-rule-${r.ruleCode}`}
                                      onClick={() =>
                                        setBuilderModal({
                                          open: true,
                                          rule: r,
                                          isNew: false,
                                          readOnly: !roleMeta.canEditDraftRules,
                                        })
                                      }
                                      className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1.5 hover:border-[#0E6B4E]"
                                    >
                                      {roleMeta.canEditDraftRules ? (
                                        <Pencil className="h-3.5 w-3.5 text-[#0E6B4E]" />
                                      ) : (
                                        <Eye className="h-3.5 w-3.5 text-[#0E6B4E]" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      title="اختبار القاعدة في منطقة التجربة"
                                      onClick={() => handleTestRuleInSandbox(r)}
                                      className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1.5 hover:border-[#B87A3D]"
                                    >
                                      <FlaskConical className="h-3.5 w-3.5 text-[#B87A3D]" />
                                    </button>
                                    <button
                                      type="button"
                                      title="عرض الاستخدامات والنطاق"
                                      onClick={() => setUsageRule(r)}
                                      className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1.5 hover:border-[#0E6B4E]"
                                    >
                                      <Info className="h-3.5 w-3.5" />
                                    </button>
                                    {roleMeta.canEditDraftRules && (
                                      <>
                                        <button
                                          type="button"
                                          title="نسخ إلى المسودة"
                                          disabled={busy}
                                          onClick={() =>
                                            postAction({
                                              action: "DUPLICATE_RULE_TO_DRAFT",
                                              sourceRuleId: r.ruleId,
                                            })
                                          }
                                          className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1.5 hover:border-[#0E6B4E]"
                                        >
                                          <Copy className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          title={r.enabled ? "تعطيل عبر المسودة" : "إعادة تفعيل"}
                                          disabled={busy}
                                          data-testid={`toggle-rule-${r.ruleCode}`}
                                          onClick={() =>
                                            postAction({
                                              action: "TOGGLE_RULE_ENABLED",
                                              ruleId: r.ruleId,
                                              enabled: !r.enabled,
                                            })
                                          }
                                          className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1.5 hover:border-amber-500"
                                        >
                                          <Power
                                            className={`h-3.5 w-3.5 ${
                                              r.enabled ? "text-amber-600" : "text-emerald-600"
                                            }`}
                                          />
                                        </button>
                                        {!r.historicallyPublished &&
                                          pubStatus === "DRAFT_NEW" && (
                                            <button
                                              type="button"
                                              title="حذف قاعدة المسودة"
                                              disabled={busy}
                                              onClick={() =>
                                                postAction({
                                                  action: "DELETE_DRAFT_RULE",
                                                  ruleId: r.ruleId,
                                                })
                                              }
                                              className="rounded-lg border border-rose-300 p-1.5 text-rose-600 hover:bg-rose-50"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          )}
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards View (390px zero horizontal overflow!) */}
                    <div className="space-y-3 md:hidden">
                      {filteredRules.map((r) => {
                        const typeMeta = RULE_TYPE_META[r.ruleType];
                        const sevMeta = RULE_SEVERITY_META[r.severity];
                        const pubStatus = getRulePublishStatus(
                          r,
                          workspace.publishedSnapshot
                        );
                        return (
                          <div
                            key={r.ruleId}
                            className={`rounded-2xl border p-3.5 space-y-2 ${subCls}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-xs font-extrabold" dir="ltr">
                                {r.ruleCode}
                              </span>
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                    darkMode ? sevMeta.darkBadgeClass : sevMeta.badgeClass
                                  }`}
                                >
                                  {sevMeta.symbol} {sevMeta.labelAr}
                                </span>
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                                    darkMode ? typeMeta.darkBadgeClass : typeMeta.badgeClass
                                  }`}
                                >
                                  {typeMeta.shortAr}
                                </span>
                              </div>
                            </div>
                            <div className="text-xs font-bold">{r.nameAr}</div>
                            <p className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                              {r.descriptionAr}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                              <div className="flex gap-1.5">
                                <span className="rounded-full bg-black/5 dark:bg-white/10 px-2 py-0.5 font-bold">
                                  {r.enabled ? "نشطة" : "معطّلة"}
                                </span>
                                <span className="rounded-full bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 font-bold text-amber-900 dark:text-amber-200">
                                  {pubStatus === "PUBLISHED"
                                    ? "منشورة"
                                    : pubStatus === "DRAFT_NEW"
                                      ? "مسودة جديدة"
                                      : "تعديل غير منشور"}
                                </span>
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBuilderModal({
                                      open: true,
                                      rule: r,
                                      isNew: false,
                                      readOnly: !roleMeta.canEditDraftRules,
                                    })
                                  }
                                  className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white"
                                >
                                  {roleMeta.canEditDraftRules ? "تحرير" : "عرض"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTestRuleInSandbox(r)}
                                  className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] px-2.5 py-1 text-[11px] font-bold"
                                >
                                  تجربة
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* ============================================================ */}
                {/* TAB 2: SANDBOX & TEST RUNNER                                 */}
                {/* ============================================================ */}
                {activeTab === "sandbox_tests" && (
                  <RuleSandboxAndTestsPanel
                    publishedSnapshot={workspace.publishedSnapshot}
                    draftSnapshot={workspace.draftSnapshot}
                    draftRevision={workspace.draftRevision}
                    testCases={workspace.testCases}
                    lastTestRun={workspace.lastTestRun}
                    singleTestResultPreview={singleTestPreview}
                    catalogRef={workspace.catalogRef}
                    canEditTests={roleMeta.canEditTestCases}
                    darkMode={darkMode}
                    busy={busy}
                    sandboxConfig={sandboxConfig}
                    onChangeSandboxConfig={setSandboxConfig}
                    onRunAllTests={async (target) => {
                      const res = await postAction({
                        action: "RUN_TEST_CASES",
                        target,
                      });
                      if (res) {
                        setSingleTestPreview(target === "published" ? res.testRun ?? null : null);
                      }
                    }}
                    onRunSingleTest={async (testId, target) => {
                      const res = await postAction({
                        action: "RUN_TEST_CASES",
                        target,
                        singleTestId: testId,
                      });
                      if (res?.testRun) setSingleTestPreview(res.testRun);
                    }}
                    onSaveTestCase={async (tc: RuleTestCase, isNew: boolean) => {
                      await postAction({
                        action: "UPSERT_TEST_CASE",
                        testCase: tc,
                        isNew,
                      });
                    }}
                    onDeleteTestCase={async (testId: string) => {
                      await postAction({
                        action: "DELETE_TEST_CASE",
                        testId,
                      });
                    }}
                    onJumpToRuleCode={openRuleByCode}
                  />
                )}

                {/* ============================================================ */}
                {/* TAB 3: MANUFACTURING STATIONS, STALE & QUALITY DEFECTS       */}
                {/* ============================================================ */}
                {activeTab === "stations" && roleMeta.canViewStationsAndQuality && (
                  <StationsStudioPanel
                    publishedSnapshot={workspace.publishedSnapshot}
                    draftSnapshot={workspace.draftSnapshot}
                    workersDirectory={workspace.workersDirectory}
                    approvedOrderSnapshots={workspace.approvedOrderSnapshots}
                    historicalOperations={workspace.historicalOperations}
                    canEdit={roleMeta.canEditStationsAndQuality}
                    darkMode={darkMode}
                    busy={busy}
                    onReorderStations={async (fromIndex, toIndex) => {
                      await postAction({
                        action: "REORDER_STATIONS",
                        fromIndex,
                        toIndex,
                      });
                    }}
                    onSaveStation={async (station: StationConfiguration, reasonAr: string) => {
                      await postAction({
                        action: "UPDATE_STATION_CONFIG",
                        station,
                        reasonAr,
                      });
                    }}
                    onSaveStalePolicy={async (stalePolicy: StaleThresholdPolicy, reasonAr: string) => {
                      await postAction({
                        action: "UPDATE_STALE_POLICY",
                        stalePolicy,
                        reasonAr,
                      });
                    }}
                    onSaveDefectReason={async (
                      defectReason: QualityDefectReasonConfig,
                      isNew: boolean,
                      reasonAr: string
                    ) => {
                      await postAction({
                        action: "UPSERT_DEFECT_REASON",
                        defectReason,
                        isNew,
                        reasonAr,
                      });
                    }}
                    onToggleDefectReason={async (reasonId, activeStatus) => {
                      await postAction({
                        action: "TOGGLE_DEFECT_REASON_STATUS",
                        reasonId,
                        activeStatus,
                      });
                    }}
                  />
                )}
              </>
            )}
          </main>

      {/* Visual No-Code Rule Builder Modal */}
      <VisualRuleBuilderModal
        open={builderModal.open}
        rule={builderModal.rule}
        isNew={builderModal.isNew}
        readOnly={builderModal.readOnly}
        allDraftRules={workspace.draftSnapshot.rules}
        catalogRef={workspace.catalogRef}
        darkMode={darkMode}
        busy={busy}
        onClose={() =>
          setBuilderModal({ open: false, rule: null, isNew: false, readOnly: false })
        }
        onSave={async (updatedRule, reasonAr) => {
          const res = await postAction({
            action: "UPSERT_RULE",
            rule: updatedRule,
            isNew: builderModal.isNew,
            reasonAr,
          });
          if (res) {
            setBuilderModal({ open: false, rule: null, isNew: false, readOnly: false });
          }
        }}
      />

      {/* Rule Usage & Dependencies Quick Modal */}
      {usageRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between border-b border-[#E3D9CB] dark:border-[#383029] pb-2.5">
              <h3 className="font-display text-sm font-bold">
                استخدامات ونطاق القاعدة ({usageRule.ruleCode})
              </h3>
              <button type="button" onClick={() => setUsageRule(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <strong>النطاق:</strong> {RULE_SCOPE_LABELS_AR[usageRule.scope]}
              </div>
              <div>
                <strong>الشروط:</strong>{" "}
                {describeConditionGroupArabic(usageRule.conditionTree, workspace.catalogRef)}
              </div>
              <div>
                <strong>الموديلات المرتبطة:</strong>{" "}
                {usageRule.relatedModelCodes.join("، ") || "الكل"}
              </div>
              <div>
                <strong>المحطات المرتبطة:</strong>{" "}
                {usageRule.relatedStationCodes
                  .map((s) => STATION_CODE_TO_NAME_AR[s])
                  .join("، ") || "غير مرتبطة بمحطة محددة"}
              </div>
              <div>
                <strong>حالات الاختبار المرتبطة:</strong>{" "}
                {workspace.testCases
                  .filter(
                    (tc) =>
                      tc.expectedTriggeredRuleCodes.includes(usageRule.ruleCode) ||
                      tc.expectedNotTriggeredRuleCodes.includes(usageRule.ruleCode)
                  )
                  .map((tc) => tc.testId)
                  .join("، ") || "لا توجد اختبارات مخصصة بعد"}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Version Comparison, Publish Gate, Audit Trail, Import/Export Modals */}
      <VersionCompareModal
        open={compareOpen}
        publishedSnapshot={workspace.publishedSnapshot}
        draftSnapshot={workspace.draftSnapshot}
        versions={workspace.versions}
        catalogRef={workspace.catalogRef}
        canEdit={roleMeta.canEditDraftRules}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setCompareOpen(false)}
        onBranchFromVersion={async (sourceVersionCode) => {
          await postAction({
            action: "CREATE_DRAFT_FROM_VERSION",
            sourceVersionCode,
          });
          setCompareOpen(false);
        }}
      />

      <PublishRulesModal
        open={publishOpen}
        publishedSnapshot={workspace.publishedSnapshot}
        draftSnapshot={workspace.draftSnapshot}
        publishGate={publishGate}
        catalogRef={workspace.catalogRef}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setPublishOpen(false)}
        onJump={(target) => {
          setActiveTab(target.tab);
          if (target.ruleCode) openRuleByCode(target.ruleCode);
        }}
        onConfirmPublish={async (summaryAr) => {
          await postAction({
            action: "PUBLISH_DRAFT",
            idempotencyKey: `PUB-${workspace.activeDraftCode}-R${workspace.draftRevision}-${Date.now()}`,
            summaryAr,
          });
        }}
      />

      <AuditTrailModal
        open={auditOpen}
        auditEvents={workspace.auditEvents}
        darkMode={darkMode}
        onClose={() => setAuditOpen(false)}
      />

      <RulesImportExportModal
        open={importExportOpen}
        publishedSnapshot={workspace.publishedSnapshot}
        draftSnapshot={workspace.draftSnapshot}
        testCases={workspace.testCases}
        versions={workspace.versions}
        auditEvents={workspace.auditEvents}
        catalogRef={workspace.catalogRef}
        canImport={roleMeta.canEditDraftRules}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setImportExportOpen(false)}
        onApplyImport={async (rawJsonText) => {
          await postAction({
            action: "APPLY_IMPORTED_RULES",
            rawJsonText,
            confirmOverwriteDraft: true,
          });
        }}
        onCopySuccess={(msg) => notify("success", msg)}
      />

      {/* Fixed-Corner Toasts (ZERO layout shift!) */}
      <div className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-lg ${
              t.kind === "success"
                ? "border-emerald-400 bg-emerald-950 text-emerald-50"
                : "border-rose-400 bg-rose-950 text-rose-50"
            }`}
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
