"use client";

import React, { useEffect, useRef } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Keyboard,
  Search,
  X,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { APPROVAL_ROLE_META, APPROVAL_STATUS_META } from "@/domain/approval/config";
import {
  calculateOrderBomAndAvailability,
  evaluateOrderTechnicalRules,
  formatQueueWaitDuration,
} from "@/domain/approval/engine";
import type {
  ApprovalMaterialStockDto,
  ApprovalOrderDto,
  ApprovalRoleKey,
} from "@/domain/approval/types";

export type QueueFilterMode =
  | "MY_QUEUE"
  | "ALL"
  | "AWAITING_APPROVAL"
  | "SUBMITTED_OR_REVIEW"
  | "PROCESSED";

interface Props {
  orders: ApprovalOrderDto[];
  allOrdersCount: number;
  stocks: ApprovalMaterialStockDto[];
  role: ApprovalRoleKey;
  selectedOrderCode: string | null;
  searchQuery: string;
  filterMode: QueueFilterMode;
  onlyCritical: boolean;
  darkMode: boolean;
  onSearchChange: (q: string) => void;
  onFilterModeChange: (m: QueueFilterMode) => void;
  onOnlyCriticalChange: (v: boolean) => void;
  onSelectOrder: (orderCode: string) => void;
  onCloseMobileDrawer?: () => void;
}

