"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpLeft,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Info,
  RefreshCw,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type {
  NotificationsHeaderSummaryItem,
  NotificationsHeaderSummaryResponse,
} from "@/lib/db/notifications-service";

export interface SindeanLocalAlertItem {
  id: string;
  titleAr: string;
  subtitleAr?: string;
  severity?: "critical" | "warning" | "info" | "success";
  badgeAr?: string;
  href?: string;
  onClick?: () => void;
}

export interface SindeanHeaderNotificationsConfig {
  /** Heading shown for the current screen's operational alerts tab */
  localTitleAr?: string;
  /** Optional screen-specific alerts (e.g. Production Board bottlenecks, Workflow blockers, Dashboard decisions) */
  localAlerts?: SindeanLocalAlertItem[];
  /** Optional explicit badge count override for local alerts */
  localBadgeCount?: number;
  /** Text when local alerts list is empty */
  emptyLocalTextAr?: string;
  /** Optional custom data-testid on the bell button (defaults to 'sindean-notifications-bell') */
  buttonTestId?: string;
  /** Optional custom data-testid on the popover container */
  popoverTestId?: string;
  /** Active screen role used to scope the live Screen 19 notifications feed */
  scopeRole?: string;
  /** Optional callback to clear/mark-read local screen alerts */
  onMarkAllLocalRead?: () => void;
  /** Optional override link for the full Notifications Center footer link */
  fullCenterHref?: string;
}

interface SindeanHeaderNotificationsProps {
  config?: SindeanHeaderNotificationsConfig;
  activeRole?: string;
  darkMode: boolean;
}

function canFetchLiveSummary(): boolean {
  if (typeof window === "undefined" || typeof fetch !== "function") {
    return false;
  }
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) {
    return false;
  }
  const href = window.location?.href ?? "";
  if (!href || href.startsWith("about:")) {
    return false;
  }
  return true;
}

function formatShortTimeAr(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    return new Intl.DateTimeFormat("ar-SA", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Riyadh",
    }).format(dt);
  } catch {
    return "";
  }
}

