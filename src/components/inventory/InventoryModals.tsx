"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileJson,
  FileSpreadsheet,
  GitBranch,
  History,
  Lock,
  RotateCcw,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import {
  MOVEMENT_TYPE_META,
  STOCKTAKE_REASON_OPTIONS,
  type InventoryRolePermissions,
} from "@/domain/inventory/config";
import {
  formatQty,
  formatRiyadhDateTime,
  roundQty,
  validateInventoryImportJson,
  validateQuantityForUnit,
} from "@/domain/inventory/engine";
import type {
  ComputedIssueOrder,
  ComputedMaterialBalance,
  InventoryImportValidationResult,
  RevisionMaterialStateKind,
  StocktakeReasonCode,
  UnifiedLedgerRow,
} from "@/domain/inventory/types";

function makeSessionKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

// ============================================================================
// 1. SUPPLY RECEIPT MODAL (SECTION 20)
// ============================================================================

interface SupplyReceiptModalProps {
  open: boolean;
  initialMaterialId: string | null;
  balances: ComputedMaterialBalance[];
  perms: InventoryRolePermissions;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    idempotencyKey: string;
    materialId: string;
    quantity: number;
    receivedAt?: string;
    supplierName?: string;
    referenceDoc?: string;
    notesAr?: string;
  }) => Promise<boolean>;
}

