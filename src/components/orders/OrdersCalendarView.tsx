"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from "lucide-react";
import {
  formatRiyadhShortDate,
  ORDER_STATUS_META,
  toRiyadhDateKey,
} from "@/domain/orders/constants";
import type { EnrichedManagedOrder } from "@/domain/orders/types";

interface OrdersCalendarViewProps {
  orders: EnrichedManagedOrder[];
  onOpenPreview: (order: EnrichedManagedOrder) => void;
  darkMode: boolean;
}

const WEEKDAYS_AR = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

export function OrdersCalendarView({
  orders,
  onOpenPreview,
  darkMode,
}: OrdersCalendarViewProps) {
  const today = new Date();
  const todayKey = toRiyadhDateKey(today);

  const [cursorYear, setCursorYear] = useState<number>(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(today.getMonth()); // 0..11
  const [expandedDayKey, setExpandedDayKey] = useState<string | null>(null);

  // Strictly group by deliveryDate (NEVER orderCreatedAt!), isolating orders without deliveryDate!
  const { byDateKey, unscheduledOrders } = useMemo(() => {
    const map = new Map<string, EnrichedManagedOrder[]>();
    const unscheduled: EnrichedManagedOrder[] = [];

    for (const o of orders) {
      if (!o.deliveryDate) {
        unscheduled.push(o);
        continue;
      }
      const key = toRiyadhDateKey(o.deliveryDate);
      if (!key) {
        unscheduled.push(o);
        continue;
      }
      const list = map.get(key) ?? [];
      list.push(o);
      map.set(key, list);
    }

    return { byDateKey: map, unscheduledOrders: unscheduled };
  }, [orders]);

  const monthTitleAr = new Date(cursorYear, cursorMonth, 1).toLocaleDateString(
    "ar-SA",
    { year: "numeric", month: "long" }
  );

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(cursorYear, cursorMonth, 1).getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
    }> = [];

    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const mStr = String(cursorMonth + 1).padStart(2, "0");
      const dStr = String(day).padStart(2, "0");
      cells.push({
        dateKey: `${cursorYear}-${mStr}-${dStr}`,
        dayNum: day,
      });
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  // Sorted agenda days for Mobile (< md)
  const agendaGroups = useMemo(() => {
    return Array.from(byDateKey.entries()).sort(([a], [b]) =>
      a.localeCompare(b)
    );
  }, [byDateKey]);

  const goPrevMonth = () => {
    if (cursorMonth === 0) {
      setCursorYear((y) => y - 1);
      setCursorMonth(11);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (cursorMonth === 11) {
      setCursorYear((y) => y + 1);
      setCursorMonth(0);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setCursorYear(today.getFullYear());
    setCursorMonth(today.getMonth());
  };

  const expandedOrders = expandedDayKey
    ? (byDateKey.get(expandedDayKey) ?? [])
    : [];

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1C1917] text-stone-100"
    : "border-[#E5DDD0] bg-white text-[#171412]";

  return (
    <div className="space-y-4" data-testid="orders-calendar-view">
      {/* Calendar Header Controls */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${cardCls}`}>
        <div className="flex items-center gap-2.5">
          <CalendarIcon className="h-5 w-5 text-[#B87A3D]" />
          <div>
            <h2 className="text-base font-black">{monthTitleAr}</h2>
            <p className="text-[11px] text-stone-500">
              التقويم التشغيلي مرتب حسب <strong>موعد التسليم المتوقع/المعتمد</strong> بتوقيت
              الرياض
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={goPrevMonth}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700"
          >
            <ChevronRight className="h-4 w-4" />
            <span>السابق</span>
          </button>
          <button
            type="button"
            onClick={goToday}
            className="rounded-lg bg-[#171412] px-3 py-1.5 font-bold text-white"
          >
            اليوم
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 font-bold hover:border-[#B87A3D] dark:border-stone-700"
          >
            <span>التالي</span>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Desktop / Tablet Monthly Grid (md+) */}
      <div className={`hidden overflow-hidden rounded-2xl border md:block ${cardCls}`}>
        <div className="grid grid-cols-7 border-b border-stone-200 bg-[#FAF8F5] text-center text-xs font-extrabold text-stone-600 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
          {WEEKDAYS_AR.map((dayName) => (
            <div key={dayName} className="py-2.5">
              {dayName}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-stone-200 dark:divide-stone-800">
          {calendarCells.map((cell, idx) => {
            if (!cell.dateKey || cell.dayNum === null) {
              return (
                <div
                  key={`empty-${idx}`}
                  className={
                    darkMode
                      ? "min-h-[112px] bg-stone-950/40"
                      : "min-h-[112px] bg-stone-50/70"
                  }
                />
              );
            }

            const dayOrders = byDateKey.get(cell.dateKey) ?? [];
            const isToday = cell.dateKey === todayKey;
            const visibleSlice = dayOrders.slice(0, 2);
            const overflowCount = Math.max(0, dayOrders.length - 2);

            return (
              <div
                key={cell.dateKey}
                onClick={() => {
                  if (dayOrders.length > 0) setExpandedDayKey(cell.dateKey);
                }}
                className={`min-h-[116px] p-2 text-xs transition ${
                  dayOrders.length > 0 ? "cursor-pointer" : ""
                } ${
                  isToday
                    ? "bg-[#B87A3D]/10 ring-1 ring-inset ring-[#B87A3D]"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-extrabold ${
                      isToday
                        ? "bg-[#171412] text-[#F2C78C]"
                        : "text-stone-600 dark:text-stone-300"
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {dayOrders.length > 0 && (
                    <span className="rounded-full bg-black/5 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:bg-white/10">
                      {dayOrders.length}
                    </span>
                  )}
                </div>

                <div className="mt-1.5 space-y-1">
                  {visibleSlice.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPreview(o);
                      }}
                      className={`block w-full truncate rounded-lg border px-1.5 py-1 text-right text-[10.5px] font-bold transition ${
                        o.metrics.isOverdue
                          ? "border-rose-300 bg-rose-50 text-rose-950 hover:bg-rose-100"
                          : o.status === "DELIVERED"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                            : darkMode
                              ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                              : "border-[#E5DDD0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                      }`}
                    >
                      <span dir="ltr" className="font-mono">
                        {o.orderCode.replace("ORD-2026-", "#")}
                      </span>{" "}
                      · {o.customerName}
                    </button>
                  ))}

                  {overflowCount > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedDayKey(cell.dateKey);
                      }}
                      className="w-full rounded-md bg-[#171412]/10 py-0.5 text-center text-[10px] font-extrabold text-[#99612B] hover:bg-[#171412]/20 dark:bg-white/10 dark:text-[#D19A5E]"
                    >
                      + {overflowCount} طلبات أخرى
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile Agenda View (< md) — NEVER crushes monthly grid into 390px! */}
      <div className="space-y-3 md:hidden">
        {agendaGroups.length === 0 ? (
          <div className={`rounded-2xl border p-6 text-center text-xs text-stone-500 ${cardCls}`}>
            لا توجد طلبات بموعد تسليم محدد ضمن النتائج الحالية.
          </div>
        ) : (
          agendaGroups.map(([dateKey, dayOrders]) => (
            <div key={dateKey} className={`rounded-2xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between border-b border-stone-200 pb-2 text-xs font-extrabold dark:border-stone-800">
                <span>{formatRiyadhShortDate(`${dateKey}T12:00:00Z`)}</span>
                <span className="rounded-full bg-[#B87A3D]/15 px-2 py-0.5 font-mono text-[10px] text-[#99612B]">
                  {dayOrders.length} طلب
                </span>
              </div>
              <div className="mt-2.5 space-y-2">
                {dayOrders.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onOpenPreview(o)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-stone-200 p-2.5 text-right text-xs dark:border-stone-800"
                  >
                    <div>
                      <div dir="ltr" className="text-right font-mono font-black">
                        {o.orderCode}
                      </div>
                      <div className="text-[11px] font-semibold">{o.customerName}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ORDER_STATUS_META[o.status].badgeClass}`}
                      >
                        {ORDER_STATUS_META[o.status].labelAr}
                      </span>
                      {o.metrics.isOverdue && (
                        <span className="text-[10px] font-extrabold text-rose-600">
                          متأخر
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Dedicated Section: Orders WITHOUT a Delivery Date */}
      <div
        data-testid="unscheduled-orders-section"
        className={`rounded-2xl border p-4 ${cardCls}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <Clock className="h-4 w-4 text-stone-500" />
            <span>طلبات دون موعد تسليم محدد ({unscheduledOrders.length})</span>
          </div>
          <span className="text-[11px] text-stone-500">
            لا تُختلق تواريخ تسليم للطلبات التي لم يُحدد موعدها بعد
          </span>
        </div>

        {unscheduledOrders.length === 0 ? (
          <p className="mt-2 text-xs text-stone-500">
            جميع الطلبات الظاهرة لديها مواعيد تسليم محددة.
          </p>
        ) : (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {unscheduledOrders.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onOpenPreview(o)}
                className={`rounded-xl border p-3 text-right text-xs transition hover:border-[#B87A3D] ${
                  darkMode
                    ? "border-stone-800 bg-stone-900/70"
                    : "border-[#E5DDD0] bg-[#FAF8F5]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono font-black">
                    {o.orderCode}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ORDER_STATUS_META[o.status].badgeClass}`}
                  >
                    {ORDER_STATUS_META[o.status].labelAr}
                  </span>
                </div>
                <div className="mt-1 font-bold">{o.customerName}</div>
                <div className="mt-0.5 text-[11px] text-stone-500">
                  {o.totalDoors} باباً · أُنشئ {formatRiyadhShortDate(o.orderCreatedAt)}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Expanded Day Modal */}
      {expandedDayKey && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setExpandedDayKey(null)}
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <h3 className="text-sm font-black">
                الطلبات المستحقة بتاريخ{" "}
                {formatRiyadhShortDate(`${expandedDayKey}T12:00:00Z`)} (
                {expandedOrders.length})
              </h3>
              <button
                type="button"
                onClick={() => setExpandedDayKey(null)}
                aria-label="إغلاق"
                className="rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
              {expandedOrders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setExpandedDayKey(null);
                    onOpenPreview(o);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right text-xs transition hover:border-[#B87A3D] ${
                    darkMode
                      ? "border-stone-800 bg-stone-900"
                      : "border-[#E5DDD0] bg-[#FAF8F5]"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span dir="ltr" className="font-mono font-black">
                        {o.orderCode}
                      </span>
                      {o.metrics.isOverdue && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-900">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          متأخر
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-bold">{o.customerName}</div>
                    <div className="text-[11px] text-stone-500">
                      {o.totalDoors} باباً · الجاهز: {o.metrics.readyDoors}
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${ORDER_STATUS_META[o.status].badgeClass}`}
                  >
                    {ORDER_STATUS_META[o.status].labelAr}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
