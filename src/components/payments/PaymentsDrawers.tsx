"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  FileText,
  History,
  Maximize2,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import {
  BILLING_PARTY_TYPE_META,
  NON_ZATCA_STATEMENT_DISCLAIMER_AR,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
  PAYMENTS_ROLES,
  RECEIPT_MISSING_MESSAGE_AR,
} from "@/domain/payments/config";
import {
  formatRiyadhDateAr,
  formatRiyadhDateTimeAr,
  formatSarMinor,
  formatSarMinorNumeric,
} from "@/domain/payments/engine";
import type {
  ComputedBillingPartyStatement,
  ComputedOrderFinancials,
  ComputedPaymentLedgerRow,
  FinanceAuditEventDto,
  PaymentsRoleKey,
} from "@/domain/payments/types";

interface PaymentDetailDrawerProps {
  row: ComputedPaymentLedgerRow | null;
  orderFin: ComputedOrderFinancials | null;
  auditEvents: FinanceAuditEventDto[];
  role: PaymentsRoleKey;
  onClose: () => void;
  onOpenConfirm: (paymentId: string) => void;
  onOpenReject: (paymentId: string) => void;
  onOpenAdjustment: (paymentId: string) => void;
  onCancelPending: (paymentId: string) => void;
  onCopyReference: (ref: string) => void;
}

