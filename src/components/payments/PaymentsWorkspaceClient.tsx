"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileJson,
  Lock,
  PlusCircle,
  Settings2,
  ShieldAlert,
  Wallet,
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
  DEFAULT_PAYMENTS_FILTERS,
  PAYMENTS_ROLES,
  PAYMENTS_TABS_META,
  SALES_REP_SCOPE_BANNER_AR,
} from "@/domain/payments/config";
import {
  buildPaymentsExportPayload,
  buildPaymentsLedgerCsv,
  computePaymentsModel,
  filterLedgerRows,
  formatSarMinor,
  formatSarMinorNumeric,
} from "@/domain/payments/engine";
import type {
  ComputedBillingPartyStatement,
  FinanceSystemConfigDto,
  PaymentAdjustmentType,
  PaymentMethodKey,
  PaymentReceiptMetadata,
  PaymentsFiltersState,
  PaymentsRoleKey,
  PaymentsTabKey,
  PaymentsWorkspaceResponse,
  ReminderActionStatus,
} from "@/domain/payments/types";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import { PaymentDetailDrawer, StatementPrintDrawer } from "./PaymentsDrawers";
import {
  AdjustmentModal,
  ConfirmPaymentModal,
  ImportExportModal,
  PolicyAndRevisionModal,
  RecordPaymentModal,
  RejectPaymentModal,
  WhatsAppReminderModal,
} from "./PaymentsModals";
import {
  AccountStatementsTab,
  PaymentLedgerTab,
  PendingVerificationTab,
  ReadyUnpaidHoldTab,
} from "./PaymentsTabsContent";

interface PaymentsWorkspaceClientProps {
  initialWorkspace: PaymentsWorkspaceResponse;
  initialTab?: PaymentsTabKey;
  initialOrderId?: string | null;
  initialPaymentId?: string | null;
  initialPartyId?: string | null;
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

export function PaymentsWorkspaceClient({
  initialWorkspace,
  initialTab = "pending",
  initialOrderId = null,
  initialPaymentId = null,
  initialPartyId = null,
}: PaymentsWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<PaymentsWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<PaymentsRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<PaymentsTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);

  // Filters & Selections
  const [filters, setFilters] = useState<PaymentsFiltersState>(() => ({
    ...DEFAULT_PAYMENTS_FILTERS,
    orderCode: initialOrderId ? initialOrderId.trim() : "ALL",
  }));
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(
    initialPartyId
  );

