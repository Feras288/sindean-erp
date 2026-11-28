"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FlaskConical,
  HelpCircle,
  Info,
  Play,
  PlayCircle,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { CatalogDoorPreviewSvg } from "@/components/catalog-studio/CatalogDoorPreviewSvg";
import { OPENING_DIRECTION_LABELS } from "@/domain/catalog-studio/config";
import type { SandboxDoorConfig } from "@/domain/catalog-studio/types";
import {
  RULE_SEVERITY_META,
  RULE_TYPE_META,
  RULES_SANDBOX_PRESETS,
} from "@/domain/rules-studio/config";
import {
  evaluateRulesForConfig,
  formatHalalaSar,
  formatSignedHalalaSar,
} from "@/domain/rules-studio/engine";
import type {
  EvaluatedRuleResult,
  ExpectedOverallTestResult,
  RulesStudioCatalogRef,
  RulesStudioSnapshotPayload,
  RuleTestCase,
  RuleTestRun,
} from "@/domain/rules-studio/types";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";

interface RuleSandboxAndTestsPanelProps {
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  draftRevision: number;
  testCases: RuleTestCase[];
  lastTestRun: RuleTestRun | null;
  singleTestResultPreview: RuleTestRun | null;
  catalogRef: RulesStudioCatalogRef;
  canEditTests: boolean;
  darkMode: boolean;
  busy: boolean;
  sandboxConfig: SandboxDoorConfig;
  onChangeSandboxConfig: (cfg: SandboxDoorConfig) => void;
  onRunAllTests: (target: "draft" | "published") => Promise<void>;
  onRunSingleTest: (testId: string, target: "draft" | "published") => Promise<void>;
  onSaveTestCase: (tc: RuleTestCase, isNew: boolean) => Promise<void>;
  onDeleteTestCase: (testId: string) => Promise<void>;
  onJumpToRuleCode: (ruleCode: string) => void;
}

