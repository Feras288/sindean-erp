"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  MessageSquare,
  PlusCircle,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  ADJUSTMENT_TYPE_META,
  NO_VERIFIED_WHATSAPP_MESSAGE_AR,
  PAYMENT_METHOD_META,
  REJECTION_REASON_OPTIONS,
} from "@/domain/payments/config";
import {
  buildDefaultWhatsAppReminderText,
  buildWhatsAppLaunchUrl,
  checkReminderCooldown,
  formatRiyadhDateTimeAr,
  formatSarMinor,
  parseSarToMinor,
  validatePaymentsImportJson,
} from "@/domain/payments/engine";
import type {
  ComputedOrderFinancials,
  ComputedPaymentLedgerRow,
  FinanceCollectionReminderDto,
  FinanceSystemConfigDto,
  PaymentAdjustmentType,
  PaymentMethodKey,
  PaymentReceiptMetadata,
  PaymentRejectionReasonCode,
  ReminderActionStatus,
} from "@/domain/payments/types";

// ============================================================================
// 1. CONFIRM PAYMENT RECEIPT MODAL (Sections 10 & 11)
// ============================================================================

interface ConfirmPaymentModalProps {
  row: ComputedPaymentLedgerRow | null;
  orderFin: ComputedOrderFinancials | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (params: {
    paymentId: string;
    verificationAcknowledged: boolean;
    confirmationReference: string;
    notesAr: string;
  }) => Promise<void>;
}

