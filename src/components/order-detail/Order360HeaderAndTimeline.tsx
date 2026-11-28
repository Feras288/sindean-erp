"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Factory,
  FileEdit,
  FileJson,
  MessageSquareLock,
  PackageCheck,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import {
  formatRiyadhDateTime,
  formatRiyadhShortDate,
  ORDER_STATUS_META,
} from "@/domain/orders/constants";
import { ORDER_DETAIL_ROLE_PERMISSIONS } from "@/domain/order-detail/constants";
import type {
  Order360DerivedMetrics,
  Order360Dto,
  Order360LifecycleStage,
  OrderDetailRoleKey,
} from "@/domain/order-detail/types";

interface Props {
  order: Order360Dto;
  metrics: Order360DerivedMetrics;
  role: OrderDetailRoleKey;
  actions: {
    canApproveNow: boolean;
    canRequestCorrectionNow: boolean;
    canOpenRevisionNow: boolean;
    canRecordPaymentNow: boolean;
    canConfirmPendingPaymentsNow: boolean;
    canPrintSummary: boolean;
    canViewProduction: boolean;
  };
  darkMode: boolean;
  commentsOpen: boolean;
  onToggleComments: () => void;
  onOpenApproveModal: () => void;
  onOpenCorrectionModal: () => void;
  onOpenRevisionModal: () => void;
  onOpenPaymentModal: () => void;
  onJumpToPendingPayments: () => void;
  onOpenStockAlertModal: () => void;
  onOpenImportModal: () => void;
  onPrintSummary: () => void;
}

