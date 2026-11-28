"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  History,
  Layers,
  MapPin,
  Package,
  PackageCheck,
  Printer,
  ShieldAlert,
  SlidersHorizontal,
  Truck,
  X,
} from "lucide-react";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import {
  ISSUE_ORDER_STATUS_META,
  MATERIAL_CATEGORY_META,
  ORDER_REFERENCE_METADATA,
  STOCK_STATUS_META,
  type InventoryRolePermissions,
} from "@/domain/inventory/config";
import {
  formatQty,
  formatRiyadhDateTime,
  formatWastePct,
} from "@/domain/inventory/engine";
import type {
  ComputedIssueOrder,
  ComputedMaterialBalance,
  UnifiedLedgerRow,
} from "@/domain/inventory/types";

// ============================================================================
// 1. MATERIAL DETAILS DRAWER (SECTION 11)
// ============================================================================

interface MaterialDetailDrawerProps {
  balance: ComputedMaterialBalance | null;
  ledgerRows: UnifiedLedgerRow[];
  perms: InventoryRolePermissions;
  onClose: () => void;
  onOpenSupply: (materialId: string) => void;
  onOpenStocktake: (materialId: string) => void;
  onFilterLedgerByMaterial: (materialId: string) => void;
  onOpenIssueOrder: (issueOrderId: string) => void;
  onUpdatePolicy: (params: {
    materialId: string;
    reorderPoint: number;
    wasteRate: number;
  }) => Promise<void>;
  onCopyCode: (code: string) => void;
  busy: boolean;
}

