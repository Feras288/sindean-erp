"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpLeft,
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Factory,
  FileCheck2,
  FileEdit,
  FileText,
  Filter,
  Mail,
  MailOpen,
  Package,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import {
  COMMS_EVENT_REGISTRY,
  NOTIFICATION_ACTION_STATE_META,
  NOTIFICATION_CATEGORY_META,
  NOTIFICATION_SEVERITY_META,
} from "@/domain/notifications/config";
import {
  getRiyadhDateBucket,
  isLiveSindeanActionTarget,
} from "@/domain/notifications/engine";
import type {
  CommsBusinessEventDto,
  CommsUserNotificationDto,
  NotificationCategoryKey,
  NotificationSeverityKey,
} from "@/domain/notifications/types";

interface NotificationCenterTabProps {
  notifications: CommsUserNotificationDto[];
  businessEvents: CommsBusinessEventDto[];
  referenceNowIso: string;
  darkMode: boolean;
  busy: boolean;
  globalSearch: string;
  onMarkRead: (notificationId: string) => Promise<void>;
  onMarkUnread: (notificationId: string) => Promise<void>;
  onMarkAllVisibleRead: (notificationIds: string[]) => Promise<void>;
}

function renderCategoryIcon(category: NotificationCategoryKey, className: string) {
  switch (category) {
    case "orders":
      return <FileText className={className} />;
    case "approvals":
      return <FileCheck2 className={className} />;
    case "corrections":
      return <FileEdit className={className} />;
    case "revisions":
      return <RotateCcw className={className} />;
    case "production":
      return <Factory className={className} />;
    case "quality":
      return <ShieldCheck className={className} />;
    case "inventory":
      return <Package className={className} />;
    case "payments":
      return <CreditCard className={className} />;
    case "delivery":
      return <Truck className={className} />;
    case "system":
      return <ShieldAlert className={className} />;
  }
}

function formatRiyadhTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    timeZone: "Asia/Riyadh",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function NotificationCenterTab({
  notifications,
  businessEvents,
  referenceNowIso,
  darkMode,
  busy,
  globalSearch,
  onMarkRead,
  onMarkUnread,
  onMarkAllVisibleRead,
}: NotificationCenterTabProps) {
  const [readFilter, setReadFilter] = useState<
    "all" | "unread" | "read" | "action_required"
  >("all");
  const [categoryFilter, setCategoryFilter] = useState<
    NotificationCategoryKey | "ALL"
  >("ALL");
  const [severityFilter, setSeverityFilter] = useState<
    NotificationSeverityKey | "ALL"
  >("ALL");
  const [periodFilter, setPeriodFilter] = useState<
    "ALL" | "today" | "yesterday" | "older"
  >("ALL");
  const [localSearch, setLocalSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [unavailableNotice, setUnavailableNotice] =
    useState<CommsUserNotificationDto | null>(null);

  const effectiveSearch = (localSearch || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (readFilter === "unread" && n.readAt) return false;
      if (readFilter === "read" && !n.readAt) return false;
      if (
        readFilter === "action_required" &&
        !(n.requiresAction && n.actionState === "OPEN")
      ) {
        return false;
      }
      if (categoryFilter !== "ALL" && n.category !== categoryFilter) {
        return false;
      }
      if (severityFilter !== "ALL" && n.severity !== severityFilter) {
        return false;
      }
      if (periodFilter !== "ALL") {
        const bucket = getRiyadhDateBucket(n.createdAt, referenceNowIso);
        if (bucket !== periodFilter) return false;
      }
      if (effectiveSearch) {
        const hay = [
          n.titleAr,
          n.messageAr,
          n.orderCode ?? "",
          n.doorCode ?? "",
          n.revisionCode ?? "",
          n.sourceLabelAr,
          n.notificationId,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [
    notifications,
    readFilter,
    categoryFilter,
    severityFilter,
    periodFilter,
    effectiveSearch,
    referenceNowIso,
  ]);

  const grouped = useMemo(() => {
    const today: CommsUserNotificationDto[] = [];
    const yesterday: CommsUserNotificationDto[] = [];
    const older: CommsUserNotificationDto[] = [];
    for (const n of filtered) {
      const b = getRiyadhDateBucket(n.createdAt, referenceNowIso);
      if (b === "today") today.push(n);
      else if (b === "yesterday") yesterday.push(n);
      else older.push(n);
    }
    return [
      { key: "today", labelAr: "اليوم", items: today },
      { key: "yesterday", labelAr: "أمس", items: yesterday },
      { key: "older", labelAr: "أقدم", items: older },
    ].filter((g) => g.items.length > 0);
  }, [filtered, referenceNowIso]);

  const selectedNotification = useMemo(
    () => notifications.find((n) => n.notificationId === selectedId) ?? null,
    [notifications, selectedId]
  );

  const selectedBusinessEvent = useMemo(() => {
    if (!selectedNotification) return null;
    return (
      businessEvents.find((e) => e.eventId === selectedNotification.eventId) ??
      null
    );
  }, [selectedNotification, businessEvents]);

  const hasActiveFilters =
    readFilter !== "all" ||
    categoryFilter !== "ALL" ||
    severityFilter !== "ALL" ||
    periodFilter !== "ALL" ||
    localSearch.trim().length > 0;

  const visibleUnreadIds = useMemo(
    () => filtered.filter((n) => !n.readAt).map((n) => n.notificationId),
    [filtered]
  );

  const unreadCount = notifications.filter((n) => !n.readAt).length;
  const actionCount = notifications.filter(
    (n) => n.requiresAction && n.actionState === "OPEN"
  ).length;
  const urgentCount = notifications.filter((n) => n.severity === "urgent").length;

  const handleOpenNotification = async (item: CommsUserNotificationDto) => {
    setSelectedId(item.notificationId);
    // Automatically mark unread notification as read on explicit detail open (consistent & idempotent, never alters order state!)
    if (!item.readAt) {
      await onMarkRead(item.notificationId);
    }
  };

  const cardSurface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const mutedText = darkMode ? "text-[#B5AAA0]" : "text-[#5C534B]";
  const inputStyle = darkMode
    ? "bg-[#14110F] border-[#38312B] text-[#FAF8F5] placeholder:text-[#847A70]"
    : "bg-[#FAF8F5] border-[#DDD2C2] text-[#171412] placeholder:text-[#8A7F73]";

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              إجمالي إشعاراتك
            </span>
            <Bell className="h-4 w-4 text-[#0E6B4E]" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold" dir="ltr">
            {notifications.length}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            ضمن نطاق حسابك ودورك فقط
          </p>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              غير مقروء
            </span>
            <Mail className="h-4 w-4 text-[#B87A3D]" />
          </div>
          <p
            className="mt-1.5 font-mono text-2xl font-bold text-[#B87A3D]"
            dir="ltr"
          >
            {unreadCount}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            يتحدث فورياً دون حذف السجل
          </p>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              يحتاج إلى إجراء
            </span>
            <ArrowUpLeft className="h-4 w-4 text-[#0E6B4E]" />
          </div>
          <p
            className="mt-1.5 font-mono text-2xl font-bold text-[#0E6B4E]"
            dir="ltr"
          >
            {actionCount}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            قراءة الإشعار لا تعني إتمام المهمة
          </p>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              تنبيهات عاجلة
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <p
            className="mt-1.5 font-mono text-2xl font-bold text-rose-600"
            dir="ltr"
          >
            {urgentCount}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            الأولوية مستقلة عن حالة القراءة
          </p>
        </div>
      </div>

      {/* Filters & Bulk Controls */}
      <div className={`rounded-2xl border p-4 shadow-xs ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Quick Status Pills */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="تصفية سريعة للإشعارات">
            {[
              { key: "all", label: `الكل (${notifications.length})` },
              { key: "unread", label: `غير مقروء (${unreadCount})` },
              {
                key: "read",
                label: `مقروء (${notifications.length - unreadCount})`,
              },
              { key: "action_required", label: `يحتاج إلى إجراء (${actionCount})` },
            ].map((pill) => {
              const active = readFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() =>
                    setReadFilter(
                      pill.key as "all" | "unread" | "read" | "action_required"
                    )
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#0E6B4E] text-white shadow-xs"
                      : darkMode
                        ? "bg-[#24201C] text-[#D7CEC4] hover:bg-[#2F2A25]"
                        : "bg-[#F2EDE6] text-[#3F3832] hover:bg-[#E7DFD3]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setReadFilter("all");
                  setCategoryFilter("ALL");
                  setSeverityFilter("ALL");
                  setPeriodFilter("ALL");
                  setLocalSearch("");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CCBC] px-3 py-1.5 text-xs font-semibold text-[#5C534B] transition hover:bg-[#F2EDE6]"
              >
                <X className="h-3.5 w-3.5" />
                مسح الفلاتر
              </button>
            )}
            <button
              type="button"
              disabled={busy || visibleUnreadIds.length === 0}
              onClick={() => onMarkAllVisibleRead(visibleUnreadIds)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0E6B4E]/30 bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-semibold text-[#0E6B4E] transition hover:bg-[#0E6B4E]/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              تحديد الظاهر كمقروء ({visibleUnreadIds.length})
            </button>
          </div>
        </div>

        {/* Search + Dropdown Filters */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#8A7F73]" />
            <input
              type="search"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="بحث برقم الطلب، الباب، العنوان أو النص..."
              aria-label="بحث في الإشعارات"
              className={`w-full rounded-xl border py-2 pr-9 pl-3 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as NotificationCategoryKey | "ALL")
            }
            aria-label="تصفية حسب نوع الحدث"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">جميع التصنيفات والأحداث</option>
            {(
              Object.keys(NOTIFICATION_CATEGORY_META) as NotificationCategoryKey[]
            ).map((cat) => (
              <option key={cat} value={cat}>
                {NOTIFICATION_CATEGORY_META[cat].labelAr}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(e.target.value as NotificationSeverityKey | "ALL")
            }
            aria-label="تصفية حسب مستوى الأهمية"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">جميع مستويات الأهمية</option>
            <option value="urgent">عاجل</option>
            <option value="important">مهم</option>
            <option value="normal">عادي</option>
          </select>

          <select
            value={periodFilter}
            onChange={(e) =>
              setPeriodFilter(
                e.target.value as "ALL" | "today" | "yesterday" | "older"
              )
            }
            aria-label="تصفية حسب الفترة الزمنية"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">كل الفترات الزمنية</option>
            <option value="today">اليوم</option>
            <option value="yesterday">أمس</option>
            <option value="older">أقدم</option>
          </select>
        </div>

        <div className={`mt-2.5 flex items-center justify-between text-[11px] ${mutedText}`}>
          <span className="inline-flex items-center gap-1">
            <Filter className="h-3 w-3" />
            النتائج المعروضة: <strong className="font-mono">{filtered.length}</strong> من{" "}
            <strong className="font-mono">{notifications.length}</strong>
          </span>
          <span>الفصل مطبّق: الإشعارات الداخلية مستقلة عن رسائل واتساب الخارجية</span>
        </div>
      </div>

      {/* Main Feed + Details Side Panel */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Feed List */}
        <div className="space-y-4">
          {notifications.length === 0 ? (
            <div
              className={`flex flex-col items-center justify-center rounded-2xl border p-10 text-center ${cardSurface}`}
            >
              <BellOff className="h-10 w-10 text-[#9B8F82]" />
              <h3 className="mt-3 text-sm font-bold">لا توجد إشعارات لحسابك حالياً</h3>
              <p className={`mt-1 max-w-md text-xs ${mutedText}`}>
                عند حدوث أي انتقال تشغيلي أو تجاري يرتبط بصلاحياتك وطلباتك، سيظهر هنا فوراً.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div
              className={`flex flex-col items-center justify-center rounded-2xl border p-10 text-center ${cardSurface}`}
            >
              {readFilter === "unread" && unreadCount === 0 ? (
                <>
                  <CheckCircle2 className="h-10 w-10 text-[#0E6B4E]" />
                  <h3 className="mt-3 text-sm font-bold">جميع إشعاراتك مقروءة</h3>
                  <p className={`mt-1 max-w-md text-xs ${mutedText}`}>
                    لا توجد إشعارات غير مقروءة في الوقت الحالي. تذكر أن الإشعارات المقروءة تبقى
                    محفوظة ويمكن مراجعتها من تبويب «الكل» أو «يحتاج إلى إجراء».
                  </p>
                </>
              ) : (
                <>
                  <Search className="h-10 w-10 text-[#9B8F82]" />
                  <h3 className="mt-3 text-sm font-bold">لا توجد نتائج مطابقة للبحث أو الفلاتر</h3>
                  <p className={`mt-1 max-w-md text-xs ${mutedText}`}>
                    جرّب تعديل كلمات البحث أو مسح الفلاتر النشطة لعرض كافة إشعاراتك.
                  </p>
                </>
              )}
            </div>
          ) : (
            grouped.map((group) => (
              <section key={group.key} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#99612B]">
                    {group.labelAr}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      darkMode
                        ? "bg-[#2A241E] text-[#D7CEC4]"
                        : "bg-[#EFE8DD] text-[#5C534B]"
                    }`}
                  >
                    {group.items.length}
                  </span>
                  <div
                    className={`h-px flex-1 ${
                      darkMode ? "bg-[#2C2620]" : "bg-[#E6DDD1]"
                    }`}
                  />
                </div>

                <div className="space-y-2.5">
                  {group.items.map((item) => {
                    const isUnread = !item.readAt;
                    const isSelected = selectedId === item.notificationId;
                    const catMeta = NOTIFICATION_CATEGORY_META[item.category];
                    const sevMeta = NOTIFICATION_SEVERITY_META[item.severity];
                    const actMeta = NOTIFICATION_ACTION_STATE_META[item.actionState];
                    const targetIsLive =
                      item.actionState !== "UNAVAILABLE_ENTITY" &&
                      isLiveSindeanActionTarget(item.actionTarget);

                    return (
                      <article
                        key={item.notificationId}
                        className={`rounded-2xl border p-4 transition ${
                          isSelected
                            ? "border-[#0E6B4E] ring-2 ring-[#0E6B4E]/20"
                            : isUnread
                              ? darkMode
                                ? "border-[#B87A3D]/60 bg-[#211C17]"
                                : "border-[#C9A276] bg-[#FFFDF9] shadow-xs"
                              : darkMode
                                ? "border-[#2D2722] bg-[#181512]/80 opacity-90"
                                : "border-[#E6DDD1] bg-[#FAF8F5]/80"
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <div
                              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                                isUnread
                                  ? "border-[#0E6B4E]/30 bg-[#0E6B4E]/10 text-[#0E6B4E]"
                                  : darkMode
                                    ? "border-[#352E28] bg-[#241F1B] text-[#A2978C]"
                                    : "border-[#E3D9CB] bg-[#F2EDE6] text-[#6D6359]"
                              }`}
                            >
                              {renderCategoryIcon(item.category, "h-5 w-5")}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isUnread && (
                                  <span
                                    className="inline-flex h-2.5 w-2.5 rounded-full bg-[#0E6B4E]"
                                    title="غير مقروء"
                                    aria-label="إشعار غير مقروء"
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleOpenNotification(item)}
                                  className={`text-right text-sm hover:underline ${
                                    isUnread ? "font-bold" : "font-medium"
                                  }`}
                                >
                                  {item.titleAr}
                                </button>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${sevMeta.badgeClass}`}
                                >
                                  {sevMeta.labelAr}
                                </span>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                                >
                                  {catMeta.labelAr}
                                </span>
                                {item.isSimulated && (
                                  <span className="rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-900">
                                    تجريبي
                                  </span>
                                )}
                              </div>

                              <p
                                className={`mt-1.5 text-xs leading-relaxed ${
                                  isUnread
                                    ? darkMode
                                      ? "text-[#ECE5DC]"
                                      : "text-[#2A2521]"
                                    : mutedText
                                }`}
                              >
                                {item.messageAr}
                              </p>

                              {/* Structured Entity Chips & Independent States */}
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                                {item.orderCode && (
                                  <span
                                    dir="ltr"
                                    className={`rounded-md border px-2 py-0.5 font-mono font-semibold ${
                                      darkMode
                                        ? "border-[#38312B] bg-[#24201C] text-[#E6DDD1]"
                                        : "border-[#DDD2C2] bg-[#F4EFE7] text-[#221E1B]"
                                    }`}
                                  >
                                    {item.orderCode}
                                  </span>
                                )}
                                {item.doorCode && (
                                  <span
                                    dir="ltr"
                                    className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono font-semibold text-amber-950"
                                  >
                                    {item.doorCode}
                                  </span>
                                )}
                                {item.revisionCode && (
                                  <span
                                    dir="ltr"
                                    className="rounded-md border border-indigo-300 bg-indigo-50 px-2 py-0.5 font-mono font-semibold text-indigo-900"
                                  >
                                    {item.revisionCode}
                                  </span>
                                )}
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${actMeta.badgeClass}`}
                                >
                                  {actMeta.labelAr}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 ${mutedText}`}
                                >
                                  <Clock className="h-3 w-3" />
                                  {formatRiyadhTime(item.createdAt)}
                                </span>
                                <span className={mutedText}>
                                  • {item.sourceLabelAr}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Direct Operational Action & Read/Unread Controls */}
                          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                            {targetIsLive ? (
                              <Link
                                href={item.actionTarget}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B573F]"
                              >
                                <span>{item.actionLabelAr}</span>
                                <ExternalLink className="h-3.5 w-3.5" />
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setUnavailableNotice(item)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-900 transition hover:bg-rose-100"
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span>{item.actionLabelAr}</span>
                              </button>
                            )}

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenNotification(item)}
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                  darkMode
                                    ? "border-[#3A332D] text-[#DDD4CA] hover:bg-[#2B2520]"
                                    : "border-[#DDD2C2] text-[#4E463E] hover:bg-[#EFE8DD]"
                                }`}
                              >
                                التفاصيل
                              </button>
                              {isUnread ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onMarkRead(item.notificationId)}
                                  title="تحديد كمقروء"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#0E6B4E]/30 px-2.5 py-1 text-[11px] font-semibold text-[#0E6B4E] transition hover:bg-[#0E6B4E]/10 disabled:opacity-50"
                                >
                                  <MailOpen className="h-3 w-3" />
                                  مقروء
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onMarkUnread(item.notificationId)}
                                  title="تحديد كغير مقروء"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D]/40 px-2.5 py-1 text-[11px] font-semibold text-[#99612B] transition hover:bg-[#B87A3D]/10 disabled:opacity-50"
                                >
                                  <Mail className="h-3 w-3" />
                                  غير مقروء
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Notification Detail Drawer / Side Panel */}
        <aside className={`h-fit rounded-2xl border p-4 shadow-xs xl:sticky xl:top-20 ${cardSurface}`}>
          {selectedNotification ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] text-[#99612B]" dir="ltr">
                    {selectedNotification.notificationId}
                  </span>
                  <h3 className="mt-0.5 text-sm font-bold">
                    {selectedNotification.titleAr}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="إغلاق تفاصيل الإشعار"
                  className="rounded-lg p-1 text-[#8A7F73] hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    selectedNotification.readAt
                      ? "border-stone-300 bg-stone-100 text-stone-700"
                      : "border-emerald-300 bg-emerald-50 text-emerald-900"
                  }`}
                >
                  {selectedNotification.readAt ? "مقروء" : "غير مقروء"}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    NOTIFICATION_SEVERITY_META[selectedNotification.severity].badgeClass
                  }`}
                >
                  الأهمية:{" "}
                  {NOTIFICATION_SEVERITY_META[selectedNotification.severity].labelAr}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    NOTIFICATION_ACTION_STATE_META[selectedNotification.actionState]
                      .badgeClass
                  }`}
                >
                  {
                    NOTIFICATION_ACTION_STATE_META[selectedNotification.actionState]
                      .labelAr
                  }
                </span>
              </div>

              <p
                className={`rounded-xl border p-3 text-xs leading-relaxed ${
                  darkMode
                    ? "border-[#322C26] bg-[#14110F] text-[#E6DDD1]"
                    : "border-[#E8DFD3] bg-[#FAF8F5] text-[#26221E]"
                }`}
              >
                {selectedNotification.messageAr}
              </p>

              {/* Event Provenance */}
              <div className="space-y-2 text-xs">
                <h4 className="font-bold text-[#99612B]">مرجع الحدث التشغيلي الأصلي</h4>
                <dl className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-black/5 bg-black/[0.02] p-2">
                    <dt className={`text-[10px] ${mutedText}`}>معرف الحدث</dt>
                    <dd className="mt-0.5 font-mono text-[11px] font-semibold" dir="ltr">
                      {selectedNotification.eventId}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-black/5 bg-black/[0.02] p-2">
                    <dt className={`text-[10px] ${mutedText}`}>نوع الحدث</dt>
                    <dd className="mt-0.5 text-[11px] font-semibold">
                      {COMMS_EVENT_REGISTRY[selectedNotification.eventType]?.shortLabelAr ??
                        selectedNotification.eventType}
                    </dd>
                  </div>
                  {selectedNotification.orderCode && (
                    <div className="rounded-lg border border-black/5 bg-black/[0.02] p-2">
                      <dt className={`text-[10px] ${mutedText}`}>الطلب المرتبط</dt>
                      <dd className="mt-0.5 font-mono text-[11px] font-semibold" dir="ltr">
                        {selectedNotification.orderCode}
                      </dd>
                    </div>
                  )}
                  {selectedNotification.doorCode && (
                    <div className="rounded-lg border border-black/5 bg-black/[0.02] p-2">
                      <dt className={`text-[10px] ${mutedText}`}>الباب المرتبط</dt>
                      <dd className="mt-0.5 font-mono text-[11px] font-semibold" dir="ltr">
                        {selectedNotification.doorCode}
                      </dd>
                    </div>
                  )}
                  <div className="col-span-2 rounded-lg border border-black/5 bg-black/[0.02] p-2">
                    <dt className={`text-[10px] ${mutedText}`}>المصدر والوقت</dt>
                    <dd className="mt-0.5 text-[11px] font-medium">
                      {selectedNotification.sourceLabelAr} •{" "}
                      {formatRiyadhTime(selectedNotification.createdAt)}
                    </dd>
                  </div>
                  {selectedBusinessEvent && (
                    <div className="col-span-2 rounded-lg border border-black/5 bg-black/[0.02] p-2">
                      <dt className={`text-[10px] ${mutedText}`}>مصدر الحدث (Actor)</dt>
                      <dd className="mt-0.5 text-[11px] font-medium">
                        {selectedBusinessEvent.actorName} ({selectedBusinessEvent.status})
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 p-2.5 text-[11px] text-amber-950">
                <strong>قاعدة الفصل التشغيلي:</strong> قراءة الإشعار أو فتح تفاصيله لا تنفّذ
                القرار الإداري ولا تغيّر حالة الطلب؛ يتم التنفيذ الفعلي داخل الشاشة المختصة فقط
                بعد التحقق الخادمي من الصلاحيات.
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedNotification.actionState !== "UNAVAILABLE_ENTITY" &&
                isLiveSindeanActionTarget(selectedNotification.actionTarget) ? (
                  <Link
                    href={selectedNotification.actionTarget}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0B573F]"
                  >
                    <span>{selectedNotification.actionLabelAr}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setUnavailableNotice(selectedNotification)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    الكيان غير متاح حالياً
                  </button>
                )}

                {selectedNotification.readAt ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onMarkUnread(selectedNotification.notificationId)}
                    className="rounded-xl border border-[#B87A3D]/50 px-3 py-2 text-xs font-semibold text-[#99612B] hover:bg-[#B87A3D]/10"
                  >
                    تحديد كغير مقروء
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onMarkRead(selectedNotification.notificationId)}
                    className="rounded-xl border border-[#0E6B4E]/40 px-3 py-2 text-xs font-semibold text-[#0E6B4E] hover:bg-[#0E6B4E]/10"
                  >
                    تحديد كمقروء
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Bell className="h-9 w-9 text-[#B87A3D]/70" />
              <h3 className="mt-3 text-sm font-bold">تفاصيل الإشعار والحدث</h3>
              <p className={`mt-1 text-xs leading-relaxed ${mutedText}`}>
                اختر أي إشعار من القائمة لعرض مرجع الحدث الأصلي وحالة القراءة والإجراء المباشر
                المرتبط به.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* Unavailable / Restricted Entity Modal (Section 9 & 10) */}
      {unavailableNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تنبيه عدم توفر الكيان"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 shadow-xl ${cardSurface}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-sm font-bold">
                  الكيان أو الشاشة المرتبطة غير متاحة ضمن نطاقك
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUnavailableNotice(null)}
                aria-label="إغلاق"
                className="rounded-lg p-1 text-[#8A7F73] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className={`mt-3 text-xs leading-relaxed ${mutedText}`}>
              لا يمكن فتح الوجهة{" "}
              <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono" dir="ltr">
                {unavailableNotice.actionTarget}
              </code>{" "}
              لأن السجل مؤرشف أو لم يعد متاحاً لصلاحيات حسابك الحالية. تم حجب البيانات المحظورة
              ومنع الانتقال إلى رابط مكسور.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setUnavailableNotice(null)}
                className="rounded-xl bg-[#171412] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2E2925]"
              >
                فهمت — إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