export function ApprovalQueueSidebar({
  orders,
  allOrdersCount,
  stocks,
  role,
  selectedOrderCode,
  searchQuery,
  filterMode,
  onlyCritical,
  darkMode,
  onSearchChange,
  onFilterModeChange,
  onOnlyCriticalChange,
  onSelectOrder,
  onCloseMobileDrawer,
}: Props) {
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Auto-scroll selected queue card into view cleanly on J/K navigation!
  useEffect(() => {
    if (!selectedOrderCode) return;
    const el = cardRefs.current[selectedOrderCode];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [selectedOrderCode]);

  const roleMeta = APPROVAL_ROLE_META[role];
  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-[#FAF8F5] text-[#171412]";

  const filterTabs: Array<{ key: QueueFilterMode; labelAr: string }> = [
    {
      key: "MY_QUEUE",
      labelAr: role === "factory_manager" ? "قائمة الاعتماد" : "قائمة المنسق",
    },
    { key: "ALL", labelAr: `الكل (${allOrdersCount})` },
    { key: "AWAITING_APPROVAL", labelAr: "بانتظار الاعتماد" },
    { key: "SUBMITTED_OR_REVIEW", labelAr: "مرسل / مراجعة" },
    { key: "PROCESSED", labelAr: "معالَجة" },
  ];

  return (
    <section
      data-testid="approval-queue-sidebar"
      aria-label="قائمة انتظار الطلبات للمراجعة والاعتماد"
      className={`flex h-full flex-col rounded-3xl border shadow-sm ${cardCls}`}
    >
      {/* Queue Header */}
      <div className="border-b border-stone-200 p-4 dark:border-stone-800">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black">قائمة انتظار الطلبات ({orders.length})</h2>
            <p className="mt-0.5 text-[10.5px] text-stone-500">
              {roleMeta.queueDescriptionAr}
            </p>
          </div>
          {onCloseMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              aria-label="إغلاق قائمة الانتظار"
              className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Search */}
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            data-testid="queue-search-input"
            placeholder="بحث برقم الطلب أو العميل..."
            className={`w-full rounded-xl border py-2 pl-3 pr-8 text-xs outline-none focus:border-[#0E6B4E] ${inputCls}`}
          />
        </div>

        {/* Status Filter Pills */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {filterTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              data-testid={`queue-filter-${t.key}`}
              onClick={() => onFilterModeChange(t.key)}
              className={`rounded-lg border px-2 py-1 text-[10.5px] font-extrabold transition ${
                filterMode === t.key
                  ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                  : darkMode
                    ? "border-stone-700 bg-stone-900 text-stone-300 hover:border-[#B87A3D]"
                    : "border-[#D8CEC0] bg-[#FAF8F5] text-stone-700 hover:border-[#B87A3D]"
              }`}
            >
              {t.labelAr}
            </button>
          ))}
        </div>

        {/* Critical toggle + J/K Hint */}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[10.5px]">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold">
            <input
              type="checkbox"
              checked={onlyCritical}
              onChange={(e) => onOnlyCriticalChange(e.target.checked)}
              className="rounded border-stone-300 text-[#0E6B4E]"
            />
            <span>الحرجة / ذات النقص أو الأخطاء فقط</span>
          </label>
          <span
            data-testid="jk-shortcut-hint"
            className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-600 dark:bg-stone-800 dark:text-stone-300"
            title="استخدم مفتاح J للطلب التالي وK للطلب السابق"
          >
            <Keyboard className="h-3 w-3 text-[#B87A3D]" />
            <span>J / K</span>
          </span>
        </div>
      </div>

      {/* Queue List (Oldest -> Newest) */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500 dark:border-stone-700">
            لا توجد طلبات مطابقة للتصفية الحالية في قائمة الانتظار.
          </div>
        ) : (
          orders.map((ord) => {
            const isSelected = ord.orderCode === selectedOrderCode;
            const totalDoors = ord.lines.reduce((s, l) => s + l.quantity, 0);
            const tech = evaluateOrderTechnicalRules(ord.lines);
            const bom = calculateOrderBomAndAvailability(ord.lines, stocks);
            const stMeta = APPROVAL_STATUS_META[ord.status];

            return (
              <button
                key={ord.orderCode}
                ref={(el) => {
                  cardRefs.current[ord.orderCode] = el;
                }}
                type="button"
                data-testid={`queue-card-${ord.orderCode}`}
                aria-current={isSelected ? "true" : undefined}
                onClick={() => {
                  onSelectOrder(ord.orderCode);
                  onCloseMobileDrawer?.();
                }}
                className={`w-full rounded-2xl border p-3 text-right transition ${
                  isSelected
                    ? darkMode
                      ? "border-[#0E6B4E] bg-emerald-950/40 ring-2 ring-[#0E6B4E]/40"
                      : "border-[#0E6B4E] bg-emerald-50/75 ring-2 ring-[#0E6B4E]/25"
                    : darkMode
                      ? "border-stone-800 bg-stone-900/60 hover:border-[#B87A3D]"
                      : "border-[#EAE2D6] bg-[#FAF8F5] hover:border-[#B87A3D]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span dir="ltr" className="font-mono text-xs font-black">
                      {ord.orderCode}
                    </span>
                    {ord.scenarioTag === "live_submitted_from_04" && (
                      <span className="rounded bg-[#0E6B4E] px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                        جديد
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${stMeta.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`} />
                    {stMeta.labelAr}
                  </span>
                </div>

                <div className="mt-1 truncate text-xs font-extrabold">
                  {ord.customer.name}
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-500">
                  <span>{totalDoors} باباً · {ord.lines.length} بنود</span>
                  <span
                    dir="ltr"
                    className={`font-mono font-bold ${
                      darkMode ? "text-stone-100" : "text-[#171412]"
                    }`}
                  >
                    {formatSarFromHalala(ord.paymentSummary.totalHalala)}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-black/5 pt-2 text-[10px] dark:border-white/5">
                  <span className="inline-flex items-center gap-1 text-stone-500">
                    <Clock className="h-3 w-3" />
                    <span>{formatQueueWaitDuration(ord.enteredQueueAt)}</span>
                  </span>

                  <div className="flex items-center gap-1">
                    {tech.totalBlockingErrors > 0 ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 font-extrabold text-rose-900">
                        <AlertOctagon className="h-3 w-3" />
                        <span>{tech.totalBlockingErrors} مانع</span>
                      </span>
                    ) : bom.shortageMaterialsCount > 0 && ord.status !== "APPROVED" ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 font-extrabold text-amber-950">
                        <AlertTriangle className="h-3 w-3" />
                        <span>نقص مواد</span>
                      </span>
                    ) : tech.totalWarnings > 0 ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 font-bold text-amber-900">
                        <AlertTriangle className="h-3 w-3" />
                        <span>{tech.totalWarnings} تحذير</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-900">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>جاهز فنياً</span>
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
