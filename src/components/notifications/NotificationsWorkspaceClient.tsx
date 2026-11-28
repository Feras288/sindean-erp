"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  FileJson,
  FlaskConical,
  Lock,
  MessageSquare,
  Send,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
  type SindeanTabItem,
} from "@/components/ui";
import {
  SIMULATION_CHANNEL_BADGE_AR,
  SIMULATION_CHANNEL_BANNER_AR,
} from "@/domain/notifications/config";
import { resolveTemplateVariablesSafely } from "@/domain/notifications/engine";
import type {
  CommsMessageAttemptDto,
  CommsWhatsappTemplateDto,
  NotificationsTabKey,
  NotificationsWorkspaceResponse,
  ResolvedPreviewResult,
  SimulationFailureScenarioKey,
  TrackingLinkModeKey,
} from "@/domain/notifications/types";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import type {
  NotificationsActionPayload,
  NotificationsActionResult,
} from "@/lib/db/notifications-service";
import { DeliveryLogTab } from "./DeliveryLogTab";
import { NotificationCenterTab } from "./NotificationCenterTab";
import {
  ActivateVersionModal,
  CommunicationsJsonIoModal,
  CreateTemplateModal,
  EventPoliciesDrawer,
  NotificationsDemoToolbar,
  RetryAttemptModal,
  SimulateSendConfirmModal,
  TemplateVersionHistoryDrawer,
  UnsavedChangesModal,
} from "./NotificationsModalsAndTools";
import {
  TemplateStudioTab,
  type TemplateEditorFormState,
} from "./TemplateStudioTab";

interface NotificationsWorkspaceClientProps {
  initialWorkspace: NotificationsWorkspaceResponse;
  initialTab?: NotificationsTabKey;
  initialOrderId?: string | null;
  showDemoToolsInitially?: boolean;
}

interface ToastItem {
  id: number;
  kind: "success" | "error";
  text: string;
}

function buildEditorFormFromTemplate(
  tpl: CommsWhatsappTemplateDto | null
): TemplateEditorFormState {
  if (!tpl) {
    return {
      templateId: "",
      templateCode: "",
      nameAr: "",
      eventType: "order.submitted",
      revisionSubEvent: null,
      descriptionAr: "",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "",
      draftBody: "",
    };
  }
  return {
    templateId: tpl.templateId,
    templateCode: tpl.templateCode,
    nameAr: tpl.nameAr,
    eventType: tpl.eventType,
    revisionSubEvent: tpl.revisionSubEvent,
    descriptionAr: tpl.descriptionAr,
    language: tpl.language,
    recipientType: tpl.recipientType,
    internalHeaderAr: tpl.internalHeaderAr ?? "",
    draftBody: tpl.draftBody,
  };
}