export function Order360HeaderAndTimeline({
  order,
  metrics,
  role,
  actions,
  darkMode,
  commentsOpen,
  onToggleComments,
  onOpenApproveModal,
  onOpenCorrectionModal,
  onOpenRevisionModal,
  onOpenPaymentModal,
  onJumpToPendingPayments,
  onOpenStockAlertModal,
  onOpenImportModal,
  onPrintSummary,
}: Props) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [selectedStage, setSelectedStage] = useState<Order360LifecycleStage | null>(null);

  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[role];
  const statusMeta = ORDER_STATUS_META[order.status];
  const openStockAlerts = order.stockAlerts.filter((a) => a.status !== "RESOLVED_RECEIVED");

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(order.orderCode);
    } catch {
      // Clipboard fallback ignored in non-HTTPS test envs
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="space-y-4">
      {/* 1. Sticky Executive Order Header */}
      <section
        data-testid="order360-sticky-header"
        className={`rounded-2xl border p-4 shadow-2xs transition sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          {/* Identity & Parties */}
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                data-testid="header-order-code"
                className="font-mono text-xl font-black tracking-tight sm:text-2xl"
              >
                {order.orderCode}
              </span>
              <button
                type="button"
                data-testid="copy-order-code-btn"
                onClick={() => void handleCopyCode()}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                  darkMode
                    ? "border-stone-700 bg-stone-800 text-stone-200 hover:border-[#B87A3D]"
                    : "border-stone-300 bg-stone-50 text-stone-700 hover:border-[#B87A3D]"
                }`}
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#0E6B4E]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>نسخ</span>
                  </>
                )}
              </button>

              <span
                data-testid="header-order-status"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${statusMeta.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.labelAr}
              </span>

              <span className="inline-flex items-center gap-1 rounded-full border border-[#B87A3D]/30 bg-[#B87A3D]/10 px-2.5 py-1 text-[11px] font-bold text-[#9A6027] dark:text-[#E5B176]">
                <Sparkles className="h-3 w-3" />
                <span>لقطة المواصفات: {order.approvedSpec.activeVersion.versionId}</span>
              </span>
            </div>

            <div
              className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs ${
                darkMode ? "text-stone-300" : "text-stone-600"
              }`}
            >
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  darkMode ? "text-stone-100" : "text-[#171412]"
                }`}
              >
                <User className="h-3.5 w-3.5 text-[#0E6B4E]" />
                <span>العميل: {order.customer.name}</span>
              </span>
              <span>المدينة: {order.customer.city}</span>
              {order.customer.projectName && (
                <span>المشروع: {order.customer.projectName}</span>
              )}
              {order.distributorName && (
                <span>الموزع: {order.distributorName}</span>
              )}
              {order.salesRepName && (
                <span>المندوب: {order.salesRepName}</span>
              )}
            </div>
          </div>

          {/* Contextual Role + Status Actions */}
          <div className="no-print flex flex-wrap items-center gap-2">
            {/* NEXT LIFECYCLE STAGE GUIDED CTA (Zero Dead Ends!) */}
            {!perms.isExternal &&
              (order.status === "SUBMITTED" || order.status === "IN_REVIEW") && (
                <Link
                  href={`/approval?role=coordinator&orderId=${encodeURIComponent(order.orderCode)}`}
                  data-testid="header-next-approval-link"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#99612B]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>متابعة المراجعة والاعتماد (07)</span>
                </Link>
              )}

            {!perms.isExternal && order.status === "AWAITING_APPROVAL" && (
              <Link
                href={`/approval?role=factory_manager&orderId=${encodeURIComponent(order.orderCode)}`}
                data-testid="header-next-approval-manager-link"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#99612B]"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>فتح شاشة الاعتماد النهائي (07)</span>
              </Link>
            )}

            {!perms.isExternal && order.status === "APPROVED" && (
              <Link
                href={`/work-orders?createFor=${encodeURIComponent(order.orderCode)}`}
                data-testid="header-next-create-wo-link"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0a553d]"
              >
                <Factory className="h-4 w-4" />
                <span>إنشاء أمر تشغيل للإنتاج (24)</span>
              </Link>
            )}

            {!perms.isExternal &&
              (order.status === "IN_PRODUCTION" || order.status === "READY") && (
                <>
                  <Link
                    href={`/work-orders?orderId=${encodeURIComponent(order.orderCode)}`}
                    data-testid="header-open-work-orders-link"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#99612B]"
                  >
                    <Factory className="h-4 w-4" />
                    <span>أوامر التشغيل (24)</span>
                  </Link>
                  <Link
                    href={`/track?code=${encodeURIComponent(order.orderCode)}`}
                    data-testid="header-open-live-track-link"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0a553d]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>تتبع الإنتاج الحي (MES)</span>
                  </Link>
                </>
              )}

            {/* STRICT: Approve ONLY visible when status === AWAITING_APPROVAL && role === factory_manager */}
            {actions.canApproveNow && (
              <button
                type="button"
                data-testid="action-approve-order-btn"
                onClick={onOpenApproveModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0a553d]"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>اعتماد الطلب</span>
              </button>
            )}

            {actions.canRequestCorrectionNow && (
              <button
                type="button"
                data-testid="action-request-correction-btn"
                onClick={onOpenCorrectionModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400 bg-orange-50 px-3 py-2 text-xs font-extrabold text-orange-950 hover:bg-orange-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>طلب تصحيح</span>
              </button>
            )}

            {actions.canConfirmPendingPaymentsNow && (
              <button
                type="button"
                data-testid="header-jump-pending-pay-btn"
                onClick={onJumpToPendingPayments}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-100 px-3 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-200"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>دفعة بانتظار التأكيد</span>
              </button>
            )}

            {actions.canOpenRevisionNow && (
              <button
                type="button"
                data-testid="action-open-revision-btn"
                onClick={onOpenRevisionModal}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  darkMode
                    ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                    : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                }`}
              >
                <FileEdit className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>فتح مراجعة جديدة</span>
              </button>
            )}

            {actions.canRecordPaymentNow && (
              <button
                type="button"
                data-testid="action-record-payment-btn"
                onClick={onOpenPaymentModal}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  darkMode
                    ? "border-stone-700 bg-stone-900 hover:border-[#0E6B4E]"
                    : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#0E6B4E]"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5 text-[#0E6B4E]" />
                <span>تسجيل دفعة</span>
              </button>
            )}

            {perms.canViewInternalComments && (
              <button
                type="button"
                data-testid="toggle-internal-comments-btn"
                onClick={onToggleComments}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  commentsOpen
                    ? "border-[#171412] bg-[#171412] text-white dark:border-[#B87A3D] dark:bg-[#B87A3D]"
                    : darkMode
                      ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                      : "border-[#D8CEC0] bg-white hover:border-[#B87A3D]"
                }`}
              >
                <MessageSquareLock className="h-3.5 w-3.5" />
                <span>تعليقات الفريق ({order.internalComments.length})</span>
              </button>
            )}

            {!perms.isExternal && (
              <button
                type="button"
                data-testid="open-import-json-btn"
                onClick={onOpenImportModal}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  darkMode
                    ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                    : "border-[#D8CEC0] bg-white hover:border-[#B87A3D]"
                }`}
              >
                <FileJson className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>استيراد JSON</span>
              </button>
            )}

            <button
              type="button"
              data-testid="print-order-summary-btn"
              onClick={onPrintSummary}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                darkMode
                  ? "border-stone-700 bg-stone-900 hover:border-stone-500"
                  : "border-[#D8CEC0] bg-white hover:border-stone-500"
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>طباعة الملخص</span>
            </button>

            {!perms.isExternal && (
              <Link
                href={buildDocumentsCenterUrl({
                  orderId: order.orderCode,
                  doc: "work_order",
                })}
                data-testid="header-open-documents-center-link"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-3 py-2 text-xs font-extrabold text-[#0E6B4E] transition hover:bg-[#0E6B4E] hover:text-white dark:text-emerald-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>مركز المستندات (09)</span>
              </Link>
            )}
          </div>
        </div>

        {/* Unified KPI Strip (Single Source of Truth derived from computeOrder360Metrics) */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[11px] font-semibold text-stone-500">جاهزية الأبواب</div>
            <div
              data-testid="header-readiness-kpi"
              className="mt-1 flex items-baseline gap-1.5 text-sm font-black text-[#0E6B4E]"
            >
              <span>
                {metrics.readyDoors} / {metrics.totalDoors}
              </span>
              <span dir="ltr" className="font-mono text-xs">
                ({metrics.readinessPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
              <div
                className="h-full rounded-full bg-[#0E6B4E] transition-all"
                style={{ width: `${Math.min(100, metrics.readinessPct)}%` }}
              />
            </div>
          </div>

          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[11px] font-semibold text-stone-500">البنود والوحدات</div>
            <div className="mt-1 text-sm font-black" data-testid="header-lines-doors-kpi">
              {metrics.totalLines} بنود · {metrics.totalDoors} باباً
            </div>
            <div className="mt-1 text-[10.5px] text-stone-500">
              {order.doorUnits.length === 0
                ? "بانتظار الاعتماد لتوليد معرفات الأبواب"
                : `توقف: ${metrics.heldDoors} · إعادة عمل: ${metrics.reworkDoors}`}
            </div>
          </div>

          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[11px] font-semibold text-stone-500">
              الإجمالي (شامل الضريبة 15%)
            </div>
            <div
              dir="ltr"
              data-testid="header-total-sar"
              className="mt-1 font-mono text-sm font-black"
            >
              {formatSarFromHalala(metrics.totalHalala)}
            </div>
            <div className="mt-0.5 text-[10.5px] text-stone-500">
              ضريبة: {formatSarFromHalala(metrics.vatHalala)}
            </div>
          </div>

          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[11px] font-semibold text-stone-500">المسدد المؤكد</div>
            <div
              dir="ltr"
              data-testid="header-confirmed-paid"
              className="mt-1 font-mono text-sm font-black text-[#0E6B4E]"
            >
              {formatSarFromHalala(metrics.confirmedPaidHalala)}
            </div>
            <div className="mt-0.5 text-[10.5px] text-amber-700 dark:text-amber-400">
              معلق: {formatSarFromHalala(metrics.pendingPaymentsHalala)}
            </div>
          </div>

          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[11px] font-semibold text-stone-500">
              المتبقي المؤكد (غير المسدد)
            </div>
            <div
              dir="ltr"
              data-testid="header-outstanding-balance"
              className="mt-1 font-mono text-sm font-black text-rose-700 dark:text-rose-400"
            >
              {formatSarFromHalala(metrics.outstandingBalanceHalala)}
            </div>
            <div className="mt-0.5 text-[10px] text-stone-500">
              لا يخصم الدفعات المعلقة
            </div>
          </div>

          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[11px] font-semibold text-stone-500">موعد التسليم المخطط</div>
            <div className="mt-1 flex items-center gap-1 text-sm font-black">
              <Clock className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>{formatRiyadhShortDate(order.plannedDeliveryAt)}</span>
            </div>
            <div className="mt-0.5 text-[10.5px] text-stone-500">
              تاريخ الإنشاء: {formatRiyadhShortDate(order.orderCreatedAt)}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Documented Stock Shortage Alert Banner (Never cancels commercial approval!) */}
      {openStockAlerts.length > 0 && (
        <section
          data-testid="stock-shortage-banner"
          className={`rounded-2xl border p-4 shadow-sm ${
            darkMode
              ? "border-amber-700/80 bg-amber-950/60 text-amber-100"
              : "border-amber-400 bg-amber-50/95 text-amber-950"
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-xl bg-amber-200/80 p-2 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-black">
                  <span>تنبيه نقص مخزون موثّق ({openStockAlerts.length})</span>
                  <span className="rounded-full border border-emerald-400 bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900">
                    اعتماد الطلب التجاري سارٍ ولم يُلغَ
                  </span>
                </div>
                {openStockAlerts.map((alert) => (
                  <p key={alert.alertId} className="leading-relaxed">
                    <strong>{alert.materialNameAr}</strong> ({alert.materialCode}): مطلوب{" "}
                    <strong>{alert.requiredQty}</strong> {alert.unitAr} · متاح{" "}
                    <strong>{alert.availableQty}</strong> · عجز{" "}
                    <strong className="text-rose-700 dark:text-rose-300">
                      {alert.shortageQty} {alert.unitAr}
                    </strong>{" "}
                    (الأبواب المتأثرة:{" "}
                    <span dir="ltr" className="font-mono font-bold">
                      {alert.affectedDoorCodes.join(", ")}
                    </span>
                    ). {alert.impactAr}
                  </p>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="open-stock-shortage-modal-btn"
              onClick={onOpenStockAlertModal}
              className="no-print inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-amber-800"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>تفاصيل ومتابعة النقص</span>
            </button>
          </div>
        </section>
      )}

      {/* 3. Interactive Horizontal Lifecycle Timeline */}
      <section
        data-testid="order-lifecycle-timeline"
        className={`rounded-3xl border p-4 shadow-sm ${cardCls}`}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black">
            <PackageCheck className="h-4 w-4 text-[#0E6B4E]" />
            <span>الخط الزمني لدورة حياة الطلب</span>
          </div>
          <span className="text-[11px] text-stone-500">
            اضغط على أي مرحلة لعرض تفاصيل التنفيذ والمسؤول (المراحل القادمة لا تحمل تواريخ مختلقة)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {order.lifecycleStages.map((stage, idx) => {
            const isSelected = selectedStage?.stageCode === stage.stageCode;
            const stateStyle =
              stage.state === "completed"
                ? darkMode
                  ? "border-emerald-700 bg-emerald-950/60 text-emerald-100"
                  : "border-emerald-300 bg-emerald-50/70 text-emerald-950"
                : stage.state === "current"
                  ? darkMode
                    ? "border-[#D19A5E] bg-[#B87A3D]/25 text-amber-50 ring-2 ring-[#D19A5E]/40"
                    : "border-[#B87A3D] bg-[#B87A3D]/15 text-[#171412] ring-2 ring-[#B87A3D]/30"
                  : darkMode
                    ? "border-dashed border-stone-700 bg-stone-900/60 text-stone-300"
                    : "border-dashed border-stone-300 bg-stone-50/70 text-stone-500";

            return (
              <button
                key={stage.stageCode}
                type="button"
                data-testid={`timeline-stage-${stage.stageCode}`}
                onClick={() =>
                  setSelectedStage(isSelected ? null : stage)
                }
                className={`flex flex-col items-start rounded-2xl border p-2.5 text-right transition hover:shadow-sm ${stateStyle} ${
                  isSelected ? "ring-2 ring-[#0E6B4E]" : ""
                }`}
              >
                <div className="flex w-full items-center justify-between text-[10.5px] font-bold">
                  <span className="font-mono opacity-70">{idx + 1}</span>
                  <span>
                    {stage.state === "completed"
                      ? "✓ مكتملة"
                      : stage.state === "current"
                        ? "● الحالية"
                        : "○ قادمة"}
                  </span>
                </div>
                <div className="mt-1 text-xs font-extrabold">{stage.labelAr}</div>
                <div className="mt-1 text-[10px] opacity-80">
                  {stage.occurredAt
                    ? formatRiyadhShortDate(stage.occurredAt)
                    : stage.plannedAt
                      ? `مخطط: ${formatRiyadhShortDate(stage.plannedAt)}`
                      : "لم تتحقق بعد"}
                </div>
              </button>
            );
          })}
        </div>

        {/* Clickable Stage Details Panel */}
        {selectedStage && (
          <div
            data-testid="timeline-stage-details"
            className={`mt-3 rounded-2xl border p-3.5 text-xs ${softBox}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-black">
                تفاصيل مرحلة «{selectedStage.labelAr}» (
                {selectedStage.state === "completed"
                  ? "مكتملة"
                  : selectedStage.state === "current"
                    ? "المرحلة الحالية"
                    : "قادمة — لم تتحقق بعد"}
                )
              </div>
              <button
                type="button"
                onClick={() => setSelectedStage(null)}
                className="text-[11px] font-bold text-stone-500 hover:text-[#171412]"
              >
                إغلاق
              </button>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div>
                <span className="text-stone-500">التوقيت الفعلي: </span>
                <strong>
                  {selectedStage.occurredAt
                    ? formatRiyadhDateTime(selectedStage.occurredAt)
                    : "لم يتحقق بعد"}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">المسؤول: </span>
                <strong>
                  {selectedStage.actorName
                    ? `${selectedStage.actorName}${selectedStage.actorRole ? ` (${selectedStage.actorRole})` : ""}`
                    : "—"}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">التاريخ المخطط: </span>
                <strong>
                  {selectedStage.plannedAt
                    ? formatRiyadhShortDate(selectedStage.plannedAt)
                    : "—"}
                </strong>
              </div>
            </div>
            {selectedStage.notesAr && (
              <p className="mt-2 leading-relaxed text-stone-600 dark:text-stone-300">
                {selectedStage.notesAr}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