export function ConfirmPaymentModal({
  row,
  orderFin,
  busy,
  onClose,
  onConfirm,
}: ConfirmPaymentModalProps) {
  const [ack, setAck] = useState(false);
  const [confRef, setConfRef] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [errorAr, setErrorAr] = useState<string | null>(null);
  const submitGuardRef = useRef(false);

  useEffect(() => {
    setAck(false);
    setConfRef("");
    setNotesAr("");
    setErrorAr(null);
    submitGuardRef.current = false;
  }, [row?.payment.paymentId]);

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [row, onClose]);

  if (!row) return null;

  const p = row.payment;
  const projectedUnpaid = orderFin
    ? Math.max(0, orderFin.unpaidBalanceMinor - p.amountMinor)
    : 0;
  const willSatisfyFullPayment =
    orderFin &&
    orderFin.order.allDoorsReady &&
    orderFin.order.allQcPassed &&
    projectedUnpaid === 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitGuardRef.current || busy) return;
    if (!ack) {
      setErrorAr(
        "يجب الإقرار بالتحقق الفعلي من استلام المبلغ لدى المصنع قبل تنفيذ التأكيد."
      );
      return;
    }
    setErrorAr(null);
    submitGuardRef.current = true;
    try {
      await onConfirm({
        paymentId: p.paymentId,
        verificationAcknowledged: ack,
        confirmationReference: confRef.trim(),
        notesAr: notesAr.trim(),
      });
    } finally {
      submitGuardRef.current = false;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تأكيد استلام الدفعة"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0E6B4E]">
            <ShieldCheck className="h-4 w-4" />
            تأكيد استلام الدفعة المالية
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B] hover:bg-stone-200/70 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-950">
            <div>
              <span className="text-[#5C534B]">رقم الدفعة:</span>
              <div dir="ltr" className="font-mono font-bold">
                {p.paymentId}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">رقم الطلب:</span>
              <div dir="ltr" className="font-mono font-bold">
                {p.orderCode}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">الجهة الدافعة:</span>
              <div className="font-bold">{row.billingPartyName}</div>
            </div>
            <div>
              <span className="text-[#5C534B]">المبلغ:</span>
              <div dir="ltr" className="font-mono text-sm font-extrabold text-[#0E6B4E]">
                {formatSarMinor(p.amountMinor)}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">طريقة الدفع:</span>
              <div className="font-semibold">
                {PAYMENT_METHOD_META[p.method].labelAr}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">المندوب / المسجِّل:</span>
              <div className="font-semibold">
                {p.salesRepName ?? p.recordedBy}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">تاريخ التسجيل:</span>
              <div className="font-mono text-[11px]">
                {formatRiyadhDateTimeAr(p.recordedAt)}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">معلومات الإيصال:</span>
              <div className="font-semibold">
                {p.receiptMetadata?.hasFile
                  ? `مرفق (${p.receiptMetadata.fileName})`
                  : `مرجع: ${p.reference} (بلا صورة مرفقة)`}
              </div>
            </div>
          </div>

          {orderFin && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100">
              <div className="font-bold">الأثر المالي المتوقع بعد التأكيد:</div>
              <div className="mt-1 flex flex-wrap gap-4">
                <span>
                  الرصيد المتبقي الحالي:{" "}
                  <strong dir="ltr" className="font-mono">
                    {formatSarMinor(orderFin.unpaidBalanceMinor)}
                  </strong>
                </span>
                <span>
                  الرصيد بعد التأكيد:{" "}
                  <strong dir="ltr" className="font-mono text-[#0E6B4E]">
                    {formatSarMinor(projectedUnpaid)}
                  </strong>
                </span>
              </div>
              {willSatisfyFullPayment && (
                <p className="mt-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                  ملاحظة: سيصبح الطلب {p.orderCode} مستوفياً لشرط السداد الكامل وأهلية التسليم (دون إصدار إذن التسليم تلقائياً).
                </p>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block font-bold">
              مرجع تأكيد الاستلام (سند قبض / مطابقة بنكية — اختياري)
            </label>
            <input
              type="text"
              dir="ltr"
              value={confRef}
              onChange={(e) => setConfRef(e.target.value)}
              placeholder="FIN-CONF-2026-XXXX"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-bold">ملاحظات التحقق (اختياري)</label>
            <input
              type="text"
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="تمت المطابقة مع كشف الحساب البنكي أو تسليم العهدة للصندوق..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-700/50 dark:bg-amber-950/30">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => {
                setAck(e.target.checked);
                if (e.target.checked) setErrorAr(null);
              }}
              data-testid="confirm-payment-ack-checkbox"
              className="mt-0.5 h-4 w-4 accent-[#0E6B4E]"
            />
            <span className="leading-relaxed font-semibold text-amber-950 dark:text-amber-100">
              أقرّ بصفتي المخوّل مالياً أنني تحققت من استلام المبلغ فعلياً في حساب أو خزينة المصنع (وجود صورة الإيصال وحده لا يكفي للتأكيد).
            </span>
          </label>

          {errorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-rose-800">
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="confirm-payment-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy ? "جارٍ التأكيد..." : "تأكيد الاستلام نهائياً"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 2. REJECT PENDING PAYMENT MODAL (Section 12 — Mandatory Reason)
// ============================================================================

interface RejectPaymentModalProps {
  row: ComputedPaymentLedgerRow | null;
  busy: boolean;
  onClose: () => void;
  onReject: (params: {
    paymentId: string;
    reasonCode: PaymentRejectionReasonCode;
    otherReasonAr: string;
    notesAr: string;
  }) => Promise<void>;
}

export function RejectPaymentModal({
  row,
  busy,
  onClose,
  onReject,
}: RejectPaymentModalProps) {
  const [reasonCode, setReasonCode] = useState<PaymentRejectionReasonCode | "">("");
  const [otherReasonAr, setOtherReasonAr] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [errorAr, setErrorAr] = useState<string | null>(null);

  useEffect(() => {
    setReasonCode("");
    setOtherReasonAr("");
    setNotesAr("");
    setErrorAr(null);
  }, [row?.payment.paymentId]);

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [row, onClose]);

  if (!row) return null;

  const p = row.payment;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonCode) {
      setErrorAr("سبب الرفض إلزامي — لا يُسمح برفض دفعة دون اختيار السبب.");
      return;
    }
    if (reasonCode === "OTHER" && otherReasonAr.trim().length < 4) {
      setErrorAr("عند اختيار «سبب آخر»، يرجى كتابة شرح واضح للسبب.");
      return;
    }
    setErrorAr(null);
    await onReject({
      paymentId: p.paymentId,
      reasonCode,
      otherReasonAr: otherReasonAr.trim(),
      notesAr: notesAr.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="رفض الدفعة المعلقة"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-5 py-3.5 dark:border-rose-900/60 dark:bg-rose-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-rose-900 dark:text-rose-200">
            <Ban className="h-4 w-4" />
            رفض الدفعة المعلقة ({p.paymentId})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-950">
            <div className="flex flex-wrap justify-between gap-2">
              <span>
                الطلب: <strong dir="ltr" className="font-mono">{p.orderCode}</strong>
              </span>
              <span>
                المبلغ:{" "}
                <strong dir="ltr" className="font-mono text-rose-800 dark:text-rose-300">
                  {formatSarMinor(p.amountMinor)}
                </strong>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#5C534B] dark:text-stone-400">
              أثر القرار: ستخرج الدفعة من قائمة الانتظار وتبقى محفوظة في السجل التاريخي بحالة «مرفوضة»، ولن تُخصم من الرصيد، ولن تتغير حالة الطلب التجاري إلى «مرفوض».
            </p>
          </div>

          <div>
            <label className="mb-1 block font-bold">
              سبب الرفض <span className="text-rose-600">*</span>
            </label>
            <select
              value={reasonCode}
              onChange={(e) => {
                setReasonCode(e.target.value as PaymentRejectionReasonCode | "");
                setErrorAr(null);
              }}
              data-testid="reject-reason-select"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold focus:border-rose-500 focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="">— اختر سبب الرفض الإلزامي —</option>
              {REJECTION_REASON_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.labelAr}
                </option>
              ))}
            </select>
          </div>

          {reasonCode === "OTHER" && (
            <div>
              <label className="mb-1 block font-bold">
                توضيح السبب الآخر <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={otherReasonAr}
                onChange={(e) => setOtherReasonAr(e.target.value)}
                placeholder="اكتب السبب الموثق لرفض هذه الدفعة..."
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-rose-500 focus:outline-none dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-bold">ملاحظات إضافية (اختياري)</label>
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="توجيهات للمندوب أو العميل لمعالجة الإيصال..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-rose-500 focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          {errorAr && (
            <div
              data-testid="reject-validation-error"
              className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800"
            >
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="reject-payment-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50"
          >
            <Ban className="h-4 w-4" />
            {busy ? "جارٍ الرفض..." : "تأكيد رفض الدفعة"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 3. RECORD NEW PAYMENT MODAL (Section 14 — FileReader + Duplicate Ref Warning)
// ============================================================================

interface RecordPaymentModalProps {
  open: boolean;
  defaultOrderCode: string | null;
  orders: ComputedOrderFinancials[];
  existingReferences: Set<string>;
  isSalesRep: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: {
    orderCode: string;
    amountMinor: number;
    method: PaymentMethodKey;
    reference: string;
    paidAt: string;
    notesAr: string;
    receiptMetadata: PaymentReceiptMetadata | null;
    idempotencyKey: string;
  }) => Promise<void>;
}

export function RecordPaymentModal({
  open,
  defaultOrderCode,
  orders,
  existingReferences,
  isSalesRep,
  busy,
  onClose,
  onSubmit,
}: RecordPaymentModalProps) {
  const [orderCode, setOrderCode] = useState(
    defaultOrderCode ?? orders[0]?.order.orderCode ?? ""
  );
  const [amountSar, setAmountSar] = useState("");
  const [method, setMethod] = useState<PaymentMethodKey>(
    isSalesRep ? "CASH_WITH_REP" : "BANK_TRANSFER"
  );
  const [reference, setReference] = useState("");
  const [paidDate, setPaidDate] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [receipt, setReceipt] = useState<PaymentReceiptMetadata | null>(null);
  const [errorAr, setErrorAr] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>("");

  useEffect(() => {
    if (!open) return;
    const targetOrder = defaultOrderCode ?? orders[0]?.order.orderCode ?? "";
    setOrderCode(targetOrder);
    setAmountSar("");
    setMethod(isSalesRep ? "CASH_WITH_REP" : "BANK_TRANSFER");
    setReference("");
    setPaidDate(new Date().toISOString().slice(0, 10));
    setNotesAr("");
    setReceipt(null);
    setErrorAr(null);
    idempotencyKeyRef.current = `REC-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  }, [open, defaultOrderCode, orders, isSalesRep]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.order.orderCode === orderCode) ?? null,
    [orders, orderCode]
  );

  if (!open) return null;

  const duplicateRefWarning =
    reference.trim().length > 0 && existingReferences.has(reference.trim());

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setReceipt(null);
      return;
    }
    if (file.size > 2_500_000) {
      setErrorAr("حجم ملف الإيصال يتجاوز 2.5 ميجابايت.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      setReceipt({
        hasFile: Boolean(dataUrl),
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
        dataUrl,
        receiptReference: reference.trim() || null,
        uploadedAt: new Date().toISOString(),
        noteAr: "ملف إيصال محلي مرفق أثناء تسجيل الدفعة.",
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderCode) {
      setErrorAr("يرجى اختيار رقم الطلب.");
      return;
    }
    const parsed = parseSarToMinor(amountSar);
    if (!parsed.ok) {
      setErrorAr(parsed.errorAr ?? "مبلغ غير صالح.");
      return;
    }
    setErrorAr(null);
    await onSubmit({
      orderCode,
      amountMinor: parsed.minor,
      method,
      reference: reference.trim(),
      paidAt: paidDate ? new Date(`${paidDate}T12:00:00+03:00`).toISOString() : new Date().toISOString(),
      notesAr: notesAr.trim(),
      receiptMetadata: receipt,
      idempotencyKey: idempotencyKeyRef.current,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل دفعة جديدة"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2 text-sm font-bold">
            <PlusCircle className="h-4 w-4 text-[#0E6B4E]" />
            تسجيل دفعة مالية جديدة
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B] hover:bg-stone-200/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          <div>
            <label className="mb-1 block font-bold">رقم الطلب *</label>
            <select
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              data-testid="record-order-select"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            >
              {orders.map((o) => (
                <option key={o.order.orderCode} value={o.order.orderCode}>
                  {o.order.orderCode} — {o.billingParty?.displayName ?? o.order.customerName} (متبقي:{" "}
                  {formatSarMinor(o.unpaidBalanceMinor)})
                </option>
              ))}
            </select>
          </div>

          {selectedOrder && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-[11px] dark:border-stone-800 dark:bg-stone-950">
              <span>
                الجهة الملزمة بالسداد:{" "}
                <strong>{selectedOrder.billingParty?.displayName}</strong>
              </span>
              <button
                type="button"
                onClick={() =>
                  setAmountSar(
                    (selectedOrder.unpaidBalanceMinor / 100).toFixed(2)
                  )
                }
                className="font-bold text-[#0E6B4E] hover:underline"
              >
                تعبئة كامل الرصيد المتبقي ({formatSarMinor(selectedOrder.unpaidBalanceMinor)})
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold">مبلغ الدفعة (ر.س) *</label>
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={amountSar}
                onChange={(e) => setAmountSar(e.target.value)}
                data-testid="record-amount-input"
                placeholder="3000.00"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">طريقة الدفع *</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethodKey)}
                data-testid="record-method-select"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
              >
                {(Object.keys(PAYMENT_METHOD_META) as PaymentMethodKey[]).map(
                  (mk) => (
                    <option key={mk} value={mk}>
                      {PAYMENT_METHOD_META[mk].labelAr}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
            <strong>سياسة التحقق:</strong>{" "}
            {PAYMENT_METHOD_META[method].defaultRequiresReceiptHintAr}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold">رقم المرجع / السند</label>
              <input
                type="text"
                dir="ltr"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                data-testid="record-reference-input"
                placeholder="RJ-2026-XXXXXX"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">تاريخ الدفع</label>
              <input
                type="date"
                dir="ltr"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          {duplicateRefWarning && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 font-semibold text-amber-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              تنبيه: رقم المرجع ({reference.trim()}) مسجل مسبقاً في دفعة أخرى — تأكد من عدم تكرار التسجيل.
            </div>
          )}

          <div>
            <label className="mb-1 block font-bold">
              إرفاق صورة إيصال أو PDF (اختياري — عبر FileReader)
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileChange}
              className="w-full rounded-xl border border-dashed border-[#D6C8B8] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
            {receipt?.hasFile && (
              <p className="mt-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                تم تجهيز المرفق: {receipt.fileName}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block font-bold">ملاحظات</label>
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="أي تفاصيل إضافية حول استلام المبلغ أو الحساب المحوّل منه..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          {errorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="record-payment-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
          >
            <PlusCircle className="h-4 w-4" />
            {busy ? "جارٍ التسجيل..." : "تسجيل الدفعة"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 4. DOCUMENTED FINANCIAL ADJUSTMENT MODAL (Section 13 / Scenario 17)
// ============================================================================

interface AdjustmentModalProps {
  row: ComputedPaymentLedgerRow | null;
  orders: ComputedOrderFinancials[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: {
    originalPaymentId: string;
    adjustmentType: PaymentAdjustmentType;
    amountMinor: number;
    targetOrderCode: string | null;
    reasonAr: string;
    notesAr: string;
  }) => Promise<void>;
}

export function AdjustmentModal({
  row,
  orders,
  busy,
  onClose,
  onSubmit,
}: AdjustmentModalProps) {
  const [adjustmentType, setAdjustmentType] = useState<PaymentAdjustmentType>(
    "REVERSAL_ERRONEOUS_CONFIRMATION"
  );
  const [amountSar, setAmountSar] = useState("");
  const [targetOrderCode, setTargetOrderCode] = useState("");
  const [reasonAr, setReasonAr] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [errorAr, setErrorAr] = useState<string | null>(null);

  useEffect(() => {
    if (!row) return;
    setAdjustmentType("REVERSAL_ERRONEOUS_CONFIRMATION");
    setAmountSar((row.netEffectiveConfirmedMinor / 100).toFixed(2));
    setTargetOrderCode("");
    setReasonAr("");
    setNotesAr("");
    setErrorAr(null);
  }, [row]);

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [row, onClose]);

  if (!row) return null;

  const p = row.payment;
  const otherOrders = orders.filter((o) => o.order.orderCode !== p.orderCode);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseSarToMinor(amountSar);
    if (!parsed.ok) {
      setErrorAr(parsed.errorAr ?? "مبلغ غير صالح.");
      return;
    }
    if (parsed.minor > row.netEffectiveConfirmedMinor) {
      setErrorAr("مبلغ التصحيح يتجاوز القيمة المؤكدة القابلة للتصحيح في هذه الدفعة.");
      return;
    }
    if (adjustmentType === "REALLOCATION" && !targetOrderCode) {
      setErrorAr("يرجى اختيار الطلب الهدف لإعادة التخصيص.");
      return;
    }
    if (reasonAr.trim().length < 4) {
      setErrorAr("يجب كتابة سبب واضح وموثق للتصحيح المالي.");
      return;
    }
    setErrorAr(null);
    await onSubmit({
      originalPaymentId: p.paymentId,
      adjustmentType,
      amountMinor: parsed.minor,
      targetOrderCode: adjustmentType === "REALLOCATION" ? targetOrderCode : null,
      reasonAr: reasonAr.trim(),
      notesAr: notesAr.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تصحيح مالي موثق على دفعة مؤكدة"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-indigo-200 bg-indigo-50 px-5 py-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-indigo-950 dark:text-indigo-200">
            <RotateCcw className="h-4 w-4" />
            إنشاء تصحيح مالي موثق ({p.paymentId})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-indigo-800 hover:bg-indigo-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5 text-xs">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-100">
            الدفعة المؤكدة لا تُحذف ولا تُحوَّل مباشرة إلى «مرفوضة». يُنشئ هذا الإجراء قيد تصحيح مستقل مرتبط بالدفعة الأصلية مع الحفاظ الكامل على تاريخها.
          </div>

          <div>
            <label className="mb-1 block font-bold">نوع التصحيح المالي *</label>
            <select
              value={adjustmentType}
              onChange={(e) =>
                setAdjustmentType(e.target.value as PaymentAdjustmentType)
              }
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
            >
              {(Object.keys(ADJUSTMENT_TYPE_META) as PaymentAdjustmentType[]).map(
                (t) => (
                  <option key={t} value={t}>
                    {ADJUSTMENT_TYPE_META[t].labelAr}
                  </option>
                )
              )}
            </select>
            <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
              {ADJUSTMENT_TYPE_META[adjustmentType].descriptionAr}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold">مبلغ التصحيح (ر.س) *</label>
              <input
                type="text"
                dir="ltr"
                value={amountSar}
                onChange={(e) => setAmountSar(e.target.value)}
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-950"
              />
              <span className="mt-0.5 block text-[10px] text-[#5C534B]">
                الحد المتاح للتصحيح: {formatSarMinor(row.netEffectiveConfirmedMinor)}
              </span>
            </div>

            {adjustmentType === "REALLOCATION" && (
              <div>
                <label className="mb-1 block font-bold">الطلب الهدف *</label>
                <select
                  value={targetOrderCode}
                  onChange={(e) => setTargetOrderCode(e.target.value)}
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="">— اختر الطلب الهدف —</option>
                  {otherOrders.map((o) => (
                    <option key={o.order.orderCode} value={o.order.orderCode}>
                      {o.order.orderCode} ({o.billingParty?.displayName})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block font-bold">السبب الموثق للتصحيح *</label>
            <input
              type="text"
              value={reasonAr}
              onChange={(e) => setReasonAr(e.target.value)}
              placeholder="مثال: خطأ في مطابقة الحوالة مع رقم طلب آخر..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-bold">ملاحظات محاسبية (اختياري)</label>
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          {errorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            {busy ? "جارٍ التوثيق..." : "اعتماد التصحيح المالي"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 5. WHATSAPP PAYMENT REMINDER COMPOSER MODAL (Sections 24, 25, 26)
// ============================================================================

interface WhatsAppReminderModalProps {
  orderFin: ComputedOrderFinancials | null;
  orderReminders: FinanceCollectionReminderDto[];
  config: FinanceSystemConfigDto;
  nowMs: number;
  busy: boolean;
  onClose: () => void;
  onLogReminder: (params: {
    orderCode: string;
    messageAr: string;
    actionStatus: ReminderActionStatus;
    repeatConfirmed: boolean;
  }) => Promise<void>;
}

export function WhatsAppReminderModal({
  orderFin,
  orderReminders,
  config,
  nowMs,
  busy,
  onClose,
  onLogReminder,
}: WhatsAppReminderModalProps) {
  const [messageAr, setMessageAr] = useState("");
  const [repeatConfirmed, setRepeatConfirmed] = useState(false);
  const [errorAr, setErrorAr] = useState<string | null>(null);

  useEffect(() => {
    if (!orderFin) return;
    setMessageAr(buildDefaultWhatsAppReminderText(orderFin));
    setRepeatConfirmed(false);
    setErrorAr(null);
  }, [orderFin]);

  useEffect(() => {
    if (!orderFin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [orderFin, onClose]);

  if (!orderFin) return null;

  const cooldown = checkReminderCooldown({
    orderReminders,
    cooldownHours: config.reminderCooldownHours,
    nowMs,
  });

  const waCheck = buildWhatsAppLaunchUrl({
    billingParty: orderFin.billingParty,
    messageAr,
    demoModeNoExternalSend: config.demoModeNoExternalSend,
  });

  const handleAction = async (mode: "COPY" | "OPEN_WA") => {
    if (!messageAr.trim()) {
      setErrorAr("نص رسالة التذكير مطلوب.");
      return;
    }
    if (cooldown.withinCooldown && !repeatConfirmed) {
      setErrorAr(
        `تم إعداد تذكير سابق قبل أقل من ${config.reminderCooldownHours} ساعة — يرجى تأكيد خيار تكرار التذكير أولاً.`
      );
      return;
    }
    setErrorAr(null);

    if (mode === "COPY") {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(messageAr.trim()).catch(() => undefined);
      }
      await onLogReminder({
        orderCode: orderFin.order.orderCode,
        messageAr: messageAr.trim(),
        actionStatus: "TEXT_COPIED",
        repeatConfirmed,
      });
      return;
    }

    if (mode === "OPEN_WA" && waCheck.canOpenWhatsApp && waCheck.waUrl) {
      window.open(waCheck.waUrl, "_blank", "noopener,noreferrer");
      await onLogReminder({
        orderCode: orderFin.order.orderCode,
        messageAr: messageAr.trim(),
        actionStatus: "WHATSAPP_OPENED",
        repeatConfirmed,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تجهيز تذكير السداد عبر واتساب"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-emerald-200 bg-emerald-50 px-5 py-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-950 dark:text-emerald-200">
            <MessageSquare className="h-4 w-4" />
            تجهيز تذكير السداد عبر واتساب ({orderFin.order.orderCode})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          {/* Recipient & Order Facts */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-950">
            <div>
              <span className="text-[#5C534B]">الجهة الملزمة بالسداد:</span>
              <div className="font-bold">
                {orderFin.billingParty?.displayName ?? orderFin.order.customerName}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">الرصيد غير المسدد:</span>
              <div dir="ltr" className="font-mono font-extrabold text-rose-700">
                {formatSarMinor(orderFin.unpaidBalanceMinor)}
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">حالة جاهزية الأبواب:</span>
              <div className="font-bold text-[#0E6B4E]">
                {orderFin.order.readyDoors} / {orderFin.order.totalDoors} باباً (جاهز بالكامل)
              </div>
            </div>
            <div>
              <span className="text-[#5C534B]">رقم واتساب المعتمد:</span>
              <div dir="ltr" className="font-mono font-bold">
                {orderFin.billingParty?.whatsappVerified && orderFin.billingParty.mobile
                  ? orderFin.billingParty.mobile
                  : "غير متوفر"}
              </div>
            </div>
          </div>

          {/* Missing or Demo Phone Notice (Scenario 14) */}
          {!waCheck.canOpenWhatsApp && (
            <div
              data-testid="whatsapp-contact-notice"
              className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <div className="font-bold">
                  {waCheck.blockReasonAr ?? NO_VERIFIED_WHATSAPP_MESSAGE_AR}
                </div>
                <p className="mt-0.5 text-[11px]">
                  يمكنك مراجعة وتعديل ونسخ نص التذكير بأمان دون اختراع رقم هاتف أو فتح محادثة مع رقم غير معتمد.
                </p>
              </div>
            </div>
          )}

          {/* Duplicate Cooldown Guard (Scenario 15) */}
          {cooldown.withinCooldown && cooldown.lastReminder && (
            <div
              data-testid="reminder-cooldown-warning"
              className="space-y-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-950 dark:border-rose-700/60 dark:bg-rose-950/30 dark:text-rose-100"
            >
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                تنبيه تكرار التذكير (آخر تذكير: {formatRiyadhDateTimeAr(cooldown.lastReminder.createdAt)})
              </div>
              <p className="text-[11px]">
                سبق إعداد تذكير لهذا الطلب خلال آخر {config.reminderCooldownHours} ساعة بواسطة {cooldown.lastReminder.createdBy}. لتجنب إزعاج العميل، يلزم تأكيد إضافي قبل التكرار.
              </p>
              <label className="flex cursor-pointer items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={repeatConfirmed}
                  onChange={(e) => {
                    setRepeatConfirmed(e.target.checked);
                    setErrorAr(null);
                  }}
                  data-testid="reminder-repeat-confirm-checkbox"
                  className="h-4 w-4 accent-rose-700"
                />
                أؤكد الحاجة لإعداد تذكير إضافي لهذا الطلب الآن.
              </label>
            </div>
          )}

          {/* Editable Reminder Text */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-bold">نص رسالة التذكير (قابل للمراجعة والتعديل)</label>
              <button
                type="button"
                onClick={() =>
                  setMessageAr(buildDefaultWhatsAppReminderText(orderFin))
                }
                className="text-[11px] font-semibold text-[#0E6B4E] hover:underline"
              >
                استعادة النص الافتراضي
              </button>
            </div>
            <textarea
              rows={5}
              value={messageAr}
              onChange={(e) => setMessageAr(e.target.value)}
              data-testid="whatsapp-message-textarea"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 text-xs leading-relaxed focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
            <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
              تنويه مهني: هذه الشاشة لا ترسل رسائل واتساب تلقائياً ولا تدّعي معرفة وصول الرسالة أو قراءتها؛ يُسجَّل فقط «تم نسخ النص» أو «تم فتح واتساب للتذكير».
            </p>
          </div>

          {errorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction("COPY")}
              data-testid="whatsapp-copy-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2 text-xs font-bold text-white hover:bg-[#2C2723] disabled:opacity-50"
            >
              <Copy className="h-3.5 w-3.5" />
              نسخ نص الرسالة
            </button>
            {waCheck.canOpenWhatsApp && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction("OPEN_WA")}
                data-testid="whatsapp-open-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                فتح واتساب برسالة مُعدة
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-3.5 py-2 text-xs font-bold text-[#5C534B]"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. POLICY & REVISION PRICE ADJUSTMENT MODAL (Sections 6, 26, 27, 28)
// ============================================================================

interface PolicyAndRevisionModalProps {
  open: boolean;
  config: FinanceSystemConfigDto;
  orders: ComputedOrderFinancials[];
  busy: boolean;
  onClose: () => void;
  onSaveConfig: (next: Partial<FinanceSystemConfigDto>) => Promise<void>;
  onApplyRevision: (params: {
    orderCode: string;
    revisionCode: string;
    labelAr: string;
    deltaMinor: number;
    notesAr: string;
  }) => Promise<void>;
}

export function PolicyAndRevisionModal({
  open,
  config,
  orders,
  busy,
  onClose,
  onSaveConfig,
  onApplyRevision,
}: PolicyAndRevisionModalProps) {
  const [requireFull, setRequireFull] = useState(
    config.requireFullPaymentBeforeDelivery
  );
  const [cooldownHours, setCooldownHours] = useState(
    String(config.reminderCooldownHours)
  );
  const [demoNoSend, setDemoNoSend] = useState(config.demoModeNoExternalSend);

  const [revOrder, setRevOrder] = useState(orders[0]?.order.orderCode ?? "");
  const [revCode, setRevCode] = useState("R03");
  const [revDeltaSar, setRevDeltaSar] = useState("2000.00");
  const [revDirection, setRevDirection] = useState<"INCREASE" | "DECREASE">(
    "INCREASE"
  );
  const [revLabel, setRevLabel] = useState(
    "تعديل مواصفات معتمد من شاشة المراجعات (08)"
  );
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRequireFull(config.requireFullPaymentBeforeDelivery);
    setCooldownHours(String(config.reminderCooldownHours));
    setDemoNoSend(config.demoModeNoExternalSend);
    setRevOrder(orders[0]?.order.orderCode ?? "");
    setErr(null);
  }, [open, config, orders]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleApplyRev = async () => {
    const parsed = parseSarToMinor(revDeltaSar);
    if (!parsed.ok) {
      setErr(parsed.errorAr ?? "قيمة الفارق غير صالحة.");
      return;
    }
    setErr(null);
    const signed = revDirection === "DECREASE" ? -parsed.minor : parsed.minor;
    await onApplyRevision({
      orderCode: revOrder,
      revisionCode: revCode.trim() || "R03",
      labelAr: revLabel.trim(),
      deltaMinor: signed,
      notesAr: "تطبيق تسوية مراجعة معتمدة دون تعديل الدفعات المؤكدة السابقة.",
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="سياسات التحصيل وتطبيق مراجعة سعرية"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Settings2 className="h-4 w-4 text-[#B87A3D]" />
            إعدادات سياسة السداد وتسويات المراجعات المعتمدة (الشاشة 08)
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Policy settings */}
          <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 dark:border-stone-800 dark:bg-stone-950">
            <div className="font-bold">سياسات التحصيل وحجز التسليم والتذكير</div>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={requireFull}
                onChange={(e) => setRequireFull(e.target.checked)}
                className="h-4 w-4 accent-[#0E6B4E]"
              />
              <span>حجز إذن التسليم تلقائياً عند وجود أي رصيد غير مسدد (السياسة القياسية)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={demoNoSend}
                onChange={(e) => setDemoNoSend(e.target.checked)}
                className="h-4 w-4 accent-[#0E6B4E]"
              />
              <span>تفعيل وضع العرض التجريبي الآمن للواتساب (معاينة ونسخ فقط دون فتح روابط خارجية)</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="font-semibold">فترة التنبيه من تكرار التذكير (ساعة):</label>
              <input
                type="number"
                min={1}
                max={168}
                dir="ltr"
                value={cooldownHours}
                onChange={(e) => setCooldownHours(e.target.value)}
                className="w-24 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 font-mono font-bold dark:border-stone-700 dark:bg-stone-900"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  onSaveConfig({
                    requireFullPaymentBeforeDelivery: requireFull,
                    reminderCooldownHours: Number(cooldownHours) || 24,
                    demoModeNoExternalSend: demoNoSend,
                  })
                }
                className="rounded-xl bg-[#0E6B4E] px-3.5 py-1.5 font-bold text-white hover:bg-[#0B553E]"
              >
                حفظ السياسات
              </button>
            </div>
          </div>

          {/* Revision Price Adjustment Simulator (Scenario 16) */}
          <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-950">
            <div className="font-bold">
              محاكاة أثر مراجعة سعرية معتمدة من الشاشة 08 (السيناريو 16)
            </div>
            <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
              يُحدّث الإجمالي المعتمد والرصيد المتبقي (أو يظهر الرصيد الدائن عند التخفيض)، مع الحفاظ التام على الدفعات المؤكدة السابقة دون تغيير أو حذف.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">الطلب</label>
                <select
                  value={revOrder}
                  onChange={(e) => setRevOrder(e.target.value)}
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-900"
                >
                  {orders.map((o) => (
                    <option key={o.order.orderCode} value={o.order.orderCode}>
                      {o.order.orderCode} — إجمالي حالي {formatSarMinor(o.approvedTotalMinor)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">رمز المراجعة المعتمدة</label>
                <input
                  type="text"
                  dir="ltr"
                  value={revCode}
                  onChange={(e) => setRevCode(e.target.value)}
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">اتجاه التسوية</label>
                <select
                  value={revDirection}
                  onChange={(e) =>
                    setRevDirection(e.target.value as "INCREASE" | "DECREASE")
                  }
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-900"
                >
                  <option value="INCREASE">زيادة سعرية معتمدة (+)</option>
                  <option value="DECREASE">تخفيض سعري معتمد (−)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">قيمة الفارق (ر.س شامل الضريبة)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={revDeltaSar}
                  onChange={(e) => setRevDeltaSar(e.target.value)}
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">وصف التسوية</label>
              <input
                type="text"
                value={revLabel}
                onChange={(e) => setRevLabel(e.target.value)}
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-900"
              />
            </div>
            {err && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
                {err}
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleApplyRev}
              className="rounded-xl bg-[#B87A3D] px-4 py-2 font-bold text-white hover:bg-[#99612B]"
            >
              تطبيق التسوية السعرية المعتمدة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. JSON IMPORT / EXPORT & CSV EXPORT MODAL (Section 35 / Scenario 18)
// ============================================================================

interface ImportExportModalProps {
  open: boolean;
  canImport: boolean;
  busy: boolean;
  onClose: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImportJson: (rawJson: string) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function ImportExportModal({
  open,
  canImport,
  busy,
  onClose,
  onExportJson,
  onExportCsv,
  onImportJson,
  onResetDemo,
}: ImportExportModalProps) {
  const [rawJson, setRawJson] = useState("");
  const [validation, setValidation] = useState<ReturnType<
    typeof validatePaymentsImportJson
  > | null>(null);

  useEffect(() => {
    if (!open) return;
    setRawJson("");
    setValidation(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setRawJson(text);
      setValidation(validatePaymentsImportJson(text));
    };
    reader.readAsText(file, "utf-8");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="تصدير واستيراد بيانات المدفوعات"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2 text-sm font-bold">
            <FileJson className="h-4 w-4 text-[#0E6B4E]" />
            تصدير واستيراد بيانات المدفوعات والتحصيلات
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Export Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={onExportJson}
              className="flex items-start gap-3 rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 text-right transition hover:border-[#0E6B4E] dark:border-stone-800 dark:bg-stone-950"
            >
              <Download className="mt-0.5 h-5 w-5 shrink-0 text-[#0E6B4E]" />
              <div>
                <div className="font-bold">تصدير بيانات التحصيلات JSON</div>
                <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                  يتضمن الطلبات والدفعات والتخصيصات والجداول والجهات والتسويات والتذكيرات وسجل التدقيق.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onExportCsv}
              className="flex items-start gap-3 rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-4 text-right transition hover:border-[#B87A3D] dark:border-stone-800 dark:bg-stone-950"
            >
              <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-[#B87A3D]" />
              <div>
                <div className="font-bold">تصدير سجل الدفعات المصفى CSV</div>
                <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-stone-400">
                  بترميز UTF-8 BOM مع تهريب آمن ضد حقن الصيغ في Excel وجداول البيانات.
                </p>
              </div>
            </button>
          </div>

          {canImport && (
            <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-950">
              <div className="flex items-center gap-2 font-bold">
                <Upload className="h-4 w-4 text-[#0E6B4E]" />
                استيراد بيانات المدفوعات والطلبات JSON
              </div>
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleFileUpload}
                className="w-full rounded-xl border border-dashed border-[#D6C8B8] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-900"
              />
              <textarea
                rows={4}
                dir="ltr"
                value={rawJson}
                onChange={(e) => {
                  setRawJson(e.target.value);
                  setValidation(
                    e.target.value.trim()
                      ? validatePaymentsImportJson(e.target.value)
                      : null
                  );
                }}
                placeholder='{"schemaVersion":"1.0.0","orders":[...],"payments":[...]}'
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-2.5 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-900"
              />

              {validation && !validation.ok && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-900">
                  <div className="font-bold">تعذر قبول الملف — لم يتم تعديل البيانات:</div>
                  <ul className="mt-1 list-disc space-y-0.5 pr-4">
                    {validation.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}

              {validation?.ok && validation.summary && (
                <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950">
                  <div className="font-bold">
                    ملف سليم: {validation.summary.ordersCount} طلبات ·{" "}
                    {validation.summary.paymentsCount} دفعات ·{" "}
                    {validation.summary.allocationsCount} تخصيصات
                  </div>
                  {validation.warnings.map((w, i) => (
                    <p key={i} className="text-[11px] text-amber-900">
                      تنبيه: {w}
                    </p>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onImportJson(rawJson)}
                    className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
                  >
                    {busy ? "جارٍ الاستيراد..." : "تأكيد استيراد الحزمة المالية"}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-[#EFE8DE] pt-3 dark:border-stone-800">
                <span className="text-[11px] text-[#5C534B]">
                  استعادة البيانات المرجعية (مع الحفاظ على الطلبات الحية من الشاشة 04):
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onResetDemo}
                  className="rounded-xl border border-[#E3D9CB] px-3 py-1.5 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  استعادة البيانات التجريبية
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
