"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  FileJson,
  ListFilter,
  RotateCcw,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanToast,
} from "@/components/ui";
import { APPROVAL_ROLE_META } from "@/domain/approval/config";
import {
  buildApprovalExportPayload,
  calculateOrderBomAndAvailability,
  evaluateApprovalReadiness,
  evaluateOrderTechnicalRules,
  evaluatePaymentStatus,
} from "@/domain/approval/engine";
import type {
  ApprovalOrderDto,
  ApprovalRoleKey,
  ApprovalWorkspaceResponse,
} from "@/domain/approval/types";
import {
  ApprovalQueueSidebar,
  type QueueFilterMode,
} from "./ApprovalQueueSidebar";
import { ApprovalReviewWorkspace } from "./ApprovalReviewWorkspace";
import { ApprovalDecisionPanel } from "./ApprovalDecisionPanel";
import {
  ApprovalAuxModals,
  ApprovalImpactModal,
  ApprovalSuccessView,
} from "./ApprovalModalsAndSuccess";

interface Props {
  initialWorkspace: ApprovalWorkspaceResponse;
  initialRole: ApprovalRoleKey;
  initialOrderCode: string | null;
  initialDemoMode: boolean;
}

export function ApprovalWorkspaceClient({
  initialWorkspace,
  initialRole,
  initialOrderCode,
  initialDemoMode,
}: Props) {
  const [workspace, setWorkspace] = useState<ApprovalWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<ApprovalRoleKey>(initialRole);
  const [filterMode, setFilterMode] = useState<QueueFilterMode>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(() => {
    if (
      initialOrderCode &&
      initialWorkspace.orders.some((o) => o.orderCode === initialOrderCode)
    ) {
      return initialOrderCode;
    }
    return initialWorkspace.orders[0]?.orderCode ?? null;
  });

  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [customWasteRates, setCustomWasteRates] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  // Modals & Success State
  const [approveModalState, setApproveModalState] = useState<{
    open: boolean;
    withShortage: boolean;
  }>({ open: false, withShortage: false });
  const [forwardModalOpen, setForwardModalOpen] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [successOrderCode, setSuccessOrderCode] = useState<string | null>(null);

  const anyModalOpen =
    approveModalState.open ||
    forwardModalOpen ||
    correctionModalOpen ||
    rejectModalOpen ||
    importModalOpen;

  // Filtered & sorted queue (Oldest -> Newest)
  const visibleOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.orders
      .filter((ord) => {
        if (filterMode === "MY_QUEUE") {
          if (role === "factory_manager") {
            if (ord.status !== "AWAITING_APPROVAL") return false;
          } else {
            if (ord.status !== "SUBMITTED" && ord.status !== "IN_REVIEW") return false;
          }
        } else if (filterMode === "AWAITING_APPROVAL") {
          if (ord.status !== "AWAITING_APPROVAL") return false;
        } else if (filterMode === "SUBMITTED_OR_REVIEW") {
          if (ord.status !== "SUBMITTED" && ord.status !== "IN_REVIEW") return false;
        } else if (filterMode === "PROCESSED") {
          if (
            ord.status !== "APPROVED" &&
            ord.status !== "REJECTED" &&
            ord.status !== "CORRECTION_REQUIRED"
          ) {
            return false;
          }
        }

        if (
          q &&
          !ord.orderCode.toLowerCase().includes(q) &&
          !ord.customer.name.toLowerCase().includes(q)
        ) {
          return false;
        }

        if (onlyCritical) {
          const tech = evaluateOrderTechnicalRules(
            ord.lines,
            workspace.publishedCatalog
          );
          const bom = calculateOrderBomAndAvailability(
            ord.lines,
            workspace.materialStocks,
            customWasteRates,
            workspace.publishedCatalog
          );
          if (
            tech.totalBlockingErrors === 0 &&
            bom.shortageMaterialsCount === 0 &&
            ord.priority !== "urgent"
          ) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        // Float user-submitted live orders from Screen 04 to top so newly created orders are immediately visible!
        const aLive = a.scenarioTag === "live_submitted_from_04" ? 1 : 0;
        const bLive = b.scenarioTag === "live_submitted_from_04" ? 1 : 0;
        if (aLive !== bLive) return bLive - aLive;
        if (aLive === 1 && bLive === 1) {
          return new Date(b.enteredQueueAt).getTime() - new Date(a.enteredQueueAt).getTime();
        }
        return new Date(a.enteredQueueAt).getTime() - new Date(b.enteredQueueAt).getTime();
      });
  }, [
    workspace.orders,
    workspace.materialStocks,
    workspace.publishedCatalog,
    filterMode,
    role,
    searchQuery,
    onlyCritical,
    customWasteRates,
  ]);

  const selectedOrder: ApprovalOrderDto | null = useMemo(() => {
    const found =
      workspace.orders.find((o) => o.orderCode === selectedOrderCode) ??
      visibleOrders[0] ??
      null;
    return found;
  }, [workspace.orders, visibleOrders, selectedOrderCode]);

  const successOrder: ApprovalOrderDto | null = useMemo(() => {
    if (!successOrderCode) return null;
    return workspace.orders.find((o) => o.orderCode === successOrderCode) ?? null;
  }, [workspace.orders, successOrderCode]);

  // Derived Single-Source-of-Truth evaluations for selectedOrder (bound live to Published Catalog!)
  const tech = useMemo(
    () =>
      selectedOrder
        ? evaluateOrderTechnicalRules(selectedOrder.lines, workspace.publishedCatalog)
        : null,
    [selectedOrder, workspace.publishedCatalog]
  );

  const bom = useMemo(
    () =>
      selectedOrder
        ? calculateOrderBomAndAvailability(
            selectedOrder.lines,
            workspace.materialStocks,
            customWasteRates,
            workspace.publishedCatalog
          )
        : null,
    [selectedOrder, workspace.materialStocks, customWasteRates, workspace.publishedCatalog]
  );

  const payment = useMemo(
    () =>
      selectedOrder
        ? evaluatePaymentStatus(
            selectedOrder.paymentSummary,
            workspace.requireDepositPolicy
          )
        : null,
    [selectedOrder, workspace.requireDepositPolicy]
  );

  const readiness = useMemo(
    () =>
      selectedOrder && tech && bom && payment
        ? evaluateApprovalReadiness(selectedOrder, tech, bom, payment, role)
        : null,
    [selectedOrder, tech, bom, payment, role]
  );

  // Toast auto-dismiss
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  // GLOBAL J / K KEYBOARD SHORTCUTS (Section 7) & ESCAPE MODAL CLOSING
  // Strictly disabled inside input / textarea / select / contenteditable AND while any modal is open!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (anyModalOpen) {
          setApproveModalState({ open: false, withShortage: false });
          setForwardModalOpen(false);
          setCorrectionModalOpen(false);
          setRejectModalOpen(false);
          setImportModalOpen(false);
        } else if (queueDrawerOpen) {
          setQueueDrawerOpen(false);
        }
        return;
      }

      if (anyModalOpen || e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target && typeof target.tagName === "string") {
        const tag = target.tagName.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      const key = e.key.toLowerCase();
      if (key !== "j" && key !== "k") return;
      if (visibleOrders.length === 0) return;

      e.preventDefault();
      const idx = visibleOrders.findIndex(
        (o) => o.orderCode === selectedOrder?.orderCode
      );
      const nextIdx =
        key === "j"
          ? idx < 0
            ? 0
            : Math.min(visibleOrders.length - 1, idx + 1)
          : idx <= 0
            ? 0
            : idx - 1;
      const nextOrd = visibleOrders[nextIdx];
      if (nextOrd) {
        setSuccessOrderCode(null);
        setSelectedOrderCode(nextOrd.orderCode);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [anyModalOpen, queueDrawerOpen, visibleOrders, selectedOrder?.orderCode]);

  const runAction = async (
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; affectedOrder?: ApprovalOrderDto }> => {
    setBusy(true);
    try {
      const res = await fetch("/api/approval/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, role }),
      });
      const data = (await res.json()) as {
        workspace?: ApprovalWorkspaceResponse;
        affectedOrder?: ApprovalOrderDto;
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
      setToast({ kind: "success", text: data.messageAr ?? "تم تنفيذ الإجراء بنجاح." });
      return { ok: true, affectedOrder: data.affectedOrder };
    } catch {
      setToast({ kind: "error", text: "تعذر الاتصال بخادم المنصة." });
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const handleExportApprovalJson = (ord: ApprovalOrderDto) => {
    const orderBom = calculateOrderBomAndAvailability(
      ord.lines,
      workspace.materialStocks,
      customWasteRates
    );
    const payload = buildApprovalExportPayload(ord, orderBom);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-approval-${ord.orderCode}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast({
      kind: "success",
      text: `تم تصدير ملف اعتماد الطلب ${ord.orderCode} بصيغة JSON.`,
    });
  };

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";

  return (
    <SindeanAppShell
      activeNavId="approval"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      themeToggleTestId="approval-theme-toggle"
      breadcrumbs={[
        { label: "الطلبات", href: "/orders" },
        { label: "المراجعة والاعتماد" },
      ]}
      headerBadge={
        workspace.publishedCatalog ? (
          <Link
            href="/catalog-studio"
            data-testid="approval-catalog-version-badge"
            title="إصدار الكتالوج المنشور المستخدم حياً لاحتساب BOM والتحقق الفني"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <span>كتالوج BOM:</span>
            <span dir="ltr" className="font-mono font-black">
              {workspace.publishedCatalog.catalogVersion}
            </span>
          </Link>
        ) : undefined
      }
      resolveNavHref={(item) => {
        if (!item.href) return "/dashboard";
        if (!selectedOrder) return item.href;
        if (item.id === "revisions") return `/revisions?orderId=${encodeURIComponent(selectedOrder.orderCode)}`;
        if (item.id === "documents") return `/documents?orderId=${encodeURIComponent(selectedOrder.orderCode)}`;
        if (item.id === "work-orders") {
          return selectedOrder.status === "APPROVED"
            ? `/work-orders?createFor=${encodeURIComponent(selectedOrder.orderCode)}`
            : `/work-orders?orderId=${encodeURIComponent(selectedOrder.orderCode)}`;
        }
        if (item.id === "delivery") return `/delivery?orderId=${encodeURIComponent(selectedOrder.orderCode)}`;
        return item.href;
      }}
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "approval-role-switcher",
        ariaLabel: "تبديل الدور الوظيفي",
        onChange: (next) => {
          setRole(next as ApprovalRoleKey);
          setSuccessOrderCode(null);
        },
        options: [
          {
            value: "factory_manager",
            labelAr: `الدور: ${APPROVAL_ROLE_META.factory_manager.titleAr} (${APPROVAL_ROLE_META.factory_manager.actorName})`,
            shortLabelAr: APPROVAL_ROLE_META.factory_manager.titleAr,
            actorName: APPROVAL_ROLE_META.factory_manager.actorName,
          },
          {
            value: "coordinator",
            labelAr: `الدور: ${APPROVAL_ROLE_META.coordinator.titleAr} (${APPROVAL_ROLE_META.coordinator.actorName})`,
            shortLabelAr: APPROVAL_ROLE_META.coordinator.titleAr,
            actorName: APPROVAL_ROLE_META.coordinator.actorName,
          },
        ],
      }}
      headerActions={
        <button
          type="button"
          data-testid="open-queue-drawer-btn"
          onClick={() => setQueueDrawerOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#171412] px-3 text-xs font-extrabold text-white xl:hidden dark:bg-[#0E6B4E] cursor-pointer"
        >
          <ListFilter className="h-3.5 w-3.5 text-[#E5B176] dark:text-emerald-200" />
          <span>قائمة الانتظار ({visibleOrders.length})</span>
        </button>
      }
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={toast?.kind === "error" ? "error" : "success"}
          testId="approval-toast"
          onClose={() => setToast(null)}
        />
      }
    >
      {/* Tablet/Mobile Queue Drawer (< xl) */}
      {queueDrawerOpen && (
        <div
          className="no-print fixed inset-0 z-40 flex bg-black/55 xl:hidden"
          onClick={() => setQueueDrawerOpen(false)}
        >
          <div
            className="h-full w-full max-w-sm p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <ApprovalQueueSidebar
              orders={visibleOrders}
              allOrdersCount={workspace.orders.length}
              stocks={workspace.materialStocks}
              role={role}
              selectedOrderCode={selectedOrder?.orderCode ?? null}
              searchQuery={searchQuery}
              filterMode={filterMode}
              onlyCritical={onlyCritical}
              darkMode={darkMode}
              onSearchChange={setSearchQuery}
              onFilterModeChange={setFilterMode}
              onOnlyCriticalChange={setOnlyCritical}
              onSelectOrder={(code) => {
                setSuccessOrderCode(null);
                setSelectedOrderCode(code);
              }}
              onCloseMobileDrawer={() => setQueueDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="mx-auto w-full max-w-[1640px] flex-1 space-y-4 p-4 sm:p-6">
          {/* Unified Compact Executive Header */}
          <SindeanPageHeader
            title="المراجعة والاعتماد الفني للطلبات"
            badges={
              <>
                <SindeanStatusBadge tone="bronze">
                  <span dir="ltr" className="font-mono font-extrabold">
                    {visibleOrders.length}
                  </span>{" "}
                  طلب في القائمة
                </SindeanStatusBadge>
                {selectedOrder && (
                  <SindeanStatusBadge tone="emerald" mono>
                    {selectedOrder.orderCode}
                  </SindeanStatusBadge>
                )}
              </>
            }
            description="التحقق من المواصفات الفنية وقائمة المواد (BOM) وتوفر المخزون وتثبيت لقطة المواصفات وتوليد معرفات الأبواب الفردية."
            actions={
              <>
                <button
                  type="button"
                  data-testid="open-approval-import-btn"
                  title="استيراد JSON"
                  aria-label="استيراد JSON"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                >
                  <FileJson className="h-3.5 w-3.5 text-[#B87A3D]" />
                  <span>استيراد JSON</span>
                </button>

                {(initialDemoMode || true) && (
                  <button
                    type="button"
                    data-testid="reset-approval-demo-btn"
                    disabled={busy}
                    onClick={async () => {
                      const res = await runAction({ action: "RESET_APPROVAL_DEMO" });
                      if (res.ok) {
                        setSuccessOrderCode(null);
                        setCustomWasteRates({});
                        setSelectedOrderCode("ORD-2026-0051");
                      }
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                    title="إعادة تعيين بيانات العرض التجريبية"
                    aria-label="إعادة تعيين بيانات العرض التجريبية"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>إعادة التعيين</span>
                  </button>
                )}
              </>
            }
          />

          {/* Approval Success View OR 3-Column Industrial Decision Center */}
          {successOrder ? (
            <ApprovalSuccessView
              order={successOrder}
              darkMode={darkMode}
              onBackToQueue={() => {
                setSuccessOrderCode(null);
                const nextPending = workspace.orders.find(
                  (o) =>
                    o.status === "AWAITING_APPROVAL" &&
                    o.orderCode !== successOrder.orderCode
                );
                if (nextPending) setSelectedOrderCode(nextPending.orderCode);
              }}
              onExportJson={() => handleExportApprovalJson(successOrder)}
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-[310px_minmax(0,1fr)_315px] xl:items-start">
              {/* RIGHT COLUMN (Desktop 1440px): Review Queue */}
              <div className="hidden xl:sticky xl:top-3 xl:block xl:h-[calc(100vh-92px)]">
                <ApprovalQueueSidebar
                  orders={visibleOrders}
                  allOrdersCount={workspace.orders.length}
                  stocks={workspace.materialStocks}
                  role={role}
                  selectedOrderCode={selectedOrder?.orderCode ?? null}
                  searchQuery={searchQuery}
                  filterMode={filterMode}
                  onlyCritical={onlyCritical}
                  darkMode={darkMode}
                  onSearchChange={setSearchQuery}
                  onFilterModeChange={setFilterMode}
                  onOnlyCriticalChange={setOnlyCritical}
                  onSelectOrder={(code) => {
                    setSuccessOrderCode(null);
                    setSelectedOrderCode(code);
                  }}
                />
              </div>

              {/* CENTER COLUMN: Order Review Evidence Workspace */}
              <div className="min-w-0">
                {selectedOrder && tech && bom && payment ? (
                  <ApprovalReviewWorkspace
                    order={selectedOrder}
                    role={role}
                    tech={tech}
                    bom={bom}
                    payment={payment}
                    requireDepositPolicy={workspace.requireDepositPolicy}
                    customWasteRates={customWasteRates}
                    darkMode={darkMode}
                    busy={busy}
                    onWasteRateChange={(code, rate) =>
                      setCustomWasteRates((prev) => ({ ...prev, [code]: rate }))
                    }
                    onToggleDepositPolicy={async (nextVal) => {
                      await runAction({
                        action: "TOGGLE_DEPOSIT_POLICY",
                        requireDepositPolicy: nextVal,
                      });
                    }}
                  />
                ) : (
                  <div className={`rounded-3xl border p-10 text-center text-xs text-stone-500 ${cardCls}`}>
                    اختر طلباً من قائمة الانتظار للبدء في المراجعة الفنية وفحص المخزون.
                  </div>
                )}
              </div>

              {/* LEFT COLUMN (Desktop 1440px): Decision Panel */}
              <div className="xl:sticky xl:top-3">
                {selectedOrder && tech && bom && payment && readiness && (
                  <ApprovalDecisionPanel
                    order={selectedOrder}
                    role={role}
                    tech={tech}
                    bom={bom}
                    payment={payment}
                    readiness={readiness}
                    darkMode={darkMode}
                    busy={busy}
                    onStartReview={async () => {
                      await runAction({
                        action: "START_REVIEW",
                        orderCode: selectedOrder.orderCode,
                      });
                    }}
                    onOpenForwardModal={() => setForwardModalOpen(true)}
                    onOpenCorrectionModal={() => setCorrectionModalOpen(true)}
                    onOpenApproveModal={(withShortage) =>
                      setApproveModalState({ open: true, withShortage })
                    }
                    onOpenRejectModal={() => setRejectModalOpen(true)}
                    onOpenSuccessDetails={() =>
                      setSuccessOrderCode(selectedOrder.orderCode)
                    }
                    onSwitchRole={(nextRole) => {
                      setRole(nextRole);
                      setToast({
                        kind: "success",
                        text: `تم التبديل إلى دور «${APPROVAL_ROLE_META[nextRole].titleAr}» بنجاح.`,
                      });
                    }}
                    onExportJson={() => handleExportApprovalJson(selectedOrder)}
                    onAttemptDuplicateApprovalTest={async () => {
                      await runAction({
                        action: "APPROVE_ORDER",
                        orderCode: selectedOrder.orderCode,
                      });
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </main>

      {/* Approval Impact Review Modal */}
      {selectedOrder && tech && bom && payment && (
        <ApprovalImpactModal
          open={approveModalState.open}
          withShortage={approveModalState.withShortage}
          order={selectedOrder}
          tech={tech}
          bom={bom}
          payment={payment}
          darkMode={darkMode}
          busy={busy}
          onClose={() => setApproveModalState({ open: false, withShortage: false })}
          onConfirm={async ({
            warningsAcknowledged,
            shortageAcknowledged,
            shortageHandlingNoteAr,
          }) => {
            const res = await runAction({
              action: "APPROVE_ORDER",
              orderCode: selectedOrder.orderCode,
              withShortage: approveModalState.withShortage || bom.shortageMaterialsCount > 0,
              warningsAcknowledged,
              shortageAcknowledged,
              shortageHandlingNoteAr,
              customWasteRates,
            });
            if (res.ok) {
              setApproveModalState({ open: false, withShortage: false });
              setSuccessOrderCode(selectedOrder.orderCode);
            }
          }}
        />
      )}

      {/* Coordinator Forward, Request Correction, Manager Reject, JSON Import Modals */}
      <ApprovalAuxModals
        order={selectedOrder}
        darkMode={darkMode}
        busy={busy}
        forwardOpen={forwardModalOpen}
        correctionOpen={correctionModalOpen}
        rejectOpen={rejectModalOpen}
        importOpen={importModalOpen}
        onCloseAll={() => {
          setForwardModalOpen(false);
          setCorrectionModalOpen(false);
          setRejectModalOpen(false);
          setImportModalOpen(false);
        }}
        onConfirmForward={async (noteAr) => {
          if (!selectedOrder) return;
          const res = await runAction({
            action: "FORWARD_TO_APPROVAL",
            orderCode: selectedOrder.orderCode,
            coordinatorNoteForManagerAr: noteAr,
          });
          if (res.ok) setForwardModalOpen(false);
        }}
        onConfirmCorrection={async (payload) => {
          if (!selectedOrder) return;
          const res = await runAction({
            action: "REQUEST_CORRECTION",
            orderCode: selectedOrder.orderCode,
            ...payload,
          });
          if (res.ok) setCorrectionModalOpen(false);
        }}
        onConfirmReject={async (reasonAr) => {
          if (!selectedOrder) return;
          const res = await runAction({
            action: "REJECT_ORDER",
            orderCode: selectedOrder.orderCode,
            reasonAr,
          });
          if (res.ok) setRejectModalOpen(false);
        }}
        onConfirmImportJson={async (rawJson) => {
          const res = await runAction({
            action: "IMPORT_JSON_ORDER",
            rawJson,
          });
          if (res.ok) {
            setImportModalOpen(false);
            if (res.affectedOrder) {
              setSelectedOrderCode(res.affectedOrder.orderCode);
              setFilterMode("ALL");
            }
          }
        }}
      />
    </SindeanAppShell>
  );
}
