"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CreditCard,
  DoorOpen,
  FileDiff,
  FileJson,
  FileText,
  History,
  Paperclip,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import { SindeanToast } from "@/components/ui";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { ORDER_STATUS_META, formatRiyadhShortDate } from "@/domain/orders/constants";
import { ORDER_DETAIL_ROLE_PERMISSIONS } from "@/domain/order-detail/constants";
import {
  computeOrder360Metrics,
  getContextualOrderActions,
  sanitizeOrder360ForRole,
} from "@/domain/order-detail/engine";
import type {
  Order360DoorUnit,
  Order360Dto,
  OrderDetailRoleKey,
  OrderDetailTabKey,
} from "@/domain/order-detail/types";
import type { Order360ApiResponse } from "@/lib/db/order-detail-service";
import { Order360HeaderAndTimeline } from "./Order360HeaderAndTimeline";
import { DoorUnitsTab } from "./DoorUnitsTab";
import { DoorJourneyDrawer } from "./DoorJourneyDrawer";
import { Order360TabsContent } from "./Order360TabsContent";
import { InternalCommentsSidebar } from "./InternalCommentsSidebar";

interface Props {
  initialResponse: Order360ApiResponse;
  initialRole: OrderDetailRoleKey;
  initialTab: OrderDetailTabKey;
  initialDoorId: string | null;
  initialDemoMode: boolean;
}

const ROLE_LIST: OrderDetailRoleKey[] = [
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
];