export function NotificationsWorkspaceClient({
  initialWorkspace,
  initialTab = "notifications",
  initialOrderId = null,
  showDemoToolsInitially = false,
}: NotificationsWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<NotificationsWorkspaceResponse>(initialWorkspace);
  const [activeTab, setActiveTab] = useState<NotificationsTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const globalSearch = initialOrderId?.trim() ?? "";
  const [busy, setBusy] = useState(false);
  const [demoToolsOpen, setDemoToolsOpen] = useState(showDemoToolsInitially);

  // Deterministic Riyadh live clock initialized from server generatedAt (Rule 4)
  const initialMs = useMemo(() => {
    const t = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(t) ? t : 1795400000000;
  }, [initialWorkspace.generatedAt]);
  const [nowMs, setNowMs] = useState(initialMs);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Fixed-corner Toast Stack (zero layout shift!)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback((kind: "success" | "error", text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  // Template Studio State
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialWorkspace.templates[0]?.templateId ?? ""
  );
  const [editorForm, setEditorForm] = useState<TemplateEditorFormState>(() =>
    buildEditorFormFromTemplate(initialWorkspace.templates[0] ?? null)
  );
  const [selectedOrderCode, setSelectedOrderCode] = useState<string>(() => {
    const cleaned = initialOrderId?.trim();
    if (
      cleaned &&
      initialWorkspace.sampleOrders.some(
        (o) => o.orderCode.toUpperCase() === cleaned.toUpperCase()
      )
    ) {
      return cleaned;
    }
    return initialWorkspace.sampleOrders[0]?.orderCode ?? "ORD-2026-0042";
  });
  const [trackingLinkMode, setTrackingLinkMode] =
    useState<TrackingLinkModeKey>("SIMULATED_ONLY");
  const [failureScenario, setFailureScenario] =
    useState<SimulationFailureScenarioKey>("NONE");
  const [lastServerTestResult, setLastServerTestResult] =
    useState<ResolvedPreviewResult | null>(null);

  // Modals & Drawers
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [activateModalOpen, setActivateModalOpen] = useState(false);
  const [simulateModalOpen, setSimulateModalOpen] = useState(false);
  const [duplicateAttemptForModal, setDuplicateAttemptForModal] =
    useState<CommsMessageAttemptDto | null>(null);
  const [retryTarget, setRetryTarget] = useState<CommsMessageAttemptDto | null>(
    null
  );
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [policyDrawerOpen, setPolicyDrawerOpen] = useState(false);
  const [ioModalOpen, setIoModalOpen] = useState(false);

  // Unsaved draft navigation guard
  const [pendingNavAction, setPendingNavAction] = useState<(() => void) | null>(
    null
  );

  const selectedTemplate = useMemo(
    () =>
      workspace.templates.find((t) => t.templateId === selectedTemplateId) ??
      workspace.templates[0] ??
      null,
    [workspace.templates, selectedTemplateId]
  );

  const hasUnsavedEditorChanges = useMemo(() => {
    if (!selectedTemplate) return false;
    return (
      editorForm.draftBody !== selectedTemplate.draftBody ||
      editorForm.nameAr !== selectedTemplate.nameAr ||
      editorForm.templateCode !== selectedTemplate.templateCode ||
      editorForm.eventType !== selectedTemplate.eventType ||
      (editorForm.revisionSubEvent ?? null) !==
        (selectedTemplate.revisionSubEvent ?? null) ||
      editorForm.recipientType !== selectedTemplate.recipientType ||
      editorForm.language !== selectedTemplate.language ||
      editorForm.internalHeaderAr !== (selectedTemplate.internalHeaderAr ?? "")
    );
  }, [editorForm, selectedTemplate]);

  const selectedOrder = useMemo(
    () =>
      workspace.sampleOrders.find((o) => o.orderCode === selectedOrderCode) ??
      workspace.sampleOrders[0] ??
      null,
    [workspace.sampleOrders, selectedOrderCode]
  );

  const renderedPreviewForConfirm = useMemo(() => {
    if (!selectedOrder || !selectedTemplate) return "";
    const activeBody = selectedTemplate.activeBody ?? editorForm.draftBody;
    return resolveTemplateVariablesSafely({
      body: activeBody,
      order: selectedOrder,
      eventType: selectedTemplate.eventType,
      revisionSubEvent: selectedTemplate.revisionSubEvent,
      trackingLinkMode,
    }).renderedText;
  }, [selectedOrder, selectedTemplate, editorForm.draftBody, trackingLinkMode]);

  // Helper to sync editor after workspace reload
  const syncEditorToTemplate = useCallback(
    (ws: NotificationsWorkspaceResponse, targetId?: string) => {
      const target =
        ws.templates.find((t) => t.templateId === (targetId ?? selectedTemplateId)) ??
        ws.templates[0] ??
        null;
      setSelectedTemplateId(target?.templateId ?? "");
      setEditorForm(buildEditorFormFromTemplate(target));
    },
    [selectedTemplateId]
  );

  // API action runner
  const runAction = useCallback(
    async (
      payload: Omit<NotificationsActionPayload, "role" | "userId">
    ): Promise<NotificationsActionResult | null> => {
      setBusy(true);
      try {
        const res = await fetch("/api/notifications/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            role: workspace.actingUser.roleId,
            userId: workspace.actingUser.userId,
          }),
        });
        const data = (await res.json()) as NotificationsActionResult & {
          error?: string;
        };
        if (!res.ok) {
          notify("error", data.error ?? "تعذر تنفيذ الإجراء المطلوب.");
          return null;
        }
        setWorkspace(data.workspace);
        return data;
      } catch {
        notify("error", "تعذر الاتصال بالخادم لتنفيذ الإجراء.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [workspace.actingUser.roleId, workspace.actingUser.userId, notify]
  );

  // Persona / Role Switcher (re-fetches server-scoped workspace!)
  const handleSwitchPersona = useCallback(
    async (nextUserId: string) => {
      const found = workspace.availablePersonas.find(
        (p) => p.userId === nextUserId
      );
      if (!found) return;
      setBusy(true);
      try {
        const res = await fetch(
          `/api/notifications?role=${encodeURIComponent(found.roleId)}&userId=${encodeURIComponent(found.userId)}`
        );
        if (!res.ok) {
          notify("error", "تعذر تحميل بيانات الحساب المختار.");
          return;
        }
        const nextWs = (await res.json()) as NotificationsWorkspaceResponse;
        setWorkspace(nextWs);
        setLastServerTestResult(null);

        // Enforce tab RBAC immediately on persona switch
        if (activeTab === "templates" && !nextWs.permissions.canManageTemplates) {
          setActiveTab("notifications");
        } else if (
          activeTab === "delivery_log" &&
          !nextWs.permissions.canViewDeliveryLog
        ) {
          setActiveTab("notifications");
        }

        const firstTpl = nextWs.templates[0] ?? null;
        setSelectedTemplateId(firstTpl?.templateId ?? "");
        setEditorForm(buildEditorFormFromTemplate(firstTpl));
        if (nextWs.sampleOrders[0]) {
          setSelectedOrderCode(nextWs.sampleOrders[0].orderCode);
        }
        notify("success", `تم التبديل إلى حساب: ${found.fullName} (${found.roleNameAr})`);
      } catch {
        notify("error", "حدث خطأ أثناء تبديل الحساب.");
      } finally {
        setBusy(false);
      }
    },
    [workspace.availablePersonas, activeTab, notify]
  );

  // Guarded template switch & tab switch when unsaved changes exist (Section 48)
  const guardNavigation = useCallback(
    (proceed: () => void) => {
      if (activeTab === "templates" && hasUnsavedEditorChanges) {
        setPendingNavAction(() => proceed);
      } else {
        proceed();
      }
    },
    [activeTab, hasUnsavedEditorChanges]
  );

  const handleSelectTemplate = (templateId: string) => {
    if (templateId === selectedTemplateId) return;
    guardNavigation(() => {
      const target =
        workspace.templates.find((t) => t.templateId === templateId) ?? null;
      setSelectedTemplateId(templateId);
      setEditorForm(buildEditorFormFromTemplate(target));
      setLastServerTestResult(null);
    });
  };

  const handleSelectTab = (tab: NotificationsTabKey) => {
    if (tab === activeTab) return;
    if (tab === "templates" && !workspace.permissions.canManageTemplates) {
      notify(
        "error",
        "محرر قوالب واتساب محصور بمدير المصنع وغير متاح لهذا الدور."
      );
      return;
    }
    if (tab === "delivery_log" && !workspace.permissions.canViewDeliveryLog) {
      notify("error", "سجل محاولات الإرسال غير متاح لهذا الدور.");
      return;
    }
    guardNavigation(() => setActiveTab(tab));
  };

  const handleSaveDraft = async () => {
    if (!editorForm.templateId) return;
    const res = await runAction({
      action: "SAVE_TEMPLATE_DRAFT",
      templateId: editorForm.templateId,
      templateCode: editorForm.templateCode,
      nameAr: editorForm.nameAr,
      eventType: editorForm.eventType,
      revisionSubEvent: editorForm.revisionSubEvent,
      descriptionAr: editorForm.descriptionAr,
      language: editorForm.language,
      recipientType: editorForm.recipientType,
      internalHeaderAr: editorForm.internalHeaderAr || null,
      draftBody: editorForm.draftBody,
    } as Omit<NotificationsActionPayload, "role" | "userId">);
    if (res) {
      syncEditorToTemplate(res.workspace, editorForm.templateId);
      notify("success", res.messageAr);
    }
  };

  const handleCopyText = useCallback(
    (text: string, labelAr: string) => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => notify("success", labelAr))
          .catch(() => notify("error", "تعذر النسخ إلى الحافظة."));
      } else {
        notify("success", labelAr);
      }
    },
    [notify]
  );

  const downloadJsonFile = (bundle: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <SindeanAppShell
      activeNavId="notifications"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[
        { label: "الاتصالات والتنبيهات" },
        { label: "الإشعارات وقوالب واتساب" },
      ]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-semibold">
            {formatRiyadhClock(nowMs).timeAr}
          </span>
        </>
      }
      getNavBadge={(item) =>
        item.id === "notifications" && workspace.kpis.unreadNotifications > 0
          ? { text: String(workspace.kpis.unreadNotifications), tone: "bronze" }
          : null
      }
      showLiveNotifications={false}
      roleSwitcher={{
        value: workspace.actingUser.userId,
        disabled: busy,
        ariaLabel: "تبديل المستخدم والدور الحالي",
        onChange: (next) => handleSwitchPersona(next),
        options: workspace.availablePersonas.map((p) => ({
          value: p.userId,
          labelAr: `${p.fullName} — ${p.roleNameAr}`,
          shortLabelAr: p.roleNameAr,
          actorName: p.fullName,
        })),
      }}
      headerActions={
        <button
          type="button"
          onClick={() => handleSelectTab("notifications")}
          title="مركز الإشعارات"
          aria-label="الإشعارات غير المقروءة"
          className="relative inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs font-semibold hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] cursor-pointer"
        >
          <Bell className="h-4 w-4 text-[#0E6B4E] dark:text-emerald-400" />
          <span
            data-testid="topbar-unread-count"
            className="rounded-full bg-[#B87A3D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
            dir="ltr"
          >
            {workspace.kpis.unreadNotifications}
          </span>
        </button>
      }
    >
      {/* Main Workspace Body */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-4 p-4 lg:p-6">
            {/* MANDATORY SIMULATION CHANNEL BANNER (Section 5 — ALWAYS VISIBLE, NON-DISMISSIBLE!) */}
            <div
              role="status"
              data-testid="simulation-channel-banner"
              className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 shadow-xs ${
                darkMode
                  ? "border-amber-500/50 bg-amber-950/40 text-amber-100"
                  : "border-amber-400 bg-[#FFF7E6] text-[#5B3708]"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-extrabold sm:text-sm">
                    {SIMULATION_CHANNEL_BANNER_AR}
                  </p>
                  <p className="text-[11px] opacity-85">
                    لا يوجد اتصال بـ WhatsApp Business API ولا تُرسل رسائل SMS أو Push —
                    جميع محاولات هذه الشاشة تجريبية وتُسجّل بحالة «وهمي» أو «فشل».
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-amber-500/60 bg-amber-500/15 px-3 py-1 text-xs font-extrabold">
                {SIMULATION_CHANNEL_BADGE_AR}
              </span>
            </div>

            {/* Page Title + Acting User Scope Bar (Unified SindeanPageHeader) */}
            <SindeanPageHeader
              title="الإشعارات وقوالب واتساب"
              badges={
                <SindeanStatusBadge tone="emerald">
                  {workspace.actingUser.fullName} · {workspace.actingUser.roleNameAr}
                </SindeanStatusBadge>
              }
              description="تابع تنبيهات سير العمل، وأدر رسائل العملاء والموزعين وسجل محاولات الإرسال."
              notice={workspace.permissions.scopeNoticeAr}
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => setIoModalOpen(true)}
                    title="استيراد وتصدير JSON"
                    aria-label="استيراد وتصدير JSON"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                  >
                    <FileJson className="h-3.5 w-3.5 text-[#0E6B4E]" />
                    <span>استيراد / تصدير JSON</span>
                  </button>

                  {workspace.permissions.canUseDemoTools && (
                    <button
                      type="button"
                      onClick={() => setDemoToolsOpen((v) => !v)}
                      title="أدوات العرض التجريبي"
                      className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                        demoToolsOpen
                          ? "border-[#B87A3D] bg-[#B87A3D]/15 text-[#99612B] dark:text-[#E5B176]"
                          : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
                      }`}
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                      <span>أدوات العرض</span>
                    </button>
                  )}
                </>
              }
            />

            {/* Optional Compact Demo Toolbar */}
            {demoToolsOpen && workspace.permissions.canUseDemoTools && (
              <NotificationsDemoToolbar
                busy={busy}
                darkMode={darkMode}
                onClose={() => setDemoToolsOpen(false)}
                onTriggerDemo={async (demoKind) => {
                  const res = await runAction({
                    action: "DEMO_TRIGGER_EVENT",
                    demoKind,
                  } as Omit<NotificationsActionPayload, "role" | "userId">);
                  if (res) notify("success", res.messageAr);
                }}
                onResetDemo={async () => {
                  const res = await runAction({
                    action: "RESET_DEMO_DATA",
                  } as Omit<NotificationsActionPayload, "role" | "userId">);
                  if (res) {
                    syncEditorToTemplate(res.workspace);
                    notify("success", res.messageAr);
                  }
                }}
              />
            )}

            {/* Main Workspace Tabs (Unified Single-Row SindeanTabsBar — RBAC Scoped) */}
            <SindeanTabsBar
              ariaLabel="أقسام مركز الإشعارات وقوالب واتساب"
              activeKey={activeTab}
              onChange={handleSelectTab}
              items={[
                {
                  key: "notifications" as const,
                  label: "مركز الإشعارات",
                  icon: <Bell className="h-4 w-4" />,
                  badge: workspace.kpis.unreadNotifications,
                  badgeTone: "bronze" as const,
                },
                ...(workspace.permissions.canManageTemplates
                  ? [
                      {
                        key: "templates" as const,
                        label: "قوالب واتساب",
                        icon: <MessageSquare className="h-4 w-4" />,
                        badge: workspace.kpis.totalTemplates,
                        badgeTone: "neutral" as const,
                      },
                    ]
                  : []),
                ...(workspace.permissions.canViewDeliveryLog
                  ? [
                      {
                        key: "delivery_log" as const,
                        label: "سجل الإرسال",
                        icon: <Send className="h-4 w-4" />,
                        badge: workspace.kpis.totalAttempts,
                        badgeTone: "neutral" as const,
                      },
                    ]
                  : []),
              ] satisfies ReadonlyArray<SindeanTabItem<NotificationsTabKey>>}
              endSlot={
                !workspace.permissions.canManageTemplates ? (
                  <div
                    className="inline-flex items-center gap-1.5 px-2 text-[11px] font-medium text-[#5C534B] dark:text-stone-400"
                    title="إدارة قوالب واتساب متاحة لمدير المصنع فقط"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>قوالب واتساب (للمخولين فقط)</span>
                  </div>
                ) : undefined
              }
            />

            {/* Active Tab Content */}
            {activeTab === "notifications" && (
              <NotificationCenterTab
                notifications={workspace.notifications}
                businessEvents={workspace.businessEvents}
                referenceNowIso={workspace.generatedAt}
                darkMode={darkMode}
                busy={busy}
                globalSearch={globalSearch}
                onMarkRead={async (notificationId) => {
                  const res = await runAction({
                    action: "MARK_READ",
                    notificationId,
                  } as Omit<NotificationsActionPayload, "role" | "userId">);
                  if (res) notify("success", res.messageAr);
                }}
                onMarkUnread={async (notificationId) => {
                  const res = await runAction({
                    action: "MARK_UNREAD",
                    notificationId,
                  } as Omit<NotificationsActionPayload, "role" | "userId">);
                  if (res) notify("success", res.messageAr);
                }}
                onMarkAllVisibleRead={async (notificationIds) => {
                  const res = await runAction({
                    action: "MARK_ALL_VISIBLE_READ",
                    notificationIds,
                  } as Omit<NotificationsActionPayload, "role" | "userId">);
                  if (res) notify("success", res.messageAr);
                }}
              />
            )}

            {activeTab === "templates" &&
              workspace.permissions.canManageTemplates && (
                <TemplateStudioTab
                  templates={workspace.templates}
                  sampleOrders={workspace.sampleOrders}
                  selectedTemplateId={selectedTemplateId}
                  editorForm={editorForm}
                  hasUnsavedEditorChanges={hasUnsavedEditorChanges}
                  selectedOrderCode={selectedOrderCode}
                  trackingLinkMode={trackingLinkMode}
                  failureScenario={failureScenario}
                  lastServerTestResult={lastServerTestResult}
                  darkMode={darkMode}
                  busy={busy}
                  onSelectTemplate={handleSelectTemplate}
                  onChangeEditorForm={setEditorForm}
                  onChangeSelectedOrderCode={setSelectedOrderCode}
                  onChangeTrackingLinkMode={setTrackingLinkMode}
                  onChangeFailureScenario={setFailureScenario}
                  onOpenCreateModal={() => setCreateModalOpen(true)}
                  onOpenPolicyDrawer={() => setPolicyDrawerOpen(true)}
                  onOpenVersionHistoryDrawer={() => setHistoryDrawerOpen(true)}
                  onSaveDraft={handleSaveDraft}
                  onRestoreActiveToDraft={async () => {
                    if (!selectedTemplate) return;
                    const res = await runAction({
                      action: "RESTORE_ACTIVE_TO_DRAFT",
                      templateId: selectedTemplate.templateId,
                    } as Omit<NotificationsActionPayload, "role" | "userId">);
                    if (res) {
                      syncEditorToTemplate(
                        res.workspace,
                        selectedTemplate.templateId
                      );
                      notify("success", res.messageAr);
                    }
                  }}
                  onRunTemplateTest={async () => {
                    if (!selectedTemplate) return;
                    const res = await runAction({
                      action: "TEST_TEMPLATE",
                      templateId: selectedTemplate.templateId,
                      bodyOverride: editorForm.draftBody,
                      orderCode: selectedOrderCode,
                      trackingLinkMode,
                    } as Omit<NotificationsActionPayload, "role" | "userId">);
                    if (res?.testResult) {
                      setLastServerTestResult(res.testResult);
                      notify(
                        res.testResult.canSimulateSuccess ? "success" : "error",
                        res.messageAr
                      );
                    }
                  }}
                  onRequestActivateVersion={() => setActivateModalOpen(true)}
                  onArchiveTemplate={async () => {
                    if (!selectedTemplate) return;
                    const res = await runAction({
                      action: "ARCHIVE_TEMPLATE",
                      templateId: selectedTemplate.templateId,
                    } as Omit<NotificationsActionPayload, "role" | "userId">);
                    if (res) {
                      syncEditorToTemplate(
                        res.workspace,
                        selectedTemplate.templateId
                      );
                      notify("success", res.messageAr);
                    }
                  }}
                  onRequestSimulateSend={() => {
                    setDuplicateAttemptForModal(null);
                    setSimulateModalOpen(true);
                  }}
                  onCopyText={handleCopyText}
                />
              )}

            {activeTab === "delivery_log" &&
              workspace.permissions.canViewDeliveryLog && (
                <DeliveryLogTab
                  attempts={workspace.deliveryAttempts}
                  templates={workspace.templates}
                  referenceNowIso={workspace.generatedAt}
                  darkMode={darkMode}
                  canRetry={workspace.permissions.canSimulateSend}
                  globalSearch={globalSearch}
                  onOpenRetryModal={(att) => setRetryTarget(att)}
                  onCopyText={handleCopyText}
                  onExportFilteredAttempts={
                    workspace.permissions.canExportImport
                      ? async (attemptIds) => {
                          const res = await runAction({
                            action: "EXPORT_JSON",
                            scope: "FILTERED_ATTEMPTS",
                            attemptIds,
                          } as Omit<
                            NotificationsActionPayload,
                            "role" | "userId"
                          >);
                          if (res?.exportBundle) {
                            downloadJsonFile(
                              res.exportBundle,
                              `sindean-delivery-log-${new Date().toISOString().slice(0, 10)}.json`
                            );
                            notify("success", res.messageAr);
                          }
                        }
                      : undefined
                  }
                />
              )}
          </main>

      {/* Modals & Drawers */}
      <CreateTemplateModal
        open={createModalOpen}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={async (form) => {
          const res = await runAction({
            action: "CREATE_TEMPLATE",
            ...form,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (res) {
            const newest =
              res.workspace.templates[res.workspace.templates.length - 1];
            syncEditorToTemplate(res.workspace, newest?.templateId);
            setCreateModalOpen(false);
            notify("success", res.messageAr);
          }
        }}
      />

      <ActivateVersionModal
        open={activateModalOpen}
        template={selectedTemplate}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setActivateModalOpen(false)}
        onConfirm={async (changeNoteAr) => {
          if (!selectedTemplate) return;
          // Save draft first if dirty in UI so activation uses the latest text!
          if (hasUnsavedEditorChanges) {
            const saved = await runAction({
              action: "SAVE_TEMPLATE_DRAFT",
              templateId: editorForm.templateId,
              templateCode: editorForm.templateCode,
              nameAr: editorForm.nameAr,
              eventType: editorForm.eventType,
              revisionSubEvent: editorForm.revisionSubEvent,
              descriptionAr: editorForm.descriptionAr,
              language: editorForm.language,
              recipientType: editorForm.recipientType,
              internalHeaderAr: editorForm.internalHeaderAr || null,
              draftBody: editorForm.draftBody,
            } as Omit<NotificationsActionPayload, "role" | "userId">);
            if (!saved) return;
          }
          const res = await runAction({
            action: "ACTIVATE_TEMPLATE_VERSION",
            templateId: selectedTemplate.templateId,
            changeNoteAr,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (res) {
            syncEditorToTemplate(res.workspace, selectedTemplate.templateId);
            setActivateModalOpen(false);
            notify("success", res.messageAr);
          }
        }}
      />

      <SimulateSendConfirmModal
        open={simulateModalOpen}
        template={selectedTemplate}
        order={selectedOrder}
        renderedText={renderedPreviewForConfirm}
        failureScenario={failureScenario}
        duplicateAttempt={duplicateAttemptForModal}
        darkMode={darkMode}
        busy={busy}
        onClose={() => {
          setSimulateModalOpen(false);
          setDuplicateAttemptForModal(null);
        }}
        onConfirm={async () => {
          if (!selectedTemplate || !selectedOrder) return;
          const res = await runAction({
            action: "SIMULATE_SEND",
            templateId: selectedTemplate.templateId,
            orderCode: selectedOrder.orderCode,
            trackingLinkMode,
            failureScenario,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (!res) return;
          if (res.duplicateAttempt) {
            setDuplicateAttemptForModal(res.duplicateAttempt);
            notify("error", res.messageAr);
          } else {
            setSimulateModalOpen(false);
            setDuplicateAttemptForModal(null);
            notify("success", res.messageAr);
          }
        }}
        onOpenRetryForDuplicate={(dup) => {
          setSimulateModalOpen(false);
          setDuplicateAttemptForModal(null);
          setRetryTarget(dup);
        }}
      />

      <RetryAttemptModal
        attempt={retryTarget}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setRetryTarget(null)}
        onConfirm={async (data) => {
          const res = await runAction({
            action: "RETRY_ATTEMPT",
            ...data,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (res) {
            setRetryTarget(null);
            notify("success", res.messageAr);
          }
        }}
      />

      <TemplateVersionHistoryDrawer
        open={historyDrawerOpen}
        template={selectedTemplate}
        auditEvents={workspace.auditEvents}
        darkMode={darkMode}
        onClose={() => setHistoryDrawerOpen(false)}
      />

      <EventPoliciesDrawer
        open={policyDrawerOpen}
        policies={workspace.policies}
        templates={workspace.templates}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setPolicyDrawerOpen(false)}
        onSavePolicy={async (policy) => {
          const res = await runAction({
            action: "UPDATE_EVENT_POLICY",
            ...policy,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (res) {
            notify("success", res.messageAr);
          }
        }}
      />

      <UnsavedChangesModal
        open={Boolean(pendingNavAction)}
        darkMode={darkMode}
        busy={busy}
        onCancel={() => setPendingNavAction(null)}
        onDiscardAndContinue={() => {
          const fn = pendingNavAction;
          setPendingNavAction(null);
          if (selectedTemplate) {
            setEditorForm(buildEditorFormFromTemplate(selectedTemplate));
          }
          fn?.();
        }}
        onSaveAndContinue={async () => {
          const fn = pendingNavAction;
          await handleSaveDraft();
          setPendingNavAction(null);
          fn?.();
        }}
      />

      <CommunicationsJsonIoModal
        open={ioModalOpen}
        canImport={workspace.permissions.canManageTemplates}
        canFullExport={workspace.permissions.canExportImport}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setIoModalOpen(false)}
        onExport={async (scope) => {
          const res = await runAction({
            action: "EXPORT_JSON",
            scope,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (res?.exportBundle) {
            downloadJsonFile(
              res.exportBundle,
              `sindean-notifications-${scope.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`
            );
            notify("success", res.messageAr);
          }
        }}
        onImport={async (rawJsonText) => {
          const res = await runAction({
            action: "IMPORT_JSON",
            rawJsonText,
          } as Omit<NotificationsActionPayload, "role" | "userId">);
          if (res) {
            syncEditorToTemplate(res.workspace);
            setIoModalOpen(false);
            notify("success", res.messageAr);
          }
        }}
      />

      {/* Fixed Bottom-Left Toast Stack (ZERO Layout Shift — Rule 2) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
              t.kind === "success"
                ? "border-emerald-300 bg-emerald-950 text-emerald-50"
                : "border-rose-400 bg-rose-950 text-rose-50"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