export function RuleSandboxAndTestsPanel({
  publishedSnapshot,
  draftSnapshot,
  draftRevision,
  testCases,
  lastTestRun,
  singleTestResultPreview,
  catalogRef,
  canEditTests,
  darkMode,
  busy,
  sandboxConfig,
  onChangeSandboxConfig,
  onRunAllTests,
  onRunSingleTest,
  onSaveTestCase,
  onDeleteTestCase,
  onJumpToRuleCode,
}: RuleSandboxAndTestsPanelProps) {
  const [showNotTriggered, setShowNotTriggered] = useState(false);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [testCategoryFilter, setTestCategoryFilter] = useState<string>("ALL");
  const [newTestModalOpen, setNewTestModalOpen] = useState(false);
  const [newTestName, setNewTestName] = useState("");
  const [newTestDesc, setNewTestDesc] = useState("");
  const [newTestExpectedOverall, setNewTestExpectedOverall] =
    useState<ExpectedOverallTestResult>("VALID");
  const [newTestExpectedRulesText, setNewTestExpectedRulesText] = useState("");
  const [newTestRequired, setNewTestRequired] = useState(true);

  const activeSnapshot = sandboxConfig.usePublishedSource
    ? publishedSnapshot
    : draftSnapshot;

  const evalReport = useMemo(
    () => evaluateRulesForConfig(activeSnapshot, sandboxConfig, catalogRef),
    [activeSnapshot, sandboxConfig, catalogRef]
  );

  const selectedModel = catalogRef.models.find((m) => m.code === sandboxConfig.modelCode);
  const selectedFinish = catalogRef.finishes.find((f) => f.code === sandboxConfig.finishCode);
  const selectedLock = catalogRef.locks.find((l) => l.code === sandboxConfig.lockCode);
  const selectedFrame = catalogRef.framesAndTrims.find(
    (ft) => ft.code === sandboxConfig.frameCode
  );
  const selectedArch = catalogRef.framesAndTrims.find(
    (ft) => ft.code === sandboxConfig.architraveCode
  );

  const testRunIsStale =
    !lastTestRun || lastTestRun.ruleDraftRevision !== draftRevision;

  const resultByTestId = useMemo(() => {
    const map = new Map(
      (lastTestRun?.results ?? []).map((r) => [r.testId, r])
    );
    if (singleTestResultPreview) {
      for (const r of singleTestResultPreview.results) {
        map.set(r.testId, r);
      }
    }
    return map;
  }, [lastTestRun, singleTestResultPreview]);

  const filteredTests = useMemo(() => {
    if (testCategoryFilter === "ALL") return testCases;
    if (testCategoryFilter === "FAILED") {
      return testCases.filter((t) => resultByTestId.get(t.testId)?.status === "FAILED");
    }
    return testCases.filter((t) => t.category === testCategoryFilter);
  }, [testCases, testCategoryFilter, resultByTestId]);

  const cardCls = darkMode
    ? "bg-[#1C1815] border-[#383029] text-[#F5EFE8]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const subCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const inputCls = darkMode
    ? "bg-[#161311] border-[#423830] text-[#F5EFE8]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  const openSaveFromSandboxModal = () => {
    setNewTestName(`اختبار ${sandboxConfig.modelCode} — ${selectedFinish?.nameAr ?? sandboxConfig.finishCode}`);
    setNewTestDesc(
      `مقاس ${sandboxConfig.widthMm}×${sandboxConfig.heightMm} مم، سماكة ${sandboxConfig.wallThicknessMm} مم، كمية ${sandboxConfig.doorCount}`
    );
    setNewTestExpectedOverall(evalReport.overallStatus);
    const keyRules = [
      ...evalReport.blockers.map((b) => b.ruleCode),
      ...evalReport.warnings.map((w) => w.ruleCode),
    ];
    setNewTestExpectedRulesText(keyRules.join(", "));
    setNewTestRequired(true);
    setNewTestModalOpen(true);
  };

  const renderExplainedRuleCard = (item: EvaluatedRuleResult) => {
    const isExpanded = expandedRuleId === item.ruleId;
    const sevMeta = RULE_SEVERITY_META[item.severity];
    const typeMeta = RULE_TYPE_META[item.ruleType];
    const isBlocker = item.status === "TRIGGERED" && item.severity === "BLOCKER";
    const isWarn = item.status === "TRIGGERED" && item.severity === "WARNING";

    return (
      <div
        key={item.ruleId}
        data-testid={`sandbox-rule-${item.ruleCode}`}
        className={`rounded-xl border p-3 transition ${
          isBlocker
            ? "border-rose-400 bg-rose-50/70 dark:border-rose-500/50 dark:bg-rose-950/40"
            : isWarn
              ? "border-amber-400 bg-amber-50/70 dark:border-amber-500/50 dark:bg-amber-950/40"
              : item.status === "CANNOT_EVALUATE"
                ? "border-purple-300 bg-purple-50/60 dark:border-purple-500/40 dark:bg-purple-950/30"
                : subCls
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-extrabold" dir="ltr">
                {item.ruleCode}
              </span>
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
            <div className="mt-1 text-xs font-bold">{item.ruleNameAr}</div>
          </div>

          <button
            type="button"
            onClick={() => setExpandedRuleId(isExpanded ? null : item.ruleId)}
            className="inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/10 px-2 py-1 text-[11px] font-bold hover:bg-black/5"
          >
            <span>التفسير</span>
            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Dynamic Arabic Explanation */}
        <p className="mt-2 text-xs leading-relaxed text-[#3F3832] dark:text-[#D5C9BC]">
          {item.explanationAr}
        </p>

        {item.status === "TRIGGERED" && item.renderedUserMessageAr && (
          <div className="mt-2 rounded-lg bg-white/80 dark:bg-black/25 px-2.5 py-1.5 text-xs font-semibold">
            رسالة المستخدم: «{item.renderedUserMessageAr}»
          </div>
        )}

        {isExpanded && (
          <div className="mt-2.5 space-y-1.5 border-t border-black/10 dark:border-white/10 pt-2 text-[11px]">
            <div>
              <strong>الإجراء الناتج:</strong> {item.actionSummaryAr}
            </div>
            <div>
              <strong>الإصدار المقيّم:</strong>{" "}
              <span className="font-mono" dir="ltr">
                {item.version}
              </span>{" "}
              · الأولوية: <span className="font-mono">{item.priority}</span>
            </div>
            <div className="space-y-1 pt-1">
              <div className="font-bold">تفاصيل تقييم الشروط:</div>
              {(item.conditionTrace.children ?? [item.conditionTrace]).map((ch) => (
                <div
                  key={ch.nodeId}
                  className="flex items-start gap-1.5 rounded-md bg-black/5 dark:bg-white/5 px-2 py-1"
                >
                  <span>
                    {ch.outcome === "TRUE"
                      ? "✅"
                      : ch.outcome === "FALSE"
                        ? "❌"
                        : "❔"}
                  </span>
                  <span>{ch.explanationAr}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onJumpToRuleCode(item.ruleCode)}
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-300 hover:underline"
            >
              <ExternalLink className="h-3 w-3" />
              فتح القاعدة {item.ruleCode} في المحرر البصري
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* ============================================================ */}
      {/* PART A: RULE SANDBOX & LIVE CONFIGURATION PLAYGROUND         */}
      {/* ============================================================ */}
      <section
        className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}
        data-testid="rule-sandbox-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-[#0E6B4E]" />
                منطقة التجربة الحية لمحرك القواعد (Rule Sandbox)
              </h2>
              <span className="rounded-full bg-[#0E6B4E]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-300">
                محاكاة معزولة — لا تنشئ طلباً ولا تحجز مخزوناً
              </span>
            </div>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-[#B5A99B]">
              عدّل أي مواصفة للباب لمعرفة القواعد المنطبقة وتفسير كل نتيجة وحساب السعر وBOM والمسار فوراً.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Draft vs Published evaluation toggle */}
            <div className="inline-flex rounded-xl border border-[#D9CEBE] dark:border-[#423830] overflow-hidden text-xs font-bold">
              <button
                type="button"
                data-testid="sandbox-source-draft"
                onClick={() =>
                  onChangeSandboxConfig({ ...sandboxConfig, usePublishedSource: false })
                }
                className={`px-3 py-1.5 ${
                  !sandboxConfig.usePublishedSource
                    ? "bg-[#0E6B4E] text-white"
                    : "hover:bg-black/5"
                }`}
              >
                المسودة ({draftSnapshot.versionCode})
              </button>
              <button
                type="button"
                data-testid="sandbox-source-published"
                onClick={() =>
                  onChangeSandboxConfig({ ...sandboxConfig, usePublishedSource: true })
                }
                className={`px-3 py-1.5 ${
                  sandboxConfig.usePublishedSource
                    ? "bg-[#B87A3D] text-white"
                    : "hover:bg-black/5"
                }`}
              >
                المنشور ({publishedSnapshot.versionCode})
              </button>
            </div>

            {canEditTests && (
              <button
                type="button"
                onClick={openSaveFromSandboxModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-bold text-[#0E6B4E] dark:text-emerald-300 hover:bg-[#0E6B4E]/20"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                حفظ كحالة اختبار
              </button>
            )}
          </div>
        </div>

        {/* Quick Scenario Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-[#5C534B] dark:text-[#B5A99B]">
            سيناريوهات سريعة:
          </span>
          {RULES_SANDBOX_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`sandbox-preset-${preset.id}`}
              title={preset.descriptionAr}
              onClick={() =>
                onChangeSandboxConfig({
                  ...preset.config,
                  usePublishedSource: sandboxConfig.usePublishedSource,
                })
              }
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                darkMode
                  ? "border-[#423830] bg-[#241F1B] hover:border-[#D19A5E]"
                  : "border-[#E3D9CB] bg-[#FAF8F5] hover:border-[#0E6B4E]"
              }`}
            >
              {preset.labelAr}
            </button>
          ))}
        </div>

        {/* 3-Column Sandbox Grid: Right (Specs) | Center (SVG + Price + BOM + Route) | Left (Rules Explainability) */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Column 1 (Right in RTL): Door Configuration Inputs */}
          <div className={`xl:col-span-4 rounded-2xl border p-4 space-y-3 ${subCls}`}>
            <h3 className="font-display text-sm font-bold">مواصفات الباب التجريبي</h3>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">الموديل</label>
                <select
                  data-testid="sandbox-model-select"
                  value={sandboxConfig.modelCode}
                  onChange={(e) =>
                    onChangeSandboxConfig({ ...sandboxConfig, modelCode: e.target.value })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {catalogRef.models.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.nameAr} ({m.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">اللون / التشطيب</label>
                <select
                  data-testid="sandbox-finish-select"
                  value={sandboxConfig.finishCode}
                  onChange={(e) =>
                    onChangeSandboxConfig({ ...sandboxConfig, finishCode: e.target.value })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  <option value="">— غير محدد (لاختبار البيانات الناقصة) —</option>
                  {catalogRef.finishes.map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.nameAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">العرض (مم)</label>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="sandbox-width-input"
                  value={sandboxConfig.widthMm}
                  onChange={(e) =>
                    onChangeSandboxConfig({
                      ...sandboxConfig,
                      widthMm: Number(e.target.value),
                    })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">الارتفاع (مم)</label>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="sandbox-height-input"
                  value={sandboxConfig.heightMm}
                  onChange={(e) =>
                    onChangeSandboxConfig({
                      ...sandboxConfig,
                      heightMm: Number(e.target.value),
                    })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">سماكة الجدار (مم)</label>
                <input
                  type="number"
                  dir="ltr"
                  data-testid="sandbox-wall-input"
                  value={sandboxConfig.wallThicknessMm}
                  onChange={(e) =>
                    onChangeSandboxConfig({
                      ...sandboxConfig,
                      wallThicknessMm: Number(e.target.value),
                    })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">عدد الأبواب (لـ BOM)</label>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={1000}
                  data-testid="sandbox-qty-input"
                  value={sandboxConfig.doorCount}
                  onChange={(e) =>
                    onChangeSandboxConfig({
                      ...sandboxConfig,
                      doorCount: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">اتجاه الفتح</label>
                <select
                  value={sandboxConfig.openingDirection}
                  onChange={(e) =>
                    onChangeSandboxConfig({
                      ...sandboxConfig,
                      openingDirection: e.target
                        .value as SandboxDoorConfig["openingDirection"],
                    })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {Object.entries(OPENING_DIRECTION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.shortAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">القفل</label>
                <select
                  data-testid="sandbox-lock-select"
                  value={sandboxConfig.lockCode}
                  onChange={(e) =>
                    onChangeSandboxConfig({ ...sandboxConfig, lockCode: e.target.value })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {catalogRef.locks.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nameAr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">الحلق</label>
                <select
                  value={sandboxConfig.frameCode}
                  onChange={(e) =>
                    onChangeSandboxConfig({ ...sandboxConfig, frameCode: e.target.value })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {catalogRef.framesAndTrims
                    .filter((ft) => ft.itemKind === "FRAME")
                    .map((ft) => (
                      <option key={ft.code} value={ft.code}>
                        {ft.nameAr}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">البراويز</label>
                <select
                  value={sandboxConfig.architraveCode}
                  onChange={(e) =>
                    onChangeSandboxConfig({
                      ...sandboxConfig,
                      architraveCode: e.target.value,
                    })
                  }
                  className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {catalogRef.framesAndTrims
                    .filter((ft) => ft.itemKind === "ARCHITRAVE")
                    .map((ft) => (
                      <option key={ft.code} value={ft.code}>
                        {ft.nameAr}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {/* Swatch Bar */}
            <div className="pt-1">
              <div className="mb-1.5 text-[11px] font-bold text-[#5C534B] dark:text-[#B5A99B]">
                اختيار سريع للون:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {catalogRef.finishes.map((fin) => {
                  const selected = sandboxConfig.finishCode === fin.code;
                  return (
                    <button
                      key={fin.code}
                      type="button"
                      onClick={() =>
                        onChangeSandboxConfig({ ...sandboxConfig, finishCode: fin.code })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        selected
                          ? "border-[#0E6B4E] ring-1 ring-[#0E6B4E]"
                          : "border-[#D9CEBE] dark:border-[#423830]"
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: fin.baseHex }}
                      />
                      <span>{fin.nameAr}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Column 2 (Center): Live SVG Preview + Pricing + BOM + Routing */}
          <div className="xl:col-span-4 space-y-3">
            <CatalogDoorPreviewSvg
              model={selectedModel}
              finish={selectedFinish}
              lock={selectedLock}
              frame={selectedFrame}
              architrave={selectedArch}
              widthMm={sandboxConfig.widthMm}
              heightMm={sandboxConfig.heightMm}
              wallThicknessMm={sandboxConfig.wallThicknessMm}
              openingDirection={sandboxConfig.openingDirection}
              hasBlockingError={!evalReport.isValidConfiguration}
              blockingLabelAr={
                evalReport.blockers[0]?.renderedUserMessageAr ??
                evalReport.runtimeConflicts[0] ??
                null
              }
              darkMode={darkMode}
              className="mx-auto max-w-[320px]"
            />

            {/* Pricing Preview Card */}
            <div
              className={`rounded-2xl border p-3.5 space-y-2 ${subCls}`}
              data-testid="sandbox-pricing-card"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span>معاينة التسعير التجريبي</span>
                <span className="font-mono text-[11px] text-[#99612B]" dir="ltr">
                  VAT 15%
                </span>
              </div>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5C534B] dark:text-[#B5A99B]">
                    السعر الأساسي ({selectedModel?.code ?? "—"})
                  </span>
                  <span className="font-mono font-bold" dir="ltr">
                    {formatHalalaSar(evalReport.pricing.modelBaseHalala)}
                  </span>
                </div>
                {evalReport.pricing.ruleAdjustments.map((adj) => (
                  <div
                    key={adj.ruleId}
                    className={`flex justify-between ${
                      adj.isConflict ? "text-rose-600 font-bold" : ""
                    }`}
                  >
                    <span>
                      {adj.labelAr}{" "}
                      <span className="font-mono text-[10px]" dir="ltr">
                        ({adj.ruleCode})
                      </span>
                    </span>
                    <span className="font-mono font-bold" dir="ltr">
                      {formatSignedHalalaSar(adj.deltaHalala)}
                    </span>
                  </div>
                ))}
                {evalReport.pricing.catalogOptionDeltasHalala !== 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#5C534B] dark:text-[#B5A99B]">
                      فروق خيارات الكتالوج الأخرى
                    </span>
                    <span className="font-mono font-bold" dir="ltr">
                      {formatSignedHalalaSar(evalReport.pricing.catalogOptionDeltasHalala)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-black/10 dark:border-white/10 pt-1.5 font-bold">
                  <span>سعر الباب قبل الضريبة</span>
                  <span
                    className="font-mono text-[#0E6B4E] dark:text-emerald-300"
                    dir="ltr"
                    data-testid="sandbox-unit-pretax"
                  >
                    {formatHalalaSar(evalReport.pricing.unitSubtotalBeforeVatHalala)}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                  <span>
                    الإجمالي ({evalReport.pricing.doorCount} باب + ضريبة 15%)
                  </span>
                  <span className="font-mono font-bold text-[#171412] dark:text-white" dir="ltr">
                    {formatHalalaSar(evalReport.pricing.grandTotalHalala)}
                  </span>
                </div>
              </div>
              {evalReport.pricing.pricingConflicts.map((c, idx) => (
                <div
                  key={idx}
                  className="rounded-lg bg-rose-100 dark:bg-rose-950/60 px-2.5 py-1.5 text-[11px] font-bold text-rose-900 dark:text-rose-200"
                >
                  ⛔ {c}
                </div>
              ))}
            </div>

            {/* BOM Preview Card */}
            <div
              className={`rounded-2xl border p-3.5 space-y-2 ${subCls}`}
              data-testid="sandbox-bom-card"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span>احتياج المواد المحسوب (BOM — {sandboxConfig.doorCount} باب)</span>
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  هالك مرة واحدة فقط
                </span>
              </div>
              <div className="space-y-1.5">
                {evalReport.bomItems.map((b) => (
                  <div
                    key={b.ruleId}
                    data-testid={`sandbox-bom-${b.materialId}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-black/20 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{b.materialNameAr}</div>
                      <div className="font-mono text-[10px] text-[#5C534B] dark:text-[#B5A99B]" dir="ltr">
                        {b.formula} {b.wasteRate > 0 ? `+ ${Math.round(b.wasteRate * 100)}% waste` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-xs font-extrabold text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                      {b.totalQty} {b.unit}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Routing Preview Card */}
            <div className={`rounded-2xl border p-3.5 space-y-2 ${subCls}`}>
              <div className="flex items-center justify-between text-xs font-bold">
                <span>مسار التصنيع المختار</span>
                <span className="font-mono text-[11px]" dir="ltr">
                  {evalReport.routing.totalReferenceMinutes} min
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {evalReport.routing.stations.map((st, idx) => (
                  <React.Fragment key={st.stationCode}>
                    <span className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] bg-white dark:bg-[#181412] px-2 py-0.5 font-bold">
                      {st.sequence}. {st.stationNameAr}
                      <span className="ms-1 font-mono text-[10px] text-[#99612B]" dir="ltr">
                        ({st.totalMinutes}m)
                      </span>
                    </span>
                    {idx < evalReport.routing.stations.length - 1 && (
                      <span className="text-[#99612B]">←</span>
                    )}
                  </React.Fragment>
                ))}
                <span className="text-emerald-700">←</span>
                <span className="rounded-lg border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 font-bold text-emerald-900 dark:text-emerald-200">
                  ✓ فحص الجودة النهائي (بوابة مستقلة)
                </span>
              </div>
            </div>
          </div>

          {/* Column 3 (Left in RTL): Rules Evaluation & Explainability */}
          <div className={`xl:col-span-4 rounded-2xl border p-4 space-y-3 ${subCls}`}>
            {/* Overall Config Status Banner */}
            <div
              data-testid="sandbox-overall-status"
              className={`rounded-xl border p-3 ${
                evalReport.overallStatus === "BLOCKED"
                  ? "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-100"
                  : evalReport.overallStatus === "WARNING"
                    ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-100"
                    : "border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-100"
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-extrabold">
                {evalReport.overallStatus === "BLOCKED" ? (
                  <AlertOctagon className="h-4 w-4 text-rose-600" />
                ) : evalReport.overallStatus === "WARNING" ? (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                <span>
                  {evalReport.overallStatus === "BLOCKED"
                    ? "التكوين مرفوض (يوجد مانع إلزامي)"
                    : evalReport.overallStatus === "WARNING"
                      ? "التكوين مقبول مع تحذير للمراجعة"
                      : "التكوين صالح ومطابق لجميع القواعد"}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-bold">
                <span>موانع: {evalReport.blockers.length}</span>
                <span>· تحذيرات: {evalReport.warnings.length}</span>
                <span>· معلومات/احتساب: {evalReport.infos.length}</span>
                {evalReport.cannotEvaluateRules.length > 0 && (
                  <span>· بيانات ناقصة: {evalReport.cannotEvaluateRules.length}</span>
                )}
              </div>
            </div>

            {/* Cannot Evaluate Rules (Missing Data) */}
            {evalReport.cannotEvaluateRules.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-purple-800 dark:text-purple-300">
                  <HelpCircle className="h-4 w-4" />
                  قواعد تعذر تقييمها لبيانات ناقصة ({evalReport.cannotEvaluateRules.length})
                </div>
                {evalReport.cannotEvaluateRules.map(renderExplainedRuleCard)}
              </div>
            )}

            {/* Triggered Rules (Blockers first, then Warnings, then Infos) */}
            <div className="space-y-2">
              <div className="text-xs font-bold">
                القواعد التي انطبقت ({evalReport.triggeredRules.length})
              </div>
              <div className="max-h-[430px] overflow-y-auto space-y-2 pe-1">
                {[
                  ...evalReport.blockers,
                  ...evalReport.warnings,
                  ...evalReport.infos,
                ].map(renderExplainedRuleCard)}
              </div>
            </div>

            {/* Collapsible Not-Triggered Rules */}
            <div className="border-t border-black/10 dark:border-white/10 pt-2">
              <button
                type="button"
                data-testid="toggle-not-triggered-rules"
                onClick={() => setShowNotTriggered((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-bold text-[#5C534B] dark:text-[#B5A99B] hover:text-[#0E6B4E]"
              >
                <span>
                  القواعد التي لم تنطبق ({evalReport.notTriggeredRules.length})
                </span>
                {showNotTriggered ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
              {showNotTriggered && (
                <div className="mt-2 max-h-60 overflow-y-auto space-y-2 pe-1">
                  {evalReport.notTriggeredRules.map(renderExplainedRuleCard)}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* PART B: SAVED RULE TEST CASES & REAL TEST RUNNER             */}
      {/* ============================================================ */}
      <section
        className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}
        data-testid="rule-tests-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#0E6B4E]" />
              حالات الاختبار المحفوظة ومشغّل التحقق قبل النشر ({testCases.length})
            </h2>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-[#B5A99B]">
              تُنفذ الاختبارات فعلياً عبر محرك القواعد وتقارن النتيجة الفعلية بالمتوقعة. يمنع النشر تلقائياً عند فشل أي اختبار إلزامي أو تعديل المسودة بعد الاختبار.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              data-testid="run-all-tests-btn"
              onClick={() => onRunAllTests("draft")}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B573F] disabled:opacity-50"
            >
              <PlayCircle className="h-4 w-4" />
              {busy ? "جارٍ التشغيل..." : "تشغيل جميع الاختبارات على المسودة"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onRunAllTests("published")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-3 py-2 text-xs font-bold hover:border-[#B87A3D]"
            >
              <Play className="h-3.5 w-3.5 text-[#B87A3D]" />
              تشغيل على المنشور ({publishedSnapshot.versionCode})
            </button>
          </div>
        </div>

        {/* Stale Test Run Warning (Section 29 & Scenario 9!) */}
        {testRunIsStale && (
          <div
            data-testid="stale-tests-warning"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-xs font-bold text-amber-950 dark:text-amber-100"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                تغيرت المسودة بعد آخر اختبار (المراجعة الحالية #{draftRevision}). يجب إعادة تشغيل الاختبارات قبل النشر.
              </span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => onRunAllTests("draft")}
              className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-700"
            >
              إعادة التشغيل الآن
            </button>
          </div>
        )}

        {/* Test Run Report Summary */}
        {lastTestRun && (
          <div
            className={`grid grid-cols-2 gap-2.5 sm:grid-cols-5 rounded-2xl border p-3.5 ${subCls}`}
            data-testid="test-run-summary"
          >
            <div>
              <div className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">إجمالي الاختبارات</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold">{lastTestRun.totalCount}</div>
            </div>
            <div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">ناجحة</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                {lastTestRun.passedCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-rose-700 dark:text-rose-300">فاشلة</div>
              <div
                className="mt-0.5 font-mono text-lg font-extrabold text-rose-700 dark:text-rose-300"
                data-testid="test-run-failed-count"
              >
                {lastTestRun.failedCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">إلزامي فاشل</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold">
                {lastTestRun.mandatoryFailedCount}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">آخر تشغيل</div>
              <div className="mt-0.5 text-xs font-bold">
                {formatRiyadhDateTime(lastTestRun.executedAt)}
              </div>
              <div className="font-mono text-[10px] text-[#99612B]" dir="ltr">
                Rev #{lastTestRun.ruleDraftRevision} · {lastTestRun.targetVersionCode}
              </div>
            </div>
          </div>
        )}

        {/* Category Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "ALL", label: `الكل (${testCases.length})` },
            { key: "FAILED", label: `الفاشلة فقط (${lastTestRun?.failedCount ?? 0})` },
            { key: "COMPATIBILITY", label: "التوافق" },
            { key: "NUMERIC_RANGE", label: "الحدود الرقمية" },
            { key: "MATERIAL_BOM", label: "المواد (BOM)" },
            { key: "PRICING", label: "التسعير" },
            { key: "ROUTING", label: "المسار" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setTestCategoryFilter(f.key)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                testCategoryFilter === f.key
                  ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                  : darkMode
                    ? "border-[#3B332C] bg-[#241F1B]"
                    : "border-[#E3D9CB] bg-[#FAF8F5]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Test Cases List */}
        <div className="space-y-2.5">
          {filteredTests.map((tc) => {
            const res = resultByTestId.get(tc.testId);
            const passed = res?.status === "PASSED";
            const failed = res?.status === "FAILED";
            return (
              <div
                key={tc.testId}
                data-testid={`test-case-row-${tc.testId}`}
                className={`rounded-xl border p-3.5 transition ${
                  failed
                    ? "border-rose-400 bg-rose-50/70 dark:border-rose-500/50 dark:bg-rose-950/35"
                    : passed
                      ? darkMode
                        ? "border-emerald-700/40 bg-[#201C18]"
                        : "border-emerald-200 bg-[#FAFDFB]"
                      : subCls
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {failed ? (
                        <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                      ) : passed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Info className="h-4 w-4 text-stone-400 shrink-0" />
                      )}
                      <span className="font-mono text-xs font-extrabold" dir="ltr">
                        {tc.testId}
                      </span>
                      <span className="text-xs font-bold">{tc.nameAr}</span>
                      {tc.requiredForPublish && (
                        <span className="rounded-md bg-[#171412] px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-[#B87A3D]">
                          إلزامي للنشر
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                      {tc.descriptionAr}
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                      <span>
                        <strong>المتوقع:</strong>{" "}
                        {res?.expectedSummaryAr ?? tc.expectedOverallResult}
                      </span>
                      {res && (
                        <span>
                          <strong>الفعلي:</strong>{" "}
                          <span className={failed ? "font-bold text-rose-700 dark:text-rose-300" : ""}>
                            {res.actualSummaryAr}
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Explicit Failure Diagnostics + Direct Jump to Related Rule */}
                    {failed && res && res.failureReasonsAr.length > 0 && (
                      <div className="mt-2 rounded-lg border border-rose-300 bg-white/90 dark:bg-black/30 p-2.5 space-y-1">
                        {res.failureReasonsAr.map((msg, i) => (
                          <div key={i} className="text-xs font-bold text-rose-800 dark:text-rose-200">
                            ⛔ {msg}
                          </div>
                        ))}
                        {res.relatedRuleCodes[0] && (
                          <button
                            type="button"
                            onClick={() => onJumpToRuleCode(res.relatedRuleCodes[0]!)}
                            className="inline-flex items-center gap-1 pt-1 text-xs font-bold text-[#0E6B4E] dark:text-emerald-300 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            الانتقال مباشرة إلى القاعدة {res.relatedRuleCodes[0]}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRunSingleTest(tc.testId, "draft")}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D9CEBE] dark:border-[#423830] bg-white dark:bg-[#1A1614] px-2.5 py-1 text-[11px] font-bold hover:border-[#0E6B4E]"
                    >
                      <Play className="h-3 w-3 text-[#0E6B4E]" />
                      تشغيل
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeSandboxConfig({
                          ...tc.inputConfiguration,
                          usePublishedSource: sandboxConfig.usePublishedSource,
                        })
                      }
                      className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] bg-white dark:bg-[#1A1614] px-2.5 py-1 text-[11px] font-bold hover:border-[#B87A3D]"
                    >
                      فتح في التجربة
                    </button>
                    {canEditTests && !tc.testId.startsWith("TEST-") && (
                      <button
                        type="button"
                        aria-label="حذف حالة الاختبار"
                        onClick={() => onDeleteTestCase(tc.testId)}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Create Test Case Modal */}
      {newTestModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3 ${cardCls}`}>
            <h3 className="font-display text-base font-bold">
              حفظ المواصفات الحالية كحالة اختبار جديدة
            </h3>
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-bold">اسم حالة الاختبار *</label>
                <input
                  type="text"
                  value={newTestName}
                  onChange={(e) => setNewTestName(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">الوصف</label>
                <input
                  type="text"
                  value={newTestDesc}
                  onChange={(e) => setNewTestDesc(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">النتيجة الإجمالية المتوقعة</label>
                  <select
                    value={newTestExpectedOverall}
                    onChange={(e) =>
                      setNewTestExpectedOverall(e.target.value as ExpectedOverallTestResult)
                    }
                    className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                  >
                    <option value="VALID">صالح (VALID)</option>
                    <option value="WARNING">تحذير (WARNING)</option>
                    <option value="BLOCKED">مانع (BLOCKED)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">رموز القواعد المتوقع انطباقها</label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="R-CMP-01, R-RNG-01"
                    value={newTestExpectedRulesText}
                    onChange={(e) => setNewTestExpectedRulesText(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none ${inputCls}`}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={newTestRequired}
                  onChange={(e) => setNewTestRequired(e.target.checked)}
                />
                اختبار إلزامي قبل نشر أي إصدار قواعد جديد
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewTestModalOpen(false)}
                className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || !newTestName.trim()}
                onClick={async () => {
                  const codes = newTestExpectedRulesText
                    .split(",")
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean);
                  const tc: RuleTestCase = {
                    testId: `CUSTOM-${Date.now().toString(36).slice(-4).toUpperCase()}`,
                    nameAr: newTestName.trim(),
                    descriptionAr: newTestDesc.trim(),
                    category: "INTEGRATED",
                    inputConfiguration: { ...sandboxConfig, usePublishedSource: false },
                    expectedTriggeredRuleCodes: codes,
                    expectedNotTriggeredRuleCodes: [],
                    expectedOverallResult: newTestExpectedOverall,
                    requiredForPublish: newTestRequired,
                    createdBy: "م. عبدالكريم السديري",
                    updatedAt: new Date().toISOString(),
                  };
                  await onSaveTestCase(tc, true);
                  setNewTestModalOpen(false);
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
              >
                حفظ حالة الاختبار
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
