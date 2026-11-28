"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Layers,
  MessageSquarePlus,
  PackageCheck,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import {
  PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR,
  PORTAL_ORDER_STATUS_META,
} from "@/domain/portal/config";
import {
  formatPortalDateAr,
  formatPortalDateTimeAr,
  formatPortalSar,
} from "@/domain/portal/engine";
import type {
  PortalOrderDto,
  PortalPermissionsDto,
} from "@/domain/portal/types";
import { PortalOrderProgressBar } from "./PortalVisuals";

interface PortalOrderDetailModalProps {
  order: PortalOrderDto | null;
  permissions: PortalPermissionsDto;
  busyAction: string | null;
  onClose: () => void;
  onRegisterPaymentForOrder: (orderCode: string) => void;
  onCreateTicketForOrder: (orderCode: string) => void;
  onPrepareCorrection: (
    orderCode: string
  ) => Promise<{ configuratorUrl?: string; orderReviewUrl?: string } | null>;
}

const DOOR_STATE_AR: Record<string, { label: string; badge: string }> = {
  READY: {
    label: "جاهز (اجتاز الجودة)",
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
  },
  DELIVERED: {
    label: "تم التسليم",
    badge: "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-700",
  },
  IN_PRODUCTION: {
    label: "قيد التصنيع",
    badge: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
  },
  PACKAGING_PENDING_QC: {
    label: "التغليف (بانتظار فحص الجودة)",
    badge: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800",
  },
  QUALITY_CHECK: {
    label: "قيد فحص الجودة",
    badge: "bg-teal-50 text-teal-900 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800",
  },
  ON_HOLD: {
    label: "موقوف مؤقتاً للمتابعة",
    badge: "bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800",
  },
  REWORK: {
    label: "إعادة عمل لتحقيق الجودة",
    badge: "bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800",
  },
  NOT_STARTED: {
    label: "بانتظار بدء التصنيع",
    badge: "bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700",
  },
};

