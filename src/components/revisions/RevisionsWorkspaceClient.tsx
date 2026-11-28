"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  Download,
  ExternalLink,
  FileJson,
  GitBranch,
  Info,
  PlusCircle,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import { SindeanPageHeader, SindeanToast } from "@/components/ui";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import type { DoorConfiguration } from "@/domain/cpq/types";
import { ORDER_STATUS_META } from "@/domain/orders/constants";
import {
  REVISION_LIFECYCLE_META,
  REVISION_ROLE_META,
} from "@/domain/revisions/config";
import {
  buildRevisionExportJson,
  calculateRevisionBomAndInventoryImpact,
  calculateRevisionPriceImpact,
  detectConfigurationDiffs,
  evaluateProductionImpactPerDoor,
  validateRevisionComprehensive,
} from "@/domain/revisions/engine";
import type {
  DoorProcessingPlan,
  EngineeringRevisionDto,
  RevisionRoleKey,
  RevisionsWorkspaceResponse,
  SpecFieldDiff,
} from "@/domain/revisions/types";
import { BeforeAfterDoorSvgCompare } from "./BeforeAfterDoorSvgCompare";
import { RevisionDoorSelectorAndEditor } from "./RevisionDoorSelectorAndEditor";
import { RevisionImpactAnalysisPanel } from "./RevisionImpactAnalysisPanel";
import {
  RevisionActionModals,
  RevisionApprovalSuccessView,
  RevisionsTimelineSection,
} from "./RevisionTimelineAndModals";

interface Props {
  initialWorkspace: RevisionsWorkspaceResponse;
  initialRole: RevisionRoleKey;
  initialRevisionCode: string | null;
  initialComparePair: { fromCode: string; toCode: string } | null;
}

