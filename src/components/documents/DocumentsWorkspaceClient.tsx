"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Contrast,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Maximize2,
  PackageCheck,
  Printer,
  QrCode,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import { SindeanPageHeader, SindeanToast } from "@/components/ui";
import {
  DOCUMENT_ROLE_META,
  DOCUMENT_STATUS_META,
  DOCUMENT_TAB_META,
  LABEL_SIZE_PRESETS,
} from "@/domain/documents/config";
import {
  computeDocumentStatus,
  computeLabelPrintPlan,
} from "@/domain/documents/engine";
import type {
  DocumentRoleKey,
  DocumentTabKey,
  DocumentWorkspaceResponse,
  LabelPrintMode,
  LabelSizeKey,
} from "@/domain/documents/types";
import { AccountStatementPrintDocument } from "./AccountStatementPrintDocument";
import {
  DeliveryPermitModal,
  ImportJsonModal,
  QrInspectorModal,
} from "./DocumentsModals";
import { DocumentsSettingsSidebar } from "./DocumentsSettingsSidebar";
import { MaterialIssuePrintDocument } from "./MaterialIssuePrintDocument";
import { QrLabelsPrintDocument } from "./QrLabelsPrintDocument";
import { WorkOrderPrintDocument } from "./WorkOrderPrintDocument";

interface DocumentsWorkspaceClientProps {
  initialWorkspace: DocumentWorkspaceResponse;
  initialTab?: DocumentTabKey;
  initialSpec?: string | null;
}

const TAB_ORDER: DocumentTabKey[] = [
  "work_order",
  "qr_labels",
  "material_issue",
  "account_statement",
];

function getTabIcon(tab: DocumentTabKey) {
  if (tab === "work_order") return FileText;
  if (tab === "qr_labels") return QrCode;
  if (tab === "material_issue") return PackageCheck;
  return FileSpreadsheet;
}