export function PortalOrderDetailModal({
  order,
  permissions,
  busyAction,
  onClose,
  onRegisterPaymentForOrder,
  onCreateTicketForOrder,
  onPrepareCorrection,
}: PortalOrderDetailModalProps) {
  const [preparedCorrectionLinks, setPreparedCorrectionLinks] = useState<{
    configuratorUrl?: string;
    orderReviewUrl?: string;
  } | null>(null);

  useEffect(() => {
    setPreparedCorrectionLinks(null);
  }, [order?.orderId]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [order, onClose]);

  if (!order) return null;

  const statusMeta =
    PORTAL_ORDER_STATUS_META[order.orderStatus] ??
    PORTAL_ORDER_STATUS_META.IN_PRODUCTION;

  const statementDocUrl =
    order.isCurrentAccountBillingParty &&
    (order.approvedTotalMinor ?? 0) > 0
      ? buildDocumentsCenterUrl({
          orderId: order.orderId,
          doc: "account_statement",
        })
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-order-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-stone-sand bg-stone-alabaster shadow-2xl dark:border-stone-700 dark:bg-stone-950 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-sand bg-white px-5 py-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="portal-order-modal-title"
                dir="ltr"
                className="font-mono text-lg font-bold text-oak-ink dark:text-stone-100"
              >
                {order.orderId}
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                {order.statusLabelAr}
              </span>
              {order.revisions.length > 0 ? (
                <span
                  dir="ltr"
                  className="rounded-full border border-stone-sand bg-stone-warm px-2 py-0.5 font-mono text-[11px] font-medium text-oak-muted dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                >
                  {order.specVersion}
                </span>
              ) : null}
            </div>
            <p className="truncate text-sm font-semibold text-oak-ink dark:text-stone-100">
              {order.projectName}
            </p>
            <p className="text-xs text-oak-muted dark:text-stone-400">
              {order.customerName} · {order.city} · تاريخ الطلب:{" "}
              {formatPortalDateAr(order.createdAt)} · آخر تحديث:{" "}
              {formatPortalDateTimeAr(order.latestEventAt)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تفاصيل الطلب"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-stone-sand bg-stone-alabaster text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content with safe bottom padding */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 pb-24 sm:pb-6">
          {/* Friendly Status Banner */}
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <p className="text-sm font-medium leading-relaxed text-emerald-950 dark:text-emerald-200">
              {order.friendlyStatusMessageAr}
            </p>
          </div>

          {/* Ready & Unpaid Delivery Conditions Notice (Scenario 16) */}
          {order.deliveryConditionNoticeAr ? (
            <div className="flex items-start gap-3 rounded-2xl border border-orange-300 bg-orange-50 p-4 text-orange-950 dark:border-orange-800/70 dark:bg-orange-950/35 dark:text-orange-200">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-orange-600 dark:text-orange-400" />
              <div className="space-y-1 text-xs leading-relaxed">
                <p className="font-bold">تنبيه شروط التسليم</p>
                <p>{order.deliveryConditionNoticeAr}</p>
                <p className="text-[11px] opacity-85">
                  لا يُعد الطلب مسلّماً فعلياً قبل استكمال السداد وإصدار وتوثيق التسليم الميداني.
                </p>
              </div>
            </div>
          ) : null}

          {/* Dedicated Correction Panel for ORD-2026-0039 (Section 20 & Scenario 5) */}
          {order.correctionDetails ? (
            <div className="space-y-4 rounded-2xl border-2 border-amber-400/90 bg-amber-50/80 p-4 dark:border-amber-700 dark:bg-amber-950/30">
              <div className="flex items-start gap-3">
                <Wrench className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                    عناصر مطلوب تصحيحها قبل الاعتماد ({order.orderId})
                  </h3>
                  <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                    {order.correctionDetails.reviewerNoteAr}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {order.correctionDetails.items.map((item) => (
                  <div
                    key={item.itemId}
                    className="rounded-xl border border-amber-300/80 bg-white/90 p-3 dark:border-amber-800/60 dark:bg-stone-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-oak-ink dark:text-stone-100">
                        {item.titleAr}
                      </span>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                        {item.lineRef}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-oak-muted dark:text-stone-400">
                      {item.detailAr}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-amber-300/70 bg-white/70 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-900 dark:bg-stone-900/60 dark:text-amber-200">
                {order.correctionDetails.isPostApproval
                  ? "هذا الطلب معتمد سابقاً — أي تعديل هندسي يخضع حصراً لمسار مراجعة ما بعد الاعتماد (ECM) ولا يُعدّل كمسودة عادية."
                  : "ملاحظة المسار: هذا الطلب لم يُعتمد بعد، لذا يمكنك استكمال التصحيح في معالج التكوين أو شاشة المراجعة دون تجاوز آلية الاعتماد."}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busyAction === "PREPARE_CONFIGURATOR_HANDOFF"}
                  onClick={async () => {
                    const res = await onPrepareCorrection(order.orderId);
                    if (res) setPreparedCorrectionLinks(res);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-60"
                >
                  <Wrench className="h-4 w-4" />
                  {busyAction === "PREPARE_CONFIGURATOR_HANDOFF"
                    ? "جارٍ تجهيز سياق التصحيح..."
                    : "تجهيز استكمال التصحيح"}
                </button>

                {preparedCorrectionLinks?.configuratorUrl ? (
                  <>
                    <Link
                      href={preparedCorrectionLinks.configuratorUrl}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-industrial px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800"
                    >
                      فتح في معالج تكوين الأبواب
                      <ArrowUpLeft className="h-4 w-4" />
                    </Link>
                    {preparedCorrectionLinks.orderReviewUrl ? (
                      <Link
                        href={preparedCorrectionLinks.orderReviewUrl}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-4 py-2.5 text-sm font-semibold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        فتح مراجعة الطلب
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Two-column Desktop Layout */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Right/Main column: Manufacturing Progress + Dates + Door Units */}
            <div className="space-y-5 lg:col-span-7">
              {/* Readiness Progress Card */}
              <div className="space-y-3 rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                    <PackageCheck className="h-4 w-4 text-emerald-industrial dark:text-emerald-400" />
                    تقدم تصنيع الأبواب
                  </h3>
                  <span className="text-xs text-oak-muted dark:text-stone-400">
                    {order.progress.totalDoors} باباً
                  </span>
                </div>

                <PortalOrderProgressBar progress={order.progress} />

                <p className="text-[11px] leading-relaxed text-oak-muted dark:text-stone-400">
                  تُحسب نسبة الجاهزية حصراً من الأبواب التي اجتازت فحص الجودة النهائي
                  ولا تشمل الأبواب التي ما زالت في التغليف أو إعادة العمل.
                </p>

                {/* Models & Finishes Summary */}
                <div className="grid grid-cols-1 gap-2 border-t border-stone-sand/80 pt-3 text-xs dark:border-stone-800 sm:grid-cols-2">
                  <div>
                    <span className="text-oak-muted dark:text-stone-400">
                      الموديلات:
                    </span>{" "}
                    <span className="font-semibold text-oak-ink dark:text-stone-100">
                      {order.modelsSummaryAr.join("، ") || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-oak-muted dark:text-stone-400">
                      التشطيبات:
                    </span>{" "}
                    <span className="font-semibold text-oak-ink dark:text-stone-100">
                      {order.finishesSummaryAr.join("، ") || "—"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Expected Dates Card (Honest Separation: Expected Ready vs Expected Delivery vs Confirmed) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-stone-sand bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
                  <div className="flex items-center gap-2 text-xs text-oak-muted dark:text-stone-400">
                    <Calendar className="h-4 w-4 text-bronze-500" />
                    موعد الجاهزية المتوقع
                  </div>
                  <p className="mt-1 text-sm font-bold text-oak-ink dark:text-stone-100">
                    {order.expectedReadyAt
                      ? formatPortalDateAr(order.expectedReadyAt)
                      : "الموعد المتوقع قيد التحديث."}
                  </p>
                  <p className="mt-0.5 text-[11px] text-oak-muted dark:text-stone-400">
                    تقدير تشغيلي قابل للتحديث حسب سير التصنيع
                  </p>
                </div>

                <div className="rounded-2xl border border-stone-sand bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
                  <div className="flex items-center gap-2 text-xs text-oak-muted dark:text-stone-400">
                    <Clock className="h-4 w-4 text-emerald-industrial dark:text-emerald-400" />
                    {order.confirmedDeliveryAt
                      ? "تاريخ التسليم الموثق"
                      : "موعد التسليم المتوقع"}
                  </div>
                  <p className="mt-1 text-sm font-bold text-oak-ink dark:text-stone-100">
                    {order.confirmedDeliveryAt
                      ? formatPortalDateAr(order.confirmedDeliveryAt)
                      : order.expectedDeliveryAt
                        ? formatPortalDateAr(order.expectedDeliveryAt)
                        : "يُحدد بعد تحقق الجاهزية والسداد"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-oak-muted dark:text-stone-400">
                    {order.confirmedDeliveryAt
                      ? "مؤكد بسند استلام موثق"
                      : "غير مؤكد حتى اكتمال شروط الجاهزية والسداد"}
                  </p>
                </div>
              </div>

              {/* Sanitized Door Units List (Zero internal worker names or BOM!) */}
              <div className="space-y-3 rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                    <Layers className="h-4 w-4 text-bronze-500" />
                    وحدات الأبواب ({order.doorUnits.length})
                  </h3>
                  {order.revisions.length > 0 ? (
                    <span className="text-[11px] text-oak-muted dark:text-stone-400">
                      المراجعات: {order.revisions.join(" ← ")}
                    </span>
                  ) : null}
                </div>

                <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                  {order.doorUnits.map((unit) => {
                    const st =
                      DOOR_STATE_AR[unit.productionState] ??
                      DOOR_STATE_AR.IN_PRODUCTION!;
                    return (
                      <div
                        key={unit.doorId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-stone-sand/80 bg-stone-alabaster/70 px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-950/60"
                      >
                        <div className="min-w-0">
                          <div
                            dir="ltr"
                            className="font-mono font-bold text-oak-ink dark:text-stone-100"
                          >
                            {unit.doorId}
                          </div>
                          <div className="truncate text-[11px] text-oak-muted dark:text-stone-400">
                            {unit.modelId} · {unit.finishNameAr} ·{" "}
                            <span dir="ltr" className="font-mono">
                              {unit.widthMm}×{unit.heightMm}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.badge}`}
                        >
                          {st.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Left/Side column: Documented Timeline + Financial Summary + Actions */}
            <div className="space-y-5 lg:col-span-5">
              {/* Documented Lifecycle Timeline */}
              <div className="space-y-3 rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                <h3 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                  مسار الطلب الموثّق
                </h3>
                <ol className="space-y-3">
                  {order.timeline.map((step) => (
                    <li key={step.stepKey} className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                          step.completed
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : step.active
                              ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                              : "border-stone-300 bg-stone-100 text-stone-400 dark:border-stone-700 dark:bg-stone-800"
                        }`}
                      >
                        {step.completed ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          "•"
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span
                            className={`text-xs font-bold ${
                              step.completed || step.active
                                ? "text-oak-ink dark:text-stone-100"
                                : "text-oak-muted/70 dark:text-stone-500"
                            }`}
                          >
                            {step.labelAr}
                          </span>
                          {step.occurredAt ? (
                            <span className="text-[10px] text-oak-muted dark:text-stone-400">
                              {formatPortalDateAr(step.occurredAt)}
                            </span>
                          ) : null}
                        </div>
                        {step.noteAr ? (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-oak-muted dark:text-stone-400">
                            {step.noteAr}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Financial Summary Card (Strictly respecting billing party rules!) */}
              <div className="space-y-3 rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                  <CreditCard className="h-4 w-4 text-emerald-industrial dark:text-emerald-400" />
                  ملخص السداد للطلب
                </h3>

                {order.canViewFinancials && (order.approvedTotalMinor ?? 0) > 0 ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-oak-muted dark:text-stone-400">
                        الجهة الملزمة بالسداد
                      </span>
                      <span className="font-semibold text-oak-ink dark:text-stone-100">
                        {order.billingPartyName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-oak-muted dark:text-stone-400">
                        الإجمالي المعتمد (شامل الضريبة)
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono font-bold text-oak-ink dark:text-stone-100"
                      >
                        {formatPortalSar(order.approvedTotalMinor ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-oak-muted dark:text-stone-400">
                        المدفوع المؤكد
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono font-bold text-emerald-industrial dark:text-emerald-400"
                      >
                        {formatPortalSar(order.confirmedPaidMinor ?? 0)}
                      </span>
                    </div>
                    {(order.pendingPaidMinor ?? 0) > 0 ? (
                      <div className="flex items-center justify-between rounded-xl bg-amber-50 px-2.5 py-1.5 dark:bg-amber-950/35">
                        <span className="font-medium text-amber-900 dark:text-amber-200">
                          دفعات بانتظار التأكيد (منفصلة)
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono font-bold text-amber-800 dark:text-amber-300"
                        >
                          {formatPortalSar(order.pendingPaidMinor ?? 0)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between border-t border-stone-sand pt-2 dark:border-stone-800">
                      <span className="font-bold text-oak-ink dark:text-stone-100">
                        الرصيد المتبقي للسداد
                      </span>
                      <span
                        dir="ltr"
                        className={`font-mono text-sm font-bold ${
                          (order.unpaidBalanceMinor ?? 0) > 0
                            ? "text-bronze-600 dark:text-bronze-400"
                            : "text-emerald-industrial dark:text-emerald-400"
                        }`}
                      >
                        {formatPortalSar(order.unpaidBalanceMinor ?? 0)}
                      </span>
                    </div>
                    {!order.isCurrentAccountBillingParty ? (
                      <p className="rounded-xl bg-stone-warm/70 p-2.5 text-[11px] leading-relaxed text-oak-muted dark:bg-stone-800 dark:text-stone-300">
                        ملاحظة: الالتزام المالي لهذا الطلب مسجّل مباشرةً على حساب
                        العميل ({order.billingPartyName}) ولا يُكرَّر ضمن كشف ذمم الموزع.
                      </p>
                    ) : null}
                  </div>
                ) : order.orderStatus === "CORRECTION_REQUIRED" ? (
                  <p className="text-xs leading-relaxed text-oak-muted dark:text-stone-400">
                    لا يترتب رصيد مالي معتمد قبل استكمال التصحيح واعتماد الطلب رسمياً.
                  </p>
                ) : (
                  <div className="flex items-start gap-2 rounded-xl bg-stone-warm/70 p-3 text-xs leading-relaxed text-oak-muted dark:bg-stone-800 dark:text-stone-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-bronze-500" />
                    <span>
                      الالتزام المالي لهذا الطلب مرتبط بحساب الموزع المعتمد ولا
                      يترتب على حسابك رصيد مباشر للمصنع.
                    </span>
                  </div>
                )}

                {/* Contextual Order Actions */}
                <div className="flex flex-col gap-2 pt-2">
                  {permissions.canRegisterPayment &&
                  order.isCurrentAccountBillingParty &&
                  (order.unpaidBalanceMinor ?? 0) > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRegisterPaymentForOrder(order.orderId);
                      }}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-industrial px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800"
                    >
                      <CreditCard className="h-4 w-4" />
                      تسجيل دفعة على هذا الطلب
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCreateTicketForOrder(order.orderId);
                    }}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-stone-sand bg-stone-alabaster px-4 py-2.5 text-sm font-semibold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    <MessageSquarePlus className="h-4 w-4 text-bronze-500" />
                    تقديم ملاحظة أو شكوى على الطلب
                  </button>

                  {statementDocUrl ? (
                    <div className="space-y-1">
                      <Link
                        href={statementDocUrl}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-stone-sand bg-white px-4 py-2.5 text-xs font-semibold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                      >
                        <FileText className="h-4 w-4 text-emerald-industrial" />
                        استعراض مستند كشف الحساب التجاري
                      </Link>
                      <p className="text-[10px] leading-relaxed text-oak-muted dark:text-stone-400">
                        {PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