export function SindeanHeaderNotifications({
  config,
  activeRole,
  darkMode,
}: SindeanHeaderNotificationsProps) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] =
    useState<NotificationsHeaderSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const hasLocalAlerts = Boolean(
    config &&
      (config.localAlerts !== undefined || config.localTitleAr !== undefined)
  );
  const localAlerts = config?.localAlerts ?? [];
  const localCount =
    config?.localBadgeCount !== undefined
      ? config.localBadgeCount
      : localAlerts.length;

  const [tab, setTab] = useState<"local" | "center">(
    hasLocalAlerts && localCount > 0 ? "local" : "center"
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const effectiveRole = config?.scopeRole ?? activeRole ?? "";

  const fetchSummary = useCallback(async () => {
    if (!canFetchLiveSummary()) return;
    setLoading(true);
    try {
      const qs = effectiveRole
        ? `?role=${encodeURIComponent(effectiveRole)}&limit=8`
        : "?limit=8";
      const res = await fetch(`/api/notifications/summary${qs}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as NotificationsHeaderSummaryResponse;
      if (data && Array.isArray(data.items)) {
        setSummary(data);
      }
    } catch {
      // Non-blocking fallback when offline or in unit tests
    } finally {
      setLoading(false);
    }
  }, [effectiveRole]);

  // Initial lightweight fetch + refresh whenever active screen role changes
  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  // Refresh live feed when popover opens
  useEffect(() => {
    if (open) {
      void fetchSummary();
    }
  }, [open, fetchSummary]);

  // Close on Escape or outside click
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const handleMarkRead = async (item: NotificationsHeaderSummaryItem) => {
    if (item.readAt || !summary) return;
    setMarkingId(item.notificationId);
    // Optimistic UI update
    const nowIso = new Date().toISOString();
    setSummary((prev) =>
      prev
        ? {
            ...prev,
            unreadCount: Math.max(0, prev.unreadCount - 1),
            urgentCount:
              item.severity === "urgent"
                ? Math.max(0, prev.urgentCount - 1)
                : prev.urgentCount,
            items: prev.items.map((n) =>
              n.notificationId === item.notificationId
                ? { ...n, readAt: nowIso }
                : n
            ),
          }
        : prev
    );

    try {
      await fetch("/api/notifications/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_READ",
          role: summary.actingUser.roleId,
          userId: summary.actingUser.userId,
          notificationId: item.notificationId,
        }),
      });
    } catch {
      // Ignore transient network errors
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!summary) return;
    const unreadIds = summary.items
      .filter((n) => !n.readAt)
      .map((n) => n.notificationId);
    if (unreadIds.length === 0) return;

    const nowIso = new Date().toISOString();
    setSummary((prev) =>
      prev
        ? {
            ...prev,
            unreadCount: Math.max(0, prev.unreadCount - unreadIds.length),
            urgentCount: 0,
            items: prev.items.map((n) =>
              unreadIds.includes(n.notificationId)
                ? { ...n, readAt: nowIso }
                : n
            ),
          }
        : prev
    );

    try {
      await fetch("/api/notifications/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_ALL_VISIBLE_READ",
          role: summary.actingUser.roleId,
          userId: summary.actingUser.userId,
          notificationIds: unreadIds,
        }),
      });
    } catch {
      // Ignore transient network errors
    }
  };

  const liveUnread = summary?.unreadCount ?? 0;
  const totalBadge =
    localCount > 0 ? Math.max(localCount, liveUnread) : liveUnread;
  const hasUrgent =
    (summary?.urgentCount ?? 0) > 0 ||
    localAlerts.some((a) => a.severity === "critical");

  const activeTab: "local" | "center" = hasLocalAlerts ? tab : "center";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid={config?.buttonTestId ?? "sindean-notifications-bell"}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next && hasLocalAlerts && localCount > 0) {
              setTab("local");
            } else if (next && !hasLocalAlerts) {
              setTab("center");
            }
            return next;
          });
        }}
        aria-label="الإشعارات والتنبيهات الحية"
        aria-expanded={open}
        title="الإشعارات والتنبيهات الحية"
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition cursor-pointer",
          open
            ? "border-[#B87A3D] bg-[#B87A3D]/12 text-[#171412] dark:border-[#D19A5E] dark:bg-[#B87A3D]/20 dark:text-white"
            : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
        )}
      >
        <Bell className="h-4 w-4" />
        {totalBadge > 0 && (
          <span
            dir="ltr"
            data-testid="sindean-notifications-badge"
            className={cn(
              "absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-extrabold text-white shadow-xs",
              hasUrgent ? "bg-rose-600" : "bg-[#B87A3D]"
            )}
          >
            {totalBadge > 99 ? "99+" : totalBadge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="مركز الإشعارات والتنبيهات"
          data-testid={config?.popoverTestId ?? "sindean-notifications-popover"}
          className={cn(
            "fixed inset-x-3 top-[104px] z-50 w-auto overflow-hidden rounded-2xl border shadow-2xl sm:absolute sm:inset-x-auto sm:top-auto sm:left-0 sm:mt-2 sm:w-96 sm:max-w-[calc(100vw-24px)]",
            darkMode
              ? "border-[#352E28] bg-[#1A1613] text-stone-100"
              : "border-[#E3D9CB] bg-white text-[#171412]"
          )}
        >
          {/* Popover Header */}
          <div
            className={cn(
              "flex items-center justify-between gap-2 border-b px-3.5 py-2.5",
              darkMode ? "border-[#2D2722]" : "border-[#EAE2D6]"
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                <Bell className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>التنبيهات والإشعارات الحية</span>
              </div>
              {summary && (
                <p className="mt-0.5 truncate text-[10.5px] text-[#5C534B] dark:text-stone-400">
                  نطاق: {summary.actingUser.roleTitleAr} —{" "}
                  {summary.actingUser.fullName}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void fetchSummary()}
                aria-label="تحديث الإشعارات"
                title="تحديث الإشعارات"
                className="rounded-lg p-1 text-[#5C534B] transition hover:bg-stone-100 hover:text-[#171412] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-white cursor-pointer"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", loading && "animate-spin")}
                />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق الإشعارات"
                className="rounded-lg p-1 text-[#5C534B] transition hover:bg-stone-100 hover:text-[#171412] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Optional Dual Tabs (Screen Alerts vs Live Screen 19 Feed) */}
          {hasLocalAlerts && (
            <div
              className={cn(
                "grid grid-cols-2 gap-1 border-b p-1.5 text-[11px] font-bold",
                darkMode
                  ? "border-[#2D2722] bg-[#14110E]"
                  : "border-[#EAE2D6] bg-[#FAF8F5]"
              )}
            >
              <button
                type="button"
                onClick={() => setTab("local")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 transition cursor-pointer",
                  activeTab === "local"
                    ? "bg-[#0E6B4E] text-white shadow-xs"
                    : "text-[#5C534B] hover:bg-white/80 dark:text-stone-400 dark:hover:bg-stone-800"
                )}
              >
                <span className="truncate">
                  {config?.localTitleAr ?? "تنبيهات الشاشة"}
                </span>
                <span
                  dir="ltr"
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold",
                    activeTab === "local"
                      ? "bg-white/20 text-white"
                      : "bg-stone-200/80 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                  )}
                >
                  {localCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTab("center")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 transition cursor-pointer",
                  activeTab === "center"
                    ? "bg-[#0E6B4E] text-white shadow-xs"
                    : "text-[#5C534B] hover:bg-white/80 dark:text-stone-400 dark:hover:bg-stone-800"
                )}
              >
                <span>مركز الإشعارات</span>
                <span
                  dir="ltr"
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold",
                    activeTab === "center"
                      ? "bg-white/20 text-white"
                      : liveUnread > 0
                        ? "bg-rose-600 text-white"
                        : "bg-stone-200/80 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                  )}
                >
                  {liveUnread}
                </span>
              </button>
            </div>
          )}

          {/* Tab Body */}
          <div className="sindean-surface-scroll max-h-80 overflow-y-auto p-2.5">
            {activeTab === "local" ? (
              <div className="space-y-2">
                {config?.onMarkAllLocalRead && localAlerts.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={config.onMarkAllLocalRead}
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400 cursor-pointer"
                    >
                      <CheckCheck className="h-3 w-3" />
                      <span>تحديد الكل كمقروء</span>
                    </button>
                  </div>
                )}
                {localAlerts.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#5C534B] dark:text-stone-400">
                    {config?.emptyLocalTextAr ??
                      "لا توجد تنبيهات تشغيلية نشطة في هذه الشاشة."}
                  </p>
                ) : (
                  localAlerts.map((al) => {
                    const toneCls =
                      al.severity === "critical"
                        ? "border-rose-300/80 bg-rose-50/75 text-rose-950 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-100"
                        : al.severity === "warning"
                          ? "border-amber-300/80 bg-amber-50/75 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-100"
                          : al.severity === "success"
                            ? "border-emerald-300/80 bg-emerald-50/75 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-100"
                            : "border-[#E6DDD1] bg-[#FAF8F5] text-[#171412] dark:border-[#2F2924] dark:bg-[#221E1B] dark:text-stone-100";

                    const Icon =
                      al.severity === "critical"
                        ? AlertOctagon
                        : al.severity === "warning"
                          ? AlertTriangle
                          : al.severity === "success"
                            ? CheckCircle2
                            : Info;

                    const inner = (
                      <div className="flex items-start gap-2 text-right">
                        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-80" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold leading-snug">
                              {al.titleAr}
                            </span>
                            {al.badgeAr && (
                              <span
                                dir="ltr"
                                className="shrink-0 rounded-md bg-black/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold dark:bg-white/10"
                              >
                                {al.badgeAr}
                              </span>
                            )}
                          </div>
                          {al.subtitleAr && (
                            <p className="mt-0.5 text-[11px] leading-relaxed opacity-80">
                              {al.subtitleAr}
                            </p>
                          )}
                        </div>
                      </div>
                    );

                    if (al.href) {
                      return (
                        <Link
                          key={al.id}
                          href={al.href}
                          onClick={() => {
                            al.onClick?.();
                            setOpen(false);
                          }}
                          className={cn(
                            "block rounded-xl border p-2.5 transition hover:border-[#0E6B4E]",
                            toneCls
                          )}
                        >
                          {inner}
                        </Link>
                      );
                    }
                    if (al.onClick) {
                      return (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => {
                            al.onClick?.();
                            setOpen(false);
                          }}
                          className={cn(
                            "block w-full rounded-xl border p-2.5 transition hover:border-[#0E6B4E] cursor-pointer",
                            toneCls
                          )}
                        >
                          {inner}
                        </button>
                      );
                    }
                    return (
                      <div
                        key={al.id}
                        className={cn("rounded-xl border p-2.5", toneCls)}
                      >
                        {inner}
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {summary && summary.unreadCount > 0 && (
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10.5px] font-bold text-[#5C534B] dark:text-stone-400">
                      {summary.unreadCount} غير مقروء من أصل{" "}
                      {summary.totalCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleMarkAllRead()}
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400 cursor-pointer"
                    >
                      <CheckCheck className="h-3 w-3" />
                      <span>تحديد الكل كمقروء</span>
                    </button>
                  </div>
                )}

                {loading && !summary ? (
                  <div className="py-8 text-center text-xs text-[#5C534B] dark:text-stone-400">
                    جاري تحميل الإشعارات الحية...
                  </div>
                ) : !summary || summary.items.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#5C534B] dark:text-stone-400">
                    لا توجد إشعارات في نطاق هذا الدور حالياً.
                  </div>
                ) : (
                  summary.items.map((item) => {
                    const isUnread = !item.readAt;
                    const dotCls =
                      item.severity === "urgent"
                        ? "bg-rose-500"
                        : item.severity === "important"
                          ? "bg-amber-500"
                          : "bg-emerald-500";
                    const targetHref =
                      item.actionTarget && item.actionTarget.startsWith("/")
                        ? item.actionTarget
                        : item.orderCode
                          ? `/orders/${encodeURIComponent(item.orderCode)}`
                          : "/notifications";

                    return (
                      <div
                        key={item.notificationId}
                        className={cn(
                          "rounded-xl border p-2.5 transition",
                          isUnread
                            ? darkMode
                              ? "border-[#3B332C] bg-[#241F1B]"
                              : "border-[#E3D9CB] bg-[#FAF8F5]"
                            : darkMode
                              ? "border-[#2A241F] bg-[#161311] opacity-80"
                              : "border-[#EFE8DD] bg-white opacity-85"
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={cn(
                              "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                              dotCls
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                href={targetHref}
                                onClick={() => setOpen(false)}
                                className="text-xs font-extrabold leading-snug hover:text-[#0E6B4E] dark:hover:text-emerald-300"
                              >
                                {item.titleAr}
                              </Link>
                              {isUnread && (
                                <button
                                  type="button"
                                  disabled={markingId === item.notificationId}
                                  onClick={() => void handleMarkRead(item)}
                                  title="تحديد كمقروء"
                                  aria-label={`تحديد الإشعار ${item.titleAr} كمقروء`}
                                  className="shrink-0 rounded-md border border-[#E3D9CB] p-1 text-[#0E6B4E] transition hover:bg-emerald-50 dark:border-[#3A322B] dark:text-emerald-400 dark:hover:bg-emerald-950/40 cursor-pointer"
                                >
                                  <Check className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#5C534B] dark:text-stone-400">
                              {item.messageAr}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                              <div className="flex items-center gap-1.5">
                                {item.orderCode && (
                                  <span
                                    dir="ltr"
                                    className="rounded-md bg-[#B87A3D]/15 px-1.5 py-0.5 font-mono font-bold text-[#99612B] dark:text-[#E5B176]"
                                  >
                                    {item.orderCode}
                                  </span>
                                )}
                                {item.requiresAction &&
                                  item.actionState === "OPEN" && (
                                    <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 font-bold text-rose-700 dark:text-rose-300">
                                      يتطلب إجراء
                                    </span>
                                  )}
                              </div>
                              <span className="text-[#786D63] dark:text-stone-500">
                                {formatShortTimeAr(item.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Popover Footer */}
          <div
            className={cn(
              "flex items-center justify-between border-t px-3.5 py-2 text-[11px]",
              darkMode
                ? "border-[#2D2722] bg-[#14110E]"
                : "border-[#EAE2D6] bg-[#FAF8F5]"
            )}
          >
            <span className="text-[#5C534B] dark:text-stone-400">
              متزامن حياً مع مركز الإشعارات
            </span>
            <Link
              href={config?.fullCenterHref ?? "/notifications"}
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 font-extrabold text-[#0E6B4E] hover:underline dark:text-emerald-400"
            >
              <span>عرض الكل</span>
              <ArrowUpLeft className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