  // Drawers & Modals
  const [inspectedPaymentId, setInspectedPaymentId] = useState<string | null>(
    initialPaymentId
  );
  const [confirmPaymentId, setConfirmPaymentId] = useState<string | null>(null);
  const [rejectPaymentId, setRejectPaymentId] = useState<string | null>(null);
  const [adjustmentPaymentId, setAdjustmentPaymentId] = useState<string | null>(
    null
  );
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [recordDefaultOrderCode, setRecordDefaultOrderCode] = useState<
    string | null
  >(null);
  const [whatsAppOrderCode, setWhatsAppOrderCode] = useState<string | null>(
    null
  );
  const [printStatementState, setPrintStatementState] = useState<{
    partyId: string;
    periodFrom: string;
    periodTo: string;
  } | null>(null);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);

  // Deterministic live clock initialized from server generatedAt (zero hydration mismatch!)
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
      }, 5500);
    },
    []
  );

  const perms = PAYMENTS_ROLES[role] ?? PAYMENTS_ROLES.finance_officer;
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  // ============================================================================
  // SINGLE-SOURCE FINANCIAL MODEL (ZERO HARDCODED / DUPLICATED NUMBERS!)
  // ============================================================================
  const model = useMemo(
    () =>
      computePaymentsModel({
        orders: workspace.orders,
        billingParties: workspace.billingParties,
        payments: workspace.payments,
        allocations: workspace.allocations,
        adjustments: workspace.adjustments,
        reminders: workspace.reminders,
        config: workspace.config,
        nowMs,
      }),
    [
      workspace.orders,
      workspace.billingParties,
      workspace.payments,
      workspace.allocations,
      workspace.adjustments,
      workspace.reminders,
      workspace.config,
      nowMs,
    ]
  );

  const filteredLedgerRows = useMemo(
    () => filterLedgerRows(model.ledgerRows, filters, nowMs),
    [model.ledgerRows, filters, nowMs]
  );

  const eligibleReadyOrders = useMemo(
    () =>
      model.orderFinancials.filter((o) => o.deliveryEligibility === "ELIGIBLE"),
    [model.orderFinancials]
  );

  const existingReferences = useMemo(
    () =>
      new Set(
        workspace.payments
          .filter(
            (p) =>
              p.verificationStatus === "CONFIRMED" ||
              p.verificationStatus === "PENDING_CONFIRMATION"
          )
          .map((p) => p.reference)
      ),
    [workspace.payments]
  );

  const availableOrders = useMemo(
    () => workspace.orders.map((o) => o.orderCode),
    [workspace.orders]
  );

  const availableReps = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of workspace.orders) {
      if (o.salesRepId && o.salesRepName) map.set(o.salesRepId, o.salesRepName);
    }
    for (const p of workspace.payments) {
      if (p.salesRepId && p.salesRepName) map.set(p.salesRepId, p.salesRepName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [workspace.orders, workspace.payments]);

  const availableParties = useMemo(
    () =>
      workspace.billingParties.map((bp) => ({
        id: bp.partyId,
        name: bp.displayName,
      })),
    [workspace.billingParties]
  );

  const availableConfirmers = useMemo(() => {
    const set = new Set<string>();
    for (const p of workspace.payments) {
      if (p.confirmedBy) set.add(p.confirmedBy);
      if (p.rejectedBy) set.add(p.rejectedBy);
    }
    return Array.from(set);
  }, [workspace.payments]);

  // ============================================================================
  // SERVER-ENFORCED API CALLS
  // ============================================================================

  const handleRoleSwitch = async (nextRole: PaymentsRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/payments?role=${encodeURIComponent(nextRole)}`);
      const data = (await res.json()) as PaymentsWorkspaceResponse & {
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تبديل الدور.");
        return;
      }
      setRole(nextRole);
      setWorkspace(data);
      setInspectedPaymentId(null);
      setConfirmPaymentId(null);
      setRejectPaymentId(null);
      setAdjustmentPaymentId(null);
      notify(
        "success",
        `تم التبديل إلى دور «${PAYMENTS_ROLES[nextRole].titleAr}» (${PAYMENTS_ROLES[nextRole].actorName}).`
      );
    } catch {
      notify("error", "تعذر الاتصال بالخادم لتبديل الدور.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (
    body: Record<string, unknown>
  ): Promise<{ ok: boolean; meta?: Record<string, unknown> }> => {
    setBusy(true);
    try {
      const res = await fetch("/api/payments/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, role }),
      });
      const data = (await res.json()) as {
        workspace?: PaymentsWorkspaceResponse;
        messageAr?: string;
        error?: string;
        meta?: Record<string, unknown>;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تنفيذ العملية المالية.");
        return { ok: false, meta: data.meta };
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
      }
      if (data.messageAr) {
        notify("success", data.messageAr);
      }
      return { ok: true, meta: data.meta };
    } catch {
      notify("error", "حدث خطأ في الاتصال أثناء تنفيذ العملية المالية.");
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  // Interactive Financial KPI Click Handlers (Section 5 — NEVER decorative!)
  const handleKpiClick = (
    kind: "COLLECTED_MONTH" | "DUE_NOW" | "PENDING" | "READY_UNPAID"
  ) => {
    if (kind === "COLLECTED_MONTH") {
      setActiveTab("ledger");
      setFilters({
        ...DEFAULT_PAYMENTS_FILTERS,
        status: "CONFIRMED",
        onlyConfirmedThisMonth: true,
      });
      notify(
        "success",
        `عرض الدفعات المؤكدة في ${model.kpis.currentMonthLabelAr} (${model.kpis.collectedThisMonthCount} دفعة).`
      );
    } else if (kind === "DUE_NOW") {
      setActiveTab("statements");
      const firstDueOrder = model.orderFinancials.find(
        (o) => o.currentlyDueMinor > 0
      );
      if (firstDueOrder) {
        setSelectedPartyId(firstDueOrder.order.billingPartyId);
      }
      notify(
        "success",
        `عرض كشوف الحساب للطلبات المستحقة حالياً (${model.kpis.currentlyDueOrdersCount} طلبات).`
      );
    } else if (kind === "PENDING") {
      setActiveTab("pending");
      notify(
        "success",
        `عرض قائمة الدفعات بانتظار التأكيد (${model.kpis.pendingConfirmationCount} دفعة).`
      );
    } else if (kind === "READY_UNPAID") {
      setActiveTab("ready_unpaid");
      notify(
        "success",
        `عرض الطلبات الجاهزة بالكامل وغير المسددة (${model.kpis.readyUnpaidOrdersCount} طلبات).`
      );
    }
  };

  // Exports
  const handleExportJson = () => {
    const payload = buildPaymentsExportPayload({
      orders: workspace.orders,
      payments: workspace.payments,
      allocations: workspace.allocations,
      billingParties: workspace.billingParties,
      adjustments: workspace.adjustments,
      reminders: workspace.reminders,
      auditEvents: workspace.auditEvents,
    });
    triggerBrowserDownload(
      JSON.stringify(payload, null, 2),
      `sindean-payments-export-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json;charset=utf-8"
    );
    notify("success", "تم تصدير حزمة بيانات التحصيلات الكاملة بصيغة JSON.");
  };

  const handleExportFilteredCsv = () => {
    const csv = buildPaymentsLedgerCsv(filteredLedgerRows);
    triggerBrowserDownload(
      csv,
      `sindean-payments-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8"
    );
    notify("success", "تم تصدير سجل الدفعات المصفى بصيغة CSV آمنة مع UTF-8 BOM.");
  };

  const handleExportPartyJson = (st: ComputedBillingPartyStatement) => {
    const payload = {
      schemaVersion: workspace.schemaVersion,
      exportedAt: new Date().toISOString(),
      billingParty: st.party,
      totals: {
        approvedOrdersMinor: st.totalApprovedOrdersMinor,
        confirmedPaidMinor: st.totalConfirmedPaidMinor,
        unpaidBalanceMinor: st.totalUnpaidBalanceMinor,
        currentlyDueMinor: st.totalCurrentlyDueMinor,
        pendingPaymentsMinor: st.totalPendingPaymentsMinor,
      },
      orders: st.responsibleOrders.map((o) => o.order),
      payments: st.payments.map((r) => r.payment),
    };
    triggerBrowserDownload(
      JSON.stringify(payload, null, 2),
      `sindean-statement-${st.party.partyId}-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json;charset=utf-8"
    );
    notify("success", `تم تصدير كشف حساب ${st.party.displayName} بصيغة JSON.`);
  };

  const handleCopyReference = (ref: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(ref).catch(() => undefined);
    }
    notify("success", `تم نسخ المرجع ${ref}.`);
  };

  // Active drawer/modal lookups
  const inspectedRow = inspectedPaymentId
    ? model.ledgerByPaymentId.get(inspectedPaymentId) ?? null
    : null;
  const confirmRow = confirmPaymentId
    ? model.ledgerByPaymentId.get(confirmPaymentId) ?? null
    : null;
  const rejectRow = rejectPaymentId
    ? model.ledgerByPaymentId.get(rejectPaymentId) ?? null
    : null;
  const adjustmentRow = adjustmentPaymentId
    ? model.ledgerByPaymentId.get(adjustmentPaymentId) ?? null
    : null;
  const whatsAppOrderFin = whatsAppOrderCode
    ? model.orderByCode.get(whatsAppOrderCode) ?? null
    : null;
  const printStatementObj = printStatementState
    ? model.statementByPartyId.get(printStatementState.partyId) ?? null
    : null;

  const urgentNotifications = useMemo(() => {
    const items: Array<{ id: string; titleAr: string; subAr: string; onClick: () => void }> = [];
    if (model.kpis.pendingConfirmationCount > 0) {
      items.push({
        id: "notif-pending",
        titleAr: `${model.kpis.pendingConfirmationCount} دفعات بانتظار تأكيد استلام المصنع`,
        subAr: `إجمالي معلق ${formatSarMinor(model.kpis.pendingConfirmationMinor)} (لا يُخصم من الرصيد قبل التأكيد).`,
        onClick: () => {
          setActiveTab("pending");
        },
      });
    }
    if (model.kpis.readyUnpaidOrdersCount > 0) {
      items.push({
        id: "notif-ready",
        titleAr: `${model.kpis.readyUnpaidOrdersCount} طلبات جاهزة 100% محجوزة التسليم`,
        subAr: `رصيد غير مسدد ${formatSarMinor(model.kpis.readyUnpaidBalanceMinor)} — راجع تذكيرات واتساب.`,
        onClick: () => {
          setActiveTab("ready_unpaid");
        },
      });
    }
    if (model.kpis.overdueNowMinor > 0) {
      items.push({
        id: "notif-overdue",
        titleAr: `مبالغ متأخرة عن موعد الاستحقاق: ${formatSarMinor(model.kpis.overdueNowMinor)}`,
        subAr: "راجع كشوف الحساب وجدول الاستحقاقات للطلبات المتأخرة.",
        onClick: () => {
          setActiveTab("statements");
        },
      });
    }
    return items;
  }, [model.kpis]);

  return (
    <SindeanAppShell
      activeNavId="finance"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "المدفوعات والتحصيلات" }]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-semibold">
            {riyadhClock.timeAr}
          </span>
        </>
      }
      getNavBadge={(item) =>
        item.id === "finance" && model.kpis.pendingConfirmationCount > 0
          ? { text: String(model.kpis.pendingConfirmationCount), tone: "warning" }
          : null
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "role-switcher-select",
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => handleRoleSwitch(next as PaymentsRoleKey),
        options: (Object.keys(PAYMENTS_ROLES) as PaymentsRoleKey[]).map(
          (rk) => ({
            value: rk,
            labelAr: PAYMENTS_ROLES[rk].titleAr,
            shortLabelAr: PAYMENTS_ROLES[rk].titleAr,
            actorName: PAYMENTS_ROLES[rk].actorName,
          })
        ),
      }}
      showLiveNotifications={!workspace.restrictedExternalRole}
      notifications={
        !workspace.restrictedExternalRole
          ? {
              localTitleAr: "تنبيهات المالية",
              scopeRole: role,
              localBadgeCount: urgentNotifications.length,
              emptyLocalTextAr: "لا توجد تنبيهات مالية عاجلة حالياً.",
              localAlerts: urgentNotifications.map((n) => ({
                id: n.id,
                titleAr: n.titleAr,
                subtitleAr: n.subAr,
                severity: "warning" as const,
                onClick: n.onClick,
              })),
            }
          : undefined
      }
    >

          {/* Main Workspace Area */}
          <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 space-y-5 p-4 lg:p-6">
            {/* External Restricted Role Gate (Section 36) */}
            {workspace.restrictedExternalRole ? (
              <div
                data-testid="restricted-external-role-banner"
                className="mx-auto max-w-2xl rounded-3xl border border-amber-300 bg-white p-8 text-center shadow-sm dark:border-amber-700/60 dark:bg-stone-900"
              >
                <ShieldAlert className="mx-auto h-12 w-12 text-[#B87A3D]" />
                <h1 className="mt-3 font-display text-xl font-extrabold">
                  مركز التحصيلات الداخلي مقيد الصلاحية
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#5C534B] dark:text-stone-300">
                  {workspace.restrictedMessageAr}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <Link
                    href="/orders/ORD-2026-0042"
                    className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
                  >
                    عرض تفاصيل طلبك المصرح به
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRoleSwitch("finance_officer")}
                    className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200"
                  >
                    العودة لدور مسؤول المالية
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Page Title & Primary Actions Bar (Unified SindeanPageHeader) */}
                <SindeanPageHeader
                  title="المدفوعات والتحصيلات"
                  badges={
                    <SindeanStatusBadge tone="neutral">
                      {perms.actorName} · {perms.titleAr}
                    </SindeanStatusBadge>
                  }
                  description="تابع التحصيلات، تحقق من الدفعات، وراقب أرصدة الطلبات وأهلية التسليم."
                  notice="«سجّل الدفعة، تحقق من استلامها، ثم حدّث الرصيد وأهلية التسليم.»"
                  actions={
                    <div className="no-print flex flex-wrap items-center gap-2">
                      {perms.canRecordPayment && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecordDefaultOrderCode(null);
                            setRecordModalOpen(true);
                          }}
                          data-testid="open-record-payment-btn"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B553E] cursor-pointer"
                        >
                          <PlusCircle className="h-4 w-4" />
                          تسجيل دفعة
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setActiveTab("statements")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 cursor-pointer"
                      >
                        <Building2 className="h-4 w-4 text-[#B87A3D]" />
                        كشف حساب
                      </button>

                      {perms.canEditPolicy && (
                        <button
                          type="button"
                          onClick={() => setPolicyModalOpen(true)}
                          data-testid="open-policy-modal-btn"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 cursor-pointer"
                        >
                          <Settings2 className="h-4 w-4 text-[#5C534B]" />
                          السياسات والمراجعات
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setImportExportOpen(true)}
                        data-testid="open-import-export-btn"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 cursor-pointer"
                      >
                        <FileJson className="h-4 w-4 text-[#0E6B4E]" />
                        تصدير / استيراد
                      </button>
                    </div>
                  }
                />

                {/* Sales Rep Strict Scope Banner (Section 15) */}
                {perms.isSalesRepScoped && (
                  <div
                    data-testid="sales-rep-scope-banner"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#B87A3D]/60 bg-[#FAF1E6] px-4 py-3 text-xs text-[#7B4C1F] dark:border-[#B87A3D]/40 dark:bg-[#B87A3D]/20 dark:text-[#F0CFA8]"
                  >
                    <div className="flex items-center gap-2 font-bold">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>
                        {SALES_REP_SCOPE_BANNER_AR} ({workspace.scopedSalesRepName}) — يمكنك تسجيل الدفعات النقدية والتحويلات ومتابعة حالتها، بينما تأكيد استلام المصنع محصور بمسؤول المالية.
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-bold">
                      {workspace.orders.length} طلبات ضمن نطاقك
                    </span>
                  </div>
                )}

                {/* 4 Interactive Financial KPI Cards (Unified SindeanKpiCard) */}
                <section
                  aria-label="المؤشرات المالية الرئيسية"
                  className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
                >
                  <SindeanKpiCard
                    data-testid="kpi-collected-month"
                    label="المحصّل هذا الشهر"
                    tone="emerald"
                    active={activeTab === "ledger" && filters.onlyConfirmedThisMonth}
                    icon={<CheckCircle2 className="h-4 w-4 text-[#0E6B4E] dark:text-emerald-400" />}
                    value={`${formatSarMinorNumeric(model.kpis.collectedThisMonthMinor)} ر.س`}
                    sublabel={`${model.kpis.collectedThisMonthCount} دفعة مؤكدة (${model.kpis.currentMonthLabelAr}) · حسب confirmedAt`}
                    onClick={() => handleKpiClick("COLLECTED_MONTH")}
                  />

                  <SindeanKpiCard
                    data-testid="kpi-currently-due"
                    label="المستحق حالياً"
                    tone="bronze"
                    active={activeTab === "statements"}
                    icon={<CalendarClock className="h-4 w-4 text-[#B87A3D]" />}
                    value={`${formatSarMinorNumeric(model.kpis.currentlyDueNowMinor)} ر.س`}
                    sublabel={
                      <span className="flex flex-wrap items-center justify-between gap-1">
                        <span>
                          متأخر:{" "}
                          <strong dir="ltr" className="font-mono text-rose-700 dark:text-rose-300">
                            {formatSarMinor(model.kpis.overdueNowMinor)}
                          </strong>
                        </span>
                        <span>
                          مستقبلي:{" "}
                          <strong dir="ltr" className="font-mono text-sky-800 dark:text-sky-300">
                            {formatSarMinor(model.kpis.futureNotYetDueMinor)}
                          </strong>
                        </span>
                      </span>
                    }
                    onClick={() => handleKpiClick("DUE_NOW")}
                  />

                  <SindeanKpiCard
                    data-testid="kpi-pending-confirmation"
                    label="بانتظار التأكيد"
                    tone="warning"
                    active={activeTab === "pending"}
                    icon={<Clock className="h-4 w-4 text-amber-700 dark:text-amber-300" />}
                    value={`${formatSarMinorNumeric(model.kpis.pendingConfirmationMinor)} ر.س`}
                    sublabel={`${model.kpis.pendingConfirmationCount} دفعة (نقدي مندوبين: ${model.kpis.pendingRepCashCount}) · غير مخصومة`}
                    onClick={() => handleKpiClick("PENDING")}
                  />

                  <SindeanKpiCard
                    data-testid="kpi-ready-unpaid"
                    label="طلبات جاهزة غير مسددة"
                    tone="danger"
                    active={activeTab === "ready_unpaid"}
                    icon={<Lock className="h-4 w-4 text-rose-700 dark:text-rose-300" />}
                    value={model.kpis.readyUnpaidOrdersCount}
                    sublabel={
                      <span>
                        طلبات محجوزة التسليم · رصيدها:{" "}
                        <strong dir="ltr" className="font-mono">
                          {formatSarMinor(model.kpis.readyUnpaidBalanceMinor)}
                        </strong>
                      </span>
                    }
                    onClick={() => handleKpiClick("READY_UNPAID")}
                  />
                </section>

                {/* 4 Main Workspace Tabs (Unified Single-Row SindeanTabsBar) */}
                <SindeanTabsBar
                  className="no-print"
                  ariaLabel="تبويبات إدارة المدفوعات"
                  activeKey={activeTab}
                  onChange={setActiveTab}
                  items={[
                    {
                      key: "pending",
                      label: PAYMENTS_TABS_META.pending.labelAr,
                      badge: model.pendingRows.length,
                      badgeTone: "warning",
                      testId: "tab-btn-pending",
                    },
                    {
                      key: "ledger",
                      label: PAYMENTS_TABS_META.ledger.labelAr,
                      badge: model.ledgerRows.length,
                      badgeTone: "neutral",
                      testId: "tab-btn-ledger",
                    },
                    {
                      key: "statements",
                      label: PAYMENTS_TABS_META.statements.labelAr,
                      badge: model.statements.length,
                      badgeTone: "bronze",
                      testId: "tab-btn-statements",
                    },
                    {
                      key: "ready_unpaid",
                      label: PAYMENTS_TABS_META.ready_unpaid.labelAr,
                      badge: model.readyUnpaidOrders.length,
                      badgeTone: "danger",
                      testId: "tab-btn-ready_unpaid",
                    },
                  ]}
                />

                {/* Active Tab Content */}
                <div className="min-w-0">
                  {activeTab === "pending" && (
                    <PendingVerificationTab
                      pendingRows={model.pendingRows}
                      orderByCode={model.orderByCode}
                      repPendingSummaries={model.repPendingSummaries}
                      role={role}
                      onInspectPayment={(id) => setInspectedPaymentId(id)}
                      onOpenConfirm={(id) => setConfirmPaymentId(id)}
                      onOpenReject={(id) => setRejectPaymentId(id)}
                      onOpenRecordPayment={(code) => {
                        setRecordDefaultOrderCode(code ?? null);
                        setRecordModalOpen(true);
                      }}
                    />
                  )}

                  {activeTab === "ledger" && (
                    <PaymentLedgerTab
                      filteredRows={filteredLedgerRows}
                      totalRowsCount={model.ledgerRows.length}
                      filters={filters}
                      onFiltersChange={setFilters}
                      onResetFilters={() => setFilters(DEFAULT_PAYMENTS_FILTERS)}
                      availableOrders={availableOrders}
                      availableReps={availableReps}
                      availableParties={availableParties}
                      availableConfirmers={availableConfirmers}
                      auditEvents={workspace.auditEvents}
                      role={role}
                      onInspectPayment={(id) => setInspectedPaymentId(id)}
                      onOpenAdjustment={(id) => setAdjustmentPaymentId(id)}
                      onCopyReference={handleCopyReference}
                      onExportFilteredCsv={handleExportFilteredCsv}
                    />
                  )}

                  {activeTab === "statements" && (
                    <AccountStatementsTab
                      statements={model.statements}
                      selectedPartyId={selectedPartyId}
                      onSelectParty={(pid) => setSelectedPartyId(pid)}
                      onInspectPayment={(id) => setInspectedPaymentId(id)}
                      onOpenPrintStatement={(partyId, periodFrom, periodTo) =>
                        setPrintStatementState({ partyId, periodFrom, periodTo })
                      }
                      onExportPartyJson={handleExportPartyJson}
                    />
                  )}

                  {activeTab === "ready_unpaid" && (
                    <ReadyUnpaidHoldTab
                      readyUnpaidOrders={model.readyUnpaidOrders}
                      eligibleReadyOrders={eligibleReadyOrders}
                      reminders={workspace.reminders}
                      role={role}
                      onOpenWhatsApp={(code) => setWhatsAppOrderCode(code)}
                      onOpenRecordPayment={(code) => {
                        setRecordDefaultOrderCode(code);
                        setRecordModalOpen(true);
                      }}
                      onOpenConfirmPending={(payId) => setConfirmPaymentId(payId)}
                    />
                  )}
                </div>

                {/* Global Receivables Reconciliation Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3D9CB] bg-[#F2EDE6]/60 px-4 py-3 text-[11px] text-[#5C534B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1 font-bold text-[#171412] dark:text-stone-200">
                      <Wallet className="h-3.5 w-3.5 text-[#0E6B4E]" />
                      إجمالي الرصيد غير المسدد (كل الطلبات):{" "}
                      <strong dir="ltr" className="font-mono">
                        {formatSarMinor(model.kpis.totalUnpaidBalanceMinor)}
                      </strong>
                    </span>
                    <span>
                      مستحق الآن:{" "}
                      <strong dir="ltr" className="font-mono text-orange-800 dark:text-orange-300">
                        {formatSarMinor(model.kpis.currentlyDueNowMinor)}
                      </strong>
                    </span>
                    <span>
                      مستقبلي غير مستحق بعد:{" "}
                      <strong dir="ltr" className="font-mono text-sky-800 dark:text-sky-300">
                        {formatSarMinor(model.kpis.futureNotYetDueMinor)}
                      </strong>
                    </span>
                  </div>
                  <span>
                    مصدر حقيقة مالي واحد · حسابات دقيقة بالهللة (SAR · 15% VAT) · توقيت الرياض
                  </span>
                </div>
              </>
            )}
          </main>

      {/* Drawers & Modals */}
      <PaymentDetailDrawer
        row={inspectedRow}
        orderFin={
          inspectedRow
            ? model.orderByCode.get(inspectedRow.payment.orderCode) ?? null
            : null
        }
        auditEvents={workspace.auditEvents}
        role={role}
        onClose={() => setInspectedPaymentId(null)}
        onOpenConfirm={(id) => setConfirmPaymentId(id)}
        onOpenReject={(id) => setRejectPaymentId(id)}
        onOpenAdjustment={(id) => setAdjustmentPaymentId(id)}
        onCancelPending={async (id) => {
          const res = await runAction({
            action: "CANCEL_PENDING_PAYMENT",
            paymentId: id,
            reasonAr: "إلغاء تسجيل دفعة معلقة قبل التأكيد.",
          });
          if (res.ok) setInspectedPaymentId(null);
        }}
        onCopyReference={handleCopyReference}
      />

      <StatementPrintDrawer
        statement={printStatementObj}
        periodFrom={printStatementState?.periodFrom ?? ""}
        periodTo={printStatementState?.periodTo ?? ""}
        onClose={() => setPrintStatementState(null)}
      />

      <ConfirmPaymentModal
        row={confirmRow}
        orderFin={
          confirmRow
            ? model.orderByCode.get(confirmRow.payment.orderCode) ?? null
            : null
        }
        busy={busy}
        onClose={() => setConfirmPaymentId(null)}
        onConfirm={async (params) => {
          const res = await runAction({
            action: "CONFIRM_PAYMENT",
            ...params,
          });
          if (res.ok) {
            setConfirmPaymentId(null);
          }
        }}
      />

      <RejectPaymentModal
        row={rejectRow}
        busy={busy}
        onClose={() => setRejectPaymentId(null)}
        onReject={async (params) => {
          const res = await runAction({
            action: "REJECT_PAYMENT",
            ...params,
          });
          if (res.ok) {
            setRejectPaymentId(null);
          }
        }}
      />

      <RecordPaymentModal
        open={recordModalOpen}
        defaultOrderCode={recordDefaultOrderCode}
        orders={model.orderFinancials}
        existingReferences={existingReferences}
        isSalesRep={perms.isSalesRepScoped}
        busy={busy}
        onClose={() => setRecordModalOpen(false)}
        onSubmit={async (params: {
          orderCode: string;
          amountMinor: number;
          method: PaymentMethodKey;
          reference: string;
          paidAt: string;
          notesAr: string;
          receiptMetadata: PaymentReceiptMetadata | null;
          idempotencyKey: string;
        }) => {
          const res = await runAction({
            action: "RECORD_PAYMENT",
            ...params,
          });
          if (res.ok) {
            setRecordModalOpen(false);
          }
        }}
      />

      <AdjustmentModal
        row={adjustmentRow}
        orders={model.orderFinancials}
        busy={busy}
        onClose={() => setAdjustmentPaymentId(null)}
        onSubmit={async (params: {
          originalPaymentId: string;
          adjustmentType: PaymentAdjustmentType;
          amountMinor: number;
          targetOrderCode: string | null;
          reasonAr: string;
          notesAr: string;
        }) => {
          const res = await runAction({
            action: "CREATE_PAYMENT_ADJUSTMENT",
            ...params,
          });
          if (res.ok) {
            setAdjustmentPaymentId(null);
          }
        }}
      />

      <WhatsAppReminderModal
        orderFin={whatsAppOrderFin}
        orderReminders={
          whatsAppOrderCode
            ? workspace.reminders.filter((r) => r.orderCode === whatsAppOrderCode)
            : []
        }
        config={workspace.config}
        nowMs={nowMs}
        busy={busy}
        onClose={() => setWhatsAppOrderCode(null)}
        onLogReminder={async (params: {
          orderCode: string;
          messageAr: string;
          actionStatus: ReminderActionStatus;
          repeatConfirmed: boolean;
        }) => {
          const res = await runAction({
            action: "LOG_REMINDER",
            ...params,
          });
          if (res.ok) {
            setWhatsAppOrderCode(null);
          }
        }}
      />

      <PolicyAndRevisionModal
        open={policyModalOpen}
        config={workspace.config}
        orders={model.orderFinancials}
        busy={busy}
        onClose={() => setPolicyModalOpen(false)}
        onSaveConfig={async (next: Partial<FinanceSystemConfigDto>) => {
          await runAction({
            action: "UPDATE_FINANCE_CONFIG",
            ...next,
          });
        }}
        onApplyRevision={async (params) => {
          const res = await runAction({
            action: "APPLY_REVISION_PRICE_ADJUSTMENT",
            ...params,
          });
          if (res.ok) setPolicyModalOpen(false);
        }}
      />

      <ImportExportModal
        open={importExportOpen}
        canImport={perms.canImportExport}
        busy={busy}
        onClose={() => setImportExportOpen(false)}
        onExportJson={handleExportJson}
        onExportCsv={handleExportFilteredCsv}
        onImportJson={async (rawJson) => {
          const res = await runAction({
            action: "IMPORT_JSON",
            rawJson,
            confirmReplace: true,
          });
          if (res.ok) setImportExportOpen(false);
        }}
        onResetDemo={async () => {
          const res = await runAction({ action: "RESET_DEMO_DATA" });
          if (res.ok) setImportExportOpen(false);
        }}
      />

      {/* Fixed Bottom-Left Toasts (Zero Layout Shift!) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="no-print fixed bottom-4 left-4 z-60 flex max-w-md flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              data-testid={`toast-${t.kind}`}
              className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-bold shadow-lg ${
                t.kind === "success"
                  ? "border-emerald-300 bg-emerald-950 text-emerald-50"
                  : t.kind === "warn"
                    ? "border-amber-400 bg-amber-950 text-amber-50"
                    : "border-rose-400 bg-rose-950 text-rose-50"
              }`}
            >
              {t.kind === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </SindeanAppShell>
  );
}
