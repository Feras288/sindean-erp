"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpLeft,
  Bell,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  CreditCard,
  FileText,
  Filter,
  FlaskConical,
  Headphones,
  Home,
  Moon,
  Package,
  Palette,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
  User,
  Wrench,
  X,
} from "lucide-react";
import {
  PORTAL_DEMO_USERS,
  PORTAL_FACTORY_BRAND,
  PORTAL_ORDER_STATUS_META,
} from "@/domain/portal/config";
import {
  filterPortalOrders,
  formatPortalDateAr,
  formatPortalDateTimeAr,
  formatPortalSar,
} from "@/domain/portal/engine";
import type {
  PortalAccountSubTab,
  PortalOrderCategoryFilter,
  PortalOrderDto,
  PortalSectionTab,
  PortalWorkspaceResponse,
} from "@/domain/portal/types";
import { PortalAccountSection } from "./PortalAccountSection";
import { PortalFinishesSection } from "./PortalFinishesSection";
import { PortalOrderDetailModal } from "./PortalOrderDetailModal";
import { FinishTextureSwatch, PortalOrderProgressBar } from "./PortalVisuals";

interface PortalWorkspaceClientProps {
  initialWorkspace: PortalWorkspaceResponse;
  initialSection: PortalSectionTab;
  initialAccountSubTab: PortalAccountSubTab;
  initialOpenOrderCode: string | null;
  showDemoPanelInitially: boolean;
}

const ORDER_CATEGORY_TABS: Array<{
  key: PortalOrderCategoryFilter;
  labelAr: string;
}> = [
  { key: "all", labelAr: "الكل" },
  { key: "active", labelAr: "نشطة" },
  { key: "needs_action", labelAr: "تحتاج إجراءً" },
  { key: "ready", labelAr: "جاهزة" },
  { key: "completed", labelAr: "مكتملة" },
  { key: "cancelled_rejected", labelAr: "ملغاة / غير معتمدة" },
];