export function RevisionsWorkspaceClient({
  initialWorkspace,
  initialRole,
  initialRevisionCode,
  initialComparePair,
}: Props) {
  const [workspace, setWorkspace] = useState<RevisionsWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<RevisionRoleKey>(initialRole);
  const [selectedRevCode, setSelectedRevCode] = useState<string | null>(() => {
    if (
      initialRevisionCode &&
      initialWorkspace.revisions.some((r) => r.revisionCode === initialRevisionCode)
    ) {
      return initialRevisionCode;
    }
    return (
      initialWorkspace.revisions[initialWorkspace.revisions.length - 1]?.revisionCode ?? null
    );
  });
  const [comparePair, setComparePair] = useState<{ fromCode: string; toCode: string } | null>(
    initialComparePair
  );

  // Local editable buffer for the currently selected revision (keeps draft smooth & synced!)
  const activeRevisionFromDb: EngineeringRevisionDto | null = useMemo(
    () => workspace.revisions.find((r) => r.revisionCode === selectedRevCode) ?? null,
    [workspace.revisions, selectedRevCode]
  );

  const [draftAffectedIds, setDraftAffectedIds] = useState<string[]>(
    activeRevisionFromDb?.affectedDoorIds ?? []
  );
  const [draftReason, setDraftReason] = useState<string>(
    activeRevisionFromDb?.reasonAr ?? ""
  );
  const [draftProposedConfigs, setDraftProposedConfigs] = useState<
    Record<string, DoorConfiguration>
  >(activeRevisionFromDb?.proposedConfigs ?? {});
  const [draftTreatments, setDraftTreatments] = useState<
    Record<string, DoorProcessingPlan>
  >(activeRevisionFromDb?.doorTreatments ?? {});
  const [focusedDoorId, setFocusedDoorId] = useState<string>(
    activeRevisionFromDb?.affectedDoorIds[0] ??
      workspace.order.doors[0]?.doorId ??
      "DR-000488"
  );
  const [applyToAllSelected, setApplyToAllSelected] = useState(true);
  const [highlightedZone, setHighlightedZone] = useState<SpecFieldDiff["svgZone"] | null>(
    null
  );

  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  // Modals & Success State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [approvedSuccessRevCode, setApprovedSuccessRevCode] = useState<string | null>(null);

  // Sync local editor buffer whenever active revision or order switches
  useEffect(() => {
    if (!activeRevisionFromDb) {
      setDraftAffectedIds([]);
      setDraftReason("");
      setDraftProposedConfigs({});
      setDraftTreatments({});
      setFocusedDoorId(workspace.order.doors[0]?.doorId ?? "");
      return;
    }
    setDraftAffectedIds(activeRevisionFromDb.affectedDoorIds);
    setDraftReason(activeRevisionFromDb.reasonAr);
    setDraftProposedConfigs(activeRevisionFromDb.proposedConfigs);
    setDraftTreatments(activeRevisionFromDb.doorTreatments);
    setFocusedDoorId(
      activeRevisionFromDb.affectedDoorIds[0] ?? workspace.order.doors[0]?.doorId ?? ""
    );
  }, [activeRevisionFromDb, workspace.order.doors]);

  // Escape closes modals cleanly
  useEffect(() => {
    const anyOpen =
      createModalOpen || approveModalOpen || rejectModalOpen || returnModalOpen || importModalOpen;
    if (!anyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCreateModalOpen(false);
        setApproveModalOpen(false);
        setRejectModalOpen(false);
        setReturnModalOpen(false);
        setImportModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [createModalOpen, approveModalOpen, rejectModalOpen, returnModalOpen, importModalOpen]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  const roleMeta = REVISION_ROLE_META[role];
  const order = workspace.order;

  // Live merged revision object (Single Source of Truth!)
  const liveRevision: EngineeringRevisionDto | null = useMemo(() => {
    if (!activeRevisionFromDb) return null;
    const beforeConfigs: Record<string, DoorConfiguration> = {
      ...activeRevisionFromDb.beforeConfigs,
    };
    const proposedConfigs: Record<string, DoorConfiguration> = {
      ...draftProposedConfigs,
    };
    for (const doorId of draftAffectedIds) {
      const door = order.doors.find((d) => d.doorId === doorId);
      if (door && !beforeConfigs[doorId]) beforeConfigs[doorId] = { ...door.configuration };
      if (door && !proposedConfigs[doorId]) proposedConfigs[doorId] = { ...door.configuration };
    }
    return {
      ...activeRevisionFromDb,
      reasonAr: draftReason,
      affectedDoorIds: draftAffectedIds,
      beforeConfigs,
      proposedConfigs,
      doorTreatments: draftTreatments,
    };
  }, [
    activeRevisionFromDb,
    draftReason,
    draftAffectedIds,
    draftProposedConfigs,
    draftTreatments,
    order.doors,
  ]);

  const isDraftEditable = Boolean(
    liveRevision && liveRevision.status === "DRAFT" && roleMeta.canCreateAndEditDraft
  );
  const canEditProductionPlans = Boolean(
    liveRevision &&
      (liveRevision.status === "SUBMITTED" || liveRevision.status === "TECH_EVALUATION") &&
      roleMeta.canEvaluateProduction
  );

  // Derived Single-Source-of-Truth evaluations
  const priceImpact = useMemo(
    () =>
      liveRevision
        ? calculateRevisionPriceImpact(
            order,
            liveRevision.affectedDoorIds,
            liveRevision.beforeConfigs,
            liveRevision.proposedConfigs
          )
        : null,
    [order, liveRevision]
  );

  const materialImpact = useMemo(
    () =>
      liveRevision
        ? calculateRevisionBomAndInventoryImpact(
            order,
            liveRevision.affectedDoorIds,
            liveRevision.beforeConfigs,
            liveRevision.proposedConfigs
          )
        : null,
    [order, liveRevision]
  );

  const productionImpact = useMemo(
    () =>
      liveRevision && materialImpact
        ? evaluateProductionImpactPerDoor(
            order,
            liveRevision.affectedDoorIds,
            liveRevision.beforeConfigs,
            liveRevision.proposedConfigs,
            liveRevision.doorTreatments,
            materialImpact
          )
        : null,
    [order, liveRevision, materialImpact]
  );

  const validationItems = useMemo(() => {
    if (!liveRevision || !priceImpact || !materialImpact || !productionImpact) return [];
    return validateRevisionComprehensive({
      order,
      revision: liveRevision,
      priceImpact,
      materialImpact,
      productionImpact,
      checkProductionPlans: liveRevision.status !== "DRAFT",
    });
  }, [order, liveRevision, priceImpact, materialImpact, productionImpact]);

  const blockingValidationCount = validationItems.filter(
    (v) => v.severity === "blocking"
  ).length;

  const focusedDoor =
    order.doors.find((d) => d.doorId === focusedDoorId) ?? order.doors[0];
  const focusedBeforeCfg =
    (liveRevision && focusedDoor && liveRevision.beforeConfigs[focusedDoor.doorId]) ||
    focusedDoor?.configuration;
  const focusedAfterCfg =
    (liveRevision && focusedDoor && liveRevision.proposedConfigs[focusedDoor.doorId]) ||
    focusedBeforeCfg;
  const focusedDiffs = useMemo(
    () =>
      focusedBeforeCfg && focusedAfterCfg
        ? detectConfigurationDiffs(focusedBeforeCfg, focusedAfterCfg)
        : [],
    [focusedBeforeCfg, focusedAfterCfg]
  );

  const switchOrderContext = async (targetOrderCode: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/revisions?orderId=${encodeURIComponent(targetOrderCode)}&role=${role}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as RevisionsWorkspaceResponse & { error?: string };
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "تعذر تحميل بيانات الطلب." });
        return;
      }
      setWorkspace(data);
      setApprovedSuccessRevCode(null);
      setComparePair(null);
      setSelectedRevCode(
        data.revisions[data.revisions.length - 1]?.revisionCode ?? null
      );
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; activeRevision?: EngineeringRevisionDto }> => {
    setBusy(true);
    try {
      const res = await fetch("/api/revisions/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, role, orderCode: payload.orderCode ?? order.orderCode }),
      });
      const data = (await res.json()) as {
        workspace?: RevisionsWorkspaceResponse;
        activeRevision?: EngineeringRevisionDto;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "تعذر تنفيذ الإجراء." });
        return { ok: false };
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
      }
      if (data.activeRevision) {
        setSelectedRevCode(data.activeRevision.revisionCode);
      }
      setToast({ kind: "success", text: data.messageAr ?? "تم تنفيذ الإجراء بنجاح." });
      return { ok: true, activeRevision: data.activeRevision };
    } catch {
      setToast({ kind: "error", text: "خطأ في الاتصال بالخادم." });
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const handlePatchConfig = (patch: Partial<DoorConfiguration>) => {
    if (!isDraftEditable || !focusedDoor) return;
    const targets = applyToAllSelected ? draftAffectedIds : [focusedDoor.doorId];
    setDraftProposedConfigs((prev) => {
      const next = { ...prev };
      for (const id of targets) {
        const doorObj = order.doors.find((d) => d.doorId === id);
        const current = next[id] ?? liveRevision?.beforeConfigs[id] ?? doorObj?.configuration;
        if (current) {
          next[id] = { ...current, ...patch };
        }
      }
      return next;
    });
  };

  const handleExportRevisionJson = (rev: EngineeringRevisionDto) => {
    if (!priceImpact || !materialImpact || !productionImpact) return;
    const payload = buildRevisionExportJson({
      order,
      revision: rev,
      priceImpact,
      materialImpact,
      productionImpact,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-revision-${order.orderCode}-${rev.revisionCode}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast({
      kind: "success",
      text: `تم تصدير المراجعة ${rev.revisionCode} بصيغة JSON.`,
    });
  };

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const approvedSuccessRev = approvedSuccessRevCode
    ? workspace.revisions.find((r) => r.revisionCode === approvedSuccessRevCode) ?? null
    : null;

  return (
    <SindeanAppShell
      activeNavId="revisions"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      themeToggleTestId="revisions-theme-toggle"
      breadcrumbs={[
        { label: "الطلبات", href: "/orders" },
        { label: order.orderCode, href: `/orders/${encodeURIComponent(order.orderCode)}`, mono: true },
        { label: "مراجعات المواصفات" },
      ]}
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "revision-role-switcher",
        ariaLabel: "تبديل الدور",
        onChange: (next) => setRole(next as RevisionRoleKey),
        options: [
          {
            value: "coordinator",
            labelAr: `الدور: ${REVISION_ROLE_META.coordinator.titleAr}`,
            shortLabelAr: REVISION_ROLE_META.coordinator.titleAr,
            actorName: REVISION_ROLE_META.coordinator.actorName,
          },
          {
            value: "production_manager",
            labelAr: `الدور: ${REVISION_ROLE_META.production_manager.titleAr}`,
            shortLabelAr: REVISION_ROLE_META.production_manager.titleAr,
            actorName: REVISION_ROLE_META.production_manager.actorName,
          },
          {
            value: "factory_manager",
            labelAr: `الدور: ${REVISION_ROLE_META.factory_manager.titleAr}`,
            shortLabelAr: REVISION_ROLE_META.factory_manager.titleAr,
            actorName: REVISION_ROLE_META.factory_manager.actorName,
          },
        ],
      }}
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={toast?.kind === "error" ? "error" : "success"}
          testId="revisions-toast"
          onClose={() => setToast(null)}
        />
      }
    >
      {/* Main Workspace */}
      <main className="mx-auto w-full max-w-[1640px] flex-1 space-y-4 p-4 sm:p-6">
          {/* Order & Active Revision Executive Header (Unified SindeanPageHeader) */}
          <SindeanPageHeader
            data-testid="revision-executive-header"
            title={
              <span className="inline-flex items-center gap-2">
                <GitBranch className="h-5 w-5 text-[#0E6B4E] dark:text-emerald-400" />
                <span dir="ltr" data-testid="ecm-order-code" className="font-mono">
                  {order.orderCode}
                </span>
              </span>
            }
            badges={
              <>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${ORDER_STATUS_META[order.orderStatus].badgeClass}`}
                >
                  حالة الطلب: {ORDER_STATUS_META[order.orderStatus].labelAr}
                </span>
                <span
                  data-testid="ecm-active-spec-badge"
                  className="rounded-full border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-2.5 py-0.5 font-mono text-xs font-black text-[#0E6B4E] dark:text-emerald-300"
                >
                  النسخة السارية: {order.activeSpecVersion}
                </span>
                {liveRevision && (
                  <span
                    data-testid="active-revision-status-badge"
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-extrabold ${REVISION_LIFECYCLE_META[liveRevision.status].badgeClass}`}
                  >
                    {liveRevision.revisionCode} ·{" "}
                    {REVISION_LIFECYCLE_META[liveRevision.status].labelAr}
                  </span>
                )}
              </>
            }
            description={
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                <strong className="text-[#171412] dark:text-stone-100">
                  العميل: {order.customer.name}
                </strong>
                <span>المدينة: {order.customer.city}</span>
                <span>
                  الإجمالي المعتمد حالياً:{" "}
                  <strong dir="ltr" className="font-mono">
                    {formatSarFromHalala(order.approvedTotalHalala)}
                  </strong>
                </span>
                <span>الأبواب: {order.doors.length} وحدة</span>
              </span>
            }
            actions={
              <>
                <select
                  value={order.orderCode}
                  disabled={busy}
                  data-testid="revision-order-switcher"
                  aria-label="اختيار الطلب"
                  onChange={(e) => void switchOrderContext(e.target.value)}
                  className={`h-9 max-w-[260px] truncate rounded-xl border px-2.5 text-xs font-extrabold sm:max-w-[290px] ${inputCls}`}
                >
                  {workspace.availableOrders.map((o) => (
                    <option key={o.orderCode} value={o.orderCode}>
                      {o.orderCode} ({o.activeSpecVersion} · {o.revisionsCount} مراجعة)
                    </option>
                  ))}
                </select>

                {roleMeta.canCreateAndEditDraft && (
                  <button
                    type="button"
                    data-testid="open-new-revision-btn"
                    onClick={() => setCreateModalOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#0a553d] cursor-pointer"
                  >
                    <PlusCircle className="h-4 w-4" />
                    <span>فتح مراجعة جديدة</span>
                  </button>
                )}

                <Link
                  href={`/orders/${encodeURIComponent(order.orderCode)}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-[#0E6B4E]" />
                  <span>تفاصيل الطلب (06)</span>
                </Link>

                <Link
                  href={buildDocumentsCenterUrl({
                    orderId: order.orderCode,
                    doc: "work_order",
                    spec: order.activeSpecVersion,
                  })}
                  data-testid="revisions-open-documents-link"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-3 text-xs font-extrabold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>المستندات (09)</span>
                </Link>

                <button
                  type="button"
                  data-testid="open-revision-import-btn"
                  title="استيراد JSON"
                  aria-label="استيراد JSON"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                >
                  <FileJson className="h-3.5 w-3.5 text-[#B87A3D]" />
                  <span className="hidden xl:inline">استيراد JSON</span>
                </button>

                <button
                  type="button"
                  data-testid="reset-revisions-demo-btn"
                  title="إعادة التعيين"
                  aria-label="إعادة التعيين"
                  disabled={busy}
                  onClick={async () => {
                    const res = await runAction({ action: "RESET_REVISIONS_DEMO" });
                    if (res.ok) {
                      setApprovedSuccessRevCode(null);
                      setComparePair(null);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">إعادة التعيين</span>
                </button>
              </>
            }
          />

          {/* Approval Success View OR Full Engineering Change Management Workspace */}
          {approvedSuccessRev ? (
            <RevisionApprovalSuccessView
              order={order}
              revision={approvedSuccessRev}
              darkMode={darkMode}
              onExportJson={() => handleExportRevisionJson(approvedSuccessRev)}
              onBackToTimeline={() => setApprovedSuccessRevCode(null)}
            />
          ) : (
            <>
              {/* Historical Revisions Timeline & Historical R01 vs R02 Compare */}
              <RevisionsTimelineSection
                order={order}
                revisions={workspace.revisions}
                selectedRevisionCode={selectedRevCode}
                comparePair={comparePair}
                darkMode={darkMode}
                onSelectRevision={(code) => setSelectedRevCode(code)}
                onSetComparePair={setComparePair}
              />

              {/* Active Revision Workbench */}
              {liveRevision && priceImpact && materialImpact && productionImpact && focusedDoor && focusedBeforeCfg && focusedAfterCfg ? (
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px] xl:items-start">
                  {/* Main Engineering Workbench */}
                  <div className="min-w-0 space-y-4">
                    {/* Unified Validation Banner */}
                    {validationItems.length > 0 && (
                      <section
                        data-testid="revision-validation-panel"
                        className={`space-y-2 rounded-3xl border p-4 shadow-sm ${cardCls}`}
                      >
                        <div className="flex items-center justify-between text-xs font-black">
                          <span>نتائج محرك التحقق الموحد ({validationItems.length})</span>
                          <span
                            data-testid="rev-blocking-count"
                            className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-900"
                          >
                            موانع: {blockingValidationCount}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {validationItems.map((v) => (
                            <div
                              key={v.id}
                              data-testid={`rev-val-${v.id}`}
                              className={`flex items-start gap-2 rounded-2xl border p-2.5 text-xs ${
                                v.severity === "blocking"
                                  ? "border-rose-400 bg-rose-50 text-rose-950"
                                  : v.severity === "warning"
                                    ? "border-amber-300 bg-amber-50 text-amber-950"
                                    : "border-sky-300 bg-sky-50 text-sky-950"
                              }`}
                            >
                              {v.severity === "blocking" ? (
                                <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                              ) : v.severity === "warning" ? (
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                              ) : (
                                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                              )}
                              <div>
                                <div className="font-black">{v.titleAr}</div>
                                <div className="text-[11px]">{v.reasonAr} — {v.suggestionAr}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Before / After Scaled SVG Comparison */}
                    <BeforeAfterDoorSvgCompare
                      doorId={focusedDoor.doorId}
                      beforeConfig={focusedBeforeCfg}
                      afterConfig={focusedAfterCfg}
                      beforeLabelAr={`المعتمدة (${liveRevision.baseSpecVersion})`}
                      afterLabelAr={`المقترحة (${liveRevision.revisionCode})`}
                      diffs={focusedDiffs}
                      highlightedZone={highlightedZone}
                      darkMode={darkMode}
                    />

                    {/* Door Selector + Screen 03 Config Editor + Diff Table */}
                    <RevisionDoorSelectorAndEditor
                      doors={order.doors}
                      affectedDoorIds={draftAffectedIds}
                      focusedDoorId={focusedDoor.doorId}
                      beforeConfig={focusedBeforeCfg}
                      afterConfig={focusedAfterCfg}
                      diffs={focusedDiffs}
                      editable={isDraftEditable}
                      reasonAr={draftReason}
                      applyToAllSelected={applyToAllSelected}
                      darkMode={darkMode}
                      busy={busy}
                      onToggleDoorSelection={(doorId) => {
                        if (!isDraftEditable) return;
                        setDraftAffectedIds((prev) =>
                          prev.includes(doorId)
                            ? prev.filter((id) => id !== doorId)
                            : [...prev, doorId]
                        );
                        setFocusedDoorId(doorId);
                      }}
                      onSelectLineDoors={(lineId) => {
                        if (!isDraftEditable) return;
                        const lineDoors = order.doors
                          .filter((d) => d.lineId === lineId)
                          .map((d) => d.doorId);
                        setDraftAffectedIds(lineDoors);
                        if (lineDoors[0]) setFocusedDoorId(lineDoors[0]);
                      }}
                      onClearDoorSelection={() => isDraftEditable && setDraftAffectedIds([])}
                      onFocusDoor={(id) => setFocusedDoorId(id)}
                      onToggleApplyToAll={setApplyToAllSelected}
                      onReasonChange={setDraftReason}
                      onPatchConfig={handlePatchConfig}
                      onResetProposedToApproved={() => {
                        if (!isDraftEditable) return;
                        setDraftProposedConfigs({ ...liveRevision.beforeConfigs });
                      }}
                      onSaveDraft={async () => {
                        await runAction({
                          action: "UPDATE_DRAFT_REVISION",
                          revisionCode: liveRevision.revisionCode,
                          reasonAr: draftReason,
                          affectedDoorIds: draftAffectedIds,
                          proposedConfigs: draftProposedConfigs,
                        });
                      }}
                      onHighlightZone={setHighlightedZone}
                    />

                    {/* Price + BOM/Inventory + Production Impact & Per-Door Treatment Plans */}
                    <RevisionImpactAnalysisPanel
                      revision={liveRevision}
                      role={role}
                      priceImpact={priceImpact}
                      materialImpact={materialImpact}
                      productionImpact={productionImpact}
                      treatments={draftTreatments}
                      canEditProductionPlans={canEditProductionPlans}
                      canConfirmCustomerAck={
                        roleMeta.canConfirmCustomerAck &&
                        liveRevision.status !== "APPROVED" &&
                        liveRevision.status !== "REJECTED"
                      }
                      darkMode={darkMode}
                      busy={busy}
                      onTreatmentChange={(doorId, patch) => {
                        setDraftTreatments((prev) => ({
                          ...prev,
                          [doorId]: {
                            doorId,
                            decision: prev[doorId]?.decision ?? "",
                            restartStation: prev[doorId]?.restartStation ?? null,
                            decisionReasonAr: prev[doorId]?.decisionReasonAr ?? "",
                            specialActionAr: prev[doorId]?.specialActionAr ?? null,
                            ...patch,
                          },
                        }));
                      }}
                      onSaveProductionEval={async (advanceToManager) => {
                        await runAction({
                          action: "SAVE_PRODUCTION_EVALUATION",
                          revisionCode: liveRevision.revisionCode,
                          doorTreatments: draftTreatments,
                          advanceToManager,
                        });
                      }}
                      onConfirmCustomerAck={async () => {
                        await runAction({
                          action: "CONFIRM_CUSTOMER_ACK",
                          revisionCode: liveRevision.revisionCode,
                        });
                      }}
                    />
                  </div>

                  {/* Sticky Decision Panel (Right/Left Column) */}
                  <aside
                    data-testid="revision-decision-panel"
                    className={`space-y-4 rounded-3xl border p-4 shadow-sm xl:sticky xl:top-3 ${cardCls}`}
                  >
                    <div className="border-b border-stone-200 pb-3 dark:border-stone-800">
                      <h2 className="text-sm font-black">لوحة قرار المراجعة ({liveRevision.revisionCode})</h2>
                      <p className="text-[11px] text-stone-500">
                        الدور النشط: <strong>{roleMeta.titleAr}</strong> ({roleMeta.actorName})
                      </p>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-stone-500">الحالة</span>
                        <strong>{REVISION_LIFECYCLE_META[liveRevision.status].labelAr}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">الأبواب المتأثرة</span>
                        <strong>{liveRevision.affectedDoorIds.length} باب</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">فرق السعر شامل الضريبة</span>
                        <strong dir="ltr" className="font-mono text-[#0E6B4E]">
                          {priceImpact.totalDeltaInclVatHalala > 0 ? "+" : ""}
                          {formatSarFromHalala(priceImpact.totalDeltaInclVatHalala)}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">أبواب إعادة العمل</span>
                        <strong className="text-rose-600">{productionImpact.reworkDoorsCount}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">المخزون الإضافي</span>
                        <strong>{materialImpact.hasShortage ? "يوجد نقص" : "متاح"}</strong>
                      </div>
                    </div>

                    {/* Contextual Workflow Actions per Role & Status */}
                    <div className="space-y-2 border-t border-stone-200 pt-3 dark:border-stone-800">
                      {/* Submit Draft (Coordinator / Factory Manager) */}
                      {liveRevision.status === "DRAFT" && roleMeta.canSubmitRevision && (
                        <button
                          type="button"
                          data-testid="submit-revision-btn"
                          disabled={busy || blockingValidationCount > 0}
                          onClick={async () => {
                            await runAction({
                              action: "SUBMIT_REVISION",
                              revisionCode: liveRevision.revisionCode,
                              reasonAr: draftReason,
                              affectedDoorIds: draftAffectedIds,
                              proposedConfigs: draftProposedConfigs,
                            });
                          }}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Send className="h-4 w-4" />
                          <span>تقديم المراجعة للتقييم الفني</span>
                        </button>
                      )}

                      {/* Factory Manager Final Decision Controls */}
                      {roleMeta.canApproveOrReject &&
                        liveRevision.status !== "DRAFT" &&
                        liveRevision.status !== "APPROVED" &&
                        liveRevision.status !== "REJECTED" &&
                        liveRevision.status !== "CANCELLED" && (
                          <>
                            <button
                              type="button"
                              data-testid="open-approve-revision-modal-btn"
                              disabled={busy || blockingValidationCount > 0}
                              onClick={() => setApproveModalOpen(true)}
                              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-black text-white hover:bg-[#0a553d] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <ShieldCheck className="h-4 w-4" />
                              <span>اعتماد المراجعة</span>
                            </button>

                            <button
                              type="button"
                              data-testid="open-return-revision-modal-btn"
                              disabled={busy}
                              onClick={() => setReturnModalOpen(true)}
                              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-4 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>إعادة للاستكمال / التصحيح</span>
                            </button>

                            <button
                              type="button"
                              data-testid="open-reject-revision-modal-btn"
                              disabled={busy}
                              onClick={() => setRejectModalOpen(true)}
                              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400 bg-rose-50 px-4 py-2 text-xs font-extrabold text-rose-900 hover:bg-rose-100"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>رفض المراجعة</span>
                            </button>
                          </>
                        )}

                      {/* Duplicate Approval Guard Test Button on Approved Revisions (Scenario 12) */}
                      {liveRevision.status === "APPROVED" && roleMeta.canApproveOrReject && (
                        <button
                          type="button"
                          data-testid="test-duplicate-rev-approve-btn"
                          disabled={busy}
                          onClick={() =>
                            void runAction({
                              action: "APPROVE_REVISION",
                              revisionCode: liveRevision.revisionCode,
                              managerAcknowledged: true,
                            })
                          }
                          className="w-full rounded-xl border border-stone-300 px-3 py-2 text-[11px] font-bold text-stone-500 hover:border-rose-400 hover:text-rose-700 dark:border-stone-700"
                        >
                          اختبار منع تكرار الاعتماد (السيناريو 12)
                        </button>
                      )}

                      {/* Export Revision JSON */}
                      <button
                        type="button"
                        data-testid="export-revision-json-btn"
                        onClick={() => handleExportRevisionJson(liveRevision)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3 py-2 text-xs font-extrabold text-[#9A6027] dark:text-[#E5B176]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>تصدير المراجعة JSON</span>
                      </button>
                    </div>

                    {/* Audit Trail Compact */}
                    <div className="space-y-1.5 border-t border-stone-200 pt-3 text-[11px] dark:border-stone-800">
                      <div className="font-black">سجل أحداث المراجعة ({liveRevision.auditEvents.length})</div>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto">
                        {liveRevision.auditEvents.map((ev) => (
                          <div
                            key={ev.eventId}
                            className="rounded-xl border border-stone-200/80 p-2 dark:border-stone-800"
                          >
                            <div className="font-bold">{ev.actionAr}</div>
                            <div className="text-[10px] text-stone-500">
                              {ev.actorName} ({ev.actorRoleAr})
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </aside>
                </div>
              ) : (
                <div className={`rounded-3xl border p-8 text-center text-xs text-stone-500 ${cardCls}`}>
                  لا توجد مراجعة محددة حالياً — اضغط «فتح مراجعة جديدة» أعلاه للبدء بإنشاء R01.
                </div>
              )}
            </>
          )}
        </main>

      {/* All Action Modals */}
      <RevisionActionModals
        order={order}
        revision={liveRevision}
        priceImpact={priceImpact}
        materialImpact={materialImpact}
        productionImpact={productionImpact}
        darkMode={darkMode}
        busy={busy}
        createOpen={createModalOpen}
        approveOpen={approveModalOpen}
        rejectOpen={rejectModalOpen}
        returnOpen={returnModalOpen}
        importOpen={importModalOpen}
        onCloseAll={() => {
          setCreateModalOpen(false);
          setApproveModalOpen(false);
          setRejectModalOpen(false);
          setReturnModalOpen(false);
          setImportModalOpen(false);
        }}
        onCreateRevision={async (p) => {
          const res = await runAction({ action: "CREATE_DRAFT_REVISION", ...p });
          if (res.ok) setCreateModalOpen(false);
        }}
        onApproveRevision={async (p) => {
          if (!liveRevision) return;
          const res = await runAction({
            action: "APPROVE_REVISION",
            revisionCode: liveRevision.revisionCode,
            ...p,
          });
          if (res.ok) {
            setApproveModalOpen(false);
            setApprovedSuccessRevCode(liveRevision.revisionCode);
          }
        }}
        onRejectRevision={async (reasonAr) => {
          if (!liveRevision) return;
          const res = await runAction({
            action: "REJECT_REVISION",
            revisionCode: liveRevision.revisionCode,
            reasonAr,
          });
          if (res.ok) setRejectModalOpen(false);
        }}
        onReturnRevision={async (noteAr) => {
          if (!liveRevision) return;
          const res = await runAction({
            action: "RETURN_REVISION",
            revisionCode: liveRevision.revisionCode,
            noteAr,
          });
          if (res.ok) setReturnModalOpen(false);
        }}
        onImportOrderJson={async (rawJson) => {
          const res = await runAction({ action: "IMPORT_ORDER_JSON", rawJson });
          if (res.ok) setImportModalOpen(false);
        }}
      />
    </SindeanAppShell>
  );
}