export function DocumentsWorkspaceClient({
  initialWorkspace,
  initialTab,
  initialSpec,
}: DocumentsWorkspaceClientProps) {
  const [workspace, setWorkspace] = useState<DocumentWorkspaceResponse>(initialWorkspace);
  const [activeRole, setActiveRole] = useState<DocumentRoleKey>(
    initialWorkspace.activeRole
  );
  const [activeTab, setActiveTab] = useState<DocumentTabKey>(() => {
    const allowed = DOCUMENT_ROLE_META[initialWorkspace.activeRole].allowedTabs;
    if (initialTab && allowed.includes(initialTab)) return initialTab;
    return DOCUMENT_ROLE_META[initialWorkspace.activeRole].defaultTab;
  });
  const [selectedSpecVersion, setSelectedSpecVersion] = useState<string>(() => {
    if (
      initialSpec &&
      initialWorkspace.activeOrder.snapshots.some(
        (s) => s.specVersion === initialSpec || s.revisionCode === initialSpec
      )
    ) {
      const found = initialWorkspace.activeOrder.snapshots.find(
        (s) => s.specVersion === initialSpec || s.revisionCode === initialSpec
      );
      return found?.specVersion ?? initialWorkspace.activeOrder.currentSpecVersion;
    }
    return initialWorkspace.activeOrder.currentSpecVersion;
  });

  // Print & Preview Controls
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [bwSimulation, setBwSimulation] = useState<boolean>(false);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [settingsDrawerOpen, setSettingsDrawerOpen] = useState<boolean>(false);

  // Label settings (persisted lightly in localStorage safely)
  const [labelSize, setLabelSize] = useState<LabelSizeKey>("70x40");
  const [labelPrintMode, setLabelPrintMode] = useState<LabelPrintMode>("a4_sheet");
  const [copiesPerLabel, setCopiesPerLabel] = useState<number>(1);
  const [selectedDoorIds, setSelectedDoorIds] = useState<string[]>(() => {
    const snap =
      initialWorkspace.activeOrder.snapshots.find((s) => s.isCurrent) ??
      initialWorkspace.activeOrder.snapshots[0];
    return snap ? snap.doors.map((d) => d.doorId) : [];
  });
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);

  // Modals & notifications
  const [deliveryModalOpen, setDeliveryModalOpen] = useState<boolean>(false);
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const [inspectedQr, setInspectedQr] = useState<{
    payload: string;
    titleAr: string;
    svg: string | null;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [toast, setToast] = useState<{ kind: "success" | "warn" | "error"; text: string } | null>(
    null
  );

  // Restore lightweight print preferences from localStorage safely
  useEffect(() => {
    try {
      const savedSize = window.localStorage.getItem("sindean_doc_label_size");
      if (savedSize === "50x30" || savedSize === "70x40" || savedSize === "100x50") {
        setLabelSize(savedSize);
      }
      const savedMode = window.localStorage.getItem("sindean_doc_print_mode");
      if (savedMode === "a4_sheet" || savedMode === "thermal_roll") {
        setLabelPrintMode(savedMode);
      }
    } catch {
      // Ignore storage unavailable
    }
  }, []);

  const handleLabelSizeChange = (size: LabelSizeKey) => {
    setLabelSize(size);
    try {
      window.localStorage.setItem("sindean_doc_label_size", size);
    } catch {
      // Ignore
    }
  };

  const handleLabelModeChange = (mode: LabelPrintMode) => {
    setLabelPrintMode(mode);
    try {
      window.localStorage.setItem("sindean_doc_print_mode", mode);
    } catch {
      // Ignore
    }
  };

  const showToast = useCallback(
    (kind: "success" | "warn" | "error", text: string) => {
      setToast({ kind, text });
    },
    []
  );

  const order = workspace.activeOrder;
  const rolePerm = DOCUMENT_ROLE_META[activeRole];

  const activeSnapshot = useMemo(() => {
    return (
      order.snapshots.find((s) => s.specVersion === selectedSpecVersion) ??
      order.snapshots.find((s) => s.isCurrent) ??
      order.snapshots[0]!
    );
  }, [order.snapshots, selectedSpecVersion]);

  const docStatusKey = useMemo(
    () => computeDocumentStatus(activeTab, activeSnapshot, order.completeness),
    [activeTab, activeSnapshot, order.completeness]
  );

  const labelPlan = useMemo(
    () =>
      computeLabelPrintPlan(
        activeSnapshot.doors,
        selectedDoorIds,
        copiesPerLabel,
        labelSize,
        labelPrintMode
      ),
    [activeSnapshot.doors, selectedDoorIds, copiesPerLabel, labelSize, labelPrintMode]
  );

  // Sync door selection when order or snapshot doors change
  const syncSelectionForOrder = useCallback((nextWs: DocumentWorkspaceResponse) => {
    const nextSnap =
      nextWs.activeOrder.snapshots.find((s) => s.isCurrent) ??
      nextWs.activeOrder.snapshots[0];
    setSelectedSpecVersion(nextSnap?.specVersion ?? nextWs.activeOrder.currentSpecVersion);
    setSelectedDoorIds(nextSnap ? nextSnap.doors.map((d) => d.doorId) : []);
    setSelectedLineIds([]);
  }, []);

  const fetchWorkspace = useCallback(
    async (nextOrderCode: string, nextRole: DocumentRoleKey) => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/documents?orderId=${encodeURIComponent(nextOrderCode)}&role=${encodeURIComponent(nextRole)}`,
          { cache: "no-store" }
        );
        if (!res.ok) throw new Error("Failed");
        const data = (await res.json()) as DocumentWorkspaceResponse;
        setWorkspace(data);
        setActiveRole(data.activeRole);
        syncSelectionForOrder(data);

        const nextAllowed = DOCUMENT_ROLE_META[data.activeRole].allowedTabs;
        setActiveTab((prev) =>
          nextAllowed.includes(prev)
            ? prev
            : DOCUMENT_ROLE_META[data.activeRole].defaultTab
        );
      } catch {
        showToast("error", "تعذر تحميل بيانات الطلب من قاعدة البيانات.");
      } finally {
        setLoading(false);
      }
    },
    [syncSelectionForOrder, showToast]
  );

  const handleOrderSwitch = (nextOrderCode: string) => {
    void fetchWorkspace(nextOrderCode, activeRole);
  };

  const handleRoleSwitch = (nextRole: DocumentRoleKey) => {
    void fetchWorkspace(order.orderCode, nextRole);
  };

  const handleToggleLineId = (lineId: string) => {
    const allIds = activeSnapshot.lines.map((l) => l.lineId);
    const current = selectedLineIds.length === 0 ? allIds : selectedLineIds;
    if (current.includes(lineId)) {
      const next = current.filter((id) => id !== lineId);
      setSelectedLineIds(next.length === 0 ? [lineId] : next);
    } else {
      const next = [...current, lineId];
      setSelectedLineIds(next.length === allIds.length ? [] : next);
    }
  };

  // Real browser print + honest PostgreSQL print-dialog open log (NEVER claims physical print succeeded!)
  const handlePrintCurrentDocument = async () => {
    const docRef =
      activeTab === "work_order"
        ? order.workOrderCode
        : activeTab === "qr_labels"
          ? `QR-${order.orderCode}`
          : activeTab === "material_issue"
            ? activeSnapshot.materialIssue.issueCode
            : order.accountStatement.statementCode;

    try {
      const res = await fetch("/api/documents/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "LOG_PRINT_OPEN",
          role: activeRole,
          orderCode: order.orderCode,
          documentType: activeTab,
          documentRef: docRef,
          specVersion: activeSnapshot.specVersion,
          labelSizeMm: activeTab === "qr_labels" ? LABEL_SIZE_PRESETS[labelSize].shortLabelAr : null,
          printMode: activeTab === "qr_labels" ? labelPrintMode : null,
          selectedDoorCount: activeTab === "qr_labels" ? labelPlan.totalLabels : null,
          copiesPerLabel: activeTab === "qr_labels" ? copiesPerLabel : null,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok: boolean;
          messageAr: string;
          workspace: DocumentWorkspaceResponse;
        };
        setWorkspace(data.workspace);
        showToast("success", data.messageAr);
      }
    } catch {
      // Do not block browser printing if logging fails
    }

    if (typeof window !== "undefined" && typeof window.print === "function") {
      window.print();
    }
  };

  const handleImportJson = async (rawJson: string, sourceLabel: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/documents/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "IMPORT_ORDER_JSON",
          role: activeRole,
          orderCode: order.orderCode,
          rawJson,
          sourceLabel,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        messageAr: string;
        warningsAr?: string[];
        workspace?: DocumentWorkspaceResponse;
      };
      if (!data.ok || !data.workspace) {
        showToast("error", data.messageAr);
        return;
      }
      setWorkspace(data.workspace);
      syncSelectionForOrder(data.workspace);
      setImportModalOpen(false);
      showToast(
        data.warningsAr && data.warningsAr.length > 0 ? "warn" : "success",
        data.messageAr
      );
    } catch {
      showToast("error", "حدث خطأ أثناء استيراد ملف JSON.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetDemo = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/documents/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESET_DOCUMENTS_DEMO",
          role: activeRole,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          messageAr: string;
          workspace: DocumentWorkspaceResponse;
        };
        setWorkspace(data.workspace);
        syncSelectionForOrder(data.workspace);
        showToast("success", data.messageAr);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleExportJson = () => {
    try {
      const exportPayload = {
        ...order,
        orderQrSvg: undefined,
        snapshots: order.snapshots.map((s) => ({
          ...s,
          doors: s.doors.map((d) => ({ ...d, qrSvg: undefined })),
        })),
      };
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sindean-${order.orderCode}-${activeSnapshot.specVersion}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("success", `تم تصدير حزمة JSON للطلب ${order.orderCode}.`);
    } catch {
      showToast("error", "تعذر تصدير ملف JSON في هذا المتصفح.");
    }
  };

  // Keyboard shortcuts (guarded for JSDOM safety!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        typeof target.tagName === "string" &&
        ["input", "textarea", "select"].includes(target.tagName.toLowerCase())
      ) {
        return;
      }
      if (e.key === "Escape") {
        setSettingsDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const panelCls = darkMode
    ? "border-stone-800 bg-[#1B1815]"
    : "border-[#E3D9CB] bg-white";
  const subtleTextCls = darkMode ? "text-stone-400" : "text-[#5C534B]";

  const statusMeta = DOCUMENT_STATUS_META[docStatusKey];

  return (
    <SindeanAppShell
      activeNavId="documents"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[
        { label: "الطلبات", href: "/orders" },
        { label: order.orderCode, href: `/orders/${order.orderCode}`, mono: true },
        { label: "المستندات وملصقات QR" },
      ]}
      sidebarFooterCard={
        <div className="rounded-xl border border-white/10 bg-[#221E1B] p-2.5 text-[11px] text-stone-300">
          <p className="font-bold text-[#D19A5E]">{rolePerm.titleAr}</p>
          <p className="mt-0.5 font-semibold text-white">{rolePerm.actorName}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-stone-400">
            {rolePerm.focusSummaryAr}
          </p>
        </div>
      }
      roleSwitcher={{
        value: activeRole,
        testId: "role-switcher",
        ariaLabel: "تبديل الدور",
        onChange: (next) => handleRoleSwitch(next as DocumentRoleKey),
        options: (Object.keys(DOCUMENT_ROLE_META) as DocumentRoleKey[]).map(
          (key) => ({
            value: key,
            labelAr: `${DOCUMENT_ROLE_META[key].titleAr} (${DOCUMENT_ROLE_META[key].actorName})`,
            shortLabelAr: DOCUMENT_ROLE_META[key].titleAr,
            actorName: DOCUMENT_ROLE_META[key].actorName,
          })
        ),
      }}
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={
            toast?.kind === "error"
              ? "error"
              : toast?.kind === "warn"
                ? "warn"
                : "success"
          }
          onClose={() => setToast(null)}
        />
      }
    >
      {/* Main Workspace Area */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-4 p-4 sm:p-6">
            {/* Document Center Header + Order & Snapshot Selectors (Unified SindeanPageHeader, hidden in print!) */}
            <SindeanPageHeader
              className="no-print"
              title="مركز المستندات والطباعة"
              badges={
                <span
                  data-testid="active-doc-status-badge"
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.labelAr}
                </span>
              }
              description={
                <>
                  {order.customer.name} • {order.orderStatusLabelAr} •{" "}
                  <strong>{activeSnapshot.doors.length}</strong> باباً • {order.sourceLabelAr}
                </>
              }
              actions={
                <>
                  <div className="flex flex-col">
                    <label
                      htmlFor="order-switcher"
                      className={`mb-0.5 text-[10px] font-bold ${subtleTextCls}`}
                    >
                      الطلب المرجعي / السيناريو
                    </label>
                    <select
                      id="order-switcher"
                      data-testid="order-switcher"
                      value={order.orderCode}
                      onChange={(e) => handleOrderSwitch(e.target.value)}
                      className={`h-9 rounded-xl border px-3 text-xs font-bold outline-none focus:border-[#0E6B4E] ${
                        darkMode
                          ? "border-stone-700 bg-stone-900 text-stone-100"
                          : "border-[#E6DDD1] bg-[#FAF8F5] text-[#171412]"
                      }`}
                    >
                      {workspace.availableOrders.map((opt) => (
                        <option key={opt.orderCode} value={opt.orderCode}>
                          {opt.orderCode} — {opt.scenarioBadgeAr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col">
                    <label
                      htmlFor="snapshot-switcher"
                      className={`mb-0.5 text-[10px] font-bold ${subtleTextCls}`}
                    >
                      اللقطة المعتمدة (Approved Snapshot)
                    </label>
                    <select
                      id="snapshot-switcher"
                      data-testid="snapshot-switcher"
                      value={activeSnapshot.specVersion}
                      onChange={(e) => {
                        const nextVer = e.target.value;
                        setSelectedSpecVersion(nextVer);
                        const found = order.snapshots.find((s) => s.specVersion === nextVer);
                        if (found) {
                          setSelectedDoorIds(found.doors.map((d) => d.doorId));
                        }
                      }}
                      className={`h-9 rounded-xl border px-3 text-xs font-bold outline-none focus:border-[#0E6B4E] ${
                        activeSnapshot.isHistorical
                          ? "border-amber-500 bg-amber-50 text-amber-950"
                          : darkMode
                            ? "border-stone-700 bg-stone-900 text-stone-100"
                            : "border-[#E6DDD1] bg-[#FAF8F5] text-[#171412]"
                      }`}
                    >
                      {order.snapshots.map((snap) => (
                        <option key={snap.specVersion} value={snap.specVersion}>
                          {snap.specVersion} / {snap.revisionCode}{" "}
                          {snap.isCurrent ? "(السارية الحالية)" : "(نسخة تاريخية)"}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Link
                    href={`/orders/${order.orderCode}`}
                    className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    تفاصيل الطلب
                  </Link>

                  <button
                    type="button"
                    onClick={handleResetDemo}
                    title="إعادة ضبط بيانات العرض"
                    aria-label="إعادة ضبط بيانات العرض"
                    className="mt-4 inline-flex h-9 items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">إعادة ضبط</span>
                  </button>
                </>
              }
              footer={
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                      activeSnapshot.isHistorical
                        ? "bg-amber-100 text-amber-950 dark:bg-amber-950/50 dark:text-amber-200"
                        : order.completeness.hasApprovedSpecs
                          ? "bg-emerald-100 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-200"
                          : "bg-rose-100 text-rose-950 dark:bg-rose-950/50 dark:text-rose-200"
                    }`}
                  >
                    {activeSnapshot.isHistorical ? (
                      <History className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {activeSnapshot.badgeLabelAr}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                      order.completeness.hasDoorIds
                        ? "bg-emerald-100 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-200"
                        : "bg-rose-100 text-rose-950 dark:bg-rose-950/50 dark:text-rose-200"
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    {order.completeness.hasDoorIds
                      ? `رموز QR فعلية (${activeSnapshot.doors.length}/${activeSnapshot.doors.length})`
                      : "معرفات الأبواب مفقودة"}
                  </span>

                  {activeSnapshot.materialIssue.hasShortage ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-950 dark:bg-rose-950/50 dark:text-rose-200">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      عجز مواد مرصود في أمر الصرف
                    </span>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setDeliveryModalOpen(true)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 transition cursor-pointer ${
                      order.deliveryPermit.eligible
                        ? "bg-[#0E6B4E] text-white"
                        : "bg-stone-200 text-stone-800 hover:bg-stone-300 dark:bg-stone-800 dark:text-stone-200"
                    }`}
                  >
                    {order.deliveryPermit.eligible ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    إذن التسليم:{" "}
                    {order.deliveryPermit.eligible
                      ? "مؤهل (100%)"
                      : `مقفل (${order.deliveryPermit.readyDoorCount}/${order.deliveryPermit.totalDoorCount} جاهز)`}
                  </button>
                </div>
              }
            />

            {/* 4 Main Document Tabs + Preview Action Toolbar (hidden in print!) */}
            <section className={`no-print rounded-2xl border p-3 shadow-xs ${panelCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* 4 Document Tabs (filtered by role permissions) */}
                <div
                  role="tablist"
                  aria-label="المستندات الأربعة"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {TAB_ORDER.map((tabKey) => {
                    const allowed = rolePerm.allowedTabs.includes(tabKey);
                    const meta = DOCUMENT_TAB_META[tabKey];
                    const Icon = getTabIcon(tabKey);
                    const isActive = activeTab === tabKey;

                    if (!allowed) {
                      return (
                        <button
                          key={tabKey}
                          type="button"
                          disabled
                          title="غير متاح لصلاحيات الدور الحالي"
                          className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-dashed border-stone-300 px-3 py-2 text-xs font-bold text-stone-400 dark:border-stone-700"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          {meta.labelAr}
                        </button>
                      );
                    }

                    return (
                      <button
                        key={tabKey}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        data-testid={`doc-tab-${tabKey}`}
                        onClick={() => setActiveTab(tabKey)}
                        className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                          isActive
                            ? "bg-[#171412] text-white shadow-xs dark:bg-[#B87A3D]"
                            : darkMode
                              ? "bg-stone-800/80 text-stone-200 hover:bg-stone-700"
                              : "bg-[#F2EDE6] text-[#171412] hover:bg-[#E6DDD1]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{meta.labelAr}</span>
                        {tabKey === "qr_labels" ? (
                          <span
                            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                              isActive
                                ? "bg-white/20 text-white"
                                : "bg-black/10 text-current"
                            }`}
                          >
                            {labelPlan.totalLabels}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* Preview Controls & Print CTA */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Zoom Controls (screen preview only — NEVER distorts print!) */}
                  <div
                    className={`inline-flex items-center rounded-xl border p-0.5 ${
                      darkMode ? "border-stone-700 bg-stone-900" : "border-stone-300 bg-[#FAF8F5]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.max(70, z - 10))}
                      aria-label="تصغير المعاينة"
                      className="rounded-lg p-1.5 hover:bg-black/10"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomPct(100)}
                      className="px-2 font-mono text-[11px] font-bold"
                      title="إعادة ضبط التكبير 100%"
                    >
                      {zoomPct}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.min(130, z + 10))}
                      aria-label="تكبير المعاينة"
                      className="rounded-lg p-1.5 hover:bg-black/10"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoomPct(85)}
                      title="ملاءمة عرض الصفحة"
                      aria-label="ملاءمة الصفحة"
                      className="rounded-lg p-1.5 hover:bg-black/10"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* B&W Print Preview Simulation */}
                  <button
                    type="button"
                    onClick={() => setBwSimulation((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                      bwSimulation
                        ? "border-black bg-black text-white"
                        : darkMode
                          ? "border-stone-700 bg-stone-800 text-stone-200"
                          : "border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
                    }`}
                    title="محاكاة طباعة أبيض وأسود للتحقق من وضوح التباين"
                  >
                    <Contrast className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">أبيض وأسود</span>
                  </button>

                  {/* Import & Export JSON */}
                  {rolePerm.canImportJson ? (
                    <button
                      type="button"
                      data-testid="open-import-json-btn"
                      onClick={() => setImportModalOpen(true)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                        darkMode
                          ? "border-stone-700 bg-stone-800 text-stone-200 hover:border-[#0E6B4E]"
                          : "border-stone-300 bg-white text-stone-800 hover:border-[#0E6B4E]"
                      }`}
                    >
                      <FileJson className="h-3.5 w-3.5 text-[#0E6B4E]" />
                      <span className="hidden md:inline">استيراد بيانات طلب معتمد JSON</span>
                      <span className="md:hidden">استيراد JSON</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleExportJson}
                    title="تصدير بيانات الطلب JSON"
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                      darkMode
                        ? "border-stone-700 bg-stone-800 text-stone-200"
                        : "border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden 2xl:inline">تصدير JSON</span>
                  </button>

                  {/* Tablet/Mobile Settings Drawer Toggle */}
                  <button
                    type="button"
                    data-testid="open-settings-drawer-btn"
                    onClick={() => setSettingsDrawerOpen(true)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold xl:hidden ${
                      darkMode
                        ? "border-stone-600 bg-stone-800 text-stone-100"
                        : "border-[#B87A3D] bg-amber-50 text-[#7B4C1F]"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    الإعدادات
                  </button>

                  {/* Real Browser Print Button (also supports browser "Save as PDF") */}
                  <button
                    type="button"
                    data-testid="print-active-document-btn"
                    disabled={loading}
                    onClick={handlePrintCurrentDocument}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-black text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Printer className="h-4 w-4" />
                    طباعة المستند الحالي
                  </button>
                </div>
              </div>
            </section>

            {/* Main 2-Column Stage: Large WYSIWYG Document Preview + Right Print Settings Panel */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              {/* Document Preview Stage (ONLY THIS ACTIVE DOCUMENT PRINTS!) */}
              <section
                aria-label="معاينة المستند النشط"
                className={`sindean-print-canvas min-w-0 overflow-x-auto rounded-2xl border p-4 sm:p-6 ${
                  darkMode
                    ? "border-stone-800 bg-[#120F0D]"
                    : "border-[#E6DDD1] bg-[#ECE6DC]"
                }`}
              >
                <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-stone-400">
                  <span>
                    المستند النشط للطباعة فقط:{" "}
                    <strong className="text-stone-900 dark:text-stone-100">
                      {DOCUMENT_TAB_META[activeTab].labelAr}
                    </strong>{" "}
                    • لحفظ نسخة PDF اختر «حفظ كـ PDF» من نافذة طباعة المتصفح.
                  </span>
                  <span className="font-mono">
                    {activeTab === "qr_labels"
                      ? `${labelPlan.totalLabels} ملصق • ${labelPlan.totalPages} صفحة`
                      : "مقاس الطباعة: A4"}
                  </span>
                </div>

                {/* Zoom Wrapper — automatically reset to scale(1) inside @media print! */}
                <div
                  className={`sindean-zoom-wrapper origin-top transition-transform duration-150 ${
                    bwSimulation ? "sindean-bw-sim" : ""
                  }`}
                  style={{
                    transform: zoomPct !== 100 ? `scale(${zoomPct / 100})` : undefined,
                  }}
                >
                  {activeTab === "work_order" ? (
                    <WorkOrderPrintDocument
                      order={order}
                      snapshot={activeSnapshot}
                      selectedLineIds={selectedLineIds}
                      onInspectQr={(payload, titleAr, svg) =>
                        setInspectedQr({ payload, titleAr, svg })
                      }
                    />
                  ) : null}

                  {activeTab === "qr_labels" ? (
                    <QrLabelsPrintDocument
                      order={order}
                      snapshot={activeSnapshot}
                      plan={labelPlan}
                      onInspectQr={(payload, titleAr, svg) =>
                        setInspectedQr({ payload, titleAr, svg })
                      }
                    />
                  ) : null}

                  {activeTab === "material_issue" ? (
                    <MaterialIssuePrintDocument order={order} snapshot={activeSnapshot} />
                  ) : null}

                  {activeTab === "account_statement" ? (
                    <AccountStatementPrintDocument
                      order={order}
                      snapshot={activeSnapshot}
                    />
                  ) : null}
                </div>
              </section>

              {/* Desktop Right Print Settings & Delivery Permit Panel (hidden in print!) */}
              <aside className="no-print hidden xl:block">
                <div className="sticky top-18">
                  <DocumentsSettingsSidebar
                    darkMode={darkMode}
                    activeRole={activeRole}
                    activeTab={activeTab}
                    order={order}
                    snapshot={activeSnapshot}
                    selectedLineIds={selectedLineIds}
                    onToggleLineId={handleToggleLineId}
                    onSelectAllLines={() => setSelectedLineIds([])}
                    labelSize={labelSize}
                    onChangeLabelSize={handleLabelSizeChange}
                    labelPrintMode={labelPrintMode}
                    onChangeLabelPrintMode={handleLabelModeChange}
                    copiesPerLabel={copiesPerLabel}
                    onChangeCopiesPerLabel={setCopiesPerLabel}
                    selectedDoorIds={selectedDoorIds}
                    onChangeSelectedDoorIds={setSelectedDoorIds}
                    labelPlan={labelPlan}
                    onOpenDeliveryModal={() => setDeliveryModalOpen(true)}
                    printLogs={workspace.printLogs}
                  />
                </div>
              </aside>
            </div>
          </main>

      {/* Tablet/Mobile Slide-Over Print Settings & Delivery Permit Drawer */}
      {settingsDrawerOpen ? (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs xl:hidden"
          onClick={() => setSettingsDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="لوحة إعدادات الطباعة والملصقات"
            onClick={(e) => e.stopPropagation()}
            className={`h-full w-full max-w-sm overflow-y-auto p-4 shadow-2xl ${
              darkMode ? "bg-[#171412] text-stone-100" : "bg-[#FAF8F5] text-[#171412]"
            }`}
          >
            <div className="mb-3 flex items-center justify-between border-b border-stone-200 pb-2.5 dark:border-stone-700">
              <h2 className="text-sm font-black">إعدادات الطباعة وإذن التسليم</h2>
              <button
                type="button"
                onClick={() => setSettingsDrawerOpen(false)}
                aria-label="إغلاق لوحة الإعدادات"
                className="rounded-lg p-1 hover:bg-black/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <DocumentsSettingsSidebar
              darkMode={darkMode}
              activeRole={activeRole}
              activeTab={activeTab}
              order={order}
              snapshot={activeSnapshot}
              selectedLineIds={selectedLineIds}
              onToggleLineId={handleToggleLineId}
              onSelectAllLines={() => setSelectedLineIds([])}
              labelSize={labelSize}
              onChangeLabelSize={handleLabelSizeChange}
              labelPrintMode={labelPrintMode}
              onChangeLabelPrintMode={handleLabelModeChange}
              copiesPerLabel={copiesPerLabel}
              onChangeCopiesPerLabel={setCopiesPerLabel}
              selectedDoorIds={selectedDoorIds}
              onChangeSelectedDoorIds={setSelectedDoorIds}
              labelPlan={labelPlan}
              onOpenDeliveryModal={() => {
                setSettingsDrawerOpen(false);
                setDeliveryModalOpen(true);
              }}
              printLogs={workspace.printLogs}
            />
          </div>
        </div>
      ) : null}

      {/* Modals */}
      <DeliveryPermitModal
        open={deliveryModalOpen}
        onClose={() => setDeliveryModalOpen(false)}
        orderCode={order.orderCode}
        eligibility={order.deliveryPermit}
        darkMode={darkMode}
      />

      <ImportJsonModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onSubmitJson={handleImportJson}
        submitting={loading}
        darkMode={darkMode}
      />

      <QrInspectorModal
        item={inspectedQr}
        onClose={() => setInspectedQr(null)}
        darkMode={darkMode}
      />
    </SindeanAppShell>
  );
}
