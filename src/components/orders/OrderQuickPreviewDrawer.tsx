"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Factory,
  History,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  DOOR_UNIT_STATUS_META,
  formatRiyadhDateTime,
  formatRiyadhShortDate,
  ORDER_STATUS_META,
  ORDERS_NAV_REGISTRY,
} from "@/domain/orders/constants";
import type { EnrichedManagedOrder, OrdersRoleKey } from "@/domain/orders/types";

interface OrderQuickPreviewDrawerProps {
  order: EnrichedManagedOrder | null;
  role: OrdersRoleKey;
  darkMode: boolean;
  copiedCode: string | null;
  onClose: () => void;
  onCopyOrderCode: (code: string) => void;
  onExportSingleJson: (order: EnrichedManagedOrder) => void;
  onNotify: (type: "success" | "error", text: string) => void;
}

export function OrderQuickPreviewDrawer({
  order,
  role,
  darkMode,
  copiedCode,
  onClose,
  onCopyOrderCode,
  onExportSingleJson,
  onNotify,
}: OrderQuickPreviewDrawerProps) {
  if (!order) return null;

  const statusMeta = ORDER_STATUS_META[order.status];
  const screen06 = ORDERS_NAV_REGISTRY.find(
    (n) => n.screenCode === "06-order-detail"
  );

  const panelCls = darkMode
    ? "border-stone-800 bg-[#1C1917] text-stone-100"
    : "border-[#E5DDD0] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EFE9DF] bg-[#FAF8F5]";

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة سريعة للطلب ${order.orderCode}`}
      data-testid="order-preview-drawer"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-lg flex-col border-r shadow-2xl ${panelCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                data-testid="preview-order-code"
                className="font-mono text-lg font-black"
              >
                {order.orderCode}
              </span>
              <button
                type="button"
                data-testid="preview-copy-code-btn"
                onClick={() => onCopyOrderCode(order.orderCode)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-0.5 text-[10.5px] font-bold hover:border-[#B87A3D] dark:border-stone-700"
              >
                {copiedCode === order.orderCode ? (
                  <>
                    <Check className="h-3 w-3 text-[#0E6B4E]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${statusMeta.badgeClass}`}
              >
                {statusMeta.labelAr}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {order.metrics.isOverdue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-900">
                  <AlertTriangle className="h-3 w-3" /> متأخر
                </span>
              )}
              {order.metrics.isStagnant && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                  <Clock className="h-3 w-3" /> راكد ({order.metrics.hoursSinceLastActivity} س)
                </span>
              )}
              {order.metrics.isDeliveredLate && (
                <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                  سُلّم بعد الموعد المخطط (معلومة تاريخية)
                </span>
              )}
            </div>

            <div className="text-[11px] text-stone-500">
              أُنشئ: {formatRiyadhShortDate(order.orderCreatedAt)} · التسليم:{" "}
              <strong>{formatRiyadhShortDate(order.deliveryDate)}</strong>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-preview-drawer-btn"
            onClick={onClose}
            aria-label="إغلاق المعاينة السريعة"
            className="rounded-lg p-1.5 hover:bg-black/5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Parties */}
          <div className={`grid gap-2.5 rounded-2xl border p-3.5 sm:grid-cols-2 ${softBox}`}>
            <div>
              <div className="flex items-center gap-1 text-[10.5px] text-stone-500">
                <User className="h-3 w-3" /> العميل
              </div>
              <div className="mt-0.5 font-extrabold">{order.customerName}</div>
              <div className="text-[10.5px] text-stone-500">
                {order.customerCity}
                {order.customerMobile ? ` · ${order.customerMobile}` : ""}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1 text-[10.5px] text-stone-500">
                <Building2 className="h-3 w-3" /> الموزع والمندوب
              </div>
              <div className="mt-0.5 font-semibold">
                الموزع: {order.distributorName ?? "عميل مباشر"}
              </div>
              <div className="font-semibold">
                المندوب: {order.salesRepName ?? "غير مسند"}
              </div>
            </div>
          </div>

          {/* Production Progress */}
          <div className={`rounded-2xl border p-3.5 ${softBox}`}>
            <div className="flex items-center justify-between font-bold">
              <span>تقدم تصنيع الأبواب</span>
              <span
                className="font-mono font-black text-[#0E6B4E]"
                data-testid="preview-readiness-summary"
              >
                {order.metrics.readyDoors} من أصل {order.totalDoors} باباً جاهزاً —{" "}
                {order.metrics.readinessPct}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
              <div
                className="h-full rounded-full bg-[#0E6B4E]"
                style={{ width: `${order.metrics.readinessPct}%` }}
              />
            </div>

            <div className="mt-3 grid grid-cols-5 gap-1.5 text-center text-[10px]">
              <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-900">
                <div className="font-mono text-sm font-black">{order.metrics.readyDoors}</div>
                <div>جاهز</div>
              </div>
              <div className="rounded-lg bg-sky-50 p-1.5 text-sky-900">
                <div className="font-mono text-sm font-black">{order.metrics.inStationDoors}</div>
                <div>في محطة</div>
              </div>
              <div className="rounded-lg bg-stone-100 p-1.5 text-stone-800 dark:bg-stone-800 dark:text-stone-200">
                <div className="font-mono text-sm font-black">{order.metrics.waitingDoors}</div>
                <div>انتظار</div>
              </div>
              <div className="rounded-lg bg-amber-100 p-1.5 text-amber-950">
                <div className="font-mono text-sm font-black">{order.metrics.heldDoors}</div>
                <div>متوقف</div>
              </div>
              <div className="rounded-lg bg-rose-100 p-1.5 text-rose-900">
                <div className="font-mono text-sm font-black">{order.metrics.reworkDoors}</div>
                <div>إعادة عمل</div>
              </div>
            </div>

            {/* Compact Door Units Sample */}
            {order.doors.length > 0 && (
              <div className="mt-3 max-h-36 space-y-1 overflow-y-auto border-t border-stone-200 pt-2.5 dark:border-stone-800">
                {order.doors.slice(0, 12).map((d) => (
                  <div
                    key={d.doorCode}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span dir="ltr" className="font-mono font-bold">
                      {d.doorCode}
                    </span>
                    <span className="truncate text-stone-500">
                      {d.modelCode} · {d.widthMm}×{d.heightMm} · {d.colorNameAr}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold ${DOOR_UNIT_STATUS_META[d.status].badgeClass}`}
                    >
                      {DOOR_UNIT_STATUS_META[d.status].labelAr}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Financial Summary */}
          <div className={`space-y-2 rounded-2xl border p-3.5 ${softBox}`}>
            <div className="font-extrabold">الملخص المالي</div>
            <div className="flex justify-between">
              <span className="text-stone-500">إجمالي الطلب (شامل الضريبة 15%)</span>
              <span dir="ltr" className="font-mono font-bold">
                {formatSarFromHalala(order.totalHalala)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">الدفعات المؤكد استلامها</span>
              <span dir="ltr" className="font-mono font-bold text-[#0E6B4E]">
                {formatSarFromHalala(order.confirmedPaymentsHalala)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">الدفعات المعلقة (غير مؤكدة)</span>
              <span dir="ltr" className="font-mono font-bold text-amber-700">
                {formatSarFromHalala(order.pendingPaymentsHalala)}
              </span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-2 font-black dark:border-stone-700">
              <span>الرصيد غير المسدد المؤكد</span>
              <span dir="ltr" className="font-mono text-sm">
                {formatSarFromHalala(order.metrics.outstandingBalanceHalala)}
              </span>
            </div>
            {order.paymentNoteAr && (
              <p className="text-[10.5px] text-amber-800 dark:text-amber-300">
                {order.paymentNoteAr}
              </p>
            )}
          </div>

          {/* Issues */}
          {order.metrics.hasProblem && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-rose-950 space-y-1.5">
              <div className="font-extrabold">
                المشكلات والاستثناءات المرصودة ({order.metrics.problemReasonsAr.length})
              </div>
              <ul className="space-y-1 text-[11px]">
                {order.metrics.problemReasonsAr.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
              {order.issueSummaryAr && (
                <p className="pt-1 text-[11px] font-semibold">{order.issueSummaryAr}</p>
              )}
            </div>
          )}

          {/* Last Activity */}
          <div className={`rounded-2xl border p-3.5 ${softBox}`}>
            <div className="flex items-center gap-1.5 font-extrabold">
              <History className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>آخر نشاط مسجل</span>
            </div>
            <p className="mt-1 font-semibold">{order.lastActivityTitleAr}</p>
            <div className="mt-1 text-[10.5px] text-stone-500">
              بواسطة: {order.lastActivityActor} ·{" "}
              {formatRiyadhDateTime(order.lastActivityAt)}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="space-y-2 border-t border-stone-200 px-5 py-3.5 dark:border-stone-800">
          {/* Contextual Next-Stage Action Button */}
          {(order.status === "SUBMITTED" ||
            order.status === "IN_REVIEW" ||
            order.status === "AWAITING_APPROVAL") && (
            <Link
              href={`/approval?role=${order.status === "AWAITING_APPROVAL" ? "factory_manager" : "coordinator"}&orderId=${encodeURIComponent(order.orderCode)}`}
              data-testid="preview-next-approval-link"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#99612B]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {order.status === "AWAITING_APPROVAL"
                  ? "الخطوة التالية: الاعتماد النهائي (07)"
                  : "الخطوة التالية: بدء المراجعة والاعتماد (07)"}
              </span>
            </Link>
          )}
          {order.status === "APPROVED" && (
            <Link
              href={`/work-orders?createFor=${encodeURIComponent(order.orderCode)}`}
              data-testid="preview-next-workorder-link"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#99612B]"
            >
              <Factory className="h-4 w-4" />
              <span>الخطوة التالية: إنشاء أمر تشغيل للإنتاج (24)</span>
            </Link>
          )}
          {(order.status === "IN_PRODUCTION" || order.status === "READY") && (
            <div className="grid grid-cols-2 gap-2">
              <Link
                href={`/work-orders?orderId=${encodeURIComponent(order.orderCode)}`}
                data-testid="preview-open-workorder-link"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3 py-2 text-xs font-extrabold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
              >
                <Factory className="h-3.5 w-3.5" />
                <span>أمر التشغيل (24)</span>
              </Link>
              <Link
                href={`/track?code=${encodeURIComponent(order.orderCode)}`}
                data-testid="preview-open-track-link"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-2 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:text-emerald-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>تتبع الإنتاج (MES)</span>
              </Link>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onExportSingleJson(order)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold hover:border-[#B87A3D] dark:border-stone-700"
            >
              <Download className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>JSON</span>
            </button>

            {screen06?.implemented && screen06.href ? (
              <Link
                href={`/orders/${encodeURIComponent(order.orderCode)}?role=${role}`}
                data-testid="open-full-detail-btn"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
              >
                <ExternalLink className="h-4 w-4" />
                <span>فتح التفاصيل كاملة (06)</span>
              </Link>
            ) : (
              <button
                type="button"
                data-testid="open-full-detail-btn"
                onClick={() =>
                  onNotify(
                    "success",
                    `وجهة تفاصيل الطلب الكاملة (06-order-detail?orderId=${order.orderCode}&role=${role}) ستُفعّل في المرحلة القادمة. يمكنك تصدير JSON للطلب الآن.`
                  )
                }
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
              >
                <ExternalLink className="h-4 w-4" />
                <span>فتح التفاصيل كاملة (06)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