export function Order360Client({
  initialResponse,
  initialRole,
  initialTab,
  initialDoorId,
  initialDemoMode,
}: Props) {
  const [role, setRole] = useState<OrderDetailRoleKey>(initialRole);
  const [order, setOrder] = useState<Order360Dto | null>(initialResponse.order);
  const [outOfScopeMsg, setOutOfScopeMsg] = useState<string | null>(
    initialResponse.outOfScopeMessageAr
  );
  const [scenarioOrders, setScenarioOrders] = useState(
    initialResponse.availableScenarioOrders
  );
  const [activeTab, setActiveTab] = useState<OrderDetailTabKey>(initialTab);
  const [selectedDoorCode, setSelectedDoorCode] = useState<string | null>(initialDoorId);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [commentsOpen, setCommentsOpen] = useState(
    ORDER_DETAIL_ROLE_PERMISSIONS[initialRole].canViewInternalComments
  );
  const [showDemoBar, setShowDemoBar] = useState(initialDemoMode);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  // Action Modals
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [approveNote, setApproveNote] = useState("");

  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");

  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [revReason, setRevReason] = useState("");
  const [revDesc, setRevDesc] = useState("");
  const [revProposedChange, setRevProposedChange] = useState("");
  const [revAffectedLines, setRevAffectedLines] = useState<string[]>(["LN-01"]);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payAmountSar, setPayAmountSar] = useState("2500");
  const [payMethod, setPayMethod] = useState<"bank_transfer" | "cash_with_rep" | "pos_mada">(
    "bank_transfer"
  );
  const [payReceiptName, setPayReceiptName] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const [stockAlertModalOpen, setStockAlertModalOpen] = useState(false);
  const [stockUpdateStatus, setStockUpdateStatus] = useState<
    "OPEN_SHORTAGE" | "PO_FOLLOWUP" | "RESOLVED_RECEIVED"
  >("PO_FOLLOWUP");
  const [stockUpdateNote, setStockUpdateNote] = useState("");

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState("");

  // Local uploaded attachment ObjectURLs (honest client-only binary preview!)
  const [localAttachmentUrls, setLocalAttachmentUrls] = useState<Record<string, string>>(
    {}
  );

  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[role];

  // Double-layer client sanitization guarantee alongside server sanitization
  const safeOrder = useMemo(
    () => (order ? sanitizeOrder360ForRole(order, role) : null),
    [order, role]
  );

  const metrics = useMemo(
    () => (safeOrder ? computeOrder360Metrics(safeOrder) : null),
    [safeOrder]
  );

  const contextualActions = useMemo(
    () => (safeOrder ? getContextualOrderActions(safeOrder, role) : null),
    [safeOrder, role]
  );

  const selectedDoor: Order360DoorUnit | null = useMemo(() => {
    if (!safeOrder || !selectedDoorCode) return null;
    return safeOrder.doorUnits.find((d) => d.doorCode === selectedDoorCode) ?? null;
  }, [safeOrder, selectedDoorCode]);

  const notify = (kind: "success" | "error", text: string) => {
    setToast({ kind, text });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchOrder = async (targetCode: string, targetRole: OrderDetailRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(targetCode)}?role=${encodeURIComponent(targetRole)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as Order360ApiResponse & { error?: string };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تحميل بيانات الطلب.");
        return;
      }
      setOrder(data.order);
      setOutOfScopeMsg(data.outOfScopeMessageAr);
      setScenarioOrders(data.availableScenarioOrders);
      setSelectedDoorCode(null);
      if (data.order && typeof window !== "undefined") {
        window.history.replaceState(
          null,
          "",
          `/orders/${encodeURIComponent(data.order.orderCode)}?role=${encodeURIComponent(targetRole)}`
        );
      }
      if (!ORDER_DETAIL_ROLE_PERMISSIONS[targetRole].canViewInternalComments) {
        setCommentsOpen(false);
      }
    } catch {
      notify("error", "حدث خطأ في الاتصال بالخادم.");
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (newRole: OrderDetailRoleKey) => {
    setRole(newRole);
    const codeToLoad = order?.orderCode ?? "ORD-2026-0042";
    await fetchOrder(codeToLoad, newRole);
  };

  const runAction = async (
    payload: Record<string, unknown>,
    targetCode?: string
  ): Promise<boolean> => {
    const code = targetCode ?? order?.orderCode ?? "ORD-2026-0042";
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(code)}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, role }),
      });
      const data = (await res.json()) as {
        order?: Order360Dto;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تنفيذ الإجراء.");
        return false;
      }
      if (data.order) {
        setOrder(data.order);
        setOutOfScopeMsg(null);
      }
      notify("success", data.messageAr ?? "تم تنفيذ الإجراء بنجاح.");
      return true;
    } catch {
      notify("error", "حدث خطأ أثناء تنفيذ الإجراء.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const tabs: Array<{
    key: OrderDetailTabKey;
    labelAr: string;
    count?: number;
    icon: React.ReactNode;
  }> = [
    {
      key: "doors",
      labelAr: "الأبواب",
      count: metrics?.totalDoors ?? safeOrder?.doorUnits.length ?? 0,
      icon: <DoorOpen className="h-3.5 w-3.5" />,
    },
    {
      key: "specs",
      labelAr: "المواصفات المعتمدة",
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
    },
    {
      key: "revisions",
      labelAr: "المراجعات",
      count: safeOrder?.revisions.length ?? 0,
      icon: <FileDiff className="h-3.5 w-3.5" />,
    },
    {
      key: "payments",
      labelAr: "المدفوعات",
      count: safeOrder?.payments.length ?? 0,
      icon: <CreditCard className="h-3.5 w-3.5" />,
    },
    {
      key: "attachments",
      labelAr: "المرفقات",
      count: safeOrder?.attachments.length ?? 0,
      icon: <Paperclip className="h-3.5 w-3.5" />,
    },
    {
      key: "documents",
      labelAr: "المستندات",
      count: safeOrder?.documents.length ?? 0,
      icon: <FileText className="h-3.5 w-3.5" />,
    },
    {
      key: "notifications",
      labelAr: "إشعارات العميل",
      count: safeOrder?.customerNotifications.length ?? 0,
      icon: <Bell className="h-3.5 w-3.5" />,
    },
    {
      key: "audit",
      labelAr: "سجل العمليات",
      count: safeOrder?.auditEvents.length ?? 0,
      icon: <History className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <SindeanAppShell
      activeNavId="orders"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      themeToggleTestId="theme-toggle-btn"
      breadcrumbs={[
        { label: "قائمة الطلبات", href: "/orders" },
        { label: safeOrder?.orderCode ?? "تفاصيل الطلب", mono: Boolean(safeOrder?.orderCode) },
      ]}
      resolveNavHref={(item) => {
        if (!item.href) return "/dashboard";
        if (!safeOrder) return item.href;
        if (item.id === "approval") return `/approval?orderId=${encodeURIComponent(safeOrder.orderCode)}`;
        if (item.id === "revisions") return `/revisions?orderId=${encodeURIComponent(safeOrder.orderCode)}`;
        if (item.id === "documents") return `/documents?orderId=${encodeURIComponent(safeOrder.orderCode)}`;
        if (item.id === "work-orders") {
          return safeOrder.status === "APPROVED"
            ? `/work-orders?createFor=${encodeURIComponent(safeOrder.orderCode)}`
            : `/work-orders?orderId=${encodeURIComponent(safeOrder.orderCode)}`;
        }
        if (item.id === "delivery") return `/delivery?orderId=${encodeURIComponent(safeOrder.orderCode)}`;
        return item.href;
      }}
      sidebarFooterCard={
        <div className="rounded-xl border border-[#B87A3D]/35 bg-[#221E1B] p-2.5 text-[11px] text-stone-300">
          <div className="font-bold text-[#D19A5E]">تفاصيل الطلب 360°</div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-stone-400">
            المرجع المركزي لرحلة الطلب، الأبواب الفردية، المواصفات المجمّدة، والمدفوعات.
          </p>
        </div>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "role-switcher-select",
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => void handleRoleChange(next as OrderDetailRoleKey),
        options: ROLE_LIST.map((r) => ({
          value: r,
          labelAr: `الدور: ${ORDER_DETAIL_ROLE_PERMISSIONS[r].titleAr}`,
          shortLabelAr: ORDER_DETAIL_ROLE_PERMISSIONS[r].titleAr,
          actorName: ORDER_DETAIL_ROLE_PERMISSIONS[r].actorName,
        })),
      }}
      headerActions={
        <button
          type="button"
          data-testid="toggle-demo-scenarios-btn"
          onClick={() => setShowDemoBar((v) => !v)}
          className={`h-9 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
            showDemoBar
              ? "border-[#B87A3D] bg-[#B87A3D]/15 text-[#9A6027] dark:text-[#E5B176]"
              : inputCls
          }`}
        >
          سيناريوهات العرض
        </button>
      }
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={toast?.kind === "error" ? "error" : "success"}
          testId="order360-toast"
          onClose={() => setToast(null)}
        />
      }
    >
      {/* Main Workspace */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-4 p-4 sm:p-6">

          {/* Optional Demo Scenario Switcher Bar */}
          {showDemoBar && (
            <div
              data-testid="demo-scenarios-bar"
              className="no-print flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-4 py-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-[#9A6027] dark:text-[#E5B176]">
                  تبديل الطلب التجريبي:
                </span>
                {scenarioOrders.map((sc) => (
                  <button
                    key={sc.orderCode}
                    type="button"
                    data-testid={`scenario-order-${sc.orderCode}`}
                    disabled={busy}
                    onClick={() => void fetchOrder(sc.orderCode, role)}
                    className={`rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                      safeOrder?.orderCode === sc.orderCode
                        ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                        : darkMode
                          ? "border-stone-700 bg-stone-900 text-stone-200 hover:border-[#B87A3D]"
                          : "border-[#D8CEC0] bg-white text-[#171412] hover:border-[#B87A3D]"
                    }`}
                  >
                    <span dir="ltr" className="font-mono">
                      {sc.orderCode}
                    </span>{" "}
                    · {ORDER_STATUS_META[sc.status].labelAr}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="reset-demo-order360-btn"
                disabled={busy}
                onClick={() => void runAction({ action: "RESET_ORDER_360" })}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-400 bg-white px-3 py-1.5 text-[11px] font-bold text-[#171412] hover:bg-stone-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>إعادة تعيين بيانات العرض</span>
              </button>
            </div>
          )}

          {/* External Role Visibility Banner */}
          {perms.isExternal && (
            <div
              data-testid="external-role-notice"
              className="no-print rounded-2xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-950"
            >
              أنت تستعرض الطلب بصلاحية <strong>{perms.titleAr}</strong>: التعليقات الداخلية لفريق
              المصنع وأسماء المشغّلين الداخليين مخفية ومُزالة بالكامل من الخادم والواجهة.
            </div>
          )}

          {/* Out-of-Scope or Not Found State */}
          {outOfScopeMsg ? (
            <div
              data-testid="order360-out-of-scope"
              className={`rounded-3xl border p-8 text-center text-sm ${cardCls}`}
            >
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" />
              <h1 className="mt-3 text-base font-black">الطلب خارج نطاق صلاحياتك</h1>
              <p className="mt-1.5 text-xs text-stone-500">{outOfScopeMsg}</p>
              <div className="mt-4 flex justify-center gap-2">
                <Link
                  href="/orders?role=sales_rep"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
                >
                  <ArrowRight className="h-4 w-4" />
                  <span>العودة إلى طلباتي</span>
                </Link>
              </div>
            </div>
          ) : !safeOrder || !metrics || !contextualActions ? (
            <div className={`rounded-3xl border p-8 text-center text-sm ${cardCls}`}>
              <h1 className="text-base font-black">لم يتم العثور على الطلب</h1>
              <p className="mt-1 text-xs text-stone-500">
                تأكد من رقم الطلب أو افتح الطلب المرجعي ORD-2026-0042.
              </p>
              <button
                type="button"
                onClick={() => void fetchOrder("ORD-2026-0042", role)}
                className="mt-4 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
              >
                فتح الطلب المرجعي ORD-2026-0042
              </button>
            </div>
          ) : (
            <>
              {/* Sticky Executive Header + Stock Shortage Alert + Lifecycle Timeline */}
              <Order360HeaderAndTimeline
                order={safeOrder}
                metrics={metrics}
                role={role}
                actions={contextualActions}
                darkMode={darkMode}
                commentsOpen={commentsOpen}
                onToggleComments={() => setCommentsOpen((v) => !v)}
                onOpenApproveModal={() => {
                  setApproveNote("");
                  setApproveModalOpen(true);
                }}
                onOpenCorrectionModal={() => {
                  setCorrectionReason("");
                  setCorrectionModalOpen(true);
                }}
                onOpenRevisionModal={() => {
                  setRevReason("");
                  setRevDesc("");
                  setRevProposedChange("");
                  setRevAffectedLines([safeOrder.lines[0]?.lineId ?? "LN-01"]);
                  setRevisionModalOpen(true);
                }}
                onOpenPaymentModal={() => {
                  setPayAmountSar("2500");
                  setPayMethod("bank_transfer");
                  setPayReceiptName("");
                  setPayNotes("");
                  setPaymentModalOpen(true);
                }}
                onJumpToPendingPayments={() => setActiveTab("payments")}
                onOpenStockAlertModal={() => setStockAlertModalOpen(true)}
                onOpenImportModal={() => {
                  setImportJsonText("");
                  setImportModalOpen(true);
                }}
                onPrintSummary={() => window.print()}
              />

              {/* 8-Tab Bar (Flex-Wrap Mobile-Safe — ZERO Horizontal Overflow!) */}
              <nav
                data-testid="order360-tabs-bar"
                aria-label="أقسام تفاصيل الطلب"
                className={`no-print flex flex-wrap items-center gap-1.5 rounded-2xl border p-2 shadow-sm ${cardCls}`}
              >
                {tabs.map((t) => {
                  const isActive = activeTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      data-testid={`tab-btn-${t.key}`}
                      onClick={() => setActiveTab(t.key)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                        isActive
                          ? "bg-[#0E6B4E] text-white shadow-sm"
                          : darkMode
                            ? "text-stone-300 hover:bg-stone-800"
                            : "text-stone-700 hover:bg-[#FAF8F5]"
                      }`}
                    >
                      {t.icon}
                      <span>{t.labelAr}</span>
                      {typeof t.count === "number" && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                          }`}
                        >
                          {t.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Active Tab Panel + Staff-Only Internal Comments Sidebar */}
              <div
                className={`no-print grid gap-4 ${
                  commentsOpen && perms.canViewInternalComments
                    ? "xl:grid-cols-[minmax(0,1fr)_340px]"
                    : "grid-cols-1"
                }`}
              >
                <div className="min-w-0">
                  {activeTab === "doors" ? (
                    <DoorUnitsTab
                      orderCode={safeOrder.orderCode}
                      orderStatus={safeOrder.status}
                      doors={safeOrder.doorUnits}
                      lines={safeOrder.lines}
                      metrics={metrics}
                      darkMode={darkMode}
                      onSelectDoor={(door) => setSelectedDoorCode(door.doorCode)}
                    />
                  ) : (
                    <Order360TabsContent
                      activeTab={activeTab}
                      order={safeOrder}
                      metrics={metrics}
                      role={role}
                      darkMode={darkMode}
                      busy={busy}
                      onOpenRevisionModal={() => setRevisionModalOpen(true)}
                      onOpenPaymentModal={() => setPaymentModalOpen(true)}
                      onConfirmPayment={async (paymentRef, noteAr) => {
                        await runAction({
                          action: "CONFIRM_PAYMENT",
                          paymentRef,
                          noteAr,
                        });
                      }}
                      onSimulateNotification={async (payload) => {
                        await runAction({
                          action: "SIMULATE_NOTIFICATION",
                          ...payload,
                        });
                      }}
                      onAddAttachment={async (file, kindAr, lineId) => {
                        const objUrl = URL.createObjectURL(file);
                        setLocalAttachmentUrls((prev) => ({
                          ...prev,
                          [file.name]: objUrl,
                        }));
                        await runAction({
                          action: "ADD_ATTACHMENT",
                          fileName: file.name,
                          mimeType: file.type || "application/octet-stream",
                          sizeBytes: file.size,
                          kindAr,
                          lineId,
                        });
                      }}
                      onDeleteAttachment={async (attachmentId) => {
                        await runAction({
                          action: "DELETE_ATTACHMENT",
                          attachmentId,
                        });
                      }}
                      localAttachmentUrls={localAttachmentUrls}
                    />
                  )}
                </div>

                {/* Staff-only Internal Comments Sidebar — NEVER rendered for distributor / customer */}
                {commentsOpen && perms.canViewInternalComments && (
                  <InternalCommentsSidebar
                    comments={safeOrder.internalComments}
                    role={role}
                    darkMode={darkMode}
                    busy={busy}
                    onClose={() => setCommentsOpen(false)}
                    onPostComment={async (bodyAr, replyToId) => {
                      await runAction({
                        action: "ADD_INTERNAL_COMMENT",
                        bodyAr,
                        replyToId,
                      });
                    }}
                  />
                )}
              </div>

              {/* Door Journey Side Drawer */}
              <DoorJourneyDrawer
                door={selectedDoor}
                darkMode={darkMode}
                onClose={() => setSelectedDoorCode(null)}
              />

              {/* Printable Clean Order Summary Sheet (@media print) */}
              <section className="print-work-order-sheet hidden rounded-2xl border border-stone-300 bg-white p-6 text-[#171412] print:block">
                <div className="flex items-center justify-between border-b border-stone-300 pb-3">
                  <div>
                    <h1 className="text-lg font-black">مصنع سنديان لأبواب WPC — ملخص الطلب</h1>
                    <p className="text-xs text-stone-600">
                      رقم الطلب: {safeOrder.orderCode} · الحالة:{" "}
                      {ORDER_STATUS_META[safeOrder.status].labelAr} · النسخة المعتمدة:{" "}
                      {safeOrder.approvedSpec.activeVersion.versionId}
                    </p>
                  </div>
                  <div className="text-left text-xs">
                    <div>العميل: {safeOrder.customer.name}</div>
                    <div>موعد التسليم المخطط: {formatRiyadhShortDate(safeOrder.plannedDeliveryAt)}</div>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-4 gap-2 text-xs">
                  <div>البنود: {metrics.totalLines}</div>
                  <div>الأبواب: {metrics.totalDoors} ({metrics.readyDoors} جاهز)</div>
                  <div>الإجمالي: {formatSarFromHalala(metrics.totalHalala)}</div>
                  <div>المتبقي المؤكد: {formatSarFromHalala(metrics.outstandingBalanceHalala)}</div>
                </div>
              </section>
            </>
          )}
        </main>

      {/* ===================================================================== */}
      {/* MODAL 1: APPROVE ORDER (Factory Manager + AWAITING_APPROVAL ONLY!)    */}
      {/* ===================================================================== */}
      {approveModalOpen && safeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setApproveModalOpen(false)}
          data-testid="approve-order-modal"
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">اعتماد الطلب {safeOrder.orderCode}</h3>
            <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
              سيؤدي اعتماد الطلب إلى تحويل حالته من «بانتظار الاعتماد» إلى «معتمد»، وتجميد لقطة
              المواصفات المعتمدة بشكل نهائي غير قابل للتعديل المباشر.
            </p>
            <textarea
              rows={3}
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder="ملاحظة اعتماد مدير المصنع (اختياري)..."
              className={`mt-3 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveModalOpen(false)}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-approve-order-btn"
                disabled={busy}
                onClick={async () => {
                  const ok = await runAction({
                    action: "APPROVE_ORDER",
                    noteAr: approveNote,
                  });
                  if (ok) setApproveModalOpen(false);
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
              >
                اعتماد الطلب وتجميد المواصفات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: REQUEST CORRECTION (Mandatory Reason!)                       */}
      {/* ===================================================================== */}
      {correctionModalOpen && safeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCorrectionModalOpen(false)}
          data-testid="request-correction-modal"
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">طلب تصحيح على الطلب {safeOrder.orderCode}</h3>
            <p className="mt-1.5 text-xs text-stone-500">
              يرجى توضيح السبب الفني أو التجاري المطلوب تصحيحه قبل إعادة الإرسال (إلزامي).
            </p>
            <textarea
              rows={3}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              data-testid="correction-reason-input"
              placeholder="مثال: يرجى تأكيد سماكة الجدار للبند LN-01 (150 مم أم 180 مم) مع العميل..."
              className={`mt-3 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectionModalOpen(false)}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="submit-correction-btn"
                disabled={busy || correctionReason.trim().length < 5}
                onClick={async () => {
                  const ok = await runAction({
                    action: "REQUEST_CORRECTION",
                    reasonAr: correctionReason,
                  });
                  if (ok) setCorrectionModalOpen(false);
                }}
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                تحويل إلى «مطلوب تصحيح»
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: CREATE REVISION (Does NOT mutate frozen Approved Spec!)      */}
      {/* ===================================================================== */}
      {revisionModalOpen && safeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setRevisionModalOpen(false)}
          data-testid="create-revision-modal"
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">فتح مراجعة رسمية جديدة على {safeOrder.orderCode}</h3>
            <p className="mt-1 text-[11px] font-semibold text-[#0E6B4E]">
              ملاحظة حماية المواصفات: فتح المراجعة لا يعدّل لقطة المواصفات المعتمدة الحالية (
              {safeOrder.approvedSpec.activeVersion.versionId}) قبل اعتمادها رسمياً.
            </p>

            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="font-bold">البنود المتأثرة</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {safeOrder.lines.map((l) => {
                    const checked = revAffectedLines.includes(l.lineId);
                    return (
                      <label
                        key={l.lineId}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 px-2.5 py-1.5 font-bold dark:border-stone-700"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setRevAffectedLines((prev) =>
                              e.target.checked
                                ? [...prev, l.lineId]
                                : prev.filter((id) => id !== l.lineId)
                            )
                          }
                        />
                        <span>
                          {l.lineId} ({l.configuration.model})
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-bold">سبب المراجعة (إلزامي)</label>
                <input
                  type="text"
                  value={revReason}
                  onChange={(e) => setRevReason(e.target.value)}
                  data-testid="revision-reason-input"
                  placeholder="مثال: طلب العميل تغيير جهة الفتح للبند LN-03"
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                />
              </div>

              <div>
                <label className="font-bold">التعديل المقترح</label>
                <input
                  type="text"
                  value={revProposedChange}
                  onChange={(e) => setRevProposedChange(e.target.value)}
                  data-testid="revision-change-input"
                  placeholder="مثال: تغيير جهة المفصلات من يمين إلى يسار"
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                />
              </div>

              <div>
                <label className="font-bold">وصف تفصيلي وأثر مقترح (إلزامي)</label>
                <textarea
                  rows={3}
                  value={revDesc}
                  onChange={(e) => setRevDesc(e.target.value)}
                  data-testid="revision-desc-input"
                  placeholder="اشرح تفاصيل التعديل المطلوب وتأثيره المتوقع على الإنتاج..."
                  className={`mt-1 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionModalOpen(false)}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="submit-revision-btn"
                disabled={busy || revReason.trim().length < 4 || revDesc.trim().length < 5}
                onClick={async () => {
                  const ok = await runAction({
                    action: "CREATE_REVISION",
                    reasonAr: revReason,
                    descriptionAr: revDesc,
                    proposedChangeAr: revProposedChange,
                    affectedLineIds: revAffectedLines,
                  });
                  if (ok) {
                    setRevisionModalOpen(false);
                    setActiveTab("revisions");
                  }
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-50"
              >
                إرسال المراجعة للتقييم
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: RECORD PAYMENT (Always starts PENDING_VERIFICATION!)         */}
      {/* ===================================================================== */}
      {paymentModalOpen && safeOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setPaymentModalOpen(false)}
          data-testid="record-payment-modal"
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">تسجيل دفعة جديدة — {safeOrder.orderCode}</h3>
            <p className="mt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              تُسجَّل الدفعة الجديدة بحالة «بانتظار التحقق» ولا تُخصم من الرصيد المتبقي المؤكد قبل
              تأكيد مدير المصنع.
            </p>

            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="font-bold">المبلغ بالريال السعودي</label>
                <div className="relative mt-1">
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    dir="ltr"
                    value={payAmountSar}
                    onChange={(e) => setPayAmountSar(e.target.value)}
                    data-testid="record-payment-amount-input"
                    className={`w-full rounded-xl border py-2 pl-3.5 pr-14 font-mono text-sm font-black outline-none focus:border-[#0E6B4E] ${inputCls}`}
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-stone-500">
                    SAR
                  </span>
                </div>
              </div>

              <div>
                <label className="font-bold">طريقة السداد</label>
                <select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(e.target.value as "bank_transfer" | "cash_with_rep" | "pos_mada")
                  }
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                >
                  <option value="bank_transfer">تحويل بنكي</option>
                  <option value="cash_with_rep">نقد مع المندوب</option>
                  <option value="pos_mada">شبكة / نقاط بيع</option>
                </select>
              </div>

              <div>
                <label className="font-bold">مرجع أو اسم ملف الإيصال (اختياري)</label>
                <input
                  type="text"
                  value={payReceiptName}
                  onChange={(e) => setPayReceiptName(e.target.value)}
                  placeholder="مثال: bank-transfer-ref-9912.pdf"
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                />
              </div>

              <div>
                <label className="font-bold">ملاحظات</label>
                <textarea
                  rows={2}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="تفاصيل إضافية عن الدفعة..."
                  className={`mt-1 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="submit-record-payment-btn"
                disabled={busy || Number(payAmountSar) <= 0}
                onClick={async () => {
                  const ok = await runAction({
                    action: "RECORD_PAYMENT",
                    amountHalala: Math.round(Number(payAmountSar) * 100),
                    method: payMethod,
                    receiptFileName: payReceiptName || null,
                    notesAr: payNotes || null,
                  });
                  if (ok) {
                    setPaymentModalOpen(false);
                    setActiveTab("payments");
                  }
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-50"
              >
                حفظ الدفعة (بانتظار التحقق)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: STOCK SHORTAGE DETAILS & FOLLOW-UP                           */}
      {/* ===================================================================== */}
      {stockAlertModalOpen && safeOrder && safeOrder.stockAlerts.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setStockAlertModalOpen(false)}
          data-testid="stock-shortage-modal"
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <h3 className="text-sm font-black">تفاصيل ومتابعة تنبيه نقص المخزون</h3>
              <button type="button" onClick={() => setStockAlertModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            {safeOrder.stockAlerts.map((alert) => (
              <div key={alert.alertId} className="mt-3 space-y-3 text-xs">
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3 font-bold text-emerald-950">
                  فصل الاعتماد عن توفر المخزون: اعتماد الطلب {safeOrder.orderCode} سارٍ ولا يُلغى
                  بسبب هذا العجز؛ يُقيّد فقط استكمال المحطة المتأثرة حتى وصول التوريد.
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-2xl border border-stone-200 p-3 text-center dark:border-stone-700">
                  <div>
                    <div className="text-stone-500">المطلوب</div>
                    <div className="font-mono text-base font-black">{alert.requiredQty}</div>
                  </div>
                  <div>
                    <div className="text-stone-500">المتاح الفعلي</div>
                    <div className="font-mono text-base font-black">{alert.availableQty}</div>
                  </div>
                  <div>
                    <div className="text-rose-600">العجز</div>
                    <div className="font-mono text-base font-black text-rose-700">
                      {alert.shortageQty}
                    </div>
                  </div>
                </div>
                <div>
                  <strong>المادة:</strong> {alert.materialNameAr} ({alert.materialCode})
                </div>
                <div>
                  <strong>الأبواب المتأثرة:</strong>{" "}
                  <span dir="ltr" className="font-mono font-bold">
                    {alert.affectedDoorCodes.join(", ")}
                  </span>
                </div>
                {alert.resolutionNoteAr && (
                  <div className="text-stone-600 dark:text-stone-300">
                    <strong>ملاحظة التوريد الحالية:</strong> {alert.resolutionNoteAr}
                  </div>
                )}

                {perms.canManageStockAlerts && (
                  <div className="space-y-2 border-t border-stone-200 pt-3 dark:border-stone-800">
                    <label className="font-bold">تحديث حالة المتابعة:</label>
                    <select
                      value={stockUpdateStatus}
                      onChange={(e) =>
                        setStockUpdateStatus(
                          e.target.value as "OPEN_SHORTAGE" | "PO_FOLLOWUP" | "RESOLVED_RECEIVED"
                        )
                      }
                      className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                    >
                      <option value="OPEN_SHORTAGE">نقص مفتوح — قيد المتابعة</option>
                      <option value="PO_FOLLOWUP">طلب شراء تكميلي قيد التوريد</option>
                      <option value="RESOLVED_RECEIVED">تم استلام المواد ومعالجة العجز</option>
                    </select>
                    <input
                      type="text"
                      value={stockUpdateNote}
                      onChange={(e) => setStockUpdateNote(e.target.value)}
                      placeholder="ملاحظة التحديث (مثل: تأكيد وصول الشحنة غداً الساعة 10 ص)"
                      className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                    />
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="submit-stock-alert-update-btn"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await runAction({
                            action: "UPDATE_STOCK_ALERT",
                            alertId: alert.alertId,
                            status: stockUpdateStatus,
                            resolutionNoteAr: stockUpdateNote,
                          });
                          if (ok) setStockAlertModalOpen(false);
                        }}
                        className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
                      >
                        حفظ متابعة المخزون
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: IMPORT ORDER JSON (Screen 04 / 05 — No Fabricated History!)  */}
      {/* ===================================================================== */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setImportModalOpen(false)}
          data-testid="import-json-modal"
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <div className="flex items-center gap-2 text-sm font-black">
                <FileJson className="h-4 w-4 text-[#B87A3D]" />
                <span>استيراد ملف طلب JSON (من الشاشة 04 أو 05)</span>
              </div>
              <button type="button" onClick={() => setImportModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-stone-500">
              يُستورد الطلب ببياناته التجارية والبنود والدفعة المقدمة فقط دون اختلاق سجلات إنتاج أو
              جودة وهمية.
            </p>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold hover:border-[#B87A3D] dark:border-stone-700">
              <Upload className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>اختيار ملف JSON من الجهاز</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setImportJsonText(await file.text());
                  }
                }}
              />
            </label>
            <textarea
              rows={6}
              dir="ltr"
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              data-testid="import-json-textarea"
              placeholder='{"orderId":"ORD-2026-9901","customer":{"name":"..."},"lines":[...]}'
              className={`mt-2.5 w-full rounded-xl border p-2.5 font-mono text-[11px] ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="submit-import-json-btn"
                disabled={busy || !importJsonText.trim()}
                onClick={async () => {
                  const ok = await runAction({
                    action: "IMPORT_JSON_ORDER",
                    rawJson: importJsonText,
                  });
                  if (ok) setImportModalOpen(false);
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-50"
              >
                استيراد وعرض الطلب
              </button>
            </div>
          </div>
        </div>
      )}
    </SindeanAppShell>
  );
}
