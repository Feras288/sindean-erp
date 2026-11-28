"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  FileCheck2,
  Lock,
  RotateCcw,
  ShieldAlert,
  Truck,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
} from "@/components/ui";
import { DELIVERY_ROLES, DELIVERY_TABS_META } from "@/domain/delivery/config";
import {
  buildDeliveryHistoryCsv,
  computeDeliveryModel,
} from "@/domain/delivery/engine";
import type {
  DeliveryExceptionReasonCode,
  DeliveryPodPhotoMetadata,
  DeliveryRoleKey,
  DeliveryTabKey,
  DeliveryWorkspaceResponse,
} from "@/domain/delivery/types";
import { formatSarMinor } from "@/domain/payments/engine";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import {
  DispatchModal,
  ExceptionModal,
  HandoverModal,
  IssuePermitModal,
  PrintablePermitModal,
} from "./DeliveryModals";
import {
  DispatchTab,
  EligibilityTab,
  HandoverTab,
  HistoryTab,
} from "./DeliveryTabsContent";

interface DeliveryWorkspaceClientProps {
  initialWorkspace: DeliveryWorkspaceResponse;
  initialTab?: DeliveryTabKey;
  initialOrderId?: string | null;
  initialPermitCode?: string | null;
}

interface ToastItem {
  id: number;
  kind: "success" | "error";
  text: string;
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function DeliveryWorkspaceClient({
  initialWorkspace,
  initialTab = "eligibility",
  initialOrderId = null,
  initialPermitCode = null,
}: DeliveryWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<DeliveryWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<DeliveryRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<DeliveryTabKey>(initialTab);
  const [searchQuery, setSearchQuery] = useState(initialOrderId ?? "");
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);

  // Modals
  const [issueOrderCode, setIssueOrderCode] = useState<string | null>(null);
  const [dispatchPermitCode, setDispatchPermitCode] = useState<string | null>(
    null
  );
  const [handoverPermitCode, setHandoverPermitCode] = useState<string | null>(
    null
  );
  const [exceptionPermitCode, setExceptionPermitCode] = useState<string | null>(
    null
  );
  const [printPermitCode, setPrintPermitCode] = useState<string | null>(
    initialPermitCode
  );

