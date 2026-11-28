"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Clock,
  Command,
  CreditCard,
  Eye,
  EyeOff,
  Factory,
  GripVertical,
  Home,
  Layers,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Truck,
  X,
} from "lucide-react";
import {
  SindeanAppShell,
  type SidebarItemBadge,
} from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import { SindeanPageHeader, SindeanToast } from "@/components/ui";
import {
  DEFAULT_WIDGET_ORDER,
  type DashboardWidgetId,
  type ExecutiveDashboardSnapshot,
  type ExecutiveSearchEntry,
} from "@/domain/dashboard/types";
import { cn } from "@/lib/cn";
import {
  ExecutiveDrawer,
  type ActiveDrawerPayload,
} from "./ExecutiveDrawer";
import type { SidebarNavItem } from "./navigation-registry";
import { SparklineSvg } from "./SparklineSvg";

interface ExecutiveDashboardClientProps {
  initialSnapshot: ExecutiveDashboardSnapshot;
  viewerName: string;
  isDemoSession: boolean;
}

const LOCAL_PREF_KEY = "sindean_exec_dashboard_prefs_v1";

const WIDGET_META: Record<
  DashboardWidgetId,
  { titleAr: string; critical: boolean }
> = {
  decisions: { titleAr: "يحتاج قرارك الآن", critical: true },
  production_flow: { titleAr: "مخطط تدفق الإنتاج (5 محطات)", critical: false },
  delayed_doors: { titleAr: "المتأخرات والأبواب الراكدة", critical: false },
  inventory_alerts: { titleAr: "تنبيهات المخزون", critical: false },
  activity_timeline: { titleAr: "الخط الزمني للأنشطة", critical: false },
};

function formatSar(val: number): string {
  return `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val)} ر.س`;
}