export function PaymentDetailDrawer({
  row,
  orderFin,
  auditEvents,
  role,
  onClose,
  onOpenConfirm,
  onOpenReject,
  onOpenAdjustment,
  onCancelPending,
  onCopyReference,
}: PaymentDetailDrawerProps) {
  const [zoomPct, setZoomPct] = useState(100);
  const [fullScreenReceipt, setFullScreenReceipt] = useState(false);

  useEffect(() => {
    setZoomPct(100);
    setFullScreenReceipt(false);
  }, [row?.payment.paymentId]);

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (fullScreenReceipt) setFullScreenReceipt(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [row, fullScreenReceipt, onClose]);

  if (!row) return null;

  const p = row.payment;
  const perms = PAYMENTS_ROLES[role];
  const statusMeta = PAYMENT_STATUS_META[row.effectiveDisplayStatus];
  const methodMeta = PAYMENT_METHOD_META[p.method];
  const receipt = p.receiptMetadata;
  const hasRealReceipt = Boolean(receipt?.hasFile && receipt?.dataUrl);
  const isPdfReceipt = Boolean(
    hasRealReceipt &&
      (receipt?.mimeType?.includes("pdf") ||
        receipt?.fileName?.toLowerCase().endsWith(".pdf"))
  );

  const relatedAudit = auditEvents.filter(
    (e) => e.paymentId === p.paymentId
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل الدفعة ${p.paymentId}`}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-white text-[#171412] shadow-2xl dark:bg-stone-900 dark:text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="font-mono text-base font-bold text-[#171412] dark:text-stone-100"
              >
                {p.paymentId}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusMeta.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.labelAr}
              </span>
              {methodMeta.isRepCash && (
                <span className="rounded-full border border-amber-400/80 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950 dark:bg-amber-950 dark:text-amber-200">
                  عهدة نقدية مع المندوب
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
              الطلب{" "}
              <Link
                href={`/orders/${p.orderCode}`}
                className="font-mono font-bold text-[#0E6B4E] underline-offset-2 hover:underline"
                dir="ltr"
              >
                {p.orderCode}
              </Link>{" "}
              · الجهة الدافعة: <strong>{row.billingPartyName}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تفاصيل الدفعة"
            className="rounded-xl border border-[#E3D9CB] p-2 text-[#5C534B] hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Amount & Core Metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 dark:border-stone-800 dark:bg-stone-950">
              <div className="text-xs text-[#5C534B] dark:text-stone-400">
                مبلغ الدفعة المسجل
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span
                  dir="ltr"
                  className="font-mono text-2xl font-extrabold text-[#171412] dark:text-white"
                >
                  {formatSarMinorNumeric(p.amountMinor)}
                </span>
                <span className="text-xs font-bold text-[#5C534B]">ر.س (SAR)</span>
              </div>
              <div className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                لا تُضاف ضريبة 15% ثانية على الدفعة — هي تسدد جزءاً من الإجمالي المعتمد الشامل للضريبة.
              </div>
            </div>

            <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 text-xs dark:border-stone-800 dark:bg-stone-950">
              <div className="flex items-center justify-between py-1">
                <span className="text-[#5C534B] dark:text-stone-400">طريقة الدفع:</span>
                <span className="font-bold">{methodMeta.labelAr}</span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-[#5C534B] dark:text-stone-400">مرجع الإيصال/التحويل:</span>
                <button
                  type="button"
                  onClick={() => onCopyReference(p.reference)}
                  className="inline-flex items-center gap-1 font-mono font-bold text-[#0E6B4E] hover:underline"
                  dir="ltr"
                >
                  {p.reference}
                  <Copy className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-[#5C534B] dark:text-stone-400">المندوب / المسجِّل:</span>
                <span className="font-semibold">
                  {p.salesRepName ?? p.recordedBy}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-[#5C534B] dark:text-stone-400">وقت التسجيل:</span>
                <span className="font-mono text-[11px]">
                  {formatRiyadhDateTimeAr(p.recordedAt)}
                </span>
              </div>
            </div>
          </div>

          {/* Decision Status Banner */}
          {p.verificationStatus === "CONFIRMED" && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-4 text-xs text-emerald-950 dark:border-emerald-700/50 dark:bg-emerald-950/30 dark:text-emerald-100">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                تم تأكيد استلام هذه الدفعة لدى المصنع
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <div>
                  المؤكد: <strong>{p.confirmedBy}</strong> ({p.confirmedByRole})
                </div>
                <div>
                  تاريخ التأكيد (الرياض):{" "}
                  <strong className="font-mono">
                    {formatRiyadhDateTimeAr(p.confirmedAt)}
                  </strong>
                </div>
                <div>
                  مرجع التأكيد:{" "}
                  <strong dir="ltr" className="font-mono">
                    {p.confirmationReference ?? "—"}
                  </strong>
                </div>
                <div>
                  صافي الأثر المؤكد:{" "}
                  <strong dir="ltr" className="font-mono">
                    {formatSarMinor(row.netEffectiveConfirmedMinor)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {p.verificationStatus === "REJECTED" && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950 dark:border-rose-700/50 dark:bg-rose-950/30 dark:text-rose-100">
              <div className="flex items-center gap-2 font-bold">
                <Ban className="h-4 w-4 text-rose-600" />
                دفعة مرفوضة (محفوظة في السجل — غير مخصومة من الرصيد)
              </div>
              <p className="mt-1.5">
                <strong>السبب:</strong> {p.rejectionReasonAr}
              </p>
              {p.rejectionNotesAr && (
                <p className="mt-1 text-rose-800 dark:text-rose-200">
                  <strong>ملاحظات:</strong> {p.rejectionNotesAr}
                </p>
              )}
              <div className="mt-2 text-[11px] opacity-85">
                الرافض: {p.rejectedBy} · {formatRiyadhDateTimeAr(p.rejectedAt)} — ملاحظة: رفض الدفعة لا يحوّل الطلب التجاري إلى «مرفوض».
              </div>
            </div>
          )}

          {p.verificationStatus === "PENDING_CONFIRMATION" && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-100">
              <div className="flex items-center gap-2 font-bold">
                <Clock className="h-4 w-4 text-amber-600" />
                بانتظار تحقق وتأكيد استلام المصنع
              </div>
              <p className="mt-1">
                هذه الدفعة غير مخصومة من رصيد الطلب ولا ترفع حجز التسليم حتى يتم التحقق الفعلي وتأكيد استلام المال من المسؤول المخول.
              </p>
            </div>
          )}

          {/* Receipt Preview Panel (Section 9) */}
          <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 dark:border-stone-800 dark:bg-stone-950">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <FileCheck2 className="h-4 w-4 text-[#B87A3D]" />
                معاينة إيصال الدفعة
              </div>
              {hasRealReceipt && !isPdfReceipt && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
                    aria-label="تصغير الإيصال"
                    className="rounded-lg border border-[#E3D9CB] bg-white px-2 py-1 text-xs hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span
                    dir="ltr"
                    className="min-w-11 text-center font-mono text-xs font-bold"
                  >
                    {zoomPct}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomPct((z) => Math.min(200, z + 25))}
                    aria-label="تكبير الإيصال"
                    className="rounded-lg border border-[#E3D9CB] bg-white px-2 py-1 text-xs hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullScreenReceipt(true)}
                    aria-label="عرض الإيصال بالحجم الكامل"
                    className="rounded-lg border border-[#E3D9CB] bg-white px-2 py-1 text-xs hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {hasRealReceipt ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                  <span dir="ltr" className="font-mono">
                    {receipt?.fileName}
                  </span>
                  <span>
                    مرجع الإيصال:{" "}
                    <strong dir="ltr" className="font-mono">
                      {receipt?.receiptReference ?? p.reference}
                    </strong>
                  </span>
                </div>
                <div className="max-h-72 overflow-auto rounded-xl border border-[#E3D9CB] bg-white p-3 text-center dark:border-stone-800 dark:bg-stone-900">
                  {isPdfReceipt ? (
                    <iframe
                      title={`معاينة PDF ${receipt?.fileName ?? p.paymentId}`}
                      src={receipt?.dataUrl ?? ""}
                      className="h-64 w-full rounded-lg border-0"
                    />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={receipt?.dataUrl ?? ""}
                      alt={`إيصال الدفعة ${p.paymentId}`}
                      style={{
                        width: `${zoomPct}%`,
                        maxWidth: "none",
                      }}
                      className="mx-auto rounded-lg transition-all"
                    />
                  )}
                </div>
                {receipt?.noteAr && (
                  <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                    {receipt.noteAr}
                  </p>
                )}
              </div>
            ) : (
              <div
                data-testid="receipt-missing-notice"
                className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6C8B8] bg-white px-4 py-7 text-center dark:border-stone-700 dark:bg-stone-900"
              >
                <FileText className="h-8 w-8 text-[#B87A3D]/60" />
                <p className="mt-2 text-xs font-bold text-[#171412] dark:text-stone-200">
                  {RECEIPT_MISSING_MESSAGE_AR}
                </p>
                <p className="mt-1 max-w-md text-[11px] text-[#5C534B] dark:text-stone-400">
                  لا تُعرض صورة إيصال افتراضية أو عامة مكان الإيصال الأصلي. يُرجى التحقق من وصول المبلغ مباشرة في الصندوق أو كشف الحساب البنكي.
                </p>
              </div>
            )}
          </div>

          {/* Order Financial Context & Down Payment Policy (Section 28) */}
          {orderFin && (
            <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 text-xs dark:border-stone-800 dark:bg-stone-950">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold">أثر الدفعة على حساب الطلب ({orderFin.order.orderCode})</span>
                <Link
                  href={`/orders/${orderFin.order.orderCode}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#0E6B4E] hover:underline"
                >
                  فتح تفاصيل الطلب 360°
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl bg-[#FAF8F5] p-2.5 dark:bg-stone-900">
                  <div className="text-[11px] text-[#5C534B]">الإجمالي المعتمد</div>
                  <div dir="ltr" className="mt-0.5 font-mono font-bold">
                    {formatSarMinor(orderFin.approvedTotalMinor)}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 p-2.5 dark:bg-emerald-950/30">
                  <div className="text-[11px] text-emerald-800 dark:text-emerald-300">المؤكد الصافي</div>
                  <div dir="ltr" className="mt-0.5 font-mono font-bold text-emerald-900 dark:text-emerald-200">
                    {formatSarMinor(orderFin.netConfirmedPaidMinor)}
                  </div>
                </div>
                <div className="rounded-xl bg-rose-50/70 p-2.5 dark:bg-rose-950/30">
                  <div className="text-[11px] text-rose-800 dark:text-rose-300">الرصيد المتبقي</div>
                  <div dir="ltr" className="mt-0.5 font-mono font-bold text-rose-900 dark:text-rose-200">
                    {formatSarMinor(orderFin.unpaidBalanceMinor)}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50/70 p-2.5 dark:bg-amber-950/30">
                  <div className="text-[11px] text-amber-800 dark:text-amber-300">المستحق حالياً</div>
                  <div dir="ltr" className="mt-0.5 font-mono font-bold text-amber-900 dark:text-amber-200">
                    {formatSarMinor(orderFin.currentlyDueMinor)}
                  </div>
                </div>
              </div>

              {orderFin.order.requireConfirmedDownPayment && (
                <div className="mt-3 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">شرط الدفعة المقدمة لإطلاق الإنتاج:</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        orderFin.downPaymentSatisfied
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-amber-100 text-amber-950"
                      }`}
                    >
                      {orderFin.downPaymentSatisfied
                        ? "مستوفٍ للمقدم المؤكد"
                        : `نقص مؤكد: ${formatSarMinor(orderFin.downPaymentShortfallMinor)}`}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-4 text-[11px] text-[#5C534B] dark:text-stone-400">
                    <span>المطلوب: <strong dir="ltr" className="font-mono">{formatSarMinor(orderFin.order.downPaymentRequiredHalala)}</strong></span>
                    <span>المؤكد: <strong dir="ltr" className="font-mono">{formatSarMinor(orderFin.downPaymentConfirmedMinor)}</strong></span>
                    <span>المعلق: <strong dir="ltr" className="font-mono">{formatSarMinor(orderFin.downPaymentPendingMinor)}</strong></span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Allocations & Adjustments History */}
          {row.adjustments.length > 0 && (
            <div className="rounded-2xl border border-indigo-300 bg-indigo-50/70 p-4 text-xs dark:border-indigo-700/50 dark:bg-indigo-950/30">
              <div className="mb-2 flex items-center gap-2 font-bold text-indigo-950 dark:text-indigo-200">
                <RotateCcw className="h-4 w-4" />
                سجل التصحيحات المالية الموثقة ({row.adjustments.length})
              </div>
              <div className="space-y-2">
                {row.adjustments.map((adj) => (
                  <div
                    key={adj.adjustmentId}
                    className="rounded-xl border border-indigo-200 bg-white p-3 dark:border-indigo-800 dark:bg-stone-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span dir="ltr" className="font-mono font-bold text-indigo-900 dark:text-indigo-200">
                        {adj.adjustmentId}
                      </span>
                      <span
                        dir="ltr"
                        className={`font-mono font-bold ${
                          adj.signedAmountMinor < 0 ? "text-rose-700" : "text-emerald-700"
                        }`}
                      >
                        {formatSarMinor(adj.signedAmountMinor)}
                      </span>
                    </div>
                    <p className="mt-1">{adj.reasonAr}</p>
                    <div className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                      اعتماد: {adj.approvedBy} · {formatRiyadhDateTimeAr(adj.createdAt)}
                      {adj.targetOrderCode ? ` · الطلب المرتبط: ${adj.targetOrderCode}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {p.notesAr && (
            <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 text-xs dark:border-stone-800 dark:bg-stone-950">
              <div className="font-bold text-[#5C534B] dark:text-stone-400">
                ملاحظات التسجيل:
              </div>
              <p className="mt-1 leading-relaxed">{p.notesAr}</p>
            </div>
          )}

          {/* Decision Audit Log for this Payment */}
          <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-950">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-bold">
              <History className="h-4 w-4 text-[#B87A3D]" />
              سجل القرارات والتدقيق لهذه الدفعة ({relatedAudit.length})
            </div>
            {relatedAudit.length === 0 ? (
              <p className="text-xs text-[#5C534B]">لا توجد أحداث إضافية مسجلة.</p>
            ) : (
              <div className="space-y-2">
                {relatedAudit.map((ev) => (
                  <div
                    key={ev.eventId}
                    className="rounded-xl border border-[#EFE8DE] bg-[#FAF8F5] p-2.5 text-xs dark:border-stone-800 dark:bg-stone-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold">{ev.actorName} ({ev.actorRole})</span>
                      <span className="font-mono text-[11px] text-[#5C534B]">
                        {formatRiyadhDateTimeAr(ev.occurredAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-[#3F3833] dark:text-stone-300">
                      {ev.reasonAr}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions — Strictly Role-Aware & State-Safe */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex flex-wrap items-center gap-2">
            {p.verificationStatus === "PENDING_CONFIRMATION" && perms.canConfirmPayment && (
              <button
                type="button"
                onClick={() => onOpenConfirm(p.paymentId)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B553E]"
              >
                <ShieldCheck className="h-4 w-4" />
                تأكيد الاستلام
              </button>
            )}
            {p.verificationStatus === "PENDING_CONFIRMATION" && perms.canRejectPayment && (
              <button
                type="button"
                onClick={() => onOpenReject(p.paymentId)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 transition hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <Ban className="h-4 w-4" />
                رفض
              </button>
            )}
            {p.verificationStatus === "PENDING_CONFIRMATION" &&
              perms.canCancelPendingPayment && (
                <button
                  type="button"
                  onClick={() => onCancelPending(p.paymentId)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs font-semibold text-[#5C534B] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                >
                  إلغاء قبل التأكيد
                </button>
              )}
            {/* Confirmed payments NEVER show direct Reject! Only documented financial adjustment! */}
            {p.verificationStatus === "CONFIRMED" && perms.canCreateAdjustment && (
              <button
                type="button"
                data-testid="drawer-adjustment-btn"
                onClick={() => onOpenAdjustment(p.paymentId)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-900 transition hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200"
              >
                <RotateCcw className="h-4 w-4" />
                تصحيح مالي موثق / عكس
              </button>
            )}
            {p.verificationStatus === "PENDING_CONFIRMATION" && !perms.canConfirmPayment && (
              <span className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                <ShieldAlert className="h-4 w-4" />
                تأكيد الاستلام محصور بمسؤول المالية أو مدير المصنع.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-3.5 py-2 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
          >
            إغلاق
          </button>
        </div>
      </div>

      {/* Fullscreen Lightbox for Receipt Image */}
      {fullScreenReceipt && hasRealReceipt && !isPdfReceipt && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setFullScreenReceipt(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-auto rounded-2xl bg-white p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setFullScreenReceipt(false)}
              aria-label="إغلاق التكبير"
              className="absolute top-3 left-3 rounded-lg bg-stone-900 p-2 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receipt?.dataUrl ?? ""}
              alt={`إيصال الدفعة ${p.paymentId} بالحجم الكامل`}
              className="mx-auto max-h-[82vh] w-auto"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PRINTABLE ACCOUNT STATEMENT DRAWER (Section 21 — Connects with Screen 09)
// ============================================================================

interface StatementPrintDrawerProps {
  statement: ComputedBillingPartyStatement | null;
  periodFrom: string;
  periodTo: string;
  onClose: () => void;
}

export function StatementPrintDrawer({
  statement,
  periodFrom,
  periodTo,
  onClose,
}: StatementPrintDrawerProps) {
  useEffect(() => {
    if (!statement) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [statement, onClose]);

  if (!statement) return null;

  const firstOrderCode = statement.responsibleOrders[0]?.order.orderCode ?? "ORD-2026-0042";
  const screen09Url = buildDocumentsCenterUrl({
    orderId: firstOrderCode,
    doc: "account_statement",
    role: "finance_officer",
  });

  const confirmedPayments = statement.payments.filter(
    (r) => r.payment.verificationStatus === "CONFIRMED"
  );
  const pendingPayments = statement.payments.filter(
    (r) => r.payment.verificationStatus === "PENDING_CONFIRMATION"
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`معاينة وطباعة كشف حساب ${statement.party.displayName}`}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0E6B4E]" />
            <span className="text-sm font-bold">
              معاينة طباعة كشف الحساب — {statement.party.displayName}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={screen09Url}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-bold text-[#171412] hover:bg-stone-100"
            >
              فتح في مركز المستندات (09)
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B553E]"
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة محلية (A4)
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق معاينة كشف الحساب"
              className="rounded-lg border border-[#E3D9CB] p-1.5 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="sindean-print-a4 flex-1 space-y-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#171412] pb-4">
            <div>
              <div className="font-display text-lg font-extrabold text-[#171412]">
                مصنع سنديان لأبواب WPC — الرياض
              </div>
              <div className="text-xs text-[#5C534B]">
                كشف حساب تجاري للجهة الملزمة بالسداد (مرجع متابعة التحصيلات)
              </div>
            </div>
            <div className="text-left text-xs">
              <div dir="ltr" className="font-mono font-bold">
                {statement.party.partyId}
              </div>
              <div className="text-[#5C534B]">
                فترة الكشف: {periodFrom || "منذ البداية"} ← {periodTo || "حتى اليوم"}
              </div>
            </div>
          </div>

          {/* Non-ZATCA Legal Clarity Notice */}
          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>{NON_ZATCA_STATEMENT_DISCLAIMER_AR}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3">
              <div className="text-[11px] text-[#5C534B]">الجهة الملزمة بالسداد</div>
              <div className="mt-0.5 text-xs font-bold">{statement.party.displayName}</div>
              <div className="mt-0.5 text-[11px] text-[#5C534B]">
                {BILLING_PARTY_TYPE_META[statement.party.partyType].labelAr}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3">
              <div className="text-[11px] text-[#5C534B]">إجمالي الطلبات المعتمدة</div>
              <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold">
                {formatSarMinor(statement.totalApprovedOrdersMinor)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[11px] text-emerald-800">الدفعات المؤكدة الصافية</div>
              <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold text-emerald-900">
                {formatSarMinor(statement.totalConfirmedPaidMinor)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <div className="text-[11px] text-rose-800">الرصيد غير المسدد</div>
              <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold text-rose-900">
                {formatSarMinor(statement.totalUnpaidBalanceMinor)}
              </div>
            </div>
          </div>

          {/* Orders Table */}
          <div>
            <h4 className="mb-2 text-xs font-bold text-[#171412]">
              الطلبات المسندة مالياً لهذا الحساب ({statement.responsibleOrdersCount})
            </h4>
            <div className="overflow-x-auto rounded-xl border border-[#E3D9CB]">
              <table className="sindean-print-table w-full text-right text-xs">
                <thead className="bg-[#F2EDE6] text-[11px] text-[#5C534B]">
                  <tr>
                    <th className="px-3 py-2">رقم الطلب</th>
                    <th className="px-3 py-2">التاريخ</th>
                    <th className="px-3 py-2">المعتمد</th>
                    <th className="px-3 py-2">المؤكد</th>
                    <th className="px-3 py-2">الرصيد المتبقي</th>
                    <th className="px-3 py-2">المستحق حالياً</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DE]">
                  {statement.responsibleOrders.map((o) => (
                    <tr key={o.order.orderCode}>
                      <td dir="ltr" className="px-3 py-2 text-right font-mono font-bold">
                        {o.order.orderCode}
                      </td>
                      <td className="px-3 py-2">{formatRiyadhDateAr(o.order.createdAt)}</td>
                      <td dir="ltr" className="px-3 py-2 text-right font-mono">
                        {formatSarMinor(o.approvedTotalMinor)}
                      </td>
                      <td dir="ltr" className="px-3 py-2 text-right font-mono text-emerald-800">
                        {formatSarMinor(o.netConfirmedPaidMinor)}
                      </td>
                      <td dir="ltr" className="px-3 py-2 text-right font-mono font-bold text-rose-800">
                        {formatSarMinor(o.unpaidBalanceMinor)}
                      </td>
                      <td dir="ltr" className="px-3 py-2 text-right font-mono">
                        {formatSarMinor(o.currentlyDueMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Confirmed vs Pending Separated Explicitly */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 p-3.5">
              <div className="mb-2 text-xs font-bold text-emerald-900">
                الدفعات المؤكدة الاستلام ({confirmedPayments.length})
              </div>
              {confirmedPayments.length === 0 ? (
                <p className="text-xs text-[#5C534B]">لا توجد دفعات مؤكدة.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {confirmedPayments.map((r) => (
                    <li
                      key={r.payment.paymentId}
                      className="flex items-center justify-between border-b border-emerald-100 pb-1 last:border-0"
                    >
                      <span dir="ltr" className="font-mono text-[11px]">
                        {r.payment.paymentId} · {r.payment.orderCode}
                      </span>
                      <span dir="ltr" className="font-mono font-bold text-emerald-900">
                        {formatSarMinor(r.payment.amountMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-3.5">
              <div className="mb-2 text-xs font-bold text-amber-950">
                الدفعات المعلقة بانتظار التأكيد ({pendingPayments.length}) — غير مخصومة من الرصيد
              </div>
              {pendingPayments.length === 0 ? (
                <p className="text-xs text-[#5C534B]">لا توجد دفعات معلقة.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {pendingPayments.map((r) => (
                    <li
                      key={r.payment.paymentId}
                      className="flex items-center justify-between border-b border-amber-200/70 pb-1 last:border-0"
                    >
                      <span dir="ltr" className="font-mono text-[11px]">
                        {r.payment.paymentId} · {r.payment.orderCode}
                      </span>
                      <span dir="ltr" className="font-mono font-bold text-amber-950">
                        {formatSarMinor(r.payment.amountMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