export function SupplyReceiptModal({
  open,
  initialMaterialId,
  balances,
  perms,
  busy,
  onClose,
  onSubmit,
}: SupplyReceiptModalProps) {
  const [materialId, setMaterialId] = useState("");
  const [qtyStr, setQtyStr] = useState("");
  const [supplierName, setSupplierName] = useState("مصنع نجد لقطاعات WPC");
  const [referenceDoc, setReferenceDoc] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittedLock, setSubmittedLock] = useState(false);
  const sessionKeyRef = useRef<string>("");

  useEffect(() => {
    if (!open) return;
    sessionKeyRef.current = makeSessionKey("IDEM-SUP");
    setSubmittedLock(false);
    setLocalError(null);
    const firstId = initialMaterialId || balances[0]?.material.materialId || "";
    setMaterialId(firstId);
    setQtyStr(firstId === "MAT-ARCH-001" ? "25" : "20");
    setReferenceDoc(`SUP-2026-${Math.floor(200 + Math.random() * 700)}`);
    setNotesAr("");
  }, [open, initialMaterialId, balances]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const selected = useMemo(
    () => balances.find((b) => b.material.materialId === materialId) ?? null,
    [balances, materialId]
  );

  if (!open) return null;

  const parsedQty = Number(qtyStr);
  const validation = selected
    ? validateQuantityForUnit({
        quantity: parsedQty,
        unit: selected.material.unit,
        unitKind: selected.material.unitKind,
        decimalPrecision: selected.material.decimalPrecision,
      })
    : { ok: false, normalized: 0, errorAr: "اختر مادة صالحة." };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittedLock || busy) return;
    if (!selected) {
      setLocalError("يجب اختيار مادة صالحة.");
      return;
    }
    if (!validation.ok) {
      setLocalError(validation.errorAr ?? "كمية غير صالحة.");
      return;
    }
    setLocalError(null);
    setSubmittedLock(true);
    const ok = await onSubmit({
      idempotencyKey: sessionKeyRef.current,
      materialId: selected.material.materialId,
      quantity: validation.normalized,
      supplierName: supplierName.trim() || undefined,
      referenceDoc: referenceDoc.trim() || undefined,
      notesAr: notesAr.trim() || undefined,
    });
    if (ok) {
      onClose();
    } else {
      setSubmittedLock(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل توريد مواد"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
        data-testid="supply-receipt-modal"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <ArrowDownCircle className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                توريد مواد (استلام موثق للمستودع)
              </h2>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                المنفذ: {perms.actorName} ({perms.titleAr}) · يمثل استلاماً فعلياً وليس طلب شراء
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التوريد"
            className="rounded-lg p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            المادة
            <select
              value={materialId}
              onChange={(e) => {
                setMaterialId(e.target.value);
                setLocalError(null);
              }}
              data-testid="supply-material-select"
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 text-xs font-medium dark:border-stone-700 dark:bg-stone-800"
            >
              {balances.map((b) => (
                <option key={b.material.materialId} value={b.material.materialId}>
                  {b.material.code} — {b.material.nameAr} ({b.material.unit})
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold text-[#171412] dark:text-stone-200">
              الكمية المستلمة ({selected?.material.unit ?? "—"})
              <input
                type="number"
                step={selected?.material.unitKind === "PIECE" ? "1" : "0.01"}
                value={qtyStr}
                onChange={(e) => {
                  setQtyStr(e.target.value);
                  setLocalError(null);
                }}
                data-testid="supply-quantity-input"
                placeholder="أدخل الكمية المستلمة"
                className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 font-mono text-sm font-bold dark:border-stone-700 dark:bg-stone-800"
              />
              <span className="mt-1 block text-[10px] font-normal text-[#5C534B] dark:text-stone-400">
                {selected?.material.unitKind === "PIECE"
                  ? "عدد صحيح فقط (لا تُقبل كسور لوحدة القطعة)."
                  : "يُسمح بكسور عشرية حتى منزلتين."}
              </span>
            </label>

            <label className="block font-semibold text-[#171412] dark:text-stone-200">
              رقم مرجع التوريد
              <input
                type="text"
                dir="ltr"
                value={referenceDoc}
                onChange={(e) => setReferenceDoc(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
              />
            </label>
          </div>

          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            المورد (اختياري)
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>

          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            ملاحظات الاستلام
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="مثال: مطابقة الفاتورة وفحص السلامة في رصيف الاستلام"
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>

          {/* Pre-Confirm Impact Preview */}
          {selected && validation.ok && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
              <div className="mb-1 font-bold text-emerald-900 dark:text-emerald-200">
                ملخص الأثر قبل التأكيد (قيد واحد غير قابل للتكرار):
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  الرصيد الفعلي:{" "}
                  <span dir="ltr" className="font-mono font-bold">
                    {formatQty(selected.onHand, selected.material.unitKind)} →{" "}
                    {formatQty(
                      roundQty(
                        selected.onHand + validation.normalized,
                        selected.material.decimalPrecision
                      ),
                      selected.material.unitKind
                    )}{" "}
                    {selected.material.unit}
                  </span>
                </div>
                <div>
                  المتاح للتخصيص:{" "}
                  <span dir="ltr" className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                    {formatQty(selected.available, selected.material.unitKind)} →{" "}
                    {formatQty(
                      roundQty(
                        selected.available + validation.normalized,
                        selected.material.decimalPrecision
                      ),
                      selected.material.unitKind
                    )}{" "}
                    {selected.material.unit}
                  </span>
                </div>
              </div>
            </div>
          )}

          {localError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {localError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy || submittedLock || !validation.ok}
              data-testid="supply-confirm-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              تأكيد استلام التوريد
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 2. STOCKTAKE ADJUSTMENT MODAL (SECTION 21 & SCENARIO 7)
// ============================================================================

interface StocktakeModalProps {
  open: boolean;
  initialMaterialId: string | null;
  balances: ComputedMaterialBalance[];
  perms: InventoryRolePermissions;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    idempotencyKey: string;
    materialId: string;
    countedQuantity: number;
    reasonCode: StocktakeReasonCode;
    reasonDetailAr?: string;
    notesAr?: string;
    confirmReservationConflictOverride?: boolean;
    conflictResolutionAr?: string;
  }) => Promise<boolean>;
}

export function StocktakeModal({
  open,
  initialMaterialId,
  balances,
  perms,
  busy,
  onClose,
  onSubmit,
}: StocktakeModalProps) {
  const [materialId, setMaterialId] = useState("");
  const [countedStr, setCountedStr] = useState("");
  const [reasonCode, setReasonCode] = useState<StocktakeReasonCode>("COUNT_VARIANCE");
  const [reasonDetailAr, setReasonDetailAr] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [confirmConflict, setConfirmConflict] = useState(false);
  const [conflictResolutionAr, setConflictResolutionAr] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittedLock, setSubmittedLock] = useState(false);
  const sessionKeyRef = useRef<string>("");

  useEffect(() => {
    if (!open) return;
    sessionKeyRef.current = makeSessionKey("IDEM-STK");
    setSubmittedLock(false);
    setLocalError(null);
    setConfirmConflict(false);
    setConflictResolutionAr("");
    setReasonCode("COUNT_VARIANCE");
    setReasonDetailAr("");
    setNotesAr("");
    const firstId = initialMaterialId || "MAT-LOCK-001";
    const found = balances.find((b) => b.material.materialId === firstId) ?? balances[0];
    setMaterialId(found?.material.materialId ?? "");
    if (found) {
      setCountedStr(String(Math.max(0, roundQty(found.onHand - 4, found.material.decimalPrecision))));
    }
  }, [open, initialMaterialId, balances]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const selected = useMemo(
    () => balances.find((b) => b.material.materialId === materialId) ?? null,
    [balances, materialId]
  );

  if (!open) return null;

  const countedNum = Number(countedStr);
  const qtyVal = selected
    ? validateQuantityForUnit({
        quantity: countedNum,
        unit: selected.material.unit,
        unitKind: selected.material.unitKind,
        decimalPrecision: selected.material.decimalPrecision,
        allowZero: true,
      })
    : { ok: false, normalized: 0, errorAr: "اختر مادة." };

  const diff = selected && qtyVal.ok
    ? roundQty(qtyVal.normalized - selected.onHand, selected.material.decimalPrecision)
    : 0;
  const hasReservationConflict =
    selected !== null && qtyVal.ok && qtyVal.normalized < selected.reserved;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittedLock || busy || !selected) return;
    if (!qtyVal.ok) {
      setLocalError(qtyVal.errorAr ?? "الكمية المعدودة غير صالحة.");
      return;
    }
    if (diff === 0) {
      setLocalError("الكمية المعدودة مطابقة للرصيد المسجل — لا يوجد فرق لتسجيل تسوية.");
      return;
    }
    if (reasonCode === "OTHER" && reasonDetailAr.trim().length < 5) {
      setLocalError("يجب كتابة شرح واضح عند اختيار «سبب آخر» (5 أحرف على الأقل).");
      return;
    }
    if (hasReservationConflict) {
      if (!perms.canApproveStocktakeConflict) {
        setLocalError(
          "تعارض مع الحجوزات النشطة: لا يمكن تأكيد تسوية سالبة تجعل الفعلي أقل من المحجوز في المسار العادي. يتطلب الأمر قراراً إدارياً من مدير المصنع."
        );
        return;
      }
      if (!confirmConflict || conflictResolutionAr.trim().length < 6) {
        setLocalError(
          "يجب تفعيل الإقرار الصريح وكتابة قرار المعالجة الإدارية لتعارض الحجوزات (6 أحرف على الأقل)."
        );
        return;
      }
    }

    setLocalError(null);
    setSubmittedLock(true);
    const ok = await onSubmit({
      idempotencyKey: sessionKeyRef.current,
      materialId: selected.material.materialId,
      countedQuantity: qtyVal.normalized,
      reasonCode,
      reasonDetailAr: reasonDetailAr.trim() || undefined,
      notesAr: notesAr.trim() || undefined,
      confirmReservationConflictOverride: hasReservationConflict ? confirmConflict : undefined,
      conflictResolutionAr: hasReservationConflict ? conflictResolutionAr.trim() : undefined,
    });
    if (ok) {
      onClose();
    } else {
      setSubmittedLock(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="تسوية جرد مخزني"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
        data-testid="stocktake-modal"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                تسوية نتائج الجرد (حركة جديدة — بدون تعديل القديم)
              </h2>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                المنفذ: {perms.actorName} ({perms.titleAr}) · السبب إلزامي
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الجرد"
            className="rounded-lg p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            المادة الخاضعة للجرد
            <select
              value={materialId}
              onChange={(e) => {
                const nextId = e.target.value;
                setMaterialId(nextId);
                const found = balances.find((b) => b.material.materialId === nextId);
                if (found) setCountedStr(String(found.onHand));
                setLocalError(null);
              }}
              data-testid="stocktake-material-select"
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 text-xs font-medium dark:border-stone-700 dark:bg-stone-800"
            >
              {balances.map((b) => (
                <option key={b.material.materialId} value={b.material.materialId}>
                  {b.material.code} — {b.material.nameAr} (فعلي: {formatQty(b.onHand, b.material.unitKind)} · محجوز: {formatQty(b.reserved, b.material.unitKind)})
                </option>
              ))}
            </select>
          </label>

          {selected && (
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-center dark:border-stone-800 dark:bg-stone-950">
              <div>
                <div className="text-[10px] text-[#5C534B] dark:text-stone-400">الفعلي المسجل</div>
                <div dir="ltr" className="font-mono text-base font-bold">
                  {formatQty(selected.onHand, selected.material.unitKind)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#5C534B] dark:text-stone-400">المحجوز النشط</div>
                <div dir="ltr" className="font-mono text-base font-bold text-blue-700 dark:text-blue-400">
                  {formatQty(selected.reserved, selected.material.unitKind)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#5C534B] dark:text-stone-400">فرق الجرد</div>
                <div
                  dir="ltr"
                  data-testid="stocktake-diff-preview"
                  className={`font-mono text-base font-bold ${
                    diff > 0
                      ? "text-[#0E6B4E] dark:text-emerald-400"
                      : diff < 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-[#5C534B]"
                  }`}
                >
                  {diff > 0 ? "+" : ""}
                  {formatQty(diff, selected.material.unitKind)}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold text-[#171412] dark:text-stone-200">
              الكمية المعدودة فعلياً ({selected?.material.unit ?? "—"})
              <input
                type="number"
                min={0}
                step={selected?.material.unitKind === "PIECE" ? "1" : "0.01"}
                value={countedStr}
                onChange={(e) => {
                  setCountedStr(e.target.value);
                  setLocalError(null);
                }}
                data-testid="stocktake-counted-input"
                className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 font-mono text-sm font-bold dark:border-stone-700 dark:bg-stone-800"
              />
            </label>

            <label className="block font-semibold text-[#171412] dark:text-stone-200">
              سبب التسوية (إلزامي)
              <select
                value={reasonCode}
                onChange={(e) => {
                  setReasonCode(e.target.value as StocktakeReasonCode);
                  setLocalError(null);
                }}
                data-testid="stocktake-reason-select"
                className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 text-xs font-medium dark:border-stone-700 dark:bg-stone-800"
              >
                {STOCKTAKE_REASON_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.labelAr}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            {reasonCode === "OTHER"
              ? "شرح السبب الإلزامي (مطلوب عند اختيار سبب آخر)"
              : "تفاصيل إضافية لسبب الجرد"}
            <input
              type="text"
              value={reasonDetailAr}
              onChange={(e) => {
                setReasonDetailAr(e.target.value);
                setLocalError(null);
              }}
              data-testid="stocktake-reason-detail"
              placeholder="مثال: جرد دوري للرف A01 — عجز 4 قطع تالفة بالتخزين"
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>

          {/* Reservation Conflict Alert */}
          {hasReservationConflict && selected && (
            <div
              className="space-y-2.5 rounded-xl border-2 border-rose-400 bg-rose-50 p-3.5 text-xs text-rose-950 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
              data-testid="stocktake-reservation-conflict-box"
            >
              <div className="flex items-center gap-2 font-bold">
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
                <span>تعارض حرج مع الحجوزات النشطة!</span>
              </div>
              <p>
                الكمية المعدودة (
                <span dir="ltr" className="font-mono font-bold">
                  {formatQty(qtyVal.normalized, selected.material.unitKind)}
                </span>
                ) أقل من الحجوزات النشطة للطلبات (
                <span dir="ltr" className="font-mono font-bold">
                  {formatQty(selected.reserved, selected.material.unitKind)}
                </span>
                ). لن يتم تحرير حجوزات الطلبات بصورة صامتة.
              </p>
              {perms.canApproveStocktakeConflict ? (
                <div className="space-y-2 border-t border-rose-300 pt-2 dark:border-rose-800">
                  <label className="flex items-start gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={confirmConflict}
                      onChange={(e) => setConfirmConflict(e.target.checked)}
                      className="mt-0.5 rounded"
                    />
                    <span>
                      أقرّ كمدير مصنع بوجود التعارض وأوافق على تسجيل حركة الجرد وإظهار تنبيه عدم الاتساق للمعالجة الإدارية.
                    </span>
                  </label>
                  <input
                    type="text"
                    value={conflictResolutionAr}
                    onChange={(e) => setConflictResolutionAr(e.target.value)}
                    placeholder="قرار المعالجة الإدارية الإلزامي (مثال: توريد عاجل خلال 24 ساعة لتغطية الحجز)"
                    className="w-full rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs text-[#171412] dark:border-rose-700 dark:bg-stone-900 dark:text-stone-100"
                  />
                </div>
              ) : (
                <p className="font-bold">
                  تم منع التأكيد في المسار العادي — يتطلب هذا التعارض مراجعة ومعالجة إدارية من مدير المصنع.
                </p>
              )}
            </div>
          )}

          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            ملاحظات (اختياري)
            <input
              type="text"
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>

          {localError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {localError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-semibold text-[#5C534B] dark:border-stone-700 dark:text-stone-300"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={
                busy ||
                submittedLock ||
                !qtyVal.ok ||
                diff === 0 ||
                (hasReservationConflict && !perms.canApproveStocktakeConflict)
              }
              data-testid="stocktake-confirm-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2 text-xs font-bold text-white hover:bg-[#99612B] disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              تأكيد حركة تسوية الجرد
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 3. EXECUTE PHYSICAL MATERIAL ISSUE MODAL (SECTION 27 & SCENARIOS 4 & 16)
// ============================================================================

interface IssueExecutionModalProps {
  computedIssue: ComputedIssueOrder | null;
  perms: InventoryRolePermissions;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    idempotencyKey: string;
    issueOrderId: string;
    lines: Array<{ materialId: string; quantity: number }>;
    notesAr?: string;
  }) => Promise<boolean>;
}

export function IssueExecutionModal({
  computedIssue,
  perms,
  busy,
  onClose,
  onSubmit,
}: IssueExecutionModalProps) {
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [notesAr, setNotesAr] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittedLock, setSubmittedLock] = useState(false);
  const sessionKeyRef = useRef<string>("");

  useEffect(() => {
    if (!computedIssue) return;
    sessionKeyRef.current = makeSessionKey("IDEM-ISS");
    setSubmittedLock(false);
    setLocalError(null);
    setNotesAr("");
    const init: Record<string, string> = {};
    for (const it of computedIssue.itemsWithLiveStock) {
      init[it.materialId] = it.maxIssuableNow > 0 ? String(it.maxIssuableNow) : "0";
    }
    setQtys(init);
  }, [computedIssue]);

  useEffect(() => {
    if (!computedIssue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [computedIssue, onClose]);

  if (!computedIssue) return null;

  const { order, itemsWithLiveStock } = computedIssue;

  const parsedLines = itemsWithLiveStock
    .map((it) => ({
      it,
      qty: Number(qtys[it.materialId] ?? "0"),
    }))
    .filter((x) => Number.isFinite(x.qty) && x.qty > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittedLock || busy) return;
    if (parsedLines.length === 0) {
      setLocalError("أدخل كمية صرف موجبة لبند واحد على الأقل.");
      return;
    }
    for (const row of parsedLines) {
      if (row.qty > row.it.maxIssuableNow) {
        setLocalError(
          `الكمية المدخلة للمادة «${row.it.materialNameAr}» تتجاوز المتاح للصرف (${row.it.maxIssuableNow} ${row.it.unit}).`
        );
        return;
      }
    }

    setLocalError(null);
    setSubmittedLock(true);
    const ok = await onSubmit({
      idempotencyKey: sessionKeyRef.current,
      issueOrderId: order.issueOrderId,
      lines: parsedLines.map((r) => ({
        materialId: r.it.materialId,
        quantity: r.qty,
      })),
      notesAr: notesAr.trim() || undefined,
    });
    if (ok) {
      onClose();
    } else {
      setSubmittedLock(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تنفيذ صرف فعلي لأمر ${order.issueOrderId}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
        data-testid="issue-execution-modal"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                تنفيذ صرف فعلي من المستودع —{" "}
                <span dir="ltr" className="font-mono">
                  {order.issueOrderId}
                </span>
              </h2>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                الطلب {order.orderId} · المنفذ: {perms.actorName} · الصرف يخفض الفعلي والحجز معاً دون خصم مزدوج
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الصرف"
            className="rounded-lg p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <div className="max-h-72 space-y-2.5 overflow-y-auto pl-1">
            {itemsWithLiveStock.map((it) => (
              <div
                key={it.materialId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-950"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-bold text-[#171412] dark:text-stone-100">
                    {it.materialNameAr}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                    <span dir="ltr" className="font-mono">{it.materialCode}</span>
                    <span>متبقي: <strong dir="ltr" className="font-mono">{it.remainingToIssue}</strong></span>
                    <span>حجز الطلب: <strong dir="ltr" className="font-mono text-blue-700 dark:text-blue-400">{it.orderReservedForLine}</strong></span>
                    <span>المتاح للصرف الآن: <strong dir="ltr" className="font-mono text-[#0E6B4E] dark:text-emerald-400">{it.maxIssuableNow} {it.unit}</strong></span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={it.maxIssuableNow}
                    step="any"
                    disabled={it.maxIssuableNow <= 0}
                    value={qtys[it.materialId] ?? "0"}
                    onChange={(e) => {
                      setQtys((prev) => ({
                        ...prev,
                        [it.materialId]: e.target.value,
                      }));
                      setLocalError(null);
                    }}
                    data-testid={`issue-qty-${it.materialId}`}
                    className="w-24 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1.5 text-center font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
                  />
                  <span className="w-12 text-[11px] text-[#5C534B] dark:text-stone-400">
                    {it.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <label className="block font-semibold text-[#171412] dark:text-stone-200">
            ملاحظة تسليم المستودع للإنتاج (اختياري)
            <input
              type="text"
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="مثال: تسليم دفعة جزئية لمحطة القص والتلبيس"
              className="mt-1.5 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            />
          </label>

          {localError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {localError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
              يمكنك تقليل الكميات لتنفيذ <strong>صرف جزئي موثق</strong>.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-semibold text-[#5C534B] dark:border-stone-700 dark:text-stone-300"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy || submittedLock || parsedLines.length === 0}
                data-testid="issue-execute-confirm-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                تأكيد الصرف الفعلي ({parsedLines.length} بنود)
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 4. APPEND-ONLY MOVEMENT DETAIL & INDEPENDENT REVERSAL MODAL (SECTION 16 & SCENARIO 8)
// ============================================================================

interface MovementDetailModalProps {
  row: UnifiedLedgerRow | null;
  perms: InventoryRolePermissions;
  busy: boolean;
  onClose: () => void;
  onReverse: (payload: {
    idempotencyKey: string;
    targetMovementId: string;
    reasonAr: string;
  }) => Promise<boolean>;
}

export function MovementDetailModal({
  row,
  perms,
  busy,
  onClose,
  onReverse,
}: MovementDetailModalProps) {
  const [showReverseForm, setShowReverseForm] = useState(false);
  const [reasonAr, setReasonAr] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const sessionKeyRef = useRef<string>("");

  useEffect(() => {
    if (!row) return;
    sessionKeyRef.current = makeSessionKey("IDEM-REV");
    setShowReverseForm(false);
    setReasonAr("");
    setLocalError(null);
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

  const canReverse =
    perms.canReverseMovement &&
    row.recordKind === "PHYSICAL_MOVEMENT" &&
    row.typeCode !== "OPENING_BALANCE" &&
    row.signedPhysicalDelta !== 0;

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reasonAr.trim().length < 5) {
      setLocalError("يجب كتابة سبب التصحيح/العكس (5 أحرف على الأقل).");
      return;
    }
    setLocalError(null);
    const ok = await onReverse({
      idempotencyKey: sessionKeyRef.current,
      targetMovementId: row.refCode,
      reasonAr: reasonAr.trim(),
    });
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل القيد ${row.refCode}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
        data-testid="movement-detail-modal"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#B87A3D]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
                قيد تاريخي محمي (للقراءة فقط) —{" "}
                <span dir="ltr" className="font-mono">
                  {row.refCode}
                </span>
              </h2>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                سجل إضافي فقط (Append-Only): لا يُسمح بتعديل أو حذف القيود السابقة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تفاصيل القيد"
            className="rounded-lg p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-950">
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">النوع</span>
              <div className="font-bold text-[#171412] dark:text-stone-100">{row.typeLabelAr}</div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">نطاق الأثر</span>
              <div className="font-semibold text-[#0E6B4E] dark:text-emerald-400">{row.impactScopeLabelAr}</div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">المادة</span>
              <div className="font-semibold">{row.materialNameAr} (<span dir="ltr" className="font-mono">{row.materialCode}</span>)</div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">التاريخ والوقت</span>
              <div>{formatRiyadhDateTime(row.createdAt)}</div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">الأثر الكمي</span>
              <div dir="ltr" className="font-mono font-bold">
                {row.recordKind === "PHYSICAL_MOVEMENT"
                  ? `${row.signedPhysicalDelta > 0 ? "+" : ""}${row.signedPhysicalDelta} ${row.unit}`
                  : `حجز ${row.signedReservationDelta > 0 ? "+" : ""}${row.signedReservationDelta} ${row.unit} (الفعلي = 0)`}
              </div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">الرصيد قبل ← بعد</span>
              <div dir="ltr" className="font-mono font-bold">
                {row.previousBalance !== null ? `${row.previousBalance} → ${row.resultingBalance}` : "لا يتأثر الفعلي"}
              </div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">المنفذ</span>
              <div>{row.actorName} ({row.actorRole})</div>
            </div>
            <div>
              <span className="text-[10px] text-[#5C534B] dark:text-stone-400">الطلب / المستند</span>
              <div dir="ltr" className="font-mono">
                {row.orderId ?? "—"} {row.documentId ? `· ${row.documentId}` : ""}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E6DDD1] bg-white p-3 dark:border-stone-800 dark:bg-stone-900">
            <div className="text-[10px] font-bold text-[#5C534B] dark:text-stone-400">السبب والملاحظة:</div>
            <p className="mt-1 text-[#171412] dark:text-stone-200">{row.reasonAr}</p>
            {row.notesAr && (
              <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">{row.notesAr}</p>
            )}
            {row.relatedMovementId && (
              <p className="mt-1.5 font-mono text-[11px] text-purple-700 dark:text-purple-300">
                مرجع الحركة الأصلية المعكوسة: {row.relatedMovementId}
              </p>
            )}
          </div>

          {row.legacyWarningAr && (
            <div className="rounded-xl border border-orange-300 bg-orange-50 p-3 text-orange-950 dark:border-orange-700 dark:bg-orange-950/50 dark:text-orange-200">
              {row.legacyWarningAr}
            </div>
          )}

          {/* Independent Correction/Reversal Entry Form (NEVER edits or deletes original!) */}
          {canReverse && !showReverseForm && (
            <button
              type="button"
              onClick={() => setShowReverseForm(true)}
              data-testid="open-reversal-form-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-300 bg-purple-50 px-3.5 py-2 text-xs font-bold text-purple-900 hover:bg-purple-100 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              إنشاء حركة تصحيح / عكس مستقلة (مع بقاء هذا القيد)
            </button>
          )}

          {showReverseForm && (
            <form onSubmit={handleReverse} className="space-y-3 rounded-xl border border-purple-300 bg-purple-50/50 p-3.5 dark:border-purple-800 dark:bg-purple-950/30">
              <div className="font-bold text-purple-900 dark:text-purple-200">
                ستُضاف حركة عكس جديدة بقيمة{" "}
                <span dir="ltr" className="font-mono">
                  {-row.signedPhysicalDelta > 0 ? "+" : ""}
                  {-row.signedPhysicalDelta} {row.unit}
                </span>{" "}
                مرتبطة بـ <span dir="ltr" className="font-mono">{row.refCode}</span> دون حذف القيد الأصلي.
              </div>
              <input
                type="text"
                value={reasonAr}
                onChange={(e) => {
                  setReasonAr(e.target.value);
                  setLocalError(null);
                }}
                data-testid="reversal-reason-input"
                placeholder="سبب التصحيح الإلزامي (مثال: تسجيل كمية خاطئة في إيصال التوريد)"
                className="w-full rounded-lg border border-purple-300 bg-white px-3 py-2 text-xs dark:border-purple-700 dark:bg-stone-900"
              />
              {localError && <div className="text-rose-700 dark:text-rose-300">{localError}</div>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReverseForm(false)}
                  className="rounded-lg border border-[#E3D9CB] px-3 py-1.5 text-xs"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="confirm-reversal-btn"
                  className="rounded-lg bg-purple-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  تسجيل حركة العكس المستقلة
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. ORDER LIFECYCLE STOCK MODAL (RESERVE / CANCEL / RETURN / REVISION — SCENARIOS 3, 9, 10, 11)
// ============================================================================

type LifecycleSubTab = "allocate" | "cancel" | "return" | "revision";

interface OrderLifecycleStockModalProps {
  open: boolean;
  balances: ComputedMaterialBalance[];
  issueOrders: ComputedIssueOrder[];
  perms: InventoryRolePermissions;
  busy: boolean;
  onClose: () => void;
  onAllocate: (payload: {
    idempotencyKey: string;
    orderId: string;
    materialId: string;
    requiredQuantity: number;
    customerName?: string;
    reasonAr?: string;
  }) => Promise<boolean>;
  onCancelOrder: (payload: {
    idempotencyKey: string;
    orderId: string;
    reasonAr: string;
  }) => Promise<boolean>;
  onRecordReturn: (payload: {
    idempotencyKey: string;
    materialId: string;
    orderId: string;
    quantity: number;
    reasonAr: string;
  }) => Promise<boolean>;
  onApplyRevision: (payload: {
    idempotencyKey: string;
    orderId: string;
    revisionCode: string;
    materialId: string;
    oldRequiredQty: number;
    newRequiredQty: number;
    materialState: RevisionMaterialStateKind;
    reasonAr: string;
  }) => Promise<boolean>;
}

export function OrderLifecycleStockModal({
  open,
  balances,
  issueOrders,
  perms,
  busy,
  onClose,
  onAllocate,
  onCancelOrder,
  onRecordReturn,
  onApplyRevision,
}: OrderLifecycleStockModalProps) {
  const [subTab, setSubTab] = useState<LifecycleSubTab>("allocate");
  const [orderId, setOrderId] = useState("ORD-2026-0062");
  const [customerName, setCustomerName] = useState("شركة البنيان الحديث للمشاريع");
  const [materialId, setMaterialId] = useState("MAT-FRAME-001");
  const [qtyStr, setQtyStr] = useState("30");
  const [cancelOrderId, setCancelOrderId] = useState("ORD-2026-0058");
  const [reasonAr, setReasonAr] = useState("");
  const [revCode, setRevCode] = useState("R03");
  const [oldReqStr, setOldReqStr] = useState("20");
  const [newReqStr, setNewReqStr] = useState("25");
  const [matState, setMatState] = useState<RevisionMaterialStateKind>("RESERVED_UNISSUED");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    setReasonAr("");
  }, [open, subTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const cancellableOrders = issueOrders.filter((io) => !io.order.isCancelled);
  const selectedCancelIssue = cancellableOrders.find(
    (io) => io.order.orderId === cancelOrderId
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    let ok = false;

    if (subTab === "allocate") {
      const q = Number(qtyStr);
      if (!Number.isFinite(q) || q <= 0) {
        setLocalError("أدخل كمية مطلوبة موجبة.");
        return;
      }
      ok = await onAllocate({
        idempotencyKey: makeSessionKey("IDEM-ALLOC"),
        orderId: orderId.trim(),
        materialId,
        requiredQuantity: q,
        customerName: customerName.trim(),
        reasonAr: reasonAr.trim() || undefined,
      });
    } else if (subTab === "cancel") {
      if (reasonAr.trim().length < 5) {
        setLocalError("سبب الإلغاء وتحرير الحجوزات إلزامي (5 أحرف على الأقل).");
        return;
      }
      ok = await onCancelOrder({
        idempotencyKey: makeSessionKey("IDEM-CANC"),
        orderId: cancelOrderId,
        reasonAr: reasonAr.trim(),
      });
    } else if (subTab === "return") {
      const q = Number(qtyStr);
      if (!Number.isFinite(q) || q <= 0 || reasonAr.trim().length < 5) {
        setLocalError("أدخل كمية مرتجع موجبة وسبب فحص واستلام المرتجع.");
        return;
      }
      ok = await onRecordReturn({
        idempotencyKey: makeSessionKey("IDEM-RET"),
        materialId,
        orderId: cancelOrderId,
        quantity: q,
        reasonAr: reasonAr.trim(),
      });
    } else {
      const oldQ = Number(oldReqStr);
      const newQ = Number(newReqStr);
      if (!Number.isFinite(oldQ) || !Number.isFinite(newQ) || oldQ === newQ) {
        setLocalError("يجب وجود فرق واضح بين الاحتياج القديم والجديد.");
        return;
      }
      ok = await onApplyRevision({
        idempotencyKey: makeSessionKey("IDEM-ECM"),
        orderId: cancelOrderId,
        revisionCode: revCode.trim() || "R03",
        materialId,
        oldRequiredQty: oldQ,
        newRequiredQty: newQ,
        materialState: matState,
        reasonAr: reasonAr.trim() || "تسوية احتياج مراجعة مواصفات ECM 08",
      });
    }

    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="عمليات الحجز والإلغاء والمرتجعات والمراجعات"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
        data-testid="lifecycle-stock-modal"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                دورة الطلبات والمراجعات والحجوزات (الربط مع 07 و08)
              </h2>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                حجز عند الاعتماد · تحرير الإلغاء · مرتجع فعلي مفحوص · تسوية مراجعات ECM
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحجوزات"
            className="rounded-lg p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-[#E3D9CB] bg-[#F2EDE6]/60 p-2 text-xs sm:grid-cols-4 dark:border-stone-800 dark:bg-stone-950">
          {(
            [
              { id: "allocate", label: "حجز اعتماد (07)" },
              { id: "cancel", label: "إلغاء وتحرير حجز" },
              { id: "return", label: "إرجاع مواد فعلي" },
              { id: "revision", label: "تسوية مراجعة (08)" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              data-testid={`lifecycle-tab-${t.id}`}
              className={`rounded-lg px-2.5 py-2 font-semibold transition ${
                subTab === t.id
                  ? "bg-white text-[#0E6B4E] shadow-xs dark:bg-stone-800 dark:text-emerald-400"
                  : "text-[#5C534B] hover:bg-white/60 dark:text-stone-400"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          {subTab === "allocate" && (
            <>
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-[11px] text-blue-950 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                <strong>قاعدة شاشة 07:</strong> الاعتماد يُنشئ حجزاً يخفض <strong>المتاح للتخصيص</strong> فقط ويبقي <strong>الرصيد الفعلي ثابتاً</strong> (لا يخصم الفعلي قبل الصرف).
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="font-semibold">
                  رقم الطلب المعتمد
                  <input
                    type="text"
                    dir="ltr"
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    data-testid="alloc-order-input"
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
                <label className="font-semibold">
                  العميل
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="font-semibold">
                  المادة
                  <select
                    value={materialId}
                    onChange={(e) => setMaterialId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                  >
                    {balances.map((b) => (
                      <option key={b.material.materialId} value={b.material.materialId}>
                        {b.material.code} — {b.material.nameAr} (متاح: {b.available})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="font-semibold">
                  الكمية المطلوبة للتخصيص
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={qtyStr}
                    onChange={(e) => setQtyStr(e.target.value)}
                    data-testid="alloc-qty-input"
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
              </div>
            </>
          )}

          {subTab === "cancel" && (
            <>
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <strong>قاعدة الإلغاء:</strong> تتحرر الحجوزات غير المصروفة فقط ويرتفع المتاح مع بقاء الرصيد الفعلي ثابتاً. أي مواد صُرفت فعلياً سابقاً <strong>لا تعود للمخزون تلقائياً</strong> وتحتاج «إرجاع مواد فعلي» بعد استلامها وفحصها.
              </div>
              <label className="block font-semibold">
                اختر الطلب المراد إلغاء حجوزاته
                <select
                  value={cancelOrderId}
                  onChange={(e) => setCancelOrderId(e.target.value)}
                  data-testid="cancel-order-select"
                  className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                >
                  {cancellableOrders.map((io) => (
                    <option key={io.order.orderId} value={io.order.orderId}>
                      {io.order.orderId} — {io.order.customerName} ({io.derivedStatusLabelAr})
                    </option>
                  ))}
                </select>
              </label>
              {selectedCancelIssue && selectedCancelIssue.hasIssuedAny && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-[11px] text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                  <strong>تنبيه مواد مصروفة مسبقاً:</strong> هذا الطلب يحتوي على مواد صُرفت فعلياً للإنتاج ولن تُضاف تلقائياً للرصيد الفعلي عند الإلغاء.
                </div>
              )}
              <label className="block font-semibold">
                سبب إلغاء الطلب وتحرير الحجز (إلزامي)
                <input
                  type="text"
                  value={reasonAr}
                  onChange={(e) => setReasonAr(e.target.value)}
                  data-testid="cancel-reason-input"
                  placeholder="مثال: إلغاء العميل للطلب قبل بدء التصنيع"
                  className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                />
              </label>
            </>
          )}

          {subTab === "return" && (
            <>
              <div className="rounded-xl border border-teal-300 bg-teal-50 p-3 text-[11px] text-teal-950 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200">
                يُزيد الرصيد الفعلي فقط عند استلام وفحص مواد قابلة للإرجاع فعلياً داخل المستودع.
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="font-semibold">
                  الطلب المرتبط
                  <input
                    type="text"
                    dir="ltr"
                    value={cancelOrderId}
                    onChange={(e) => setCancelOrderId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
                <label className="font-semibold">
                  المادة المستلمة كمرتجع
                  <select
                    value={materialId}
                    onChange={(e) => setMaterialId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                  >
                    {balances.map((b) => (
                      <option key={b.material.materialId} value={b.material.materialId}>
                        {b.material.code} — {b.material.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="font-semibold">
                  الكمية المرتجعة الصالحة
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={qtyStr}
                    onChange={(e) => setQtyStr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
                <label className="font-semibold">
                  توثيق فحص المرتجع (إلزامي)
                  <input
                    type="text"
                    value={reasonAr}
                    onChange={(e) => setReasonAr(e.target.value)}
                    placeholder="مثال: أقفال سليمة غير مستخدمة أُعيدت للمستودع"
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
              </div>
            </>
          )}

          {subTab === "revision" && (
            <>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-3 text-[11px] text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
                <strong>قاعدة ECM (08):</strong> فرق قائمة المواد BOM ليس تلقائياً حركة مخزنية فعلية؛ يُعدّل الحجز فقط للكميات غير المصروفة، ولا تُرجع المواد المستهلكة تلقائياً.
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="font-semibold">
                  رقم الطلب
                  <input
                    type="text"
                    dir="ltr"
                    value={cancelOrderId}
                    onChange={(e) => setCancelOrderId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
                <label className="font-semibold">
                  رقم المراجعة
                  <input
                    type="text"
                    dir="ltr"
                    value={revCode}
                    onChange={(e) => setRevCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
                <label className="font-semibold">
                  الحالة المخزنية للمادة
                  <select
                    value={matState}
                    onChange={(e) => setMatState(e.target.value as RevisionMaterialStateKind)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                  >
                    <option value="RESERVED_UNISSUED">محجوزة ولم تُصرف</option>
                    <option value="ISSUED_TO_FLOOR">مصروفة للورشة</option>
                    <option value="CONSUMED_IN_PRODUCTION">مستهلكة في الإنتاج</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="font-semibold sm:col-span-1">
                  المادة
                  <select
                    value={materialId}
                    onChange={(e) => setMaterialId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                  >
                    {balances.map((b) => (
                      <option key={b.material.materialId} value={b.material.materialId}>
                        {b.material.code} — {b.material.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="font-semibold">
                  الاحتياج القديم
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={oldReqStr}
                    onChange={(e) => setOldReqStr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
                <label className="font-semibold">
                  الاحتياج الجديد
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={newReqStr}
                    onChange={(e) => setNewReqStr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                  />
                </label>
              </div>
              <label className="block font-semibold">
                سبب المراجعة
                <input
                  type="text"
                  value={reasonAr}
                  onChange={(e) => setReasonAr(e.target.value)}
                  placeholder="مثال: تعديل مقاس العرض أو نوع القفل بموجب مراجعة R03"
                  className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                />
              </label>
            </>
          )}

          {localError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {localError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-semibold text-[#5C534B] dark:border-stone-700 dark:text-stone-300"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy || (subTab === "return" ? !perms.canRecordReturn : !perms.canManageReservations)}
              data-testid="lifecycle-confirm-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              تنفيذ وتوثيق الحدث
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 6. IMPORT & EXPORT DATA MODAL (SECTION 36 & SCENARIO 17)
// ============================================================================

interface ImportExportModalProps {
  open: boolean;
  existingMovementIds: Set<string>;
  perms: InventoryRolePermissions;
  busy: boolean;
  onClose: () => void;
  onExportFullJson: () => void;
  onExportFilmsJson: () => void;
  onExportMaterialsCsv: () => void;
  onImportJson: (rawJson: string, confirmReplace: boolean) => Promise<boolean>;
  onResetDemo: () => Promise<void>;
}

export function ImportExportModal({
  open,
  existingMovementIds,
  perms,
  busy,
  onClose,
  onExportFullJson,
  onExportFilmsJson,
  onExportMaterialsCsv,
  onImportJson,
  onResetDemo,
}: ImportExportModalProps) {
  const [rawJson, setRawJson] = useState("");
  const [preview, setPreview] = useState<InventoryImportValidationResult | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRawJson("");
    setPreview(null);
    setConfirmReplace(false);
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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setRawJson(text);
      setPreview(validateInventoryImportJson(text, existingMovementIds));
      setConfirmReplace(false);
    };
    reader.readAsText(file, "utf-8");
  };

  const handleValidateClick = () => {
    setPreview(validateInventoryImportJson(rawJson, existingMovementIds));
    setConfirmReplace(false);
  };

  const handleImportConfirm = async () => {
    if (!preview?.ok || !confirmReplace) return;
    const ok = await onImportJson(rawJson, true);
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="تصدير واستيراد بيانات المخزون"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
        data-testid="import-export-modal"
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                تصدير واستيراد بيانات المخزون والتكامل مع الشاشات (03 / 07 / 08 / 09)
              </h2>
              <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                تصدير JSON/CSV آمن · استيراد مع كشف التعارضات ومعالجة قيود «خصم اعتماد» التاريخية
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[80vh] space-y-5 overflow-y-auto p-5 text-xs">
          {/* Export section */}
          <div className="space-y-2.5">
            <h3 className="font-bold text-[#171412] dark:text-stone-100">تصدير البيانات</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={onExportFullJson}
                data-testid="export-full-json-btn"
                className="flex items-center justify-center gap-2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-3 font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              >
                <Download className="h-4 w-4 text-[#0E6B4E]" />
                تصدير المخزون JSON
              </button>
              <button
                type="button"
                onClick={onExportFilmsJson}
                data-testid="export-films-json-btn"
                className="flex items-center justify-center gap-2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-3 font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              >
                <FileJson className="h-4 w-4 text-[#B87A3D]" />
                توفر الألوان لشاشة 03
              </button>
              <button
                type="button"
                onClick={onExportMaterialsCsv}
                data-testid="export-materials-csv-btn"
                className="flex items-center justify-center gap-2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-3 font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                جدول المواد CSV
              </button>
            </div>
          </div>

          {/* Import section */}
          <div className="space-y-2.5 border-t border-[#E6DDD1] pt-4 dark:border-stone-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-[#171412] dark:text-stone-100">
                استيراد بيانات مخزون JSON (مع فحص التعارضات)
              </h3>
              {perms.canImportJson && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-1.5 font-semibold hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800">
                  <Upload className="h-3.5 w-3.5 text-[#0E6B4E]" />
                  اختيار ملف JSON
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {!perms.canImportJson ? (
              <p className="rounded-xl bg-[#FAF8F5] p-3 text-[#5C534B] dark:bg-stone-800/70 dark:text-stone-400">
                استيراد البيانات متاح فقط لمدير المصنع أو مسؤول المستودع.
              </p>
            ) : (
              <>
                <textarea
                  rows={5}
                  dir="ltr"
                  value={rawJson}
                  onChange={(e) => {
                    setRawJson(e.target.value);
                    setPreview(null);
                  }}
                  data-testid="import-json-textarea"
                  placeholder='{"schemaVersion":"1.0.0","materials":[...],"stockMovements":[...]}'
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!rawJson.trim()}
                    onClick={handleValidateClick}
                    data-testid="validate-import-btn"
                    className="rounded-xl border border-[#0E6B4E] px-3.5 py-2 font-bold text-[#0E6B4E] hover:bg-[#0E6B4E]/10 disabled:opacity-40 dark:text-emerald-400"
                  >
                    فحص الملف وكشف التعارضات
                  </button>
                </div>

                {preview && (
                  <div className="space-y-3 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-700 dark:bg-stone-950">
                    <div className="flex flex-wrap items-center gap-3 font-semibold">
                      <span>الإصدار: <strong dir="ltr" className="font-mono">{preview.summary.schemaVersion}</strong></span>
                      <span>المواد: <strong>{preview.summary.materialsCount}</strong></span>
                      <span>الحركات: <strong>{preview.summary.movementsCount}</strong></span>
                      <span>الحجوزات: <strong>{preview.summary.reservationEventsCount}</strong></span>
                      <span>أوامر الصرف: <strong>{preview.summary.issueOrdersCount}</strong></span>
                    </div>

                    {preview.errorsAr.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                        <div className="flex items-center gap-1.5 font-bold">
                          <AlertOctagon className="h-4 w-4" />
                          أخطاء تمنع الاستيراد ({preview.errorsAr.length}):
                        </div>
                        <ul className="list-disc pr-5">
                          {preview.errorsAr.map((e, i) => (
                            <li key={i}>{e}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {preview.warningsAr.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                        <div className="flex items-center gap-1.5 font-bold">
                          <AlertTriangle className="h-4 w-4" />
                          تنبيهات وتعارضات ({preview.warningsAr.length}):
                        </div>
                        <ul className="list-disc pr-5">
                          {preview.warningsAr.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {preview.ok && (
                      <div className="space-y-2 border-t border-[#E6DDD1] pt-2.5 dark:border-stone-800">
                        <label className="flex items-start gap-2 font-semibold text-[#171412] dark:text-stone-100">
                          <input
                            type="checkbox"
                            checked={confirmReplace}
                            onChange={(e) => setConfirmReplace(e.target.checked)}
                            data-testid="confirm-replace-checkbox"
                            className="mt-0.5 rounded"
                          />
                          <span>
                            أؤكد استبدال مجموعة بيانات المخزون الحالية بالملف المفحوص أعلاه (دون دمج صامت أو تكرار قيود).
                          </span>
                        </label>
                        <button
                          type="button"
                          disabled={!confirmReplace || busy}
                          onClick={handleImportConfirm}
                          data-testid="confirm-import-btn"
                          className="rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B553E] disabled:opacity-40"
                        >
                          تأكيد الاستيراد
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Demo Reset */}
          {perms.canResetDemo && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6DDD1] pt-4 dark:border-stone-800">
              <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                استعادة البيانات المرجعية القياسية (بما يشمل ORD-2026-0042 وORD-2026-0051 وجميع أفلام الألوان).
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onResetDemo();
                  onClose();
                }}
                data-testid="reset-inventory-demo-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <History className="h-3.5 w-3.5" />
                إعادة ضبط بيانات المحاكاة
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Re-export MOVEMENT_TYPE_META usage guard if needed
export { MOVEMENT_TYPE_META };