function formatRiyadhTime(iso: string): string {
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function ExecutiveDashboardClient({
  initialSnapshot,
  viewerName,
  isDemoSession,
}: ExecutiveDashboardClientProps) {
  const router = useRouter();
  const [snapshot, setSnapshot] =
    useState<ExecutiveDashboardSnapshot>(initialSnapshot);
  const [refreshing, setRefreshing] = useState(false);

  // App Shell UI state (synced globally across all SINDEAN screens)
  const { darkMode: dark, setDarkMode } = useSyncedDarkMode(
    initialSnapshot.preferences.theme === "dark"
  );
  const theme: "light" | "dark" = dark ? "dark" : "light";
  const [widgetOrder, setWidgetOrder] = useState<DashboardWidgetId[]>(
    initialSnapshot.preferences.cardOrder
  );
  const [hiddenWidgets, setHiddenWidgets] = useState<DashboardWidgetId[]>(
    initialSnapshot.preferences.hiddenCards
  );

  // Interactive panels
  const [decisionTab, setDecisionTab] = useState<
    "approvals" | "reviews" | "holds" | "payments"
  >("approvals");
  const [activityFilter, setActivityFilter] = useState<
    "all" | "approvals" | "production" | "finance"
  >("all");
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawerPayload>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [topSearch, setTopSearch] = useState("");
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [upcomingScreenNotice, setUpcomingScreenNotice] = useState<{
    label: string;
    code: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [draggedWidget, setDraggedWidget] = useState<DashboardWidgetId | null>(
    null
  );
  const [showAllDelayedModal, setShowAllDelayedModal] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate optional local preferences (localStorage fallback/sync)
  useEffect(() => {
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
    document.title = "لوحة تحكم مدير المصنع | سنديان SINDEAN";

    try {
      const saved = window.localStorage.getItem(LOCAL_PREF_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          cardOrder?: DashboardWidgetId[];
          hiddenCards?: DashboardWidgetId[];
        };
        if (Array.isArray(parsed.cardOrder) && parsed.cardOrder.length > 0) {
          setWidgetOrder(parsed.cardOrder);
        }
        if (Array.isArray(parsed.hiddenCards)) {
          setHiddenWidgets(parsed.hiddenCards);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K for Command Palette, / for Search, Esc to close overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if (
        e.key === "/" &&
        !(
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement ||
          document.activeElement instanceof HTMLSelectElement
        )
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === "Escape") {
        setCommandOpen(false);
        setCustomizeOpen(false);
        setShowAllDelayedModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const persistPreferences = useCallback(
    async (
      nextOrder: DashboardWidgetId[],
      nextHidden: DashboardWidgetId[],
      nextTheme: "light" | "dark"
    ) => {
      try {
        window.localStorage.setItem(
          LOCAL_PREF_KEY,
          JSON.stringify({
            cardOrder: nextOrder,
            hiddenCards: nextHidden,
            theme: nextTheme,
          })
        );
      } catch {
        // Continue cleanly in session memory
      }
      try {
        await fetch("/api/dashboard/preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cardOrder: nextOrder,
            hiddenCards: nextHidden,
            theme: nextTheme,
          }),
        });
      } catch {
        // Non-blocking DB sync
      }
    },
    []
  );

  const refreshSnapshot = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.snapshot) {
          setSnapshot(data.snapshot as ExecutiveDashboardSnapshot);
        }
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleActionSuccess = useCallback(
    async (message: string) => {
      showToast(message);
      await refreshSnapshot();
    },
    [refreshSnapshot, showToast]
  );

  const handleToggleTheme = () => {
    const next: "light" | "dark" = dark ? "light" : "dark";
    setDarkMode(next === "dark");
    void persistPreferences(widgetOrder, hiddenWidgets, next);
  };

  const handleMoveWidget = (id: DashboardWidgetId, direction: "up" | "down") => {
    const idx = widgetOrder.indexOf(id);
    if (idx === -1) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= widgetOrder.length) return;
    const nextOrder = [...widgetOrder];
    const tmp = nextOrder[idx]!;
    nextOrder[idx] = nextOrder[swapIdx]!;
    nextOrder[swapIdx] = tmp;
    setWidgetOrder(nextOrder);
    void persistPreferences(nextOrder, hiddenWidgets, theme);
  };

  const handleDropWidget = (targetId: DashboardWidgetId) => {
    if (!draggedWidget || draggedWidget === targetId) return;
    const nextOrder = [...widgetOrder];
    const fromIdx = nextOrder.indexOf(draggedWidget);
    const toIdx = nextOrder.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, draggedWidget);
    setWidgetOrder(nextOrder);
    setDraggedWidget(null);
    void persistPreferences(nextOrder, hiddenWidgets, theme);
    showToast("تم حفظ ترتيب بطاقات لوحة التحكم.");
  };

  const handleToggleWidgetVisibility = (id: DashboardWidgetId) => {
    const nextHidden = hiddenWidgets.includes(id)
      ? hiddenWidgets.filter((item) => item !== id)
      : [...hiddenWidgets, id];
    setHiddenWidgets(nextHidden);
    void persistPreferences(widgetOrder, nextHidden, theme);
  };

  const handleRestoreDefaults = () => {
    setWidgetOrder(DEFAULT_WIDGET_ORDER);
    setHiddenWidgets([]);
    void persistPreferences(DEFAULT_WIDGET_ORDER, [], theme);
    showToast("تمت استعادة التخطيط الافتراضي للوحة التحكم.");
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/login");
  };

  const handleNavClick = (item: SidebarNavItem): boolean | void => {
    if (!item.implemented || !item.href) {
      setUpcomingScreenNotice({ label: item.labelAr, code: item.screenCode });
      return true;
    }
    return false;
  };

  const openSearchEntry = (entry: ExecutiveSearchEntry) => {
    setCommandOpen(false);
    setTopSearch("");
    if (entry.kind === "order") {
      const approval = snapshot.decisions.approvals.find((o) => o.id === entry.id);
      if (approval) {
        setActiveDrawer({ kind: "approval", order: approval });
        return;
      }
      const review = snapshot.decisions.pendingReviews.find((o) => o.id === entry.id);
      if (review) {
        setActiveDrawer({ kind: "review", order: review });
        return;
      }
      // Look up any door belonging to this order (e.g. ORD-2026-0042)
      const orderDoor = snapshot.productionFlow.stations
        .flatMap((s) => s.doors)
        .find((d) => d.orderCode === entry.code);
      if (orderDoor) {
        setActiveDrawer({ kind: "door", door: orderDoor });
        return;
      }
    }
    if (entry.kind === "door") {
      const foundDoor =
        snapshot.productionFlow.stations
          .flatMap((s) => s.doors)
          .find((d) => d.id === entry.id) ??
        snapshot.delayedAndStagnantDoors.find((d) => d.id === entry.id);
      if (foundDoor) {
        setActiveDrawer({
          kind: foundDoor.status === "ON_HOLD" ? "hold" : "door",
          door: foundDoor,
        });
        return;
      }
    }
    showToast(`نتيجة البحث: ${entry.titleAr} (${entry.statusAr})`);
  };

  const searchResults = useMemo(() => {
    const q = (commandOpen ? commandQuery : topSearch).trim().toLowerCase();
    if (!q) return snapshot.searchIndex.slice(0, 6);
    return snapshot.searchIndex
      .filter((entry) =>
        `${entry.code} ${entry.titleAr} ${entry.subtitleAr} ${entry.statusAr}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 8);
  }, [commandOpen, commandQuery, topSearch, snapshot.searchIndex]);

  const unreadNotifs = snapshot.notifications.filter(
    (n) => !readNotifIds.includes(n.id)
  );

  const filteredActivities = useMemo(() => {
    if (activityFilter === "all") return snapshot.activities;
    if (activityFilter === "approvals") {
      return snapshot.activities.filter((a) =>
        ["ORDER_APPROVED", "ORDER_SUBMITTED", "CORRECTION_REQUESTED"].includes(
          a.eventType
        )
      );
    }
    if (activityFilter === "production") {
      return snapshot.activities.filter((a) =>
        ["DOOR_READY", "REWORK_OPENED", "HOLD_OPENED", "HOLD_ACTION"].includes(
          a.eventType
        )
      );
    }
    return snapshot.activities.filter((a) =>
      ["PAYMENT_RECORDED", "PAYMENT_CONFIRMED", "STOCK_REORDER"].includes(
        a.eventType
      )
    );
  }, [activityFilter, snapshot.activities]);

  const getNavBadge = (item: SidebarNavItem): SidebarItemBadge | null => {
    const key = item.badgeKey;
    if (!key) return null;
    if (key === "decisions" && snapshot.decisions.approvals.length > 0) {
      return { text: String(snapshot.decisions.approvals.length), tone: "bronze" };
    }
    if (
      key === "bottleneck" &&
      snapshot.productionFlow.stations.some((s) => s.isBottleneck)
    ) {
      return { text: "!", tone: "danger" };
    }
    if (key === "inventory" && snapshot.inventoryAlerts.length > 0) {
      return { text: String(snapshot.inventoryAlerts.length), tone: "warning" };
    }
    if (key === "payments" && snapshot.decisions.pendingPayments.length > 0) {
      return { text: String(snapshot.decisions.pendingPayments.length), tone: "bronze" };
    }
    return null;
  };

  const cardBg = dark
    ? "bg-[#1B1714] border-white/10 text-stone-alabaster"
    : "bg-white border-[#E3D9CB] text-oak-ink";
  const subBoxBg = dark
    ? "bg-white/5 border-white/8"
    : "bg-[#FAF8F5] border-[#E3D9CB]/80";

  // Widget Renderer Map for Customizable Reordering
  const renderWidget = (widgetId: DashboardWidgetId) => {
    if (hiddenWidgets.includes(widgetId)) return null;

    if (widgetId === "decisions") {
      const tabs = [
        {
          id: "approvals" as const,
          label: "طلبات بانتظار الاعتماد",
          count: snapshot.decisions.approvals.length,
        },
        {
          id: "reviews" as const,
          label: "مراجعات معلقة",
          count: snapshot.decisions.pendingReviews.length,
        },
        {
          id: "holds" as const,
          label: "أبواب متوقفة",
          count: snapshot.decisions.onHoldDoors.length,
        },
        {
          id: "payments" as const,
          label: "دفعات مندوبين غير مؤكدة",
          count: snapshot.decisions.pendingPayments.length,
        },
      ];

      return (
        <section
          key="decisions"
          data-testid="widget-decisions"
          draggable
          onDragStart={() => setDraggedWidget("decisions")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => handleDropWidget("decisions")}
          className={cn(
            "rounded-3xl border p-5 sm:p-6 shadow-xs transition-all",
            cardBg,
            draggedWidget === "decisions" && "opacity-60 ring-2 ring-bronze-500"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 pb-4">
            <div className="flex items-center gap-2.5">
              <GripVertical className="hidden lg:block h-4 w-4 opacity-40 cursor-grab" />
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-bronze-500/15 text-bronze-500">
                <AlertOctagon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold">
                  يحتاج قرارك الآن
                </h2>
                <p className="text-xs opacity-70">
                  الاعتمادات المعلقة، المراجعات، التوقفات الإنتاجية، وتأكيد تحصيلات المندوبين
                </p>
              </div>
            </div>
            <span
              data-testid="total-decisions-badge"
              className="rounded-full bg-bronze-500 px-3 py-1 font-mono text-xs font-bold text-white"
            >
              {snapshot.decisions.totalDecisionCount} إجراء معلق
            </span>
          </div>

          {/* 4 Category Tabs */}
          <div
            role="tablist"
            className="mt-4 flex flex-wrap gap-2"
          >
            {tabs.map((tab) => {
              const active = decisionTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`decision-tab-${tab.id}`}
                  onClick={() => setDecisionTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer",
                    active
                      ? "bg-oak-ink text-white shadow-xs"
                      : dark
                        ? "bg-white/6 text-stone-sand/85 hover:bg-white/10"
                        : "bg-stone-warm/70 text-oak-muted hover:text-oak-ink"
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                      active
                        ? "bg-bronze-500 text-white"
                        : tab.count > 0
                          ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                          : "bg-current/10 opacity-70"
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          <div className="mt-4 space-y-3">
            {decisionTab === "approvals" &&
              (snapshot.decisions.approvals.length === 0 ? (
                <div className={cn("rounded-2xl border p-6 text-center text-xs opacity-75", subBoxBg)}>
                  <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-bright mb-2" />
                  لا توجد طلبات بانتظار الاعتماد حالياً.
                </div>
              ) : (
                snapshot.decisions.approvals.map((order) => (
                  <div
                    key={order.id}
                    data-testid={`approval-row-${order.orderCode}`}
                    className={cn(
                      "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border p-4",
                      subBoxBg
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-xs font-bold text-bronze-500">
                          {order.orderCode}
                        </span>
                        <span className="text-sm font-bold">{order.customerName}</span>
                        {order.priority === "urgent" && (
                          <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-500">
                            أولوية عاجلة
                          </span>
                        )}
                        {!order.specsComplete && (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            شرط مواصفات ناقص
                          </span>
                        )}
                      </div>
                      <div className="text-xs opacity-75">
                        {order.totalDoors} باباً • {formatSar(order.grandTotalSar)} • بانتظار منذ{" "}
                        <strong className="font-mono">{order.waitingHours}</strong> ساعة
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`review-approve-btn-${order.orderCode}`}
                      onClick={() => setActiveDrawer({ kind: "approval", order })}
                      className="shrink-0 rounded-xl bg-oak-ink px-4 py-2.5 text-xs font-bold text-white hover:bg-bronze-600 transition-colors cursor-pointer"
                    >
                      مراجعة واعتماد
                    </button>
                  </div>
                ))
              ))}

            {decisionTab === "reviews" &&
              (snapshot.decisions.pendingReviews.length === 0 ? (
                <div className={cn("rounded-2xl border p-6 text-center text-xs opacity-75", subBoxBg)}>
                  لا توجد مراجعات معلقة حالياً.
                </div>
              ) : (
                snapshot.decisions.pendingReviews.map((order) => (
                  <div
                    key={order.id}
                    className={cn(
                      "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border p-4",
                      subBoxBg
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-xs font-bold text-bronze-500">
                          {order.orderCode}
                        </span>
                        <span className="text-sm font-bold">{order.customerName}</span>
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600">
                          {order.status === "CORRECTION_REQUIRED"
                            ? "مطلوب تصحيح"
                            : "قيد المراجعة"}
                        </span>
                      </div>
                      <p className="text-xs opacity-75">
                        {order.missingRequirements || order.reviewNotes}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveDrawer({ kind: "review", order })}
                      className="shrink-0 rounded-xl border border-bronze-500/40 px-4 py-2 text-xs font-bold text-bronze-600 dark:text-bronze-400 hover:bg-bronze-500/10 cursor-pointer"
                    >
                      عرض المراجعة
                    </button>
                  </div>
                ))
              ))}

            {decisionTab === "holds" &&
              (snapshot.decisions.onHoldDoors.length === 0 ? (
                <div className={cn("rounded-2xl border p-6 text-center text-xs opacity-75", subBoxBg)}>
                  لا توجد أبواب متوقفة على خطوط الإنتاج.
                </div>
              ) : (
                snapshot.decisions.onHoldDoors.map((door) => (
                  <div
                    key={door.id}
                    data-testid={`hold-row-${door.doorCode}`}
                    className={cn(
                      "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border p-4",
                      subBoxBg
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-xs font-bold text-red-500">
                          {door.doorCode}
                        </span>
                        <span dir="ltr" className="font-mono text-[11px] opacity-75">
                          ({door.orderCode})
                        </span>
                        <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-500">
                          محطة {door.stationTitleAr} • توقف {door.holdHours} ساعة
                        </span>
                      </div>
                      <p className="text-xs opacity-80">{door.holdReason}</p>
                    </div>
                    <button
                      type="button"
                      data-testid={`handle-hold-btn-${door.doorCode}`}
                      onClick={() => setActiveDrawer({ kind: "hold", door })}
                      className="shrink-0 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500 cursor-pointer"
                    >
                      معالجة التوقف
                    </button>
                  </div>
                ))
              ))}

            {decisionTab === "payments" &&
              (snapshot.decisions.pendingPayments.length === 0 ? (
                <div className={cn("rounded-2xl border p-6 text-center text-xs opacity-75", subBoxBg)}>
                  <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-bright mb-2" />
                  تم تأكيد استلام جميع الدفعات المسجلة.
                </div>
              ) : (
                snapshot.decisions.pendingPayments.map((payment) => (
                  <div
                    key={payment.id}
                    data-testid={`payment-row-${payment.collectionRef}`}
                    className={cn(
                      "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border p-4",
                      subBoxBg
                    )}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-xs font-bold text-bronze-500">
                          {payment.collectionRef}
                        </span>
                        <strong className="font-mono text-sm">
                          {formatSar(payment.amountSar)}
                        </strong>
                        <span className="text-xs opacity-75">
                          ({payment.orderCode})
                        </span>
                      </div>
                      <div className="text-xs opacity-75">
                        المندوب: {payment.salesRepName} • {payment.customerName} •{" "}
                        {payment.paymentMethod}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`review-payment-btn-${payment.collectionRef}`}
                      onClick={() => setActiveDrawer({ kind: "payment", payment })}
                      className="shrink-0 rounded-xl bg-emerald-industrial px-4 py-2 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
                    >
                      مراجعة الدفعة
                    </button>
                  </div>
                ))
              ))}
          </div>
        </section>
      );
    }

    if (widgetId === "production_flow") {
      return (
        <section
          key="production_flow"
          data-testid="widget-production-flow"
          draggable
          onDragStart={() => setDraggedWidget("production_flow")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => handleDropWidget("production_flow")}
          className={cn(
            "rounded-3xl border p-5 sm:p-6 shadow-xs transition-all",
            cardBg,
            draggedWidget === "production_flow" && "opacity-60 ring-2 ring-bronze-500"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 pb-4">
            <div className="flex items-center gap-2.5">
              <GripVertical className="hidden lg:block h-4 w-4 opacity-40 cursor-grab" />
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-industrial/15 text-emerald-industrial">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold">
                  مخطط تدفق الإنتاج عبر المحطات الخمس (RTL)
                </h2>
                <p className="text-xs opacity-70">
                  التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف (اضغط على أي محطة للتفاصيل)
                </p>
              </div>
            </div>
            <span className="text-[11px] opacity-65">
              القدرة المرجعية لكل محطة افتراضية لمحاكاة ضغط الوردية
            </span>
          </div>

          {/* 5 Production Stations Connected Flow */}
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-5">
            {snapshot.productionFlow.stations.map((station, idx) => (
              <div key={station.stationId} className="relative flex items-stretch">
                <button
                  type="button"
                  data-testid={`station-card-${station.stationId}`}
                  onClick={() => setActiveDrawer({ kind: "station", station })}
                  className={cn(
                    "flex w-full flex-col justify-between rounded-2xl border p-4 text-start transition-all cursor-pointer",
                    station.isBottleneck
                      ? dark
                        ? "border-red-400/70 bg-red-500/12 ring-1 ring-red-400/40"
                        : "border-red-300 bg-red-50/70 ring-1 ring-red-300"
                      : cn(subBoxBg, "hover:border-bronze-500")
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-bronze-500">
                        0{station.stepNumber}
                      </span>
                      {station.isBottleneck ? (
                        <span
                          data-testid={`bottleneck-badge-${station.stationId}`}
                          className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          عنق زجاجة
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] opacity-70">
                          {station.pressurePct}% ضغط
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 font-display text-sm font-bold">
                      {station.titleAr}
                    </h3>

                    <div className="mt-3 space-y-1.5 text-[11px]">
                      <div className="flex justify-between">
                        <span className="opacity-75">جاري العمل:</span>
                        <strong className="font-mono text-bronze-500">
                          {station.inProgressCount}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-75">منتظر بالصف:</span>
                        <strong className="font-mono">{station.queuedCount}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-75">متوقف / إعادة:</span>
                        <strong
                          className={cn(
                            "font-mono",
                            station.onHoldCount + station.reworkCount > 0 &&
                              "text-red-500"
                          )}
                        >
                          {station.onHoldCount} / {station.reworkCount}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Utilization Bar */}
                  <div className="mt-3 pt-2 border-t border-current/10">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-current/10">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          station.isBottleneck
                            ? "bg-red-500"
                            : station.pressurePct >= 65
                              ? "bg-amber-500"
                              : "bg-emerald-bright"
                        )}
                        style={{ width: `${Math.min(100, station.pressurePct)}%` }}
                      />
                    </div>
                  </div>
                </button>

                {idx < 4 && (
                  <div
                    aria-hidden="true"
                    className="hidden md:flex items-center justify-center px-0.5 opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Separate Post-Packaging Quality Gate Strip (Not a 6th station!) */}
          <div
            className={cn(
              "mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs",
              dark
                ? "border-emerald-bright/25 bg-emerald-industrial/15"
                : "border-emerald-industrial/25 bg-emerald-industrial/8"
            )}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-bright shrink-0" />
              <span className="font-bold">بوابة فحص الجودة النهائي (بعد التغليف):</span>
              <span className="opacity-85">
                <strong className="font-mono text-emerald-industrial dark:text-emerald-bright">
                  {snapshot.productionFlow.qualityGate.readyDoorsCount}
                </strong>{" "}
                أبواب اجتازت الجودة وجاهزة للتسليم •{" "}
                <strong className="font-mono">
                  {snapshot.productionFlow.qualityGate.reworkIncidentsThisWeek}
                </strong>{" "}
                حالات إعادة عمل هذا الأسبوع
              </span>
            </div>
            <Link
              href="/production-board"
              className="font-bold text-bronze-600 dark:text-bronze-400 hover:underline"
            >
              إدارة خطوط الإنتاج MES ←
            </Link>
          </div>
        </section>
      );
    }

    if (widgetId === "delayed_doors") {
      return (
        <section
          key="delayed_doors"
          data-testid="widget-delayed-doors"
          draggable
          onDragStart={() => setDraggedWidget("delayed_doors")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => handleDropWidget("delayed_doors")}
          className={cn(
            "rounded-3xl border p-5 sm:p-6 shadow-xs transition-all",
            cardBg,
            draggedWidget === "delayed_doors" && "opacity-60 ring-2 ring-bronze-500"
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-current/10 pb-4">
            <div className="flex items-center gap-2.5">
              <GripVertical className="hidden lg:block h-4 w-4 opacity-40 cursor-grab" />
              <div>
                <h2 className="font-display text-base font-bold">
                  المتأخرات والأبواب الراكدة (أخطر 5 حالات)
                </h2>
                <p className="text-[11px] opacity-70">
                  التأخير: تجاوز الموعد المخطط • الركود: توقف التقدم لأكثر من 18 ساعة
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAllDelayedModal(true)}
              className="text-xs font-bold text-bronze-600 dark:text-bronze-400 hover:underline cursor-pointer"
            >
              عرض الكل ({snapshot.totalDelayedAndStagnantCount})
            </button>
          </div>

          <div className="mt-4 space-y-2.5">
            {snapshot.delayedAndStagnantDoors.length === 0 ? (
              <div className={cn("rounded-2xl border p-6 text-center text-xs opacity-75", subBoxBg)}>
                لا توجد أبواب متأخرة أو راكدة حالياً.
              </div>
            ) : (
              snapshot.delayedAndStagnantDoors.map((door) => (
                <div
                  key={door.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs",
                    subBoxBg
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="ltr" className="font-mono font-bold text-bronze-500">
                        {door.doorCode}
                      </span>
                      <span dir="ltr" className="font-mono text-[11px] opacity-70">
                        {door.orderCode}
                      </span>
                      <span className="font-semibold">{door.customerName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="opacity-75">
                        محطة {door.stationTitleAr} ({door.statusTitleAr})
                      </span>
                      {door.isDelayed && (
                        <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-500">
                          متأخر +{door.overdueHours}س
                        </span>
                      )}
                      {door.isStagnant && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          راكد {door.stagnantHours}س
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveDrawer({
                        kind: door.status === "ON_HOLD" ? "hold" : "door",
                        door,
                      })
                    }
                    className="rounded-xl border border-current/15 px-3 py-1.5 text-[11px] font-bold hover:border-bronze-500 cursor-pointer"
                  >
                    عرض التفاصيل
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      );
    }

    if (widgetId === "inventory_alerts") {
      return (
        <section
          key="inventory_alerts"
          data-testid="widget-inventory-alerts"
          draggable
          onDragStart={() => setDraggedWidget("inventory_alerts")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => handleDropWidget("inventory_alerts")}
          className={cn(
            "rounded-3xl border p-5 sm:p-6 shadow-xs transition-all",
            cardBg,
            draggedWidget === "inventory_alerts" && "opacity-60 ring-2 ring-bronze-500"
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-current/10 pb-4">
            <div className="flex items-center gap-2.5">
              <GripVertical className="hidden lg:block h-4 w-4 opacity-40 cursor-grab" />
              <div>
                <h2 className="font-display text-base font-bold">
                  تنبيهات المخزون (خامات WPC والملحقات)
                </h2>
                <p className="text-[11px] opacity-70">
                  المواد التي وصلت إلى حد إعادة الطلب أو دونه
                </p>
              </div>
            </div>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
              {snapshot.inventoryAlerts.length} مواد منخفضة
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {snapshot.inventoryAlerts.map((mat) => (
              <div
                key={mat.id}
                data-testid={`inventory-row-${mat.materialCode}`}
                className={cn("rounded-2xl border p-3.5 space-y-2 text-xs", subBoxBg)}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{mat.nameAr}</div>
                    <div className="text-[11px] opacity-70">
                      الرصيد:{" "}
                      <strong className="font-mono text-red-500">
                        {mat.currentStock}
                      </strong>{" "}
                      / حد إعادة الطلب:{" "}
                      <span className="font-mono">{mat.reorderPoint}</span>{" "}
                      {mat.unitAr}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {mat.reorderRequested && (
                      <span className="rounded-full bg-bronze-500/15 px-2.5 py-0.5 text-[10px] font-bold text-bronze-600 dark:text-bronze-400">
                        طُلب توريد ({mat.reorderQtyRequested})
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid={`restock-btn-${mat.materialCode}`}
                      onClick={() =>
                        setActiveDrawer({ kind: "inventory", material: mat })
                      }
                      className="rounded-xl bg-oak-ink px-3 py-1.5 text-[11px] font-bold text-white hover:bg-bronze-600 cursor-pointer"
                    >
                      طلب توريد
                    </button>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-current/10">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      mat.severity === "critical" ? "bg-red-500" : "bg-amber-500"
                    )}
                    style={{ width: `${mat.stockRatioPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      );
    }

    // activity_timeline
    return (
      <section
        key="activity_timeline"
        data-testid="widget-activity-timeline"
        draggable
        onDragStart={() => setDraggedWidget("activity_timeline")}
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => handleDropWidget("activity_timeline")}
        className={cn(
          "rounded-3xl border p-5 sm:p-6 shadow-xs transition-all",
          cardBg,
          draggedWidget === "activity_timeline" && "opacity-60 ring-2 ring-bronze-500"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 pb-4">
          <div className="flex items-center gap-2.5">
            <GripVertical className="hidden lg:block h-4 w-4 opacity-40 cursor-grab" />
            <Activity className="h-5 w-5 text-bronze-500" />
            <h2 className="font-display text-base font-bold">
              الخط الزمني للأنشطة التشغيلية (الأحدث أولاً)
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all" as const, label: "الكل" },
              { id: "approvals" as const, label: "اعتمادات" },
              { id: "production" as const, label: "إنتاج وتوقفات" },
              { id: "finance" as const, label: "مالية ومخزون" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActivityFilter(f.id)}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer",
                  activityFilter === f.id
                    ? "bg-oak-ink text-white"
                    : "bg-current/8 opacity-75 hover:opacity-100"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <ol
          data-testid="dashboard-activity-list"
          className="mt-4 space-y-2.5 max-h-80 overflow-y-auto pe-1"
        >
          {filteredActivities.map((act) => (
            <li
              key={act.id}
              className={cn("rounded-2xl border p-3.5 text-xs space-y-1", subBoxBg)}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{act.titleAr}</span>
                <span className="font-mono text-[10px] opacity-65">
                  {formatRiyadhTime(act.createdAt)}
                </span>
              </div>
              <p className="text-[11px] opacity-80 leading-relaxed">
                {act.descriptionAr}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[10px] opacity-65">
                <span>
                  {act.actorName} ({act.actorRole})
                </span>
                {act.orderCode && (
                  <span dir="ltr" className="font-mono font-bold text-bronze-500">
                    {act.orderCode}
                  </span>
                )}
                {act.doorCode && (
                  <span dir="ltr" className="font-mono font-bold text-emerald-bright">
                    {act.doorCode}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  };

  return (
    <SindeanAppShell
      activeNavId="dashboard"
      rootTestId="executive-dashboard-root"
      rootDataTheme={theme}
      darkMode={dark}
      onToggleDarkMode={handleToggleTheme}
      themeToggleTestId="dashboard-theme-toggle"
      sidebarCollapseTestId="sidebar-collapse-toggle"
      onNavItemClick={handleNavClick}
      getNavBadge={getNavBadge}
      onOpenCommandPalette={() => setCommandOpen(true)}
      hideCommandPaletteTrigger
      breadcrumbs={[{ label: "مركز القيادة التنفيذي" }]}
      headerBadge={
        isDemoSession ? (
          <span className="rounded-full bg-bronze-500/15 px-2 py-0.5 text-[10px] font-bold text-bronze-600 dark:text-bronze-400">
            معاينة مدير المصنع
          </span>
        ) : undefined
      }
      headerSearch={
        <div className="relative w-full">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 opacity-55" />
          <input
            ref={searchInputRef}
            type="search"
            data-testid="dashboard-global-search"
            value={topSearch}
            onChange={(e) => setTopSearch(e.target.value)}
            placeholder="ابحث عن طلب (ORD-2026-0042)، باب (DR-000488)، عميل..."
            className={cn(
              "w-full rounded-xl border py-2 ps-9 pe-16 text-xs focus:outline-none focus:border-bronze-500",
              dark
                ? "bg-[#221E1B] border-[#352E28] text-white placeholder:text-stone-400"
                : "bg-[#FAF8F5] border-[#E3D9CB] text-oak-ink"
            )}
          />
          <button
            type="button"
            data-testid="open-command-palette"
            onClick={() => setCommandOpen(true)}
            className="hidden sm:inline-flex items-center gap-1 absolute top-1/2 end-2 -translate-y-1/2 rounded-lg border border-current/15 px-1.5 py-0.5 font-mono text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
          >
            <Command className="h-3 w-3" />K
          </button>

          {/* Inline Quick Search Popover */}
          {topSearch.trim().length > 0 && (
            <div
              data-testid="search-results-dropdown"
              className={cn(
                "absolute top-full inset-x-0 mt-2 z-40 rounded-2xl border p-2 shadow-2xl space-y-1",
                cardBg
              )}
            >
              {searchResults.length === 0 ? (
                <div className="p-3 text-center text-xs opacity-70">
                  لا توجد نتائج مطابقة لـ «{topSearch}»
                </div>
              ) : (
                searchResults.map((entry) => (
                  <button
                    key={`${entry.kind}-${entry.id}`}
                    type="button"
                    onClick={() => openSearchEntry(entry)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs hover:bg-bronze-500/12 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{entry.titleAr}</div>
                      <div className="text-[10px] opacity-70 truncate">
                        {entry.subtitleAr}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-current/10 px-2 py-0.5 text-[10px] font-semibold">
                      {entry.statusAr}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      }
      viewerName={viewerName}
      viewerRoleLabel="مدير المصنع"
      onLogout={handleSignOut}
      notifications={{
        localTitleAr: "تنبيهات اللوحة",
        buttonTestId: "notifications-bell-btn",
        popoverTestId: "notifications-popover",
        scopeRole: "factory_manager",
        localBadgeCount: unreadNotifs.length,
        onMarkAllLocalRead: () =>
          setReadNotifIds(snapshot.notifications.map((n) => n.id)),
        localAlerts: snapshot.notifications.map((notif) => {
          const isRead = readNotifIds.includes(notif.id);
          return {
            id: notif.id,
            titleAr: notif.titleAr,
            subtitleAr: notif.bodyAr,
            severity: isRead
              ? "info"
              : notif.targetType === "hold" || notif.targetType === "inventory"
                ? "critical"
                : "warning",
            badgeAr: isRead ? "مقروء" : "جديد",
            onClick: () => {
              if (!isRead) setReadNotifIds((p) => [...p, notif.id]);
              if (notif.targetType === "approval") {
                const ord = snapshot.decisions.approvals.find(
                  (o) => o.id === notif.targetId
                );
                if (ord) setActiveDrawer({ kind: "approval", order: ord });
              } else if (notif.targetType === "hold") {
                const dr = snapshot.decisions.onHoldDoors.find(
                  (d) => d.id === notif.targetId
                );
                if (dr) setActiveDrawer({ kind: "hold", door: dr });
              } else if (notif.targetType === "inventory") {
                const mat = snapshot.inventoryAlerts.find(
                  (m) => m.id === notif.targetId
                );
                if (mat) setActiveDrawer({ kind: "inventory", material: mat });
              } else if (notif.targetType === "payment") {
                const pay = snapshot.decisions.pendingPayments.find(
                  (p) => p.id === notif.targetId
                );
                if (pay) setActiveDrawer({ kind: "payment", payment: pay });
              }
            },
          };
        }),
      }}
      mainClassName="pb-20 lg:pb-6"
      afterMainSlot={
        <SindeanToast
          message={toast}
          tone="success"
          testId="dashboard-toast"
          onClose={() => setToast(null)}
        />
      }
    >
      {/* Dashboard Body Container */}
      <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 space-y-5">
          {/* Upcoming Screen Info Banner */}
          {upcomingScreenNotice && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-bronze-500/35 bg-bronze-500/12 px-4 py-3 text-xs">
              <span>
                قسم <strong>«{upcomingScreenNotice.label}»</strong> (
                <span className="font-mono font-bold">
                  {upcomingScreenNotice.code}
                </span>
                ) مجدول ضمن مراحل التنفيذ القادمة للمنصة؛ يمكنك متابعة البيانات الحية حالياً عبر اللوحات الجانبية هنا.
              </span>
              <button
                type="button"
                onClick={() => setUpcomingScreenNotice(null)}
                className="shrink-0 font-bold text-bronze-600 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          )}

          {/* Executive Welcome & Dynamic Riyadh Summary (Unified SindeanPageHeader) */}
          <SindeanPageHeader
            eyebrow={
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#5C534B] dark:text-stone-400">
                <Clock className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>{snapshot.riyadhDateAr} (توقيت الرياض)</span>
              </span>
            }
            title={`${snapshot.riyadhGreetingAr}، مدير المصنع`}
            description={
              <span data-testid="executive-dynamic-summary">
                {snapshot.executiveSummaryAr}
              </span>
            }
            actions={
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDecisionTab("approvals");
                    document
                      .querySelector('[data-testid="widget-decisions"]')
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#171412] px-3.5 text-xs font-bold text-white hover:bg-[#99612B] dark:bg-[#0E6B4E] dark:hover:bg-[#0B5A41] transition-colors cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-[#D19A5E] dark:text-emerald-200" />
                  <span>مراجعة الاعتمادات ({snapshot.decisions.approvals.length})</span>
                </button>

                <button
                  type="button"
                  data-testid="open-customize-drawer"
                  onClick={() => setCustomizeOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 transition-colors cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5 text-[#B87A3D]" />
                  <span>تخصيص اللوحة</span>
                </button>

                <button
                  type="button"
                  onClick={() => void refreshSnapshot()}
                  aria-label="تحديث البيانات"
                  title="تحديث البيانات الحية"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                >
                  <RefreshCw
                    className={cn("h-4 w-4", refreshing && "animate-spin")}
                  />
                </button>
              </>
            }
          />

          {/* Row of 5 Executive KPI Cards with Pure SVG Sparklines */}
          <section
            aria-label="مؤشرات الأداء التنفيذية"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          >
            {snapshot.kpis.map((kpi) => (
              <div
                key={kpi.id}
                data-testid={`kpi-card-${kpi.id}`}
                onClick={() => {
                  if (kpi.id === "pending_collections") {
                    setDecisionTab("payments");
                    document
                      .querySelector('[data-testid="widget-decisions"]')
                      ?.scrollIntoView({ behavior: "smooth" });
                  } else if (kpi.id === "orders_today") {
                    setDecisionTab("approvals");
                  } else if (kpi.id === "doors_in_production") {
                    document
                      .querySelector('[data-testid="widget-production-flow"]')
                      ?.scrollIntoView({ behavior: "smooth" });
                  }
                }}
                className={cn(
                  "flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-4 shadow-2xs hover:border-bronze-500 transition-all cursor-pointer",
                  cardBg
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-1.5">
                  <span className="text-xs font-bold opacity-85 leading-snug">
                    {kpi.titleAr}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold leading-tight",
                      kpi.sentiment === "good" &&
                        "bg-emerald-industrial/15 text-emerald-industrial dark:text-emerald-bright",
                      kpi.sentiment === "warn" &&
                        "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                      kpi.sentiment === "bad" && "bg-red-500/15 text-red-500",
                      kpi.sentiment === "neutral" && "bg-current/10 opacity-75"
                    )}
                  >
                    {kpi.changeLabelAr}
                  </span>
                </div>

                <div className="mt-2.5 space-y-2">
                  <div
                    data-testid={`kpi-value-${kpi.id}`}
                    className="flex items-baseline gap-1 min-w-0"
                  >
                    {kpi.valueDisplay.endsWith("ر.س") ? (
                      <>
                        <span
                          dir="ltr"
                          className="font-mono text-lg xl:text-[19px] font-bold tracking-tight"
                        >
                          {kpi.valueDisplay.replace(/\s*ر\.س$/, "")}
                        </span>
                        <span className="shrink-0 text-xs font-bold opacity-80">
                          ر.س
                        </span>
                      </>
                    ) : (
                      <span
                        dir="ltr"
                        className="font-mono text-xl xl:text-2xl font-bold tracking-tight truncate"
                      >
                        {kpi.valueDisplay}
                      </span>
                    )}
                  </div>
                  <SparklineSvg
                    points={kpi.sparkline}
                    sentiment={kpi.sentiment}
                    dark={dark}
                  />
                </div>

                <div className="mt-2.5 border-t border-current/8 pt-2 space-y-1 text-[10px] leading-snug opacity-75">
                  <div className="line-clamp-2">{kpi.subDetailAr}</div>
                  {kpi.liveSourceAr ? (
                    <div
                      title={kpi.liveSourceAr}
                      className="flex items-center gap-1.5 text-emerald-industrial dark:text-emerald-bright font-semibold"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-bright" />
                      <span className="line-clamp-2">{kpi.liveSourceAr}</span>
                    </div>
                  ) : (
                    <div className="truncate">{kpi.comparisonPeriodAr}</div>
                  )}
                </div>
              </div>
            ))}
          </section>

          {/* Live Cross-Department Operational Reconciliation Strip */}
          {snapshot.liveOperations &&
            snapshot.liveOperations.activeModulesCount > 0 && (
              <section
                aria-label="المطابقة الحية للأقسام التشغيلية"
                data-testid="executive-live-operations-panel"
                className={cn(
                  "rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-4",
                  cardBg
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-current/10 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-bright" />
                    <h2 className="font-display text-sm sm:text-base font-bold">
                      نبض الأقسام التشغيلية المتزامنة حياً (PostgreSQL Live ERP)
                    </h2>
                    <span
                      data-testid="live-modules-badge"
                      className="rounded-full bg-emerald-industrial/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-industrial dark:text-emerald-bright"
                    >
                      {snapshot.liveOperations.activeModulesCount} أقسام متصلة
                    </span>
                  </div>
                  {snapshot.liveOperations.shopFloor.ord42Readiness && (
                    <Link
                      href="/orders/ORD-2026-0042"
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold hover:border-bronze-500 transition-colors",
                        subBoxBg
                      )}
                    >
                      <span dir="ltr" className="font-mono text-bronze-500">
                        ORD-2026-0042
                      </span>
                      <span>
                        جاهز{" "}
                        <strong dir="ltr" className="font-mono text-emerald-industrial dark:text-emerald-bright">
                          {snapshot.liveOperations.shopFloor.ord42Readiness.readyDoors}/
                          {snapshot.liveOperations.shopFloor.ord42Readiness.totalDoors}
                        </strong>{" "}
                        ({snapshot.liveOperations.shopFloor.ord42Readiness.readinessPct}%)
                      </span>
                    </Link>
                  )}
                </div>

                {/* 6 Live Operational Module Tiles */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <Link
                    href="/production-board"
                    data-testid="live-tile-shopfloor"
                    className={cn(
                      "min-w-0 rounded-2xl border p-3.5 transition-all hover:border-bronze-500 space-y-1.5",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] opacity-75">
                      <span className="font-bold">صالة الإنتاج (10–12)</span>
                      <Factory className="h-3.5 w-3.5 text-bronze-500 shrink-0" />
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span dir="ltr" className="font-mono text-lg font-bold">
                        {snapshot.liveOperations.shopFloor.inProductionDoors}
                      </span>
                      <span className="text-[11px] font-semibold opacity-70">
                        باب نشط
                      </span>
                    </div>
                    <div className="text-[10px] opacity-75 truncate">
                      جاهز: {snapshot.liveOperations.shopFloor.readyNotDeliveredDoors} • متوقف:{" "}
                      {snapshot.liveOperations.shopFloor.stoppedDoors} • جودة:{" "}
                      {snapshot.liveOperations.shopFloor.qualityQueueDoors}
                    </div>
                  </Link>

                  <Link
                    href="/work-orders"
                    data-testid="live-tile-workorders"
                    className={cn(
                      "min-w-0 rounded-2xl border p-3.5 transition-all hover:border-bronze-500 space-y-1.5",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] opacity-75">
                      <span className="font-bold">أوامر التشغيل (24)</span>
                      <Layers className="h-3.5 w-3.5 text-emerald-bright shrink-0" />
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span dir="ltr" className="font-mono text-lg font-bold">
                        {snapshot.liveOperations.workOrders.releasedOrActiveCount}
                      </span>
                      <span className="text-[11px] font-semibold opacity-70">
                        أمر مُطلق
                      </span>
                    </div>
                    <div className="text-[10px] opacity-75 truncate">
                      الإجمالي: {snapshot.liveOperations.workOrders.totalCount} • مخطط:{" "}
                      {snapshot.liveOperations.workOrders.draftOrPlannedCount} • متوقف:{" "}
                      {snapshot.liveOperations.workOrders.heldCount}
                    </div>
                  </Link>

                  <Link
                    href="/payments"
                    data-testid="live-tile-finance"
                    className={cn(
                      "min-w-0 rounded-2xl border p-3.5 transition-all hover:border-bronze-500 space-y-1.5",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] opacity-75">
                      <span className="font-bold">المالية والتحصيل (15)</span>
                      <CreditCard className="h-3.5 w-3.5 text-bronze-500 shrink-0" />
                    </div>
                    <div className="flex items-baseline gap-1 truncate">
                      <span dir="ltr" className="font-mono text-base font-bold">
                        {new Intl.NumberFormat("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        }).format(snapshot.liveOperations.finance.totalUnpaidReceivablesSar)}
                      </span>
                      <span className="text-[11px] font-semibold opacity-75">ر.س</span>
                    </div>
                    <div className="text-[10px] opacity-75 truncate">
                      معلق: {snapshot.liveOperations.finance.pendingConfirmationCount} • محجوز تسليم:{" "}
                      {snapshot.liveOperations.finance.readyUnpaidHoldOrdersCount}
                    </div>
                  </Link>

                  <Link
                    href="/workflow"
                    data-testid="live-tile-workflow"
                    className={cn(
                      "min-w-0 rounded-2xl border p-3.5 transition-all hover:border-bronze-500 space-y-1.5",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] opacity-75">
                      <span className="font-bold">عوائق سير العمل (25)</span>
                      <AlertOctagon
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          snapshot.liveOperations.workflow.criticalBlockersCount > 0
                            ? "text-red-500"
                            : "text-amber-500"
                        )}
                      />
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span dir="ltr" className="font-mono text-lg font-bold">
                        {snapshot.liveOperations.workflow.openBlockersCount}
                      </span>
                      <span className="text-[11px] font-semibold opacity-70">
                        عائق مفتوح
                      </span>
                    </div>
                    <div className="text-[10px] opacity-75 truncate">
                      حرج: {snapshot.liveOperations.workflow.criticalBlockersCount} • مهام نشطة:{" "}
                      {snapshot.liveOperations.workflow.openTasksCount}
                    </div>
                  </Link>

                  <Link
                    href="/inventory"
                    data-testid="live-tile-inventory"
                    className={cn(
                      "min-w-0 rounded-2xl border p-3.5 transition-all hover:border-bronze-500 space-y-1.5",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] opacity-75">
                      <span className="font-bold">المخزون والمتاح (14)</span>
                      <Package className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span dir="ltr" className="font-mono text-lg font-bold">
                        {snapshot.liveOperations.inventory.availableBelowReorderCount}
                      </span>
                      <span className="text-[11px] font-semibold opacity-70">
                        تحت حد المتاح
                      </span>
                    </div>
                    <div
                      title={`فعلي منخفض: ${snapshot.liveOperations.inventory.lowStockCount} • متاح صفر: ${snapshot.liveOperations.inventory.zeroAvailableCount} • حجوزات: ${snapshot.liveOperations.inventory.activeReservationsCount}`}
                      className="text-[10px] opacity-75 truncate"
                    >
                      فعلي: {snapshot.liveOperations.inventory.lowStockCount} • صفر:{" "}
                      {snapshot.liveOperations.inventory.zeroAvailableCount} • حجز:{" "}
                      {snapshot.liveOperations.inventory.activeReservationsCount}
                    </div>
                  </Link>

                  <Link
                    href="/delivery"
                    data-testid="live-tile-delivery"
                    className={cn(
                      "min-w-0 rounded-2xl border p-3.5 transition-all hover:border-bronze-500 space-y-1.5",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center justify-between text-[11px] opacity-75">
                      <span className="font-bold">الاعتماد والتسليم (07/16)</span>
                      <Truck className="h-3.5 w-3.5 text-emerald-bright shrink-0" />
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span dir="ltr" className="font-mono text-lg font-bold">
                        {snapshot.liveOperations.approvalsAndDelivery.awaitingApprovalCount}
                      </span>
                      <span className="text-[11px] font-semibold opacity-70">
                        بانتظار الاعتماد
                      </span>
                    </div>
                    <div className="text-[10px] opacity-75 truncate">
                      أذون تحميل: {snapshot.liveOperations.approvalsAndDelivery.activePermitsCount} • شحن:{" "}
                      {snapshot.liveOperations.approvalsAndDelivery.inTransitShipmentsCount}
                    </div>
                  </Link>
                </div>

                {/* Live Blockers & Inventory/Reservation Pressure Watch Row */}
                {(snapshot.liveOperations.workflow.topBlockers.length > 0 ||
                  snapshot.liveOperations.inventory.topLowItems.length > 0) && (
                  <div
                    className={cn(
                      "grid grid-cols-1 gap-3 pt-1",
                      snapshot.liveOperations.workflow.topBlockers.length > 0 &&
                        snapshot.liveOperations.inventory.topLowItems.length > 0 &&
                        "lg:grid-cols-2"
                    )}
                  >
                    {snapshot.liveOperations.workflow.topBlockers.length > 0 && (
                      <div className={cn("rounded-2xl border p-3 space-y-2", subBoxBg)}>
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span>أبرز عوائق سير العمل المفتوحة (الشاشة 25)</span>
                          <Link
                            href="/workflow"
                            className="text-bronze-600 dark:text-bronze-400 hover:underline"
                          >
                            فتح الكل ←
                          </Link>
                        </div>
                        <div className="space-y-1.5">
                          {snapshot.liveOperations.workflow.topBlockers.map((b) => (
                            <Link
                              key={b.blockerId}
                              href={b.targetHref}
                              className="flex items-center justify-between gap-2 rounded-xl border border-current/10 px-2.5 py-1.5 text-[11px] hover:border-bronze-500 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={cn(
                                    "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold",
                                    b.severity === "CRITICAL"
                                      ? "bg-red-600 text-white"
                                      : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                  )}
                                >
                                  {b.severity === "CRITICAL" ? "حرج" : "مرتفع"}
                                </span>
                                <span className="truncate font-semibold">
                                  {b.titleAr}
                                </span>
                              </div>
                              <span
                                dir="ltr"
                                className="shrink-0 font-mono text-[10px] font-bold text-bronze-500"
                              >
                                {b.orderCode}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {snapshot.liveOperations.inventory.topLowItems.length > 0 && (
                      <div
                        data-testid="live-inventory-pressure-card"
                        className={cn("rounded-2xl border p-3 space-y-2", subBoxBg)}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span>ضغط المخزون والمتاح بعد الحجز (الشاشة 14)</span>
                          <Link
                            href="/inventory"
                            className="shrink-0 text-bronze-600 dark:text-bronze-400 hover:underline"
                          >
                            مركز المخزون ←
                          </Link>
                        </div>
                        <div className="space-y-1.5">
                          {snapshot.liveOperations.inventory.topLowItems.map((item) => (
                            <Link
                              key={item.materialCode}
                              href="/inventory"
                              className="flex items-center justify-between gap-2 rounded-xl border border-current/10 px-2.5 py-1.5 text-[11px] hover:border-bronze-500 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={cn(
                                    "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold",
                                    item.reasonKind === "PHYSICAL_LOW"
                                      ? "bg-red-600 text-white"
                                      : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                  )}
                                >
                                  {item.reasonKind === "PHYSICAL_LOW"
                                    ? "فعلي منخفض"
                                    : "ضغط حجز"}
                                </span>
                                <span className="truncate font-semibold">
                                  {item.nameAr}
                                </span>
                              </div>
                              <span
                                className={cn(
                                  "shrink-0 flex items-center gap-1.5 text-[10px] font-bold",
                                  item.isCritical
                                    ? "text-red-500"
                                    : "text-amber-600 dark:text-amber-400"
                                )}
                              >
                                <span>متاح</span>
                                <span dir="ltr" className="font-mono">
                                  {item.available}
                                </span>
                                <span className="opacity-70 font-normal hidden sm:inline">
                                  (فعلي{" "}
                                  <span dir="ltr" className="font-mono">
                                    {item.onHand}
                                  </span>
                                  )
                                </span>
                                <span>{item.unit}</span>
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

          {/* Customizable Ordered Widgets Workspace */}
          <div className="space-y-6">
            {widgetOrder.map((widgetId) => renderWidget(widgetId))}
          </div>
        </main>

      {/* Mobile Compact Bottom Navigation (< lg) */}
      <nav
        aria-label="التنقل السفلي للجوال"
        className={cn(
          "fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t py-2 px-2 lg:hidden backdrop-blur-md",
          dark
            ? "bg-[#151210]/95 border-white/10 text-stone-alabaster"
            : "bg-white/95 border-[#E3D9CB] text-oak-ink"
        )}
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="flex flex-col items-center gap-1 py-1 text-[10px] font-bold text-bronze-500"
        >
          <Home className="h-4 w-4" />
          <span>الرئيسية</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDecisionTab("approvals");
            document
              .querySelector('[data-testid="widget-decisions"]')
              ?.scrollIntoView({ behavior: "smooth" });
          }}
          className="flex flex-col items-center gap-1 py-1 text-[10px] font-semibold opacity-80"
        >
          <AlertTriangle className="h-4 w-4" />
          <span>القرارات ({snapshot.decisions.totalDecisionCount})</span>
        </button>
        <Link
          href="/production-board"
          className="flex flex-col items-center gap-1 py-1 text-[10px] font-semibold opacity-80"
        >
          <Truck className="h-4 w-4" />
          <span>الإنتاج</span>
        </Link>
        <button
          type="button"
          onClick={() => setCustomizeOpen(true)}
          className="flex flex-col items-center gap-1 py-1 text-[10px] font-semibold opacity-80"
        >
          <Sliders className="h-4 w-4" />
          <span>تخصيص</span>
        </button>
      </nav>

      {/* Command Palette (Ctrl+K / Cmd+K) */}
      {commandOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="command-palette-modal"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 p-4 pt-20 backdrop-blur-xs"
          onClick={() => setCommandOpen(false)}
        >
          <div
            className={cn(
              "w-full max-w-xl overflow-hidden rounded-3xl border shadow-2xl",
              cardBg
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-current/10 px-4 py-3.5">
              <Search className="h-4 w-4 text-bronze-500" />
              <input
                autoFocus
                type="text"
                data-testid="command-palette-input"
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="ابحث عن طلب، باب، عميل، موزع، أو اختر إجراءً سريعاً..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="rounded-lg border border-current/15 px-2 py-0.5 font-mono text-[10px]"
              >
                ESC
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-3 space-y-3">
              <div>
                <div className="px-2 pb-1.5 text-[10px] font-bold opacity-60">
                  إجراءات سريعة
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCommandOpen(false);
                      setCustomizeOpen(true);
                    }}
                    className="rounded-xl border border-current/10 px-3 py-2 text-start font-semibold hover:border-bronze-500 cursor-pointer"
                  >
                    تخصيص ترتيب اللوحة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCommandOpen(false);
                      setShowAllDelayedModal(true);
                    }}
                    className="rounded-xl border border-current/10 px-3 py-2 text-start font-semibold hover:border-bronze-500 cursor-pointer"
                  >
                    عرض جميع المتأخرات ({snapshot.totalDelayedAndStagnantCount})
                  </button>
                  <Link
                    href="/production-board"
                    onClick={() => setCommandOpen(false)}
                    className="rounded-xl border border-current/10 px-3 py-2 text-start font-semibold hover:border-bronze-500"
                  >
                    الانتقال للوحة خطوط الإنتاج MES
                  </Link>
                  <Link
                    href="/track"
                    onClick={() => setCommandOpen(false)}
                    className="rounded-xl border border-current/10 px-3 py-2 text-start font-semibold hover:border-bronze-500"
                  >
                    البحث وتتبع رمز باب QR
                  </Link>
                </div>
              </div>

              <div>
                <div className="px-2 pb-1.5 text-[10px] font-bold opacity-60">
                  نتائج البيانات الحية ({searchResults.length})
                </div>
                {searchResults.map((entry) => (
                  <button
                    key={`cmd-${entry.kind}-${entry.id}`}
                    type="button"
                    onClick={() => openSearchEntry(entry)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs hover:bg-bronze-500/12 cursor-pointer"
                  >
                    <div>
                      <div className="font-bold">{entry.titleAr}</div>
                      <div className="text-[11px] opacity-70">{entry.subtitleAr}</div>
                    </div>
                    <span className="rounded-full bg-current/10 px-2 py-0.5 text-[10px] font-semibold">
                      {entry.statusAr}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dashboard Customization Drawer (Drag-and-Drop + Accessible Move Up/Down + Hide/Show + Reset) */}
      {customizeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="customize-dashboard-drawer"
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setCustomizeOpen(false)}
        >
          <div
            className={cn(
              "flex h-full w-full max-w-md flex-col border-s p-6 shadow-2xl space-y-5 overflow-y-auto",
              cardBg
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-current/10 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold">
                  تخصيص لوحة التحكم
                </h2>
                <p className="text-xs opacity-70 mt-0.5">
                  أعد ترتيب البطاقات بالسحب أو بالأسهم وأظهر/أخفِ البطاقات الثانوية.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="rounded-lg p-1.5 hover:bg-current/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5 flex-1">
              {widgetOrder.map((id, index) => {
                const meta = WIDGET_META[id];
                const isHidden = hiddenWidgets.includes(id);
                return (
                  <div
                    key={id}
                    data-testid={`customize-item-${id}`}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs",
                      subBoxBg
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-bronze-500">
                        0{index + 1}
                      </span>
                      <span className="font-bold truncate">{meta.titleAr}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`move-up-${id}`}
                        disabled={index === 0}
                        onClick={() => handleMoveWidget(id, "up")}
                        aria-label={`تحريك ${meta.titleAr} للأعلى`}
                        className="rounded-lg border border-current/15 p-1.5 disabled:opacity-30 hover:border-bronze-500 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid={`move-down-${id}`}
                        disabled={index === widgetOrder.length - 1}
                        onClick={() => handleMoveWidget(id, "down")}
                        aria-label={`تحريك ${meta.titleAr} للأسفل`}
                        className="rounded-lg border border-current/15 p-1.5 disabled:opacity-30 hover:border-bronze-500 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid={`toggle-visibility-${id}`}
                        onClick={() => handleToggleWidgetVisibility(id)}
                        aria-label={isHidden ? "إظهار البطاقة" : "إخفاء البطاقة"}
                        className={cn(
                          "rounded-lg border p-1.5 cursor-pointer",
                          isHidden
                            ? "border-amber-500/40 text-amber-500"
                            : "border-current/15 hover:border-bronze-500"
                        )}
                      >
                        {isHidden ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-current/10 pt-4 space-y-2.5">
              <button
                type="button"
                data-testid="restore-default-layout-btn"
                onClick={handleRestoreDefaults}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-current/15 py-2.5 text-xs font-bold hover:border-bronze-500 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>استعادة التخطيط الافتراضي</span>
              </button>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="w-full rounded-xl bg-oak-ink py-3 text-xs font-bold text-white hover:bg-bronze-600 cursor-pointer"
              >
                حفظ وإغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View All Delayed & Stagnant Doors Modal */}
      {showAllDelayedModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setShowAllDelayedModal(false)}
        >
          <div
            className={cn(
              "max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-6 shadow-2xl space-y-4",
              cardBg
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-current/10 pb-3">
              <h2 className="font-display text-lg font-bold">
                كامل قائمة الأبواب المتأخرة والراكدة ({snapshot.totalDelayedAndStagnantCount})
              </h2>
              <button
                type="button"
                onClick={() => setShowAllDelayedModal(false)}
                className="rounded-lg p-1.5 hover:bg-current/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              {snapshot.productionFlow.stations
                .flatMap((s) => s.doors)
                .filter((d) => d.isDelayed || d.isStagnant)
                .map((door) => (
                  <div
                    key={door.id}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs",
                      subBoxBg
                    )}
                  >
                    <div>
                      <div className="font-bold">
                        <span dir="ltr" className="font-mono text-bronze-500">
                          {door.doorCode}
                        </span>{" "}
                        — {door.orderCode} ({door.customerName})
                      </div>
                      <div className="text-[11px] opacity-75 mt-0.5">
                        محطة {door.stationTitleAr} • {door.statusTitleAr}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAllDelayedModal(false);
                        setActiveDrawer({
                          kind: door.status === "ON_HOLD" ? "hold" : "door",
                          door,
                        });
                      }}
                      className="rounded-xl bg-oak-ink px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                    >
                      معاينة
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Contextual Action Slide-Over Drawer */}
      <ExecutiveDrawer
        payload={activeDrawer}
        dark={dark}
        onClose={() => setActiveDrawer(null)}
        onActionSuccess={handleActionSuccess}
        onSelectDoor={(door) =>
          setActiveDrawer({
            kind: door.status === "ON_HOLD" ? "hold" : "door",
            door,
          })
        }
      />
    </SindeanAppShell>
  );
}