  // Deterministic live Riyadh clock initialized from server generatedAt
  const initialMs = useMemo(() => {
    const t = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(t) ? t : 1795400000000;
  }, [initialWorkspace.generatedAt]);
  const [nowMs, setNowMs] = useState(initialMs);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback((kind: "success" | "error", text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const perms = DELIVERY_ROLES[role] ?? DELIVERY_ROLES.delivery_coordinator;
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  const model = useMemo(
    () =>
      computeDeliveryModel({
        candidates: workspace.candidates,
        permits: workspace.permits,
      }),
    [workspace.candidates, workspace.permits]
  );

  const filteredGates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return model.gates;
    return model.gates.filter((g) =>
      [
        g.candidate.orderCode,
        g.candidate.customerName,
        g.candidate.billingPartyName,
        g.candidate.city,
        g.permit?.permitCode ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [model.gates, searchQuery]);

  const permitByCode = useMemo(
    () => new Map(workspace.permits.map((p) => [p.permitCode, p])),
    [workspace.permits]
  );

  const handleRoleSwitch = async (nextRole: DeliveryRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/delivery?role=${encodeURIComponent(nextRole)}`);
      const data = (await res.json()) as DeliveryWorkspaceResponse & {
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تبديل الدور.");
        return;
      }
      setRole(nextRole);
      setWorkspace(data);
      if (nextRole === "driver") setActiveTab("handover");
      else if (nextRole === "warehouse_officer") setActiveTab("dispatch");
      notify(
        "success",
        `تم التبديل إلى دور «${DELIVERY_ROLES[nextRole].titleAr}» (${DELIVERY_ROLES[nextRole].actorName}).`
      );
    } catch {
      notify("error", "تعذر الاتصال بالخادم لتبديل الدور.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (body: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await fetch("/api/delivery/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, role }),
      });
      const data = (await res.json()) as {
        workspace?: DeliveryWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تنفيذ العملية.");
        return false;
      }
      if (data.workspace) setWorkspace(data.workspace);
      if (data.messageAr) notify("success", data.messageAr);
      return true;
    } catch {
      notify("error", "خطأ في الاتصال أثناء تنفيذ الإجراء.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildDeliveryHistoryCsv(workspace.permits);
    triggerDownload(
      csv,
      `sindean-delivery-permits-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8"
    );
    notify("success", "تم تصدير سجل أذون التسليم والشحنات بصيغة CSV آمنة.");
  };

  return (
    <SindeanAppShell
      activeNavId="delivery"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "إذن التسليم والشحن والتسليم الميداني" }]}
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
        disabled: busy,
        testId: "delivery-role-switcher",
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => handleRoleSwitch(next as DeliveryRoleKey),
        options: (Object.keys(DELIVERY_ROLES) as DeliveryRoleKey[]).map(
          (rk) => ({
            value: rk,
            labelAr: DELIVERY_ROLES[rk].titleAr,
            shortLabelAr: DELIVERY_ROLES[rk].titleAr,
            actorName: DELIVERY_ROLES[rk].actorName,
          })
        ),
      }}
      showLiveNotifications={!workspace.restrictedExternalRole}
    >
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 lg:p-6">
            {workspace.restrictedExternalRole ? (
              <div
                data-testid="delivery-restricted-banner"
                className="mx-auto max-w-2xl rounded-3xl border border-amber-300 bg-white p-8 text-center shadow-sm dark:border-amber-700 dark:bg-stone-900"
              >
                <ShieldAlert className="mx-auto h-12 w-12 text-[#B87A3D]" />
                <h1 className="mt-3 font-display text-xl font-extrabold">
                  مركز أذون التسليم والشحن مقيد داخلياً
                </h1>
                <p className="mt-2 text-sm text-[#5C534B] dark:text-stone-300">
                  {workspace.restrictedMessageAr}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  <Link
                    href="/track"
                    className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
                  >
                    فتح تتبع الشحنة العام (/track)
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRoleSwitch("delivery_coordinator")}
                    className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-bold"
                  >
                    العودة لمسؤول التسليم والشحن
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Header (Unified SindeanPageHeader) */}
                <SindeanPageHeader
                  title="إذن التسليم والشحن والتسليم الميداني"
                  badges={
                    <SindeanStatusBadge tone="neutral">
                      {perms.actorName} · {perms.titleAr}
                    </SindeanStatusBadge>
                  }
                  description="تطبيق صارم للبوابة المزدوجة (100% جاهزية بعد الجودة + 0 ر.س متبقٍ في الشاشة 15)، مسح تحميل QR، وتوقيع الاستلام الميداني لإخراج الأبواب تلقائياً من لوحة الإنتاج."
                  actions={
                    <div className="no-print flex flex-wrap items-center gap-2">
                      <Link
                        href="/payments"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      >
                        <CreditCard className="h-4 w-4 text-[#0E6B4E]" />
                        المدفوعات (15)
                      </Link>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      >
                        <Download className="h-4 w-4 text-[#B87A3D]" />
                        تصدير CSV
                      </button>
                      {perms.canResetDemo && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction({ action: "RESET_DEMO_DATA" })}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          استعادة التجريبي
                        </button>
                      )}
                    </div>
                  }
                />

                {/* Driver Scope Banner */}
                {perms.isDriverScoped && (
                  <div
                    data-testid="driver-scope-banner"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3 text-xs font-bold text-sky-950"
                  >
                    <span>
                      نطاق السائق الميداني: تعرض الشحنات المسندة إليك فقط ({workspace.scopedDriverName}).
                    </span>
                    <span className="font-mono">{workspace.permits.length} شحنات مسندة</span>
                  </div>
                )}

                {/* 4 Interactive KPI Cards (Unified SindeanKpiCard) */}
                <section
                  aria-label="مؤشرات التسليم والشحن"
                  className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
                >
                  <SindeanKpiCard
                    data-testid="kpi-eligible-orders"
                    label="مؤهل لإصدار الإذن الآن"
                    tone="emerald"
                    active={activeTab === "eligibility"}
                    icon={<FileCheck2 className="h-4 w-4 text-[#0E6B4E] dark:text-emerald-400" />}
                    value={model.kpis.eligibleAwaitingPermitCount}
                    sublabel={
                      <span>
                        100% جاهز + 0 ر.س · محجوز للسداد:{" "}
                        <strong className="text-rose-700 dark:text-rose-300">
                          {model.kpis.blockedPaymentHoldCount}
                        </strong>{" "}
                        ({formatSarMinor(model.kpis.blockedPaymentHoldBalanceMinor)})
                      </span>
                    }
                    onClick={() => setActiveTab("eligibility")}
                  />

                  <SindeanKpiCard
                    data-testid="kpi-loading-dispatch"
                    label="أذون قيد التحميل والشحن"
                    tone="warning"
                    active={activeTab === "dispatch"}
                    icon={<Truck className="h-4 w-4 text-amber-700 dark:text-amber-300" />}
                    value={model.kpis.loadingAndReadyDispatchCount}
                    sublabel="إذن تسليم نشط · يتطلب مسح QR لجميع الأبواب قبل الانطلاق"
                    onClick={() => setActiveTab("dispatch")}
                  />

                  <SindeanKpiCard
                    data-testid="kpi-in-transit"
                    label="في الطريق للتسليم الميداني"
                    tone="info"
                    active={activeTab === "handover"}
                    icon={<ClipboardCheck className="h-4 w-4 text-sky-700 dark:text-sky-300" />}
                    value={model.kpis.inTransitCount}
                    sublabel={
                      <span>
                        {model.kpis.inTransitDoorsCount} أبواب · عوائق ميدانية معلقة:{" "}
                        <strong className="text-rose-700 dark:text-rose-300">
                          {model.kpis.exceptionHoldCount}
                        </strong>
                      </span>
                    }
                    onClick={() => setActiveTab("handover")}
                  />

                  <SindeanKpiCard
                    data-testid="kpi-delivered-total"
                    label="تم تسليمها وإخراجها من الإنتاج"
                    tone="teal"
                    active={activeTab === "history"}
                    icon={<CheckCircle2 className="h-4 w-4 text-teal-700 dark:text-teal-300" />}
                    value={model.kpis.deliveredCount}
                    sublabel={`${model.kpis.deliveredDoorsCount} أبواب · موقّعة ومُفعَّل ضمانها المصنعي`}
                    onClick={() => setActiveTab("history")}
                  />
                </section>

                {/* Tabs (Unified Single-Row SindeanTabsBar) */}
                <SindeanTabsBar
                  className="no-print"
                  ariaLabel="أقسام إذن التسليم والشحن"
                  activeKey={activeTab}
                  onChange={setActiveTab}
                  items={[
                    {
                      key: "eligibility",
                      label: DELIVERY_TABS_META.eligibility.labelAr,
                      badge: filteredGates.length,
                      badgeTone: "emerald",
                      testId: "delivery-tab-eligibility",
                    },
                    {
                      key: "dispatch",
                      label: DELIVERY_TABS_META.dispatch.labelAr,
                      badge: model.dispatchQueuePermits.length,
                      badgeTone: "warning",
                      testId: "delivery-tab-dispatch",
                    },
                    {
                      key: "handover",
                      label: DELIVERY_TABS_META.handover.labelAr,
                      badge:
                        model.inTransitPermits.length +
                        model.exceptionPermits.length,
                      badgeTone: "bronze",
                      testId: "delivery-tab-handover",
                    },
                    {
                      key: "history",
                      label: DELIVERY_TABS_META.history.labelAr,
                      badge: model.completedPermits.length,
                      badgeTone: "neutral",
                      testId: "delivery-tab-history",
                    },
                  ]}
                />

                {/* Active Tab Content */}
                <div className="min-w-0">
                  {activeTab === "eligibility" && (
                    <EligibilityTab
                      gates={filteredGates}
                      role={role}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      onOpenIssuePermit={(code) => setIssueOrderCode(code)}
                      onOpenPrintPermit={(pCode) => setPrintPermitCode(pCode)}
                    />
                  )}

                  {activeTab === "dispatch" && (
                    <DispatchTab
                      permits={model.dispatchQueuePermits}
                      role={role}
                      busy={busy}
                      onScanDoor={async (permitCode, doorCode) => {
                        await runAction({
                          action: "SCAN_DOOR_FOR_LOADING",
                          permitCode,
                          doorCode,
                        });
                      }}
                      onScanAllRemaining={async (permitCode) => {
                        await runAction({
                          action: "SCAN_DOOR_FOR_LOADING",
                          permitCode,
                          scanAllRemaining: true,
                        });
                      }}
                      onOpenDispatch={(pCode) => setDispatchPermitCode(pCode)}
                      onOpenPrintPermit={(pCode) => setPrintPermitCode(pCode)}
                      onCancelPermit={async (permitCode) => {
                        await runAction({
                          action: "CANCEL_DELIVERY_PERMIT",
                          permitCode,
                          reasonAr: "إلغاء إذن تسليم قبل الشحن بطلب الإدارة.",
                        });
                      }}
                    />
                  )}

                  {activeTab === "handover" && (
                    <HandoverTab
                      inTransitPermits={model.inTransitPermits}
                      exceptionPermits={model.exceptionPermits}
                      role={role}
                      busy={busy}
                      onOpenHandover={(pCode) => setHandoverPermitCode(pCode)}
                      onOpenException={(pCode) => setExceptionPermitCode(pCode)}
                      onResolveException={async (permitCode) => {
                        await runAction({
                          action: "RESOLVE_DELIVERY_EXCEPTION",
                          permitCode,
                          targetStatus: "DISPATCHED",
                          resolutionNoteAr: "تم التنسيق مع العميل وتجهيز الموقع لإعادة التوصيل.",
                        });
                      }}
                      onOpenPrintPermit={(pCode) => setPrintPermitCode(pCode)}
                    />
                  )}

                  {activeTab === "history" && (
                    <HistoryTab
                      completedPermits={model.completedPermits}
                      auditEvents={workspace.auditEvents}
                      onOpenPrintPermit={(pCode) => setPrintPermitCode(pCode)}
                      onExportCsv={handleExportCsv}
                    />
                  )}
                </div>

                {/* Live Dual-Gate Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3D9CB] bg-[#F2EDE6]/60 px-4 py-3 text-[11px] text-[#5C534B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-200">
                    <Lock className="h-3.5 w-3.5 text-[#0E6B4E]" />
                    تزامن حي مع الشاشة 15 (بوابة الرصيد الصفري) والشاشة 10 (إخراج الأبواب المسلّمة تلقائياً)
                  </span>
                  <span>سنديان لأبواب WPC — الرياض · الشاشة 16</span>
                </div>
              </>
            )}
          </main>

      {/* Modals */}
      <IssuePermitModal
        gate={issueOrderCode ? model.gateByOrderCode.get(issueOrderCode) ?? null : null}
        busy={busy}
        onClose={() => setIssueOrderCode(null)}
        onSubmit={async (params) => {
          const ok = await runAction({ action: "ISSUE_DELIVERY_PERMIT", ...params });
          if (ok) {
            setIssueOrderCode(null);
            setActiveTab("dispatch");
          }
        }}
      />

      <DispatchModal
        permit={dispatchPermitCode ? permitByCode.get(dispatchPermitCode) ?? null : null}
        drivers={workspace.drivers}
        busy={busy}
        onClose={() => setDispatchPermitCode(null)}
        onSubmit={async (params) => {
          const ok = await runAction({ action: "DISPATCH_SHIPMENT", ...params });
          if (ok) {
            setDispatchPermitCode(null);
            setActiveTab("handover");
          }
        }}
      />

      <HandoverModal
        permit={handoverPermitCode ? permitByCode.get(handoverPermitCode) ?? null : null}
        busy={busy}
        onClose={() => setHandoverPermitCode(null)}
        onSubmit={async (params: {
          permitCode: string;
          handoverRecipientName: string;
          handoverRecipientMobile: string;
          handoverRecipientIdLast4: string;
          handoverSignatureName: string;
          handoverConditionOk: boolean;
          handoverNotesAr: string;
          podPhotoMetadata: DeliveryPodPhotoMetadata | null;
        }) => {
          const ok = await runAction({
            action: "COMPLETE_FIELD_HANDOVER",
            ...params,
          });
          if (ok) {
            setHandoverPermitCode(null);
            setActiveTab("history");
          }
        }}
      />

      <ExceptionModal
        permit={exceptionPermitCode ? permitByCode.get(exceptionPermitCode) ?? null : null}
        busy={busy}
        onClose={() => setExceptionPermitCode(null)}
        onSubmit={async (params: {
          permitCode: string;
          reasonCode: DeliveryExceptionReasonCode;
          notesAr: string;
        }) => {
          const ok = await runAction({
            action: "REPORT_DELIVERY_EXCEPTION",
            ...params,
          });
          if (ok) setExceptionPermitCode(null);
        }}
      />

      <PrintablePermitModal
        permit={printPermitCode ? permitByCode.get(printPermitCode) ?? null : null}
        onClose={() => setPrintPermitCode(null)}
      />

      {/* Fixed Bottom-Left Toasts */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="no-print fixed bottom-4 left-4 z-60 flex max-w-md flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              data-testid={`delivery-toast-${t.kind}`}
              className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-bold shadow-lg ${
                t.kind === "success"
                  ? "border-emerald-300 bg-emerald-950 text-emerald-50"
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
