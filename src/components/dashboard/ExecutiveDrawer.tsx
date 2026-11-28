"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Package,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import type {
  ApprovalOrderItem,
  DoorUnitSummaryItem,
  InventoryAlertItem,
  PendingPaymentItem,
  ProductionStationFlowItem,
} from "@/domain/dashboard/types";
import { cn } from "@/lib/cn";

export type ActiveDrawerPayload =
  | { kind: "approval"; order: ApprovalOrderItem }
  | { kind: "review"; order: ApprovalOrderItem }
  | { kind: "hold"; door: DoorUnitSummaryItem }
  | { kind: "payment"; payment: PendingPaymentItem }
  | { kind: "station"; station: ProductionStationFlowItem }
  | { kind: "door"; door: DoorUnitSummaryItem }
  | { kind: "inventory"; material: InventoryAlertItem }
  | null;

interface ExecutiveDrawerProps {
  payload: ActiveDrawerPayload;
  dark: boolean;
  onClose: () => void;
  onActionSuccess: (message: string) => Promise<void>;
  onSelectDoor: (door: DoorUnitSummaryItem) => void;
}

function formatSar(value: number): string {
  return `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)} ر.س`;
}

export function ExecutiveDrawer({
  payload,
  dark,
  onClose,
  onActionSuccess,
  onSelectDoor,
}: ExecutiveDrawerProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Contextual action states
  const [approvalConfirmed, setApprovalConfirmed] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [holdDirective, setHoldDirective] = useState("");
  const [holdAssignTo, setHoldAssignTo] = useState("مدير الإنتاج");
  const [receiptRef, setReceiptRef] = useState("");
  const [receiptDate, setReceiptDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [restockQty, setRestockQty] = useState("100");

  useEffect(() => {
    setError(null);
    setApprovalConfirmed(false);
    setApprovalNote("");
    setCorrectionReason("");
    setHoldDirective("");
    setReceiptRef("");
    if (payload?.kind === "inventory") {
      const suggested = Math.max(
        20,
        Math.ceil(payload.material.reorderPoint * 1.5 - payload.material.currentStock)
      );
      setRestockQty(String(suggested));
    }
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [payload, onClose]);

  if (!payload) return null;

  const submitAction = async (body: Record<string, unknown>) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/dashboard/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message ?? "تعذر تنفيذ الإجراء. يرجى التحقق من البيانات.");
        return;
      }
      await onActionSuccess(data.message);
      onClose();
    } catch {
      setError("حدث خطأ أثناء الاتصال بالخادم.");
    } finally {
      setSubmitting(false);
    }
  };

  const panelClass = dark
    ? "bg-[#1A1614] text-stone-alabaster border-white/12"
    : "bg-white text-oak-ink border-stone-sand";
  const boxClass = dark
    ? "bg-white/6 border-white/10"
    : "bg-stone-alabaster border-stone-sand";
  const inputClass = dark
    ? "bg-[#120F0D] border-white/15 text-white placeholder:text-stone-sand/45"
    : "bg-white border-stone-sand text-oak-ink placeholder:text-oak-muted/60";

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="executive-detail-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={cn(
          "flex h-full w-full max-w-xl flex-col border-s shadow-2xl overflow-hidden",
          panelClass
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          className={cn(
            "flex items-center justify-between gap-3 border-b px-6 py-4",
            dark ? "border-white/10" : "border-stone-sand"
          )}
        >
          <div className="min-w-0">
            <span className="font-mono text-[11px] font-bold text-bronze-500">
              {payload.kind === "approval" && `APPROVAL • ${payload.order.orderCode}`}
              {payload.kind === "review" && `REVIEW • ${payload.order.orderCode}`}
              {payload.kind === "hold" && `HOLD ESCALATION • ${payload.door.doorCode}`}
              {payload.kind === "payment" && `FINANCE CHECK • ${payload.payment.collectionRef}`}
              {payload.kind === "station" && `STATION 0${payload.station.stepNumber} • ${payload.station.stationId}`}
              {payload.kind === "door" && `DOOR UNIT • ${payload.door.doorCode}`}
              {payload.kind === "inventory" && `INVENTORY • ${payload.material.materialCode}`}
            </span>
            <h2 className="font-display text-lg font-bold truncate mt-0.5">
              {payload.kind === "approval" && `مراجعة واعتماد الطلب ${payload.order.orderCode}`}
              {payload.kind === "review" && `مراجعة مواصفات الطلب ${payload.order.orderCode}`}
              {payload.kind === "hold" && `معالجة توقف الباب ${payload.door.doorCode}`}
              {payload.kind === "payment" && `التحقق من الدفعة ${payload.payment.collectionRef}`}
              {payload.kind === "station" && `محطة ${payload.station.titleAr}`}
              {payload.kind === "door" && `تفاصيل وحدة الباب ${payload.door.doorCode}`}
              {payload.kind === "inventory" && payload.material.nameAr}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق اللوحة الجانبية"
            className={cn(
              "rounded-xl p-2 cursor-pointer transition-colors",
              dark
                ? "hover:bg-white/10 text-stone-sand"
                : "hover:bg-stone-warm text-oak-muted"
            )}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Scroll Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div
              role="alert"
              data-testid="drawer-error-alert"
              className="flex items-start gap-2.5 rounded-2xl border border-red-400/40 bg-red-500/12 p-3.5 text-xs font-semibold text-red-500"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* APPROVAL / REVIEW ORDER DRAWER */}
          {(payload.kind === "approval" || payload.kind === "review") && (
            <>
              <div className={cn("rounded-2xl border p-4 space-y-2 text-xs", boxClass)}>
                <div className="flex justify-between">
                  <span className="opacity-75">العميل:</span>
                  <strong>{payload.order.customerName}</strong>
                </div>
                {payload.order.distributorName && (
                  <div className="flex justify-between">
                    <span className="opacity-75">الموزع:</span>
                    <strong>{payload.order.distributorName}</strong>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="opacity-75">المندوب / المدينة:</span>
                  <span>
                    {payload.order.salesRepName} — {payload.order.city}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">إجمالي الأبواب:</span>
                  <strong className="font-mono">{payload.order.totalDoors} باباً</strong>
                </div>
                <div className="border-t border-current/10 pt-2 space-y-1">
                  <div className="flex justify-between">
                    <span className="opacity-75">المبلغ قبل الضريبة:</span>
                    <span className="font-mono">{formatSar(payload.order.subtotalSar)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="opacity-75">ضريبة القيمة المضافة (15%):</span>
                    <span className="font-mono">{formatSar(payload.order.vatSar)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm pt-1">
                    <span>الإجمالي شامل الضريبة:</span>
                    <span className="font-mono text-bronze-500">
                      {formatSar(payload.order.grandTotalSar)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Order Lines */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold opacity-80">بنود الطلب (بالمليمتر)</h3>
                {payload.order.lines.map((line) => (
                  <div
                    key={line.id}
                    className={cn("rounded-2xl border p-3.5 text-xs space-y-1", boxClass)}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{line.modelNameAr}</span>
                      <span className="font-mono text-bronze-500">{line.quantity} أبواب</span>
                    </div>
                    <div className="opacity-80">
                      اللون: {line.colorNameAr} • الأبعاد:{" "}
                      <span dir="ltr" className="font-mono">
                        {line.widthMm} × {line.heightMm} مم
                      </span>
                    </div>
                    <div className="text-[11px] opacity-70">{line.accessoriesAr}</div>
                  </div>
                ))}
              </div>

              {/* Precondition Validation Check */}
              {!payload.order.specsComplete && (
                <div
                  data-testid="order-missing-specs-warning"
                  className="rounded-2xl border border-amber-400/40 bg-amber-500/12 p-4 text-xs space-y-1.5"
                >
                  <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-4 w-4" />
                    <span>شرط الاعتماد غير مكتمل — لا يُسمح بالاعتماد حالياً</span>
                  </div>
                  <p className="opacity-90 leading-relaxed">
                    {payload.order.missingRequirements}
                  </p>
                </div>
              )}

              {payload.kind === "approval" ? (
                <div className="space-y-3 border-t border-current/10 pt-4">
                  <textarea
                    rows={2}
                    value={approvalNote}
                    onChange={(e) => setApprovalNote(e.target.value)}
                    placeholder="ملاحظة الاعتماد التنفيذي (اختياري)..."
                    className={cn(
                      "w-full rounded-xl border p-3 text-xs focus:outline-none focus:border-bronze-500",
                      inputClass
                    )}
                  />
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="confirm-approval-checkbox"
                      disabled={!payload.order.specsComplete}
                      checked={approvalConfirmed}
                      onChange={(e) => setApprovalConfirmed(e.target.checked)}
                      className="h-4 w-4 accent-emerald-industrial rounded"
                    />
                    <span>
                      أؤكد مراجعة جميع المواصفات والمبالغ واعتماد الطلب للإدراج في التخطيط (دون تشغيل الإنتاج تلقائياً).
                    </span>
                  </label>
                  <button
                    type="button"
                    data-testid="drawer-approve-order-btn"
                    disabled={
                      submitting ||
                      !payload.order.specsComplete ||
                      !approvalConfirmed
                    }
                    onClick={() =>
                      void submitAction({
                        action: "approve_order",
                        orderId: payload.order.id,
                        note: approvalNote,
                      })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-industrial py-3.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-40 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>اعتماد الطلب نهائياً</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 border-t border-current/10 pt-4">
                  <label className="block text-xs font-bold">
                    توجيه طلب التصحيح إلى المنسق / المندوب:
                  </label>
                  <textarea
                    rows={3}
                    data-testid="correction-reason-input"
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="اذكر النقص المطلوب تصحيحه بوضوح..."
                    className={cn(
                      "w-full rounded-xl border p-3 text-xs focus:outline-none focus:border-bronze-500",
                      inputClass
                    )}
                  />
                  <button
                    type="button"
                    data-testid="drawer-send-correction-btn"
                    disabled={submitting || correctionReason.trim().length < 5}
                    onClick={() =>
                      void submitAction({
                        action: "request_correction",
                        orderId: payload.order.id,
                        reason: correctionReason,
                      })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 py-3 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-45 cursor-pointer"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>إرسال طلب تصحيح وتحديث الحالة</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* ON-HOLD DOOR OR DELAYED/STAGNANT DOOR DRAWER */}
          {(payload.kind === "hold" || payload.kind === "door") && (
            <>
              <div className={cn("rounded-2xl border p-4 space-y-2.5 text-xs", boxClass)}>
                <div className="flex justify-between">
                  <span className="opacity-75">معرف الباب:</span>
                  <strong dir="ltr" className="font-mono text-bronze-500">
                    {payload.door.doorCode}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">رقم الطلب:</span>
                  <strong dir="ltr" className="font-mono">
                    {payload.door.orderCode}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">العميل:</span>
                  <strong>{payload.door.customerName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">المواصفة:</span>
                  <span>
                    {payload.door.modelNameAr} • {payload.door.colorNameAr} ({payload.door.dimensionsMm})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">المحطة والحالة الأساسية:</span>
                  <strong>
                    {payload.door.stationTitleAr} — {payload.door.statusTitleAr}
                  </strong>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {payload.door.isDelayed && (
                    <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold text-red-500">
                      متأخر (+{payload.door.overdueHours} ساعة عن الموعد)
                    </span>
                  )}
                  {payload.door.isStagnant && (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-600">
                      راكد ({payload.door.stagnantHours} ساعة بلا تقدم)
                    </span>
                  )}
                </div>
              </div>

              {payload.door.holdReason && (
                <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs space-y-1">
                  <div className="font-bold text-red-500">
                    سبب التوقف المسجل ({payload.door.holdHours} ساعة):
                  </div>
                  <p className="leading-relaxed">{payload.door.holdReason}</p>
                </div>
              )}

              {payload.door.holdResolutionNote && (
                <div className="rounded-2xl border border-emerald-industrial/30 bg-emerald-industrial/10 p-3.5 text-xs">
                  <strong>آخر توجيه إداري مسجل:</strong>{" "}
                  {payload.door.holdResolutionNote}
                </div>
              )}

              {payload.door.status === "ON_HOLD" && (
                <div className="space-y-3 border-t border-current/10 pt-4">
                  <div className="text-xs font-bold">
                    تسجيل توجيه تنفيذي وإحالة التوقف (دون تجاوز مسار المحطات):
                  </div>
                  <select
                    value={holdAssignTo}
                    onChange={(e) => setHoldAssignTo(e.target.value)}
                    className={cn(
                      "w-full rounded-xl border px-3 py-2.5 text-xs font-semibold",
                      inputClass
                    )}
                  >
                    <option value="مدير الإنتاج">إحالة إلى: مدير الإنتاج</option>
                    <option value="منسق الطلبات والعميل">إحالة إلى: منسق الطلبات للتواصل مع العميل</option>
                    <option value="مسؤول الجودة والمستودع">إحالة إلى: الجودة والمستودع</option>
                  </select>
                  <textarea
                    rows={3}
                    data-testid="hold-directive-input"
                    value={holdDirective}
                    onChange={(e) => setHoldDirective(e.target.value)}
                    placeholder="اكتب التوجيه التنفيذي المطلوب لمعالجة التوقف..."
                    className={cn("w-full rounded-xl border p-3 text-xs", inputClass)}
                  />
                  <button
                    type="button"
                    data-testid="drawer-escalate-hold-btn"
                    disabled={submitting || holdDirective.trim().length < 5}
                    onClick={() =>
                      void submitAction({
                        action: "escalate_hold",
                        doorUnitId: payload.door.id,
                        directive: holdDirective,
                        assignTo: holdAssignTo,
                      })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink py-3 text-xs font-bold text-white hover:bg-bronze-600 disabled:opacity-45 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Wrench className="h-4 w-4 text-bronze-400" />
                    )}
                    <span>حفظ التوجيه وتسجيله في سجل المصنع</span>
                  </button>
                </div>
              )}

              <Link
                href="/track"
                className="flex items-center justify-center gap-2 rounded-xl border border-bronze-500/40 py-2.5 text-xs font-bold text-bronze-500 hover:bg-bronze-500/10"
              >
                <span>فتح بوابة التتبع الحي MES QR</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}

          {/* PAYMENT COLLECTION CONFIRMATION DRAWER */}
          {payload.kind === "payment" && (
            <>
              <div className={cn("rounded-2xl border p-4 space-y-2.5 text-xs", boxClass)}>
                <div className="flex justify-between">
                  <span className="opacity-75">مرجع الدفعة:</span>
                  <strong dir="ltr" className="font-mono text-bronze-500">
                    {payload.payment.collectionRef}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">الطلب / العميل:</span>
                  <strong>
                    {payload.payment.orderCode} — {payload.payment.customerName}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">المندوب المسجّل:</span>
                  <span>{payload.payment.salesRepName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">وسيلة الدفع:</span>
                  <span>{payload.payment.paymentMethod}</span>
                </div>
                <div className="border-t border-current/10 pt-2 space-y-1">
                  <div className="flex justify-between font-bold text-sm">
                    <span>المبلغ الإجمالي للتحصيل:</span>
                    <span className="font-mono text-bronze-500">
                      {formatSar(payload.payment.amountSar)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] opacity-75">
                    <span>يتضمن ضريبة القيمة المضافة (15%):</span>
                    <span className="font-mono">
                      {formatSar(payload.payment.vatIncludedSar)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-current/10 pt-4">
                <div className="text-xs font-bold">
                  إثبات الاستلام الفعلي (إلزامي قبل تأكيد التحصيل):
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 opacity-80">
                    رقم مرجع الحوالة / إيصال البنك *
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    data-testid="payment-receipt-ref-input"
                    value={receiptRef}
                    onChange={(e) => setReceiptRef(e.target.value)}
                    placeholder="e.g. RAJHI-2026-99412"
                    className={cn(
                      "w-full rounded-xl border px-3 py-2.5 font-mono text-xs",
                      inputClass
                    )}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 opacity-80">
                    تاريخ الاستلام الفعلي *
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    data-testid="payment-receipt-date-input"
                    value={receiptDate}
                    onChange={(e) => setReceiptDate(e.target.value)}
                    className={cn(
                      "w-full rounded-xl border px-3 py-2.5 font-mono text-xs",
                      inputClass
                    )}
                  />
                </div>
                <button
                  type="button"
                  data-testid="drawer-confirm-payment-btn"
                  disabled={submitting || receiptRef.trim().length < 3 || !receiptDate}
                  onClick={() =>
                    void submitAction({
                      action: "confirm_payment",
                      paymentId: payload.payment.id,
                      receiptReference: receiptRef,
                      receiptDate,
                    })
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-industrial py-3.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-40 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                  <span>تأكيد استلام المبلغ وإخراجه من الانتظار</span>
                </button>
              </div>
            </>
          )}

          {/* PRODUCTION STATION DRAWER */}
          {payload.kind === "station" && (
            <>
              {payload.station.bottleneckReasonAr && (
                <div className="rounded-2xl border border-red-400/40 bg-red-500/12 p-4 text-xs space-y-1">
                  <div className="font-bold text-red-500">
                    تنبيه عنق زجاجة تشغيلي
                  </div>
                  <p className="leading-relaxed">
                    {payload.station.bottleneckReasonAr}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className={cn("rounded-xl border p-3", boxClass)}>
                  <div className="font-mono text-lg font-bold text-bronze-500">
                    {payload.station.inProgressCount}
                  </div>
                  <div className="text-[10px] opacity-75">جاري العمل</div>
                </div>
                <div className={cn("rounded-xl border p-3", boxClass)}>
                  <div className="font-mono text-lg font-bold">
                    {payload.station.queuedCount}
                  </div>
                  <div className="text-[10px] opacity-75">منتظر</div>
                </div>
                <div className={cn("rounded-xl border p-3", boxClass)}>
                  <div className="font-mono text-lg font-bold text-red-500">
                    {payload.station.onHoldCount}
                  </div>
                  <div className="text-[10px] opacity-75">متوقف</div>
                </div>
                <div className={cn("rounded-xl border p-3", boxClass)}>
                  <div className="font-mono text-lg font-bold text-amber-500">
                    {payload.station.reworkCount}
                  </div>
                  <div className="text-[10px] opacity-75">إعادة عمل</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">
                    الأبواب المرتبطة بالمحطة ({payload.station.doors.length})
                  </span>
                  <span className="font-mono text-[11px] opacity-70">
                    القدرة المرجعية للعرض: {payload.station.referenceCapacity}
                  </span>
                </div>
                {payload.station.doors.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDoor(d)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-start text-xs hover:border-bronze-500 transition-colors cursor-pointer",
                      boxClass
                    )}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="font-mono font-bold text-bronze-500">
                          {d.doorCode}
                        </span>
                        <span className="opacity-75">({d.orderCode})</span>
                      </div>
                      <div className="text-[11px] opacity-75 mt-0.5">
                        {d.modelNameAr} • {d.colorNameAr}
                      </div>
                    </div>
                    <span className="rounded-full bg-current/10 px-2.5 py-0.5 text-[10px] font-bold">
                      {d.statusTitleAr}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {/* INVENTORY MATERIAL DRAWER */}
          {payload.kind === "inventory" && (
            <>
              <div className={cn("rounded-2xl border p-4 space-y-2.5 text-xs", boxClass)}>
                <div className="flex justify-between">
                  <span className="opacity-75">رمز المادة:</span>
                  <strong dir="ltr" className="font-mono text-bronze-500">
                    {payload.material.materialCode}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">التصنيف:</span>
                  <span>{payload.material.category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">الرصيد الحالي:</span>
                  <strong className="font-mono text-red-500">
                    {payload.material.currentStock} {payload.material.unitAr}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-75">حد إعادة الطلب:</span>
                  <strong className="font-mono">
                    {payload.material.reorderPoint} {payload.material.unitAr}
                  </strong>
                </div>
              </div>

              <div className="space-y-3 border-t border-current/10 pt-4">
                <div className="text-xs font-bold">
                  تسجيل طلب إعادة توريد داخلي للمستودع:
                </div>
                <p className="text-[11px] opacity-75 leading-relaxed">
                  ملاحظة: تسجيل طلب إعادة التوريد يوثق الحاجة للمشتريات فقط، ولا يحوّل حالة المادة إلى «متوفر» إلا بعد الاستلام الفعلي بالمستودع.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    data-testid="restock-qty-input"
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                    className={cn(
                      "w-32 rounded-xl border px-3 py-2.5 font-mono text-sm font-bold",
                      inputClass
                    )}
                  />
                  <span className="text-xs font-semibold">
                    {payload.material.unitAr}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="drawer-request-restock-btn"
                  disabled={submitting || Number(restockQty) <= 0}
                  onClick={() =>
                    void submitAction({
                      action: "request_restock",
                      materialId: payload.material.id,
                      requestedQty: Number(restockQty),
                    })
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink py-3 text-xs font-bold text-white hover:bg-bronze-600 disabled:opacity-45 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Package className="h-4 w-4 text-bronze-400" />
                  )}
                  <span>تسجيل طلب إعادة التوريد</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Drawer Footer */}
        <div
          className={cn(
            "flex items-center justify-between border-t px-6 py-3 text-[11px] opacity-70",
            dark ? "border-white/10" : "border-stone-sand"
          )}
        >
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            توقيت الرياض (Asia/Riyadh)
          </span>
          <span>ESC للإغلاق</span>
        </div>
      </div>
    </div>
  );
}