export function MaterialDetailDrawer({
  balance,
  ledgerRows,
  perms,
  onClose,
  onOpenSupply,
  onOpenStocktake,
  onFilterLedgerByMaterial,
  onOpenIssueOrder,
  onUpdatePolicy,
  onCopyCode,
  busy,
}: MaterialDetailDrawerProps) {
  const [editingPolicy, setEditingPolicy] = useState(false);
  const [reorderInput, setReorderInput] = useState("");
  const [wastePctInput, setWastePctInput] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!balance) return;
    setEditingPolicy(false);
    setReorderInput(String(balance.material.reorderPoint));
    setWastePctInput(String(Math.round(balance.material.wasteRate * 1000) / 10));
  }, [balance]);

  useEffect(() => {
    if (!balance) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [balance, onClose]);

  if (!balance) return null;

  const mat = balance.material;
  const catMeta = MATERIAL_CATEGORY_META[mat.category];
  const stMeta = STOCK_STATUS_META[balance.stockStatus];
  const recentRows = ledgerRows
    .filter((r) => r.materialId === mat.materialId)
    .slice(0, 8);

  const handleCopy = () => {
    onCopyCode(mat.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const rp = Number(reorderInput);
    const wp = Number(wastePctInput);
    if (!Number.isFinite(rp) || rp < 0 || !Number.isFinite(wp) || wp < 0 || wp > 50) {
      return;
    }
    await onUpdatePolicy({
      materialId: mat.materialId,
      reorderPoint: rp,
      wasteRate: wp / 100,
    });
    setEditingPolicy(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل المادة ${mat.nameAr}`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-r border-[#E3D9CB] bg-[#FAF8F5] shadow-2xl dark:border-stone-700 dark:bg-stone-950"
        onClick={(e) => e.stopPropagation()}
        data-testid="material-detail-drawer"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-white px-5 py-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="rounded-md bg-[#171412] px-2.5 py-0.5 font-mono text-xs font-semibold text-white dark:bg-stone-800"
              >
                {mat.code}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${catMeta.badgeClass}`}
              >
                {catMeta.labelAr}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${stMeta.badgeClass}`}
              >
                {balance.stockStatusLabelAr}
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#171412] dark:text-stone-100">
              {mat.nameAr}
            </h2>
            {mat.descriptionAr && (
              <p className="text-xs leading-relaxed text-[#5C534B] dark:text-stone-400">
                {mat.descriptionAr}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق درج تفاصيل المادة"
            className="rounded-lg border border-[#E3D9CB] p-2 text-[#5C534B] transition hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Data inconsistency banner if any */}
          {balance.inconsistencyReasonsAr.length > 0 && (
            <div className="rounded-xl border border-red-400 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-700 dark:bg-red-950/50 dark:text-red-200">
              <div className="mb-1 flex items-center gap-2 font-bold">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>تنبيه عدم اتساق بيانات (لم يُخفَ أو يُصفّر صامتاً)</span>
              </div>
              <ul className="list-disc space-y-1 pr-5">
                {balance.inconsistencyReasonsAr.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Core Stock Balance Summary (On Hand / Reserved / Available) */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
              <div className="text-[11px] font-medium text-[#5C534B] dark:text-stone-400">
                الرصيد الفعلي (On-Hand)
              </div>
              <div
                dir="ltr"
                className="mt-1 font-mono text-2xl font-bold text-[#171412] dark:text-stone-100"
                data-testid="drawer-onhand-val"
              >
                {formatQty(balance.onHand, mat.unitKind)}
              </div>
              <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                {mat.unit} · مشتق من السجل
              </div>
            </div>

            <div className="rounded-xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
              <div className="text-[11px] font-medium text-[#5C534B] dark:text-stone-400">
                المحجوز للطلبات (Reserved)
              </div>
              <div
                dir="ltr"
                className="mt-1 font-mono text-2xl font-bold text-blue-700 dark:text-blue-400"
                data-testid="drawer-reserved-val"
              >
                {formatQty(balance.reserved, mat.unitKind)}
              </div>
              <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                {balance.activeReservations.length} حجوزات نشطة
              </div>
            </div>

            <div className="rounded-xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
              <div className="text-[11px] font-medium text-[#5C534B] dark:text-stone-400">
                المتاح للتخصيص (Available)
              </div>
              <div
                dir="ltr"
                className={`mt-1 font-mono text-2xl font-bold ${
                  balance.available < 0
                    ? "text-red-700 dark:text-red-400"
                    : balance.available === 0
                      ? "text-rose-700 dark:text-rose-400"
                      : balance.available <= mat.reorderPoint
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-[#0E6B4E] dark:text-emerald-400"
                }`}
                data-testid="drawer-available-val"
              >
                {formatQty(balance.available, mat.unitKind)}
              </div>
              <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                الفعلي − المحجوز
              </div>
            </div>
          </div>

          {/* Visual Level Bar & Secondary Specs */}
          <div className="rounded-xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#171412] dark:text-stone-200">
                مستوى المخزون المتاح مقابل المقياس المرجعي
              </span>
              <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                {balance.levelBasisLabelAr}
              </span>
            </div>
            <div className="relative h-3 w-full overflow-hidden rounded-full bg-[#F2EDE6] dark:bg-stone-800">
              <div
                className={`h-full rounded-full transition-all ${stMeta.barClass}`}
                style={{ width: `${balance.levelPercent}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#171412] dark:bg-amber-300"
                style={{ right: `${balance.reorderMarkerPercent}%` }}
                title={`حد إعادة الطلب: ${formatQty(mat.reorderPoint, mat.unitKind)} ${mat.unit}`}
              />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <span className="text-[#5C534B] dark:text-stone-400">حد إعادة الطلب:</span>
                <div dir="ltr" className="font-mono font-bold text-[#171412] dark:text-stone-100">
                  {formatQty(mat.reorderPoint, mat.unitKind)} {mat.unit}
                </div>
              </div>
              <div>
                <span className="text-[#5C534B] dark:text-stone-400">نسبة الهالك:</span>
                <div dir="ltr" className="font-mono font-bold text-[#171412] dark:text-stone-100">
                  {formatWastePct(mat.wasteRate)}
                </div>
              </div>
              <div>
                <span className="text-[#5C534B] dark:text-stone-400">قيد التوريد (متوقع):</span>
                <div dir="ltr" className="font-mono font-bold text-[#B87A3D] dark:text-amber-400">
                  {mat.incomingQty > 0
                    ? `+${formatQty(mat.incomingQty, mat.unitKind)} ${mat.unit}`
                    : "لا يوجد"}
                </div>
              </div>
              <div>
                <span className="text-[#5C534B] dark:text-stone-400">موقع التخزين:</span>
                <div className="flex items-center gap-1 font-mono font-semibold text-[#171412] dark:text-stone-100">
                  <MapPin className="h-3 w-3 text-[#B87A3D]" />
                  <span dir="ltr">{mat.storageLocation ?? "—"}</span>
                </div>
              </div>
            </div>
            {mat.incomingQty > 0 && mat.incomingEtaAr && (
              <p className="mt-2 rounded-lg bg-amber-50/80 px-3 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                ملاحظة التوريد المتوقع: {mat.incomingEtaAr} (لا يُضاف إلى الرصيد الفعلي قبل الاستلام الموثق).
              </p>
            )}
            <p className="mt-2 text-[11px] text-[#5C534B] dark:text-stone-400">
              مبدأ الهالك: نسبة الهالك ({formatWastePct(mat.wasteRate)}) تُستخدم لاحتساب كمية الاحتياج في BOM فقط ولا تُخصم كحركة مستقلة مرتين؛ وتعديلها لا يغيّر كميات أوامر الصرف المنفذة سابقاً.
            </p>

            {perms.canEditPoliciesAndThresholds && (
              <div className="mt-3 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
                {!editingPolicy ? (
                  <button
                    type="button"
                    onClick={() => setEditingPolicy(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    تعديل حد إعادة الطلب أو نسبة الهالك
                  </button>
                ) : (
                  <form onSubmit={handleSavePolicy} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="text-[11px] font-medium text-[#5C534B] dark:text-stone-300">
                      حد إعادة الطلب ({mat.unit})
                      <input
                        type="number"
                        min={0}
                        step={mat.unitKind === "PIECE" ? "1" : "0.5"}
                        value={reorderInput}
                        onChange={(e) => setReorderInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                      />
                    </label>
                    <label className="text-[11px] font-medium text-[#5C534B] dark:text-stone-300">
                      نسبة الهالك (%)
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={wastePctInput}
                        onChange={(e) => setWastePctInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                      />
                    </label>
                    <div className="flex items-end gap-1.5">
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#0E6B4E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B553E] disabled:opacity-50"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPolicy(false)}
                        className="rounded-lg border border-[#E3D9CB] px-2.5 py-1.5 text-xs text-[#5C534B] dark:border-stone-700 dark:text-stone-300"
                      >
                        إلغاء
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Active Reservations per Order */}
          <div className="rounded-xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#171412] dark:text-stone-100">
                <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                الحجوزات المرتبطة بالطلبات ({balance.activeReservations.length})
              </h3>
              {balance.openShortageQty > 0 && (
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                  نقص مفتوح: {formatQty(balance.openShortageQty, mat.unitKind)} {mat.unit}
                </span>
              )}
            </div>

            {balance.activeReservations.length === 0 ? (
              <p className="rounded-lg bg-[#FAF8F5] p-3 text-center text-xs text-[#5C534B] dark:bg-stone-800/60 dark:text-stone-400">
                لا توجد حجوزات نشطة حالياً على هذه المادة.
              </p>
            ) : (
              <div className="space-y-2">
                {balance.activeReservations.map((r) => {
                  const ordMeta = ORDER_REFERENCE_METADATA[r.orderId];
                  return (
                    <div
                      key={`${r.orderId}-${r.reservationId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-950/60"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/orders/${encodeURIComponent(r.orderId)}`}
                            className="font-mono font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                            dir="ltr"
                          >
                            {r.orderId}
                          </Link>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              r.shortageQty > 0
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200"
                                : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                            }`}
                          >
                            {r.shortageQty > 0 ? "تخصيص جزئي مع نقص" : "مخصص بالكامل"}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                          {ordMeta?.customerName ?? "طلب معتمد"} · تاريخ الحجز:{" "}
                          {formatRiyadhDateTime(r.firstReservedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-left">
                          <div dir="ltr" className="font-mono font-bold text-blue-700 dark:text-blue-400">
                            {formatQty(r.reservedQty, mat.unitKind)} {r.unit}
                          </div>
                          {r.shortageQty > 0 && (
                            <div dir="ltr" className="font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              نقص: {formatQty(r.shortageQty, mat.unitKind)} {r.unit}
                            </div>
                          )}
                        </div>
                        {r.relatedIssueOrderId && (
                          <button
                            type="button"
                            onClick={() => onOpenIssueOrder(r.relatedIssueOrderId!)}
                            className="rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                          >
                            {r.relatedIssueOrderId}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Movements & Events */}
          <div className="rounded-xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#171412] dark:text-stone-100">
                <History className="h-4 w-4 text-[#B87A3D]" />
                أحدث الحركات والأحداث على المادة
              </h3>
              <button
                type="button"
                onClick={() => {
                  onFilterLedgerByMaterial(mat.materialId);
                  onClose();
                }}
                className="text-xs font-semibold text-[#0E6B4E] hover:underline dark:text-emerald-400"
              >
                عرض كامل السجل ←
              </button>
            </div>
            <div className="space-y-2">
              {recentRows.map((row) => (
                <div
                  key={row.rowId}
                  className="flex items-start justify-between gap-3 rounded-lg border border-[#E6DDD1] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-950/60"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span dir="ltr" className="font-mono text-[11px] font-semibold text-[#171412] dark:text-stone-200">
                        {row.refCode}
                      </span>
                      <span className="font-semibold text-[#171412] dark:text-stone-100">
                        {row.typeLabelAr}
                      </span>
                      {row.orderId && (
                        <span dir="ltr" className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[10px] dark:bg-stone-800">
                          {row.orderId}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-[#5C534B] dark:text-stone-400">
                      {row.reasonAr}
                    </p>
                    <div className="text-[10px] text-[#5C534B] dark:text-stone-500">
                      {row.actorName} · {formatRiyadhDateTime(row.createdAt)}
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    {row.recordKind === "PHYSICAL_MOVEMENT" ? (
                      <>
                        <div
                          dir="ltr"
                          className={`font-mono text-xs font-bold ${
                            row.signedPhysicalDelta > 0
                              ? "text-[#0E6B4E] dark:text-emerald-400"
                              : row.signedPhysicalDelta < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-amber-600"
                          }`}
                        >
                          {row.signedPhysicalDelta > 0 ? "+" : ""}
                          {formatQty(row.signedPhysicalDelta, mat.unitKind)} {row.unit}
                        </div>
                        <div dir="ltr" className="font-mono text-[10px] text-[#5C534B] dark:text-stone-400">
                          {row.previousBalance} → {row.resultingBalance}
                        </div>
                      </>
                    ) : (
                      <>
                        <div dir="ltr" className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                          حجز {row.signedReservationDelta >= 0 ? "+" : ""}
                          {formatQty(row.signedReservationDelta, mat.unitKind)}
                        </div>
                        <div className="text-[10px] text-[#5C534B] dark:text-stone-400">
                          الفعلي = 0
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions (Role-Gated) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-white px-5 py-3.5 dark:border-stone-800 dark:bg-stone-900">
          <div className="flex flex-wrap items-center gap-2">
            {perms.canRecordSupply && (
              <button
                type="button"
                onClick={() => onOpenSupply(mat.materialId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0B553E]"
              >
                <ArrowDownCircle className="h-3.5 w-3.5" />
                تسجيل توريد
              </button>
            )}
            {perms.canPerformStocktake && (
              <button
                type="button"
                onClick={() => onOpenStocktake(mat.materialId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#B87A3D] bg-[#B87A3D]/10 px-3.5 py-2 text-xs font-semibold text-[#7B4C1F] transition hover:bg-[#B87A3D]/20 dark:text-amber-300"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                بدء جرد
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] px-3 py-2 text-xs font-semibold text-[#171412] transition hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "تم النسخ" : "نسخ الرمز"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onFilterLedgerByMaterial(mat.materialId);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] px-3 py-2 text-xs font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <History className="h-3.5 w-3.5" />
            سجل الحركات
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. MATERIAL ISSUE ORDER DETAILS DRAWER (SECTION 26)
// ============================================================================

interface IssueOrderDrawerProps {
  computedIssue: ComputedIssueOrder | null;
  perms: InventoryRolePermissions;
  onClose: () => void;
  onOpenExecuteIssue: (issueOrderId: string) => void;
  onCoverShortage: (issueOrderId: string, materialId?: string) => Promise<void>;
  onOpenSupply: (materialId: string) => void;
  busy: boolean;
}

export function IssueOrderDrawer({
  computedIssue,
  perms,
  onClose,
  onOpenExecuteIssue,
  onCoverShortage,
  onOpenSupply,
  busy,
}: IssueOrderDrawerProps) {
  const [showLocalPrintPreview, setShowLocalPrintPreview] = useState(false);

  useEffect(() => {
    setShowLocalPrintPreview(false);
  }, [computedIssue?.order.issueOrderId]);

  useEffect(() => {
    if (!computedIssue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [computedIssue, onClose]);

  if (!computedIssue) return null;

  const { order, derivedStatus, derivedStatusLabelAr, itemsWithLiveStock } =
    computedIssue;
  const stMeta = ISSUE_ORDER_STATUS_META[derivedStatus];
  const docsUrl = buildDocumentsCenterUrl({
    orderId: order.orderId,
    doc: "material_issue",
    role: "warehouse_manager",
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل أمر الصرف ${order.issueOrderId}`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-3xl flex-col overflow-hidden border-r border-[#E3D9CB] bg-[#FAF8F5] shadow-2xl dark:border-stone-700 dark:bg-stone-950"
        onClick={(e) => e.stopPropagation()}
        data-testid="issue-order-drawer"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-white px-5 py-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="rounded-md bg-[#171412] px-2.5 py-0.5 font-mono text-xs font-semibold text-white dark:bg-stone-800"
              >
                {order.issueOrderId}
              </span>
              <Link
                href={`/orders/${encodeURIComponent(order.orderId)}`}
                dir="ltr"
                className="inline-flex items-center gap-1 rounded-md border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-0.5 font-mono text-xs font-bold text-[#0E6B4E] hover:underline dark:border-stone-700 dark:bg-stone-800 dark:text-emerald-400"
              >
                {order.orderId}
                <ExternalLink className="h-3 w-3" />
              </Link>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${stMeta.badgeClass}`}
                data-testid="issue-drawer-status"
              >
                {derivedStatusLabelAr}
              </span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#171412] dark:text-stone-100">
              أمر صرف مواد — {order.customerName}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C534B] dark:text-stone-400">
              <span>المواصفات: <strong dir="ltr" className="font-mono">{order.specVersion}</strong></span>
              <span>المسؤول: <strong>{order.responsibleAr}</strong></span>
              <span>الإنشاء: {formatRiyadhDateTime(order.createdAt)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق درج أمر الصرف"
            className="rounded-lg border border-[#E3D9CB] p-2 text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Print disclaimer */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <strong>قاعدة تشغيلية ملزمة:</strong> معاينة أو طباعة أمر الصرف في شاشة المستندات (09) <strong>لا تُنفّذ صرفاً فعلياً ولا تخصم الرصيد</strong>؛ يتم خصم المخزون فقط عبر تنفيذ الصرف الفعلي الموثق من مسؤول المستودع.
            </div>
          </div>

          {order.isCancelled && (
            <div className="rounded-xl border border-stone-400 bg-stone-100 p-3 text-xs text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200">
              <strong>تم إلغاء أمر الصرف:</strong> {order.cancelReasonAr ?? "ملغى وفق قواعد العمل"}
              {order.cancelledAt ? ` (${formatRiyadhDateTime(order.cancelledAt)})` : ""}
            </div>
          )}

          {/* Cover Shortage Banner when supply arrived! */}
          {computedIssue.canCoverShortageNow && perms.canManageReservations && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400 bg-emerald-50 p-3.5 text-xs text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200">
              <div className="space-y-0.5">
                <div className="font-bold">
                  أصبح الرصيد متاحاً لتغطية النقص في هذا الأمر!
                </div>
                <p>
                  يمكنك الآن استكمال الحجز للكميات الناقصة دون إنشاء صرف فعلي تلقائي.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onCoverShortage(order.issueOrderId)}
                data-testid="drawer-cover-shortage-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
              >
                <PackageCheck className="h-4 w-4" />
                استكمال حجز النقص الآن
              </button>
            </div>
          )}

          {/* Items BOM Table */}
          <div className="overflow-hidden rounded-xl border border-[#E3D9CB] bg-white dark:border-stone-800 dark:bg-stone-900">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[#E3D9CB] bg-[#F2EDE6]/70 text-[11px] font-bold text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/70 dark:text-stone-300">
                  <tr>
                    <th className="px-3 py-2.5">المادة</th>
                    <th className="px-2.5 py-2.5 text-center">الأساسي</th>
                    <th className="px-2.5 py-2.5 text-center">الهالك</th>
                    <th className="px-2.5 py-2.5 text-center">الإجمالي</th>
                    <th className="px-2.5 py-2.5 text-center">المحجوز</th>
                    <th className="px-2.5 py-2.5 text-center">المصروف</th>
                    <th className="px-2.5 py-2.5 text-center">المتبقي</th>
                    <th className="px-2.5 py-2.5 text-center">النقص</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
                  {itemsWithLiveStock.map((it) => (
                    <tr key={it.materialId} className="hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#171412] dark:text-stone-100">
                          {it.materialNameAr}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-[#5C534B] dark:text-stone-400">
                          <span dir="ltr" className="font-mono">{it.materialCode}</span>
                          <span>({it.unit})</span>
                          <span>· هالك الأمر: {formatWastePct(it.wasteRateAtCreation)}</span>
                        </div>
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono">
                        {it.baseQuantity}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono text-[#5C534B] dark:text-stone-400">
                        +{it.wasteQuantity}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono font-bold">
                        {it.requiredQuantity}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono font-semibold text-blue-700 dark:text-blue-400">
                        {it.allocatedQuantity}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                        {it.issuedQuantity}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono font-semibold">
                        {it.remainingToIssue}
                      </td>
                      <td className="px-2.5 py-2.5 text-center">
                        {it.shortageQuantity > 0 ? (
                          <div className="flex flex-col items-center gap-1">
                            <span dir="ltr" className="rounded bg-rose-100 px-1.5 py-0.5 font-mono font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                              -{it.shortageQuantity}
                            </span>
                            {it.coverableShortageNow > 0 && perms.canManageReservations ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  onCoverShortage(order.issueOrderId, it.materialId)
                                }
                                className="text-[10px] font-bold text-[#0E6B4E] underline dark:text-emerald-400"
                              >
                                تغطية ({it.coverableShortageNow})
                              </button>
                            ) : perms.canRecordSupply ? (
                              <button
                                type="button"
                                onClick={() => onOpenSupply(it.materialId)}
                                className="text-[10px] font-semibold text-[#B87A3D] underline"
                              >
                                توريد
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="font-mono text-[#5C534B] dark:text-stone-500">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {order.notesAr && (
            <div className="rounded-xl border border-[#E3D9CB] bg-white p-3.5 text-xs text-[#5C534B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
              <strong className="text-[#171412] dark:text-stone-100">ملاحظات المستودع:</strong>{" "}
              {order.notesAr}
            </div>
          )}

          {order.relatedMovementIds.length > 0 && (
            <div className="rounded-xl border border-[#E3D9CB] bg-white p-3.5 text-xs dark:border-stone-800 dark:bg-stone-900">
              <div className="mb-1.5 font-bold text-[#171412] dark:text-stone-100">
                حركات الصرف الفعلية المرتبطة ({order.relatedMovementIds.length}):
              </div>
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {order.relatedMovementIds.map((mid) => (
                  <span
                    key={mid}
                    className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
                  >
                    {mid}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Local Simplified Print Preview (NEVER deducts stock!) */}
          {showLocalPrintPreview && (
            <div
              className="rounded-xl border-2 border-dashed border-[#B87A3D] bg-white p-4 text-xs dark:bg-stone-900"
              data-testid="local-print-preview"
            >
              <div className="mb-2 flex items-center justify-between border-b border-[#E3D9CB] pb-2 dark:border-stone-700">
                <div>
                  <div className="font-display text-sm font-bold">
                    معاينة طباعة أمر صرف المواد — مصنع سنديان (الرياض)
                  </div>
                  <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                    مرجع الأمر: <span dir="ltr" className="font-mono">{order.issueOrderId}</span> · الطلب:{" "}
                    <span dir="ltr" className="font-mono">{order.orderId}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  طباعة محلية
                </button>
              </div>
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                هذا المستند أمر صرف للمعاينة والطباعة فقط، ولا يخصم أي كمية من الرصيد الفعلي حتى تنفيذ الصرف الموثق في النظام.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-white px-5 py-3.5 dark:border-stone-800 dark:bg-stone-900">
          <div className="flex flex-wrap items-center gap-2">
            {perms.canExecuteIssue &&
              !order.isCancelled &&
              !computedIssue.allFullyIssued && (
                <button
                  type="button"
                  onClick={() => onOpenExecuteIssue(order.issueOrderId)}
                  data-testid="drawer-execute-issue-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0B553E]"
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                  تنفيذ صرف فعلي (كامل / جزئي)
                </button>
              )}
            <Link
              href={docsUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
            >
              <Printer className="h-3.5 w-3.5 text-[#B87A3D]" />
              طباعة أمر الصرف (شاشة 09)
            </Link>
            <button
              type="button"
              onClick={() => setShowLocalPrintPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3D9CB] px-3 py-2 text-xs font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <FileText className="h-3.5 w-3.5" />
              {showLocalPrintPreview ? "إخفاء المعاينة" : "معاينة محلية"}
            </button>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
            <Truck className="h-3.5 w-3.5" />
            <span>
              <Package className="inline h-3.5 w-3.5" /> {computedIssue.totalLinesCount} بنود
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