export function PortalWorkspaceClient({
  initialWorkspace,
  initialSection,
  initialAccountSubTab,
  initialOpenOrderCode,
  showDemoPanelInitially,
}: PortalWorkspaceClientProps) {
  const router = useRouter();
  const [workspace, setWorkspace] =
    useState<PortalWorkspaceResponse>(initialWorkspace);
  const [section, setSection] = useState<PortalSectionTab>(initialSection);
  const [accountSubTab, setAccountSubTab] =
    useState<PortalAccountSubTab>(initialAccountSubTab);
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(
    initialOpenOrderCode
  );
  const [preselectedPaymentOrderCode, setPreselectedPaymentOrderCode] =
    useState<string | null>(null);
  const [preselectedTicketOrderCode, setPreselectedTicketOrderCode] =
    useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    initialWorkspace.supportTickets[0]?.ticketId ?? null
  );

  // Order filters
  const [orderCategory, setOrderCategory] =
    useState<PortalOrderCategoryFilter>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [onlyUnpaid, setOnlyUnpaid] = useState(false);
  const [onlyNeedsCorrection, setOnlyNeedsCorrection] = useState(false);
  const [doorCountBand, setDoorCountBand] = useState<
    "all" | "1_5" | "6_10" | "11_plus"
  >("all");
  const [periodDays, setPeriodDays] = useState<"all" | "7" | "30" | "90">(
    "all"
  );
  const [showOrderFilters, setShowOrderFilters] = useState(false);

  // Drawers, Demo panel, Toast & Busy state
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [demoPanelOpen, setDemoPanelOpen] = useState(showDemoPanelInitially);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    kind: "success" | "error" | "info";
    textAr: string;
  } | null>(null);

  const isDark = workspace.portalUser.preferences.theme === "dark";

  const showToast = (kind: "success" | "error" | "info", textAr: string) => {
    setToast({ kind, textAr });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Escape closes drawers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotificationsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const demoSwitcherEnabled = workspace.demoAccounts.length > 0;
  const userProfileMeta = PORTAL_DEMO_USERS[workspace.portalUser.userId] ?? {
    welcomeTitleAr:
      workspace.portalUser.roleId === "distributor"
        ? "أهلاً بك في سنديان"
        : "مرحباً بك في سنديان",
    welcomeSubtitleAr:
      "تابع طلباتك وحالة التصنيع والمستندات من حسابك الموثّق لدى مصنع سنديان.",
  };

  const newOrderHref = `/configurator?role=${workspace.portalUser.roleId}&source=portal&accountRef=${encodeURIComponent(workspace.linkedAccount.accountId)}`;

  // Derived active order detail
  const selectedOrder: PortalOrderDto | null = useMemo(() => {
    if (!selectedOrderCode) return null;
    return (
      workspace.orders.find((o) => o.orderId === selectedOrderCode) ?? null
    );
  }, [workspace.orders, selectedOrderCode]);

  // Filtered orders for "طلباتي"
  const filteredOrders = useMemo(
    () =>
      filterPortalOrders(workspace.orders, {
        category: orderCategory,
        search: orderSearch,
        onlyUnpaid,
        onlyNeedsCorrection,
        doorCountBand,
        periodDays,
        nowIso: workspace.generatedAt,
      }),
    [
      workspace.orders,
      workspace.generatedAt,
      orderCategory,
      orderSearch,
      onlyUnpaid,
      onlyNeedsCorrection,
      doorCountBand,
      periodDays,
    ]
  );

  // Home active orders (non-delivered / non-cancelled, prioritizing needs_action & in_production)
  const homeActiveOrders = useMemo(
    () =>
      workspace.orders
        .filter(
          (o) =>
            o.orderStatus !== "DELIVERED" &&
            o.orderStatus !== "CANCELLED" &&
            o.orderStatus !== "REJECTED"
        )
        .slice(0, 4),
    [workspace.orders]
  );

  // Action-required alerts ("تحتاج إلى اهتمامك")
  const actionRequiredAlerts = useMemo(
    () =>
      workspace.notifications.filter(
        (n) => n.requiresAction && !n.actionCompleted
      ),
    [workspace.notifications]
  );

  // Central action dispatcher
  const runAction = async (
    payload: Record<string, unknown>
  ): Promise<{
    ok: boolean;
    messageAr?: string;
    meta?: Record<string, unknown>;
  }> => {
    const act = String(payload.action ?? "ACTION");
    setBusyAction(act);
    try {
      const res = await fetch("/api/portal/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          role: workspace.portalUser.roleId,
          userId: workspace.portalUser.userId,
        }),
      });
      const json = (await res.json()) as {
        workspace?: PortalWorkspaceResponse;
        messageAr?: string;
        error?: string;
        meta?: Record<string, unknown>;
      };

      if (!res.ok) {
        const errMsg = json.error ?? "تعذر تنفيذ الإجراء المطلوب.";
        showToast("error", errMsg);
        return { ok: false, messageAr: errMsg };
      }

      if (json.workspace) {
        setWorkspace(json.workspace);
      }
      if (json.messageAr) {
        showToast("success", json.messageAr);
      }
      return { ok: true, messageAr: json.messageAr, meta: json.meta };
    } catch {
      const errMsg = "تعذر الاتصال بالخادم المحلي لتنفيذ الإجراء.";
      showToast("error", errMsg);
      return { ok: false, messageAr: errMsg };
    } finally {
      setBusyAction(null);
    }
  };

  // Switch active demo user (clears all previous account UI state cleanly — Scenario 2 & 22!)
  const handleSwitchDemoAccount = async (
    nextRole: "distributor" | "customer",
    nextUserId: string
  ) => {
    setBusyAction("SWITCH_ACCOUNT");
    try {
      const res = await fetch(
        `/api/portal?role=${encodeURIComponent(nextRole)}&userId=${encodeURIComponent(nextUserId)}`
      );
      if (!res.ok) {
        showToast("error", "تعذر تبديل الحساب التجريبي.");
        return;
      }
      const nextWs = (await res.json()) as PortalWorkspaceResponse;
      // Strictly wipe all previous user view selections so zero stale data lingers!
      setSelectedOrderCode(null);
      setPreselectedPaymentOrderCode(null);
      setPreselectedTicketOrderCode(null);
      setOrderSearch("");
      setOrderCategory("all");
      setOnlyUnpaid(false);
      setOnlyNeedsCorrection(false);
      setSelectedTicketId(nextWs.supportTickets[0]?.ticketId ?? null);
      setSection("home");
      setWorkspace(nextWs);
      router.replace(
        `/portal?role=${nextRole}&userId=${nextUserId}${demoPanelOpen ? "&demo=1" : ""}`,
        { scroll: false }
      );
      showToast(
        "info",
        `تم التبديل إلى حساب: ${nextWs.linkedAccount.displayName} (${nextWs.portalUser.roleTitleAr}).`
      );
    } finally {
      setBusyAction(null);
    }
  };

  // Export strictly scoped JSON
  const handleExportJson = async (
    scope: "FULL_ACCOUNT" | "PAYMENTS" | "SUPPORT_TICKETS" | "DRAFTS"
  ) => {
    try {
      const res = await fetch(
        `/api/portal/export?role=${workspace.portalUser.roleId}&userId=${workspace.portalUser.userId}&scope=${scope}`
      );
      if (!res.ok) {
        showToast("error", "تعذر تجهيز ملف التصدير.");
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sindean-portal-${workspace.linkedAccount.accountId}-${scope.toLowerCase()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("success", "تم تنزيل ملف بيانات بوابة الحساب بصيغة JSON بنجاح.");
    } catch {
      showToast("error", "تعذر تصدير البيانات.");
    }
  };

  const handleOpenNotification = async (
    notif: PortalWorkspaceResponse["notifications"][number]
  ) => {
    // Reading notification ONLY updates readAt — NEVER auto-completes correction or changes order!
    if (!notif.readAt) {
      await runAction({
        action: "MARK_NOTIFICATION_READ",
        notificationId: notif.notificationId,
      });
    }
    setNotificationsOpen(false);
    if (
      (notif.actionType === "OPEN_CORRECTION" ||
        notif.actionType === "OPEN_ORDER") &&
      notif.orderCode
    ) {
      setSelectedOrderCode(notif.orderCode);
    } else if (notif.actionType === "OPEN_PAYMENTS") {
      setSection("account");
      setAccountSubTab("payments");
    } else if (notif.actionType === "OPEN_TICKET") {
      setSection("account");
      setAccountSubTab("support");
      if (notif.ticketId) setSelectedTicketId(notif.ticketId);
    } else if (notif.actionType === "OPEN_FINISHES") {
      setSection("finishes");
    }
  };

  // Reusable Friendly Order Card
  const renderOrderCard = (ord: PortalOrderDto) => {
    const statusMeta =
      PORTAL_ORDER_STATUS_META[ord.orderStatus] ??
      PORTAL_ORDER_STATUS_META.IN_PRODUCTION;
    const isCorrection = ord.orderStatus === "CORRECTION_REQUIRED";

    return (
      <article
        key={ord.orderId}
        className={`flex flex-col justify-between gap-4 rounded-3xl border bg-white p-4 shadow-xs transition hover:shadow-md dark:bg-stone-900 sm:p-5 ${
          isCorrection
            ? "border-amber-400/90 dark:border-amber-700"
            : "border-stone-sand dark:border-stone-800"
        }`}
      >
        <div className="space-y-3">
          {/* Top row: Order ID + Status Badge */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  dir="ltr"
                  className="font-mono text-sm font-bold text-oak-ink dark:text-stone-100"
                >
                  {ord.orderId}
                </span>
                <span className="text-[11px] text-oak-muted dark:text-stone-400">
                  {formatPortalDateAr(ord.createdAt)}
                </span>
              </div>
              <h3 className="mt-0.5 truncate text-sm font-bold text-oak-ink dark:text-stone-100">
                {ord.projectName}
              </h3>
              {workspace.portalUser.roleId === "distributor" ? (
                <p className="truncate text-xs text-oak-muted dark:text-stone-400">
                  العميل: {ord.customerName} · {ord.city}
                </p>
              ) : (
                <p className="truncate text-xs text-oak-muted dark:text-stone-400">
                  {ord.city} · {ord.specVersion}
                </p>
              )}
            </div>

            <span
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${statusMeta.badgeClass}`}
            >
              {ord.statusLabelAr}
            </span>
          </div>

          {/* Door Progress Bar */}
          <PortalOrderProgressBar
            progress={ord.progress}
            compact={workspace.portalUser.preferences.compactView}
          />

          {/* Meta Chips: Expected Date + Remaining Balance (if allowed) */}
          <div className="grid grid-cols-1 gap-2 rounded-2xl bg-stone-alabaster/85 p-3 text-xs dark:bg-stone-950/70 sm:grid-cols-2">
            <div>
              <span className="block text-[11px] text-oak-muted dark:text-stone-400">
                {ord.confirmedDeliveryAt
                  ? "تاريخ التسليم الموثق"
                  : ord.expectedDeliveryAt && ord.progress.isFullyReady
                    ? "موعد التسليم المتوقع"
                    : "الجاهزية المتوقعة"}
              </span>
              <span className="font-bold text-oak-ink dark:text-stone-100">
                {ord.confirmedDeliveryAt
                  ? formatPortalDateAr(ord.confirmedDeliveryAt)
                  : ord.expectedDeliveryAt && ord.progress.isFullyReady
                    ? formatPortalDateAr(ord.expectedDeliveryAt)
                    : ord.expectedReadyAt
                      ? formatPortalDateAr(ord.expectedReadyAt)
                      : "قيد التحديث"}
              </span>
            </div>

            <div>
              <span className="block text-[11px] text-oak-muted dark:text-stone-400">
                الرصيد المتبقي
              </span>
              {ord.canViewFinancials && (ord.approvedTotalMinor ?? 0) > 0 ? (
                <span
                  dir="ltr"
                  className={`inline-block font-mono font-bold ${
                    (ord.unpaidBalanceMinor ?? 0) > 0
                      ? "text-bronze-600 dark:text-bronze-400"
                      : "text-emerald-industrial dark:text-emerald-400"
                  }`}
                >
                  {(ord.unpaidBalanceMinor ?? 0) === 0
                    ? "0.00 ر.س (مسدد)"
                    : formatPortalSar(ord.unpaidBalanceMinor ?? 0)}
                </span>
              ) : ord.orderStatus === "CORRECTION_REQUIRED" ? (
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  بانتظار التصحيح والاعتماد
                </span>
              ) : (
                <span className="font-medium text-oak-muted dark:text-stone-400">
                  على حساب الموزع
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Card Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-sand/80 pt-3 dark:border-stone-800">
          <span className="text-[11px] text-oak-muted dark:text-stone-400">
            آخر تحديث: {formatPortalDateTimeAr(ord.latestEventAt)}
          </span>
          <div className="flex items-center gap-2">
            {isCorrection ? (
              <button
                type="button"
                onClick={() => setSelectedOrderCode(ord.orderId)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-amber-700"
              >
                <Wrench className="h-3.5 w-3.5" />
                استكمال التصحيح
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSelectedOrderCode(ord.orderId)}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3.5 py-2 text-xs font-bold text-oak-ink transition hover:border-emerald-700 hover:bg-emerald-50/60 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
            >
              عرض التفاصيل
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className={isDark ? "dark" : ""}>
      <div className="min-h-screen bg-stone-alabaster text-oak-ink transition-colors dark:bg-stone-950 dark:text-stone-100">
        {/* ================================================================= */}
        {/* STICKY TOP NAVIGATION HEADER (Compact on Mobile, Spacious Desktop) */}
        {/* ================================================================= */}
        <header className="no-print sticky top-0 z-30 border-b border-stone-sand/90 bg-white/95 backdrop-blur-md dark:border-stone-800 dark:bg-stone-900/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            {/* Brand + Account Context */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSection("home")}
                className="flex items-center gap-2.5 text-right"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-industrial to-emerald-800 font-display text-sm font-bold text-white shadow-xs">
                  س
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-base font-bold tracking-tight text-oak-ink dark:text-stone-100">
                      {PORTAL_FACTORY_BRAND.shortAr}
                    </span>
                    <span className="hidden rounded-full bg-stone-warm px-2 py-0.5 text-[10px] font-bold text-oak-muted dark:bg-stone-800 dark:text-stone-300 sm:inline-block">
                      {workspace.portalUser.roleTitleAr}
                    </span>
                  </div>
                  <p className="max-w-[165px] truncate text-[11px] text-oak-muted dark:text-stone-400 sm:max-w-[240px]">
                    {workspace.linkedAccount.displayName}
                  </p>
                </div>
              </button>
            </div>

            {/* Desktop Primary Navigation (Hidden on Mobile — replaced by Bottom Nav) */}
            <nav
              aria-label="التنقل الرئيسي لبوابة سنديان"
              className="hidden items-center gap-1.5 lg:flex"
            >
              {(
                [
                  { key: "home", label: "الرئيسية", icon: Home },
                  { key: "orders", label: "طلباتي", icon: Package },
                  { key: "finishes", label: "الألوان", icon: Palette },
                  { key: "account", label: "حسابي", icon: User },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = section === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSection(item.key)}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                      active
                        ? "bg-emerald-industrial/10 text-emerald-industrial dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "text-oak-muted hover:bg-stone-warm hover:text-oak-ink dark:text-stone-300 dark:hover:bg-stone-800"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Right Utility Controls */}
            <div className="flex shrink-0 items-center gap-2">
              {workspace.permissions.canCreateOrder ? (
                <Link
                  href={newOrderHref}
                  className="hidden min-h-10 items-center gap-1.5 rounded-xl bg-emerald-industrial px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800 lg:inline-flex"
                >
                  <Plus className="h-4 w-4" />
                  طلب جديد
                </Link>
              ) : null}

              {/* Demo Tools Toggle (hidden automatically when demo tools are disabled) */}
              {demoSwitcherEnabled ? (
                <button
                  type="button"
                  onClick={() => setDemoPanelOpen((v) => !v)}
                  aria-expanded={demoPanelOpen}
                  aria-label="أدوات العرض التجريبي"
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                    demoPanelOpen
                      ? "border-bronze-500 bg-bronze-500/15 text-bronze-700 dark:text-bronze-300"
                      : "border-stone-sand bg-stone-alabaster text-oak-muted hover:text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                  }`}
                >
                  <FlaskConical className="h-4 w-4" />
                  <span className="hidden sm:inline">أدوات العرض</span>
                </button>
              ) : null}

              {/* Light / Dark Quick Toggle */}
              <button
                type="button"
                aria-label={isDark ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن"}
                onClick={() =>
                  runAction({
                    action: "UPDATE_PREFERENCES",
                    theme: isDark ? "light" : "dark",
                    compactView: workspace.portalUser.preferences.compactView,
                  })
                }
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-sand bg-stone-alabaster text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                {isDark ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              {/* Notifications Bell */}
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label={`التنبيهات (${workspace.summary.unreadNotificationsCount} غير مقروء)`}
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-stone-sand bg-stone-alabaster text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                <Bell className="h-4 w-4" />
                {workspace.summary.unreadNotificationsCount > 0 ? (
                  <span
                    dir="ltr"
                    className="absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white shadow-xs"
                  >
                    {workspace.summary.unreadNotificationsCount}
                  </span>
                ) : null}
              </button>
            </div>
          </div>
        </header>

        {/* ================================================================= */}
        {/* OPTIONAL DEMO CONTROLS PANEL (?demo=1 or Toggle Button)           */}
        {/* ================================================================= */}
        {demoSwitcherEnabled && demoPanelOpen ? (
          <div className="no-print border-b border-bronze-400/40 bg-bronze-500/8 dark:border-bronze-800/60 dark:bg-stone-900">
            <div className="mx-auto max-w-7xl space-y-3 px-4 py-3.5 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-bronze-700 dark:text-bronze-400">
                  <FlaskConical className="h-4 w-4" />
                  لوحة أدوات العرض التجريبي (محاكاة واجهة فقط — ليست تسجيل دخول
                  إنتاجياً ولا تُرسل رسائل حقيقية)
                </div>
                <button
                  type="button"
                  onClick={() => setDemoPanelOpen(false)}
                  className="text-xs font-semibold text-oak-muted hover:text-oak-ink"
                >
                  إخفاء
                </button>
              </div>

              {/* Switch Demo Accounts */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {workspace.demoAccounts.map((acc) => {
                  const isCurrent = acc.userId === workspace.portalUser.userId;
                  return (
                    <button
                      key={acc.userId}
                      type="button"
                      disabled={busyAction === "SWITCH_ACCOUNT"}
                      onClick={() =>
                        handleSwitchDemoAccount(acc.roleId, acc.userId)
                      }
                      className={`rounded-2xl border p-3 text-right transition ${
                        isCurrent
                          ? "border-emerald-700 bg-white shadow-xs ring-2 ring-emerald-600/20 dark:border-emerald-500 dark:bg-stone-950"
                          : "border-stone-sand bg-white/70 hover:bg-white dark:border-stone-700 dark:bg-stone-950/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-oak-ink dark:text-stone-100">
                          {acc.accountName}
                        </span>
                        <span className="rounded-full bg-stone-warm px-2 py-0.5 text-[10px] font-bold text-oak-ink dark:bg-stone-800 dark:text-stone-200">
                          {acc.badgeAr}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-oak-muted dark:text-stone-400">
                        {acc.descriptionAr}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Quick Simulation Triggers */}
              <div className="flex flex-wrap items-center gap-2">
                {workspace.orders.some((o) => o.orderId === "ORD-2026-0074") ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction({
                        action: "DEMO_SIMULATE_ORDER_PROGRESS",
                        orderCode: "ORD-2026-0074",
                      })
                    }
                    className="min-h-9 rounded-xl border border-stone-sand bg-white px-3 py-1.5 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    + محاكاة جاهزية باب (ORD-2026-0074)
                  </button>
                ) : null}

                {workspace.payments.some(
                  (p) => p.status === "PENDING_CONFIRMATION"
                ) ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      const pending = workspace.payments.find(
                        (p) => p.status === "PENDING_CONFIRMATION"
                      );
                      if (pending) {
                        runAction({
                          action: "DEMO_SIMULATE_IMPORT_PAYMENT_CONFIRMATION",
                          paymentId: pending.paymentId,
                        });
                      }
                    }}
                    className="min-h-9 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                  >
                    ✓ محاكاة تأكيد دفعة معلقة مستوردة
                  </button>
                ) : null}

                {workspace.supportTickets.some(
                  (t) => t.status === "NEW" || t.status === "IN_REVIEW"
                ) ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      const tk = workspace.supportTickets.find(
                        (t) => t.status === "NEW" || t.status === "IN_REVIEW"
                      );
                      if (tk) {
                        runAction({
                          action: "DEMO_SIMULATE_TICKET_UPDATE",
                          ticketId: tk.ticketId,
                          nextStatus:
                            tk.status === "NEW" ? "IN_REVIEW" : "RESOLVED",
                        });
                      }
                    }}
                    className="min-h-9 rounded-xl border border-stone-sand bg-white px-3 py-1.5 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    محاكاة رد المصنع وتحديث شكوى
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction({ action: "DEMO_SIMULATE_NOTIFICATION" })
                  }
                  className="min-h-9 rounded-xl border border-stone-sand bg-white px-3 py-1.5 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  + تنبيه تجريبي
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction({
                      action: "DEMO_TOGGLE_FINISH_AVAILABILITY",
                      finishId: "dark_walnut",
                    })
                  }
                  className="min-h-9 rounded-xl border border-stone-sand bg-white px-3 py-1.5 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  تبديل توفر «جوز داكن»
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runAction({ action: "DEMO_RESET_PORTAL" })}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-900 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  إعادة ضبط العرض
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* ================================================================= */}
        {/* MAIN CONTENT AREA (Safe Bottom Padding for Fixed Mobile Bar!)     */}
        {/* ================================================================= */}
        <main className="mx-auto max-w-7xl space-y-6 px-4 py-5 pb-28 sm:px-6 lg:py-8 lg:pb-12">
          {/* Scenario 22: Privacy / Out-of-Scope Order Error Banner */}
          {workspace.accessBlockedErrorAr ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <p className="text-sm font-bold">
                    {workspace.accessBlockedErrorAr}
                  </p>
                  <p className="mt-0.5 text-xs opacity-90">
                    يعرض النظام الطلبات المرتبطة بحسابك التجاري الحالي فقط لحماية
                    خصوصية العملاء والموزعين.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setWorkspace((prev) => ({
                    ...prev,
                    accessBlockedErrorAr: null,
                  }))
                }
                aria-label="إغلاق التنبيه"
                className="rounded-lg p-1 hover:bg-rose-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* =============================================================== */}
          {/* SECTION 1: PORTAL HOME ("الرئيسية")                              */}
          {/* =============================================================== */}
          {section === "home" ? (
            <div className="space-y-6">
              {/* Welcoming Hero + Prominent "طلب جديد" CTA */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="relative overflow-hidden rounded-3xl border border-stone-sand bg-gradient-to-bl from-white via-stone-alabaster to-stone-warm/80 p-5 shadow-xs dark:border-stone-800 dark:from-stone-900 dark:via-stone-900 dark:to-stone-950 sm:p-7 lg:col-span-8">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-bold tracking-wide text-emerald-industrial dark:text-emerald-400">
                        {userProfileMeta.welcomeTitleAr}
                      </p>
                      <span
                        data-testid="portal-live-sync-badge"
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        متزامن حياً مع الطلبات والمالية
                      </span>
                    </div>
                    <h1 className="font-display text-2xl font-bold text-oak-ink dark:text-stone-100 sm:text-3xl">
                      {workspace.linkedAccount.displayName}
                    </h1>
                    <p className="max-w-2xl text-sm leading-relaxed text-oak-muted dark:text-stone-400">
                      {userProfileMeta.welcomeSubtitleAr}
                    </p>
                  </div>

                  {/* Interactive 4-KPI Summary Chips (clickable -> filters My Orders / Drafts!) */}
                  <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => {
                        setOrderCategory("active");
                        setSection("orders");
                      }}
                      className="rounded-2xl border border-stone-sand bg-white/90 p-3 text-right transition hover:border-emerald-600 dark:border-stone-800 dark:bg-stone-950/70"
                    >
                      <span className="block text-[11px] font-medium text-oak-muted dark:text-stone-400">
                        طلباتي النشطة
                      </span>
                      <span
                        dir="ltr"
                        className="mt-1 inline-block font-mono text-xl font-bold text-oak-ink dark:text-stone-100"
                      >
                        {workspace.summary.activeOrdersCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOrderCategory("needs_action");
                        setSection("orders");
                      }}
                      className={`rounded-2xl border p-3 text-right transition ${
                        workspace.summary.needsActionCount > 0
                          ? "border-amber-400 bg-amber-50/80 hover:border-amber-600 dark:border-amber-700 dark:bg-amber-950/35"
                          : "border-stone-sand bg-white/90 hover:border-emerald-600 dark:border-stone-800 dark:bg-stone-950/70"
                      }`}
                    >
                      <span className="block text-[11px] font-medium text-oak-muted dark:text-stone-300">
                        تحتاج إجراءً
                      </span>
                      <span
                        dir="ltr"
                        className={`mt-1 inline-block font-mono text-xl font-bold ${
                          workspace.summary.needsActionCount > 0
                            ? "text-amber-800 dark:text-amber-300"
                            : "text-oak-ink dark:text-stone-100"
                        }`}
                      >
                        {workspace.summary.needsActionCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOrderCategory("ready");
                        setSection("orders");
                      }}
                      className="rounded-2xl border border-stone-sand bg-white/90 p-3 text-right transition hover:border-emerald-600 dark:border-stone-800 dark:bg-stone-950/70"
                    >
                      <span className="block text-[11px] font-medium text-oak-muted dark:text-stone-400">
                        طلبات جاهزة
                      </span>
                      <span
                        dir="ltr"
                        className="mt-1 inline-block font-mono text-xl font-bold text-emerald-industrial dark:text-emerald-400"
                      >
                        {workspace.summary.readyOrdersCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountSubTab("drafts");
                        setSection("account");
                      }}
                      className="rounded-2xl border border-stone-sand bg-white/90 p-3 text-right transition hover:border-emerald-600 dark:border-stone-800 dark:bg-stone-950/70"
                    >
                      <span className="block text-[11px] font-medium text-oak-muted dark:text-stone-400">
                        مسوداتي
                      </span>
                      <span
                        dir="ltr"
                        className="mt-1 inline-block font-mono text-xl font-bold text-bronze-600 dark:text-bronze-400"
                      >
                        {workspace.summary.draftsCount}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Prominent "طلب جديد" Action Card */}
                <div className="flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-br from-emerald-industrial via-emerald-800 to-oak-charcoal p-5 text-white shadow-md sm:p-6 lg:col-span-4">
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-emerald-100">
                      <Sparkles className="h-3.5 w-3.5" />
                      مصمم أبواب WPC التفاعلي
                    </span>
                    <h2 className="font-display text-xl font-bold">طلب جديد</h2>
                    <p className="text-xs leading-relaxed text-emerald-50/90">
                      صمّم بابك واختر المقاس واللون والمواصفات مع معاينة هندسية
                      فورية وتسعير تقديري واضح.
                    </p>
                  </div>

                  {workspace.permissions.canCreateOrder ? (
                    <div className="space-y-2">
                      <Link
                        href={newOrderHref}
                        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-emerald-industrial shadow-sm transition hover:bg-stone-alabaster"
                      >
                        <Plus className="h-5 w-5" />
                        ابدأ طلباً جديداً الآن
                        <ArrowUpLeft className="h-4 w-4" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setSection("finishes")}
                        className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                      >
                        <Palette className="h-4 w-4" />
                        تحقق من توفر ألوان التشطيب أولاً
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-white/10 p-3.5 text-xs leading-relaxed text-emerald-50">
                      إنشاء الطلبات الجديدة لهذا الحساب يتم عبر الموزع المعتمد —
                      يمكنك استعراض الألوان المتوفرة ومتابعة طلباتك من هنا.
                    </div>
                  )}
                </div>
              </div>

              {/* Main 2-Column Home Body (Spacious Desktop Grid / Clean Stack on 390px) */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Main Column: Alerts needing attention + Active Order Cards */}
                <div className="space-y-6 lg:col-span-8">
                  {/* "تحتاج إلى اهتمامك" Action-Required Alerts (Includes ORD-2026-0039!) */}
                  {actionRequiredAlerts.length > 0 ? (
                    <section
                      aria-labelledby="portal-attention-heading"
                      className="space-y-3"
                    >
                      <h2
                        id="portal-attention-heading"
                        className="flex items-center gap-2 text-base font-bold text-oak-ink dark:text-stone-100"
                      >
                        <AlertCircle className="h-5 w-5 text-amber-600" />
                        تحتاج إلى اهتمامك
                      </h2>

                      <div className="space-y-2.5">
                        {actionRequiredAlerts.map((alert) => (
                          <div
                            key={alert.notificationId}
                            className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-amber-400/80 bg-amber-50/80 p-4 dark:border-amber-700/80 dark:bg-amber-950/30 sm:flex-row sm:items-center"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-amber-950 dark:text-amber-100">
                                  {alert.titleAr}
                                </span>
                                {!alert.readAt ? (
                                  <span className="h-2 w-2 rounded-full bg-amber-600" />
                                ) : null}
                              </div>
                              <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                                {alert.messageAr}
                              </p>
                              <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                                {formatPortalDateTimeAr(alert.createdAt)}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleOpenNotification(alert)}
                              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700"
                            >
                              {alert.actionType === "OPEN_CORRECTION" ? (
                                <Wrench className="h-4 w-4" />
                              ) : null}
                              {alert.actionLabelAr}
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {/* Active Order Cards */}
                  <section
                    aria-labelledby="portal-active-orders-heading"
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        id="portal-active-orders-heading"
                        className="text-base font-bold text-oak-ink dark:text-stone-100"
                      >
                        الطلبات النشطة ({homeActiveOrders.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setOrderCategory("all");
                          setSection("orders");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-industrial hover:underline dark:text-emerald-400"
                      >
                        عرض كل الطلبات ({workspace.orders.length})
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {homeActiveOrders.map(renderOrderCard)}
                    </div>
                  </section>
                </div>

                {/* Sidebar Column: Financial Summary + Quick Finishes + Drafts & Templates + Support */}
                <aside className="space-y-4 lg:col-span-4">
                  {/* Account Financial Summary Card */}
                  <div className="space-y-3 rounded-3xl border border-stone-sand bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                        <CreditCard className="h-4 w-4 text-emerald-industrial" />
                        ملخص حسابي المالي
                      </h3>
                      {workspace.statement.isAvailableForAccount ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAccountSubTab("statement");
                            setSection("account");
                          }}
                          className="text-xs font-bold text-emerald-industrial hover:underline"
                        >
                          كشف الحساب
                        </button>
                      ) : null}
                    </div>

                    {workspace.statement.isAvailableForAccount ? (
                      <>
                        <div className="rounded-2xl bg-stone-alabaster p-3.5 dark:bg-stone-950">
                          <span className="text-xs text-oak-muted dark:text-stone-400">
                            الرصيد المتبقي للسداد
                          </span>
                          <p
                            dir="ltr"
                            className="mt-1 text-right font-mono text-xl font-bold text-bronze-600 dark:text-bronze-400"
                          >
                            {formatPortalSar(
                              workspace.statement.unpaidBalanceMinor
                            )}
                          </p>
                        </div>

                        {workspace.statement.pendingPaymentsTotalMinor > 0 ? (
                          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-900 dark:bg-amber-950/35">
                            <span className="font-medium text-amber-900 dark:text-amber-200">
                              دفعات بانتظار تأكيد المصنع
                            </span>
                            <span
                              dir="ltr"
                              className="font-mono font-bold text-amber-900 dark:text-amber-200"
                            >
                              {formatPortalSar(
                                workspace.statement.pendingPaymentsTotalMinor
                              )}
                            </span>
                          </div>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => {
                            setAccountSubTab("payments");
                            setSection("account");
                          }}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-700/30 bg-emerald-50/60 px-4 py-2 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                        >
                          <CreditCard className="h-4 w-4" />
                          تسجيل دفعة أو متابعة إيصال
                        </button>
                      </>
                    ) : (
                      <p className="text-xs leading-relaxed text-oak-muted dark:text-stone-400">
                        {workspace.statement.unavailableReasonAr}
                      </p>
                    )}
                  </div>

                  {/* Quick Finish Availability Strip */}
                  <div className="space-y-3 rounded-3xl border border-stone-sand bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                        <Palette className="h-4 w-4 text-bronze-500" />
                        توفر ألوان التشطيب
                      </h3>
                      <button
                        type="button"
                        onClick={() => setSection("finishes")}
                        className="text-xs font-bold text-emerald-industrial hover:underline"
                      >
                        استعلام فوري
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {workspace.finishes.map((f) => (
                        <button
                          key={f.finishId}
                          type="button"
                          onClick={() => setSection("finishes")}
                          className="flex flex-col items-center gap-1 rounded-xl p-1 transition hover:bg-stone-warm dark:hover:bg-stone-800"
                          title={`${f.nameAr} — ${f.availabilityLabelAr}`}
                        >
                          <FinishTextureSwatch finish={f} size="sm" />
                          <span className="max-w-14 truncate text-[10px] font-semibold">
                            {f.nameAr}
                          </span>
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              f.externallyAvailable
                                ? "bg-emerald-500"
                                : "bg-rose-500"
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Drafts & Templates Card */}
                  {workspace.permissions.canManageDrafts ? (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountSubTab("drafts");
                          setSection("account");
                        }}
                        className="flex flex-col items-start gap-1.5 rounded-2xl border border-stone-sand bg-white p-4 text-right shadow-xs transition hover:border-emerald-600 dark:border-stone-800 dark:bg-stone-900"
                      >
                        <FileText className="h-5 w-5 text-bronze-500" />
                        <span className="text-xs font-bold text-oak-ink dark:text-stone-100">
                          مسوداتي
                        </span>
                        <span className="text-[11px] text-oak-muted dark:text-stone-400">
                          {workspace.drafts.length} مسودات محفوظة
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAccountSubTab("templates");
                          setSection("account");
                        }}
                        className="flex flex-col items-start gap-1.5 rounded-2xl border border-stone-sand bg-white p-4 text-right shadow-xs transition hover:border-emerald-600 dark:border-stone-800 dark:bg-stone-900"
                      >
                        <Bookmark className="h-5 w-5 text-emerald-industrial" />
                        <span className="text-xs font-bold text-oak-ink dark:text-stone-100">
                          قوالبي المحفوظة
                        </span>
                        <span className="text-[11px] text-oak-muted dark:text-stone-400">
                          {workspace.savedTemplates.length} قوالب أبواب
                        </span>
                      </button>
                    </div>
                  ) : null}

                  {/* Support & Complaints Quick Card */}
                  <div className="space-y-2.5 rounded-3xl border border-stone-sand bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                        <Headphones className="h-4 w-4 text-bronze-500" />
                        الشكاوى والملاحظات
                      </h3>
                      <span className="rounded-full bg-stone-warm px-2 py-0.5 text-[11px] font-bold text-oak-ink dark:bg-stone-800 dark:text-stone-200">
                        {workspace.summary.openTicketsCount} مفتوحة
                      </span>
                    </div>
                    <p className="text-xs text-oak-muted dark:text-stone-400">
                      هل لديك استفسار أو ملاحظة على أحد طلباتك؟ أرفق صوراً وتابع
                      الرد من هنا.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountSubTab("support");
                        setSection("account");
                      }}
                      className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-4 py-2 text-xs font-bold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                    >
                      فتح شكاواي وملاحظاتي
                    </button>
                  </div>
                </aside>
              </div>
            </div>
          ) : null}

          {/* =============================================================== */}
          {/* SECTION 2: MY ORDERS ("طلباتي")                                  */}
          {/* =============================================================== */}
          {section === "orders" ? (
            <section aria-labelledby="portal-orders-heading" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1
                    id="portal-orders-heading"
                    className="font-display text-xl font-bold text-oak-ink dark:text-stone-100 sm:text-2xl"
                  >
                    طلباتي ({filteredOrders.length})
                  </h1>
                  <p className="text-xs text-oak-muted dark:text-stone-400">
                    جميع الطلبات المرتبطة بحساب {workspace.linkedAccount.displayName}
                  </p>
                </div>

                {workspace.permissions.canCreateOrder ? (
                  <Link
                    href={newOrderHref}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-emerald-industrial px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
                  >
                    <Plus className="h-4 w-4" />
                    طلب جديد
                  </Link>
                ) : null}
              </div>

              {/* Category Tabs */}
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {ORDER_CATEGORY_TABS.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setOrderCategory(cat.key)}
                    className={`min-h-10 shrink-0 rounded-2xl border px-4 py-1.5 text-xs font-bold transition ${
                      orderCategory === cat.key
                        ? "border-emerald-industrial bg-emerald-industrial text-white"
                        : "border-stone-sand bg-white text-oak-ink hover:bg-stone-warm dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200"
                    }`}
                  >
                    {cat.labelAr}
                  </button>
                ))}
              </div>

              {/* Search & Expandable Filters */}
              <div className="space-y-3 rounded-3xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-oak-muted" />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="ابحث برقم الطلب (مثل ORD-2026-0042) أو اسم المشروع أو الحالة..."
                      className="min-h-11 w-full rounded-2xl border border-stone-sand bg-stone-alabaster pe-4 ps-10 text-sm text-oak-ink placeholder:text-oak-muted/70 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowOrderFilters((v) => !v)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-2xl border px-4 text-xs font-bold ${
                      showOrderFilters ||
                      onlyUnpaid ||
                      onlyNeedsCorrection ||
                      doorCountBand !== "all" ||
                      periodDays !== "all"
                        ? "border-bronze-500 bg-bronze-500/10 text-bronze-700 dark:text-bronze-300"
                        : "border-stone-sand bg-stone-alabaster text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                    }`}
                  >
                    <Filter className="h-4 w-4" />
                    فلاتر متقدمة
                  </button>
                </div>

                {showOrderFilters ? (
                  <div className="grid grid-cols-1 gap-3 border-t border-stone-sand pt-3 text-xs dark:border-stone-800 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-stone-sand px-3 dark:border-stone-700">
                      <input
                        type="checkbox"
                        checked={onlyUnpaid}
                        onChange={(e) => setOnlyUnpaid(e.target.checked)}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span>طلبات عليها رصيد متبقٍ فقط</span>
                    </label>

                    <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-stone-sand px-3 dark:border-stone-700">
                      <input
                        type="checkbox"
                        checked={onlyNeedsCorrection}
                        onChange={(e) =>
                          setOnlyNeedsCorrection(e.target.checked)
                        }
                        className="h-4 w-4 accent-amber-600"
                      />
                      <span>تحتاج إلى تصحيح فقط</span>
                    </label>

                    <select
                      aria-label="عدد الأبواب"
                      value={doorCountBand}
                      onChange={(e) =>
                        setDoorCountBand(
                          e.target.value as "all" | "1_5" | "6_10" | "11_plus"
                        )
                      }
                      className="min-h-10 rounded-xl border border-stone-sand bg-stone-alabaster px-3 dark:border-stone-700 dark:bg-stone-950"
                    >
                      <option value="all">كل أعداد الأبواب</option>
                      <option value="1_5">1 – 5 أبواب</option>
                      <option value="6_10">6 – 10 أبواب</option>
                      <option value="11_plus">أكثر من 10 أبواب</option>
                    </select>

                    <select
                      aria-label="الفترة الزمنية"
                      value={periodDays}
                      onChange={(e) =>
                        setPeriodDays(
                          e.target.value as "all" | "7" | "30" | "90"
                        )
                      }
                      className="min-h-10 rounded-xl border border-stone-sand bg-stone-alabaster px-3 dark:border-stone-700 dark:bg-stone-950"
                    >
                      <option value="all">كل الفترات الزمنية</option>
                      <option value="7">آخر 7 أيام</option>
                      <option value="30">آخر 30 يوماً</option>
                      <option value="90">آخر 90 يوماً</option>
                    </select>
                  </div>
                ) : null}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="rounded-3xl border border-stone-sand bg-white p-10 text-center dark:border-stone-800 dark:bg-stone-900">
                  <Package className="mx-auto h-10 w-10 text-stone-400" />
                  <p className="mt-3 text-sm font-bold text-oak-ink dark:text-stone-100">
                    لا توجد طلبات مطابقة للبحث أو الفلتر المحدد
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderCategory("all");
                      setOrderSearch("");
                      setOnlyUnpaid(false);
                      setOnlyNeedsCorrection(false);
                      setDoorCountBand("all");
                      setPeriodDays("all");
                    }}
                    className="mt-3 inline-flex min-h-10 items-center rounded-xl border border-stone-sand px-4 text-xs font-bold hover:bg-stone-warm"
                  >
                    إعادة تعيين الفلاتر
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredOrders.map(renderOrderCard)}
                </div>
              )}
            </section>
          ) : null}

          {/* =============================================================== */}
          {/* SECTION 3: FINISHES AVAILABILITY ("الألوان")                     */}
          {/* =============================================================== */}
          {section === "finishes" ? (
            <PortalFinishesSection
              finishes={workspace.finishes}
              permissions={workspace.permissions}
              catalogVersion={workspace.catalogVersion}
              busyAction={busyAction}
              onDesignWithFinish={async (finishCode) => {
                const res = await runAction({
                  action: "PREPARE_CONFIGURATOR_HANDOFF",
                  sourceType: "FINISH",
                  finishCode,
                });
                return res.ok
                  ? { targetUrl: res.meta?.targetUrl as string | undefined }
                  : null;
              }}
            />
          ) : null}

          {/* =============================================================== */}
          {/* SECTION 4: MY ACCOUNT ("حسابي")                                  */}
          {/* =============================================================== */}
          {section === "account" ? (
            <PortalAccountSection
              workspace={workspace}
              activeSubTab={accountSubTab}
              onChangeSubTab={setAccountSubTab}
              preselectedPaymentOrderCode={preselectedPaymentOrderCode}
              preselectedTicketOrderCode={preselectedTicketOrderCode}
              selectedTicketId={selectedTicketId}
              onSelectTicketId={setSelectedTicketId}
              busyAction={busyAction}
              onOpenOrder={(code) => setSelectedOrderCode(code)}
              onAction={runAction}
              onExportJson={handleExportJson}
            />
          ) : null}
        </main>

        {/* ================================================================= */}
        {/* MANDATORY MOBILE FIXED BOTTOM NAVIGATION BAR (< lg, 5 Items!)     */}
        {/* ================================================================= */}
        <nav
          aria-label="شريط التنقل السفلي للجوال"
          className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-stone-sand bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(23,20,18,0.08)] backdrop-blur-md dark:border-stone-800 dark:bg-stone-900/95 lg:hidden"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-1 py-1.5">
            <button
              type="button"
              onClick={() => setSection("home")}
              aria-current={section === "home" ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-bold transition ${
                section === "home"
                  ? "text-emerald-industrial dark:text-emerald-400"
                  : "text-oak-muted dark:text-stone-400"
              }`}
            >
              <Home className="h-5 w-5" />
              <span>الرئيسية</span>
            </button>

            <button
              type="button"
              onClick={() => setSection("orders")}
              aria-current={section === "orders" ? "page" : undefined}
              className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-bold transition ${
                section === "orders"
                  ? "text-emerald-industrial dark:text-emerald-400"
                  : "text-oak-muted dark:text-stone-400"
              }`}
            >
              <Package className="h-5 w-5" />
              <span>طلباتي</span>
              {workspace.summary.needsActionCount > 0 ? (
                <span className="absolute right-4 top-1.5 h-2 w-2 rounded-full bg-amber-500" />
              ) : null}
            </button>

            {/* Center Elevated "+" CTA Button -> "طلب جديد" (/configurator) */}
            <div className="flex flex-col items-center justify-center">
              {workspace.permissions.canCreateOrder ? (
                <Link
                  href={newOrderHref}
                  aria-label="طلب جديد — فتح معالج تكوين الباب"
                  className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full border-4 border-stone-alabaster bg-gradient-to-br from-emerald-industrial to-emerald-700 text-white shadow-lg transition active:scale-95 dark:border-stone-950"
                >
                  <Plus className="h-7 w-7 stroke-[2.5]" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    showToast(
                      "info",
                      "إنشاء طلبات جديدة لهذا الحساب يتم عبر الموزع المعتمد."
                    )
                  }
                  aria-label="طلب جديد"
                  className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full border-4 border-stone-alabaster bg-stone-400 text-white shadow-md dark:border-stone-950"
                >
                  <Plus className="h-7 w-7" />
                </button>
              )}
              <span className="mt-0.5 text-[10px] font-bold text-emerald-industrial dark:text-emerald-400">
                طلب جديد
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSection("finishes")}
              aria-current={section === "finishes" ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-bold transition ${
                section === "finishes"
                  ? "text-emerald-industrial dark:text-emerald-400"
                  : "text-oak-muted dark:text-stone-400"
              }`}
            >
              <Palette className="h-5 w-5" />
              <span>الألوان</span>
            </button>

            <button
              type="button"
              onClick={() => setSection("account")}
              aria-current={section === "account" ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-bold transition ${
                section === "account"
                  ? "text-emerald-industrial dark:text-emerald-400"
                  : "text-oak-muted dark:text-stone-400"
              }`}
            >
              <User className="h-5 w-5" />
              <span>حسابي</span>
            </button>
          </div>
        </nav>

        {/* ================================================================= */}
        {/* ORDER DETAIL MODAL / MOBILE SHEET                                 */}
        {/* ================================================================= */}
        <PortalOrderDetailModal
          order={selectedOrder}
          permissions={workspace.permissions}
          busyAction={busyAction}
          onClose={() => setSelectedOrderCode(null)}
          onRegisterPaymentForOrder={(orderCode) => {
            setPreselectedPaymentOrderCode(orderCode);
            setAccountSubTab("payments");
            setSection("account");
          }}
          onCreateTicketForOrder={(orderCode) => {
            setPreselectedTicketOrderCode(orderCode);
            setAccountSubTab("support");
            setSection("account");
          }}
          onPrepareCorrection={async (orderCode) => {
            const res = await runAction({
              action: "PREPARE_CONFIGURATOR_HANDOFF",
              sourceType: "CORRECTION",
              orderCode,
            });
            if (!res.ok) return null;
            return {
              configuratorUrl: res.meta?.configuratorUrl as string | undefined,
              orderReviewUrl: res.meta?.orderReviewUrl as string | undefined,
            };
          }}
        />

        {/* ================================================================= */}
        {/* SCOPED NOTIFICATIONS CENTER SLIDE-OVER DRAWER                     */}
        {/* ================================================================= */}
        {notificationsOpen ? (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-label="مركز التنبيهات"
            onClick={() => setNotificationsOpen(false)}
          >
            <div
              className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl dark:bg-stone-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-stone-sand px-5 py-4 dark:border-stone-800">
                <div>
                  <h2 className="text-base font-bold text-oak-ink dark:text-stone-100">
                    التنبيهات ({workspace.summary.unreadNotificationsCount} غير
                    مقروء)
                  </h2>
                  <p className="text-[11px] text-oak-muted dark:text-stone-400">
                    قراءة الإشعار لا تنفّذ التصحيح أو تغيّر حالة الطلب تلقائياً.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="إغلاق مركز التنبيهات"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-alabaster dark:bg-stone-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {workspace.summary.unreadNotificationsCount > 0 ? (
                <div className="border-b border-stone-sand px-5 py-2 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() =>
                      runAction({ action: "MARK_ALL_NOTIFICATIONS_READ" })
                    }
                    className="text-xs font-bold text-emerald-industrial hover:underline"
                  >
                    تمييز الكل كمقروء
                  </button>
                </div>
              ) : null}

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 pb-20">
                {workspace.notifications.map((n) => (
                  <div
                    key={n.notificationId}
                    className={`space-y-2 rounded-2xl border p-3.5 transition ${
                      !n.readAt
                        ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/25"
                        : "border-stone-sand bg-stone-alabaster/60 dark:border-stone-800 dark:bg-stone-950/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-oak-ink dark:text-stone-100">
                        {n.titleAr}
                      </p>
                      {!n.readAt ? (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                      ) : null}
                    </div>
                    <p className="text-xs leading-relaxed text-oak-muted dark:text-stone-400">
                      {n.messageAr}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-oak-muted">
                        {formatPortalDateTimeAr(n.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenNotification(n)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-oak-ink px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-industrial dark:bg-emerald-700"
                      >
                        {n.actionLabelAr}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* ================================================================= */}
        {/* FIXED FLOATING TOAST (Zero Layout Shift!)                         */}
        {/* ================================================================= */}
        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className={`no-print fixed bottom-24 left-4 z-50 flex max-w-sm items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-xl lg:bottom-6 ${
              toast.kind === "error"
                ? "border-rose-300 bg-rose-50 text-rose-950"
                : toast.kind === "info"
                  ? "border-sky-300 bg-sky-50 text-sky-950"
                  : "border-emerald-300 bg-emerald-50 text-emerald-950"
            }`}
          >
            {toast.kind === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span className="leading-relaxed">{toast.textAr}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="إغلاق الإشعار"
              className="mr-auto shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
