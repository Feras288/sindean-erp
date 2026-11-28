"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Clock,
  Copy,
  Eye,
} from "lucide-react";
import { SindeanDataTableFrame } from "@/components/ui";
import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  formatRiyadhShortDate,
  ORDER_STATUS_META,
} from "@/domain/orders/constants";
import type {
  EnrichedManagedOrder,
  OrdersSortField,
} from "@/domain/orders/types";

interface OrdersTableViewProps {
  orders: EnrichedManagedOrder[];
  totalFilteredCount: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  sortBy: OrdersSortField;
  sortDir: "asc" | "desc";
  onSortChange: (field: OrdersSortField) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllVisible: (visibleIds: string[]) => void;
  onOpenPreview: (order: EnrichedManagedOrder) => void;
  onCopyOrderCode: (code: string) => void;
  copiedCode: string | null;
  darkMode: boolean;
}

export function OrdersTableView({
  orders,
  totalFilteredCount,
  page,
  pageSize,
  onPageChange,
  sortBy,
  sortDir,
  onSortChange,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllVisible,
  onOpenPreview,
  onCopyOrderCode,
  copiedCode,
  darkMode,
}: OrdersTableViewProps) {
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageOrders = orders.slice(startIdx, startIdx + pageSize);

  const visibleIds = pageOrders.map((o) => o.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const renderSortIcon = (field: OrdersSortField) => {
    if (sortBy !== field) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-[#B87A3D]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#B87A3D]" />
    );
  };

  if (orders.length === 0) {
    return (
      <div
        className={`rounded-2xl border p-10 text-center text-xs ${
          darkMode
            ? "border-stone-800 bg-[#1C1917] text-stone-400"
            : "border-[#E5DDD0] bg-white text-stone-500"
        }`}
      >
        لا توجد طلبات مطابقة للبحث أو الفلاتر النشطة ضمن نطاق صلاحياتك الحالية.
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-2xl border shadow-xs ${
        darkMode
          ? "border-stone-800 bg-[#1C1917] text-stone-100"
          : "border-[#E5DDD0] bg-white text-[#171412]"
      }`}
      data-testid="orders-table-view"
    >
      {/* Desktop ERP Table (md+) inside Scroll-Aware Data Table Frame */}
      <SindeanDataTableFrame
        className="hidden border-0 shadow-none md:block"
        title="سجل الطلبات"
        badge={
          <span
            dir="ltr"
            className="rounded-full bg-[#FAF8F5] border border-[#E3D9CB] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#5C534B] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
          >
            {totalFilteredCount}
          </span>
        }
      >
        <table className="w-full min-w-[1040px] text-right text-xs">
          <thead
            className={
              darkMode
                ? "border-b border-stone-800 bg-stone-900/90 text-stone-300"
                : "border-b border-[#EFE9DF] bg-[#FAF8F5] text-stone-600"
            }
          >
            <tr>
              <th className="w-10 px-3 py-3 text-center">
                <input
                  type="checkbox"
                  aria-label="تحديد جميع الطلبات الظاهرة في الصفحة"
                  data-testid="select-all-visible-checkbox"
                  checked={allVisibleSelected}
                  onChange={() => onToggleSelectAllVisible(visibleIds)}
                  className="h-4 w-4 accent-[#0E6B4E]"
                />
              </th>
              <th className="px-3 py-3 font-extrabold">رقم الطلب</th>
              <th className="px-3 py-3 font-extrabold">العميل</th>
              <th className="px-3 py-3 font-extrabold">الموزع / المندوب</th>
              <th className="px-3 py-3 font-extrabold">
                <button
                  type="button"
                  onClick={() => onSortChange("totalDoors")}
                  className="inline-flex items-center gap-1 hover:text-[#B87A3D]"
                >
                  <span>الأبواب</span>
                  {renderSortIcon("totalDoors")}
                </button>
              </th>
              <th className="px-3 py-3 font-extrabold">
                <button
                  type="button"
                  onClick={() => onSortChange("readinessPct")}
                  className="inline-flex items-center gap-1 hover:text-[#B87A3D]"
                >
                  <span>تقدم الإنتاج</span>
                  {renderSortIcon("readinessPct")}
                </button>
              </th>
              <th className="px-3 py-3 font-extrabold">
                <button
                  type="button"
                  onClick={() => onSortChange("statusRank")}
                  className="inline-flex items-center gap-1 hover:text-[#B87A3D]"
                >
                  <span>الحالة</span>
                  {renderSortIcon("statusRank")}
                </button>
              </th>
              <th className="px-3 py-3 font-extrabold">
                <button
                  type="button"
                  onClick={() => onSortChange("totalHalala")}
                  className="inline-flex items-center gap-1 hover:text-[#B87A3D]"
                >
                  <span>الإجمالي</span>
                  {renderSortIcon("totalHalala")}
                </button>
              </th>
              <th className="px-3 py-3 font-extrabold">المتبقي المؤكد</th>
              <th className="px-3 py-3 font-extrabold">
                <button
                  type="button"
                  onClick={() => onSortChange("orderCreatedAt")}
                  className="inline-flex items-center gap-1 hover:text-[#B87A3D]"
                >
                  <span>تاريخ الإنشاء</span>
                  {renderSortIcon("orderCreatedAt")}
                </button>
              </th>
              <th className="px-3 py-3 font-extrabold">
                <button
                  type="button"
                  onClick={() => onSortChange("deliveryDate")}
                  className="inline-flex items-center gap-1 hover:text-[#B87A3D]"
                >
                  <span>موعد التسليم</span>
                  {renderSortIcon("deliveryDate")}
                </button>
              </th>
              <th className="px-3 py-3 font-extrabold">المتابعة</th>
              <th className="px-3 py-3 font-extrabold">الإجراء</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
            {pageOrders.map((o) => {
              const selected = selectedIds.has(o.id);
              const statusMeta = ORDER_STATUS_META[o.status];

              return (
                <tr
                  key={o.id}
                  data-testid={`orders-row-${o.orderCode}`}
                  onClick={() => onOpenPreview(o)}
                  className={`cursor-pointer transition ${
                    selected
                      ? darkMode
                        ? "bg-emerald-950/35"
                        : "bg-emerald-50/70"
                      : o.metrics.isOverdue
                        ? darkMode
                          ? "bg-rose-950/15 hover:bg-stone-900"
                          : "bg-rose-50/30 hover:bg-rose-50/60"
                        : darkMode
                          ? "hover:bg-stone-900/70"
                          : "hover:bg-[#FAF8F5]"
                  }`}
                >
                  <td
                    className="px-3 py-3 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      aria-label={`تحديد الطلب ${o.orderCode}`}
                      data-testid={`select-order-${o.orderCode}`}
                      checked={selected}
                      onChange={() => onToggleSelect(o.id)}
                      className="h-4 w-4 accent-[#0E6B4E]"
                    />
                  </td>

                  {/* 2. Order Code + Copy */}
                  <td className="whitespace-nowrap px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/orders/${encodeURIComponent(o.orderCode)}`}
                        onClick={(e) => e.stopPropagation()}
                        dir="ltr"
                        className="font-mono font-black hover:text-[#0E6B4E] hover:underline"
                      >
                        {o.orderCode}
                      </Link>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyOrderCode(o.orderCode);
                        }}
                        aria-label={`نسخ رقم الطلب ${o.orderCode}`}
                        className="rounded p-1 text-stone-400 hover:bg-black/5 hover:text-[#B87A3D]"
                      >
                        {copiedCode === o.orderCode ? (
                          <Check className="h-3 w-3 text-[#0E6B4E]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                    {o.source === "IMPORTED_JSON" && (
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-800">
                        مستورد JSON
                      </span>
                    )}
                    {o.source === "SCREEN_04" && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-800">
                        مرسل من 04
                      </span>
                    )}
                  </td>

                  {/* 3. Customer */}
                  <td className="px-3 py-3">
                    <div className="font-bold">{o.customerName}</div>
                    <div className="text-[10.5px] text-stone-500">
                      {o.customerCity}
                      {o.projectName ? ` · ${o.projectName}` : ""}
                    </div>
                  </td>

                  {/* 4. Distributor & Sales Rep (strictly distinguished!) */}
                  <td className="px-3 py-3 text-[11px]">
                    {o.distributorName && (
                      <div className="font-semibold">
                        <span className="text-stone-500">موزع: </span>
                        {o.distributorName}
                      </div>
                    )}
                    {o.salesRepName && (
                      <div>
                        <span className="text-stone-500">مندوب: </span>
                        <span className="font-semibold">{o.salesRepName}</span>
                      </div>
                    )}
                    {!o.distributorName && !o.salesRepName && (
                      <span className="text-stone-400">مباشر</span>
                    )}
                  </td>

                  {/* 5. Doors Count */}
                  <td className="whitespace-nowrap px-3 py-3 font-mono font-extrabold">
                    {o.totalDoors}
                    <div className="font-sans text-[10px] font-normal text-stone-500">
                      {o.totalLines} بنود
                    </div>
                  </td>

                  {/* 6. Production Progress (Ready Doors / Total Doors) */}
                  <td className="min-w-[130px] px-3 py-3">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-bold">
                        {o.metrics.readyDoors} من {o.totalDoors} جاهز
                      </span>
                      <span dir="ltr" className="font-mono text-[10px] text-stone-500">
                        {o.metrics.readinessPct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                      <div
                        className="h-full rounded-full bg-[#0E6B4E] transition-all"
                        style={{ width: `${o.metrics.readinessPct}%` }}
                      />
                    </div>
                  </td>

                  {/* 7. Status */}
                  <td className="whitespace-nowrap px-3 py-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${statusMeta.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                      {statusMeta.labelAr}
                    </span>
                  </td>

                  {/* 8. Total */}
                  <td dir="ltr" className="whitespace-nowrap px-3 py-3 text-right font-mono font-bold">
                    {formatSarFromHalala(o.totalHalala)}
                  </td>

                  {/* 9. Confirmed Unpaid Balance (never deducts pending cash!) */}
                  <td className="whitespace-nowrap px-3 py-3">
                    <div
                      dir="ltr"
                      className={`text-right font-mono font-extrabold ${
                        o.metrics.isPaymentDue
                          ? "text-rose-700 dark:text-rose-400"
                          : ""
                      }`}
                    >
                      {formatSarFromHalala(o.metrics.outstandingBalanceHalala)}
                    </div>
                    {o.pendingPaymentsHalala > 0 && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-400">
                        معلق: {formatSarFromHalala(o.pendingPaymentsHalala)}
                      </div>
                    )}
                  </td>

                  {/* 10. Created Date */}
                  <td className="whitespace-nowrap px-3 py-3 text-[11px] text-stone-500">
                    {formatRiyadhShortDate(o.orderCreatedAt)}
                  </td>

                  {/* 11. Delivery Date */}
                  <td className="whitespace-nowrap px-3 py-3 text-[11px]">
                    <span
                      className={
                        o.metrics.isOverdue
                          ? "font-extrabold text-rose-700 dark:text-rose-400"
                          : "font-semibold"
                      }
                    >
                      {formatRiyadhShortDate(o.deliveryDate)}
                    </span>
                  </td>

                  {/* 12. Independent Follow-up Badges: متأخر & راكد */}
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {o.metrics.isOverdue && (
                        <span
                          data-testid={`badge-overdue-${o.orderCode}`}
                          className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-900"
                        >
                          <AlertTriangle className="h-2.5 w-2.5" />
                          متأخر
                        </span>
                      )}
                      {o.metrics.isStagnant && (
                        <span
                          data-testid={`badge-stagnant-${o.orderCode}`}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          راكد
                        </span>
                      )}
                      {!o.metrics.isOverdue && !o.metrics.isStagnant && o.metrics.hasProblem && (
                        <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-900">
                          متابعة
                        </span>
                      )}
                      {!o.metrics.hasProblem && (
                        <span className="text-[10px] text-stone-400">—</span>
                      )}
                    </div>
                  </td>

                  {/* 13. Action */}
                  <td className="whitespace-nowrap px-3 py-3">
                    <button
                      type="button"
                      data-testid={`preview-btn-${o.orderCode}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPreview(o);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                        darkMode
                          ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                          : "border-[#D8CEC0] bg-white hover:border-[#B87A3D]"
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5 text-[#B87A3D]" />
                      <span>معاينة</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </SindeanDataTableFrame>

      {/* Mobile Cards (< md) — NEVER shrinks the desktop table! */}
      <div className="divide-y divide-stone-200 md:hidden dark:divide-stone-800">
        {pageOrders.map((o) => {
          const selected = selectedIds.has(o.id);
          const statusMeta = ORDER_STATUS_META[o.status];
          return (
            <div
              key={o.id}
              data-testid={`mobile-order-card-${o.orderCode}`}
              className={`p-4 text-xs space-y-2.5 ${
                selected ? "bg-emerald-50/70 dark:bg-emerald-950/30" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={`تحديد ${o.orderCode}`}
                    checked={selected}
                    onChange={() => onToggleSelect(o.id)}
                    className="h-4 w-4 accent-[#0E6B4E]"
                  />
                  <span dir="ltr" className="font-mono text-sm font-black">
                    {o.orderCode}
                  </span>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.labelAr}
                </span>
              </div>

              <div>
                <div className="font-bold">{o.customerName}</div>
                <div className="text-[11px] text-stone-500">
                  {o.salesRepName ? `مندوب: ${o.salesRepName}` : ""}
                  {o.distributorName ? ` · موزع: ${o.distributorName}` : ""}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span>
                  الأبواب: <strong className="font-mono">{o.metrics.readyDoors}/{o.totalDoors}</strong> ({o.metrics.readinessPct}%)
                </span>
                <span>
                  التسليم: <strong>{formatRiyadhShortDate(o.deliveryDate)}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {o.metrics.isOverdue && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-900">
                      متأخر
                    </span>
                  )}
                  {o.metrics.isStagnant && (
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                      راكد
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenPreview(o)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  <Eye className="h-3.5 w-3.5 text-[#D19A5E]" />
                  <span>عرض التفاصيل</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-xs ${
          darkMode
            ? "border-stone-800 bg-stone-950/50 text-stone-400"
            : "border-[#EFE9DF] bg-[#FAF8F5] text-stone-600"
        }`}
      >
        <div>
          عرض <strong className="font-mono">{startIdx + 1}</strong>–
          <strong className="font-mono">
            {Math.min(startIdx + pageSize, totalFilteredCount)}
          </strong>{" "}
          من أصل <strong className="font-mono">{totalFilteredCount}</strong> طلب
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="rounded-lg border border-stone-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-stone-700"
          >
            السابق
          </button>
          <span className="px-2 font-mono font-bold">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="rounded-lg border border-stone-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-stone-700"
          >
            التالي
          </button>
        </div>
      </div>
    </div>
  );
}
