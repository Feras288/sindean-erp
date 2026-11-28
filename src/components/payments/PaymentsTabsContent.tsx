"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  Filter,
  History,
  Lock,
  MessageSquare,
  PlusCircle,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wallet,
} from "lucide-react";
import {
  BILLING_PARTY_TYPE_META,
  PAYMENT_METHOD_META,
  PAYMENT_STATUS_META,
  PAYMENTS_ROLES,
  REMINDER_STATUS_META,
} from "@/domain/payments/config";
import { SindeanDataTableFrame, SindeanStatusBadge } from "@/components/ui";
import {
  formatRiyadhDateAr,
  formatRiyadhDateTimeAr,
  formatSarMinor,
  formatSarMinorNumeric,
  formatWaitingDurationAr,
} from "@/domain/payments/engine";
import type {
  ComputedBillingPartyStatement,
  ComputedOrderFinancials,
  ComputedPaymentLedgerRow,
  FinanceAuditEventDto,
  FinanceCollectionReminderDto,
  PaymentMethodKey,
  PaymentsFiltersState,
  PaymentsRoleKey,
  SalesRepPendingSummary,
} from "@/domain/payments/types";

// ============================================================================
// TAB 1: PENDING PAYMENT VERIFICATION (Section 8)
// ============================================================================

interface PendingVerificationTabProps {
  pendingRows: ComputedPaymentLedgerRow[];
  orderByCode: Map<string, ComputedOrderFinancials>;
  repPendingSummaries: SalesRepPendingSummary[];
  role: PaymentsRoleKey;
  onInspectPayment: (paymentId: string) => void;
  onOpenConfirm: (paymentId: string) => void;
  onOpenReject: (paymentId: string) => void;
  onOpenRecordPayment: (orderCode?: string) => void;
}

export function PendingVerificationTab({
  pendingRows,
  orderByCode,
  repPendingSummaries,
  role,
  onInspectPayment,
  onOpenConfirm,
  onOpenReject,
  onOpenRecordPayment,
}: PendingVerificationTabProps) {
  const [onlyRepCash, setOnlyRepCash] = useState(false);
  const [repFilter, setRepFilter] = useState("ALL");
  const perms = PAYMENTS_ROLES[role];

  const displayed = useMemo(() => {
    return pendingRows.filter((r) => {
      if (onlyRepCash && r.payment.method !== "CASH_WITH_REP") return false;
      if (repFilter !== "ALL" && (r.payment.salesRepId ?? "unassigned") !== repFilter) {
        return false;
      }
      return true;
    });
  }, [pendingRows, onlyRepCash, repFilter]);

  return (
    <div className="space-y-4">
      {/* Sales Rep Pending Custody Strip (Answers Q4 immediately!) */}
      {repPendingSummaries.length > 0 && (
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Wallet className="h-4 w-4 text-[#B87A3D]" />
              <span>ملخص التحصيلات المعلقة حسب المندوب (عهدة بانتظار تأكيد المصنع)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyRepCash((v) => !v)}
                className={`rounded-xl border px-3 py-1 text-xs font-bold transition ${
                  onlyRepCash
                    ? "border-amber-500 bg-amber-100 text-amber-950"
                    : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] hover:border-amber-400 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300"
                }`}
              >
                النقدي مع المندوبين فقط
              </button>
              {repFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setRepFilter("ALL")}
                  className="text-xs font-bold text-[#0E6B4E] hover:underline"
                >
                  عرض جميع المندوبين
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {repPendingSummaries.map((rep) => {
              const active = repFilter === rep.salesRepId;
              return (
                <button
                  key={rep.salesRepId}
                  type="button"
                  onClick={() =>
                    setRepFilter((cur) =>
                      cur === rep.salesRepId ? "ALL" : rep.salesRepId
                    )
                  }
                  className={`flex items-center justify-between rounded-xl border p-3 text-right transition ${
                    active
                      ? "border-[#0E6B4E] bg-emerald-50/70 dark:bg-emerald-950/30"
                      : "border-[#E3D9CB] bg-[#FAF8F5] hover:border-[#B87A3D] dark:border-stone-800 dark:bg-stone-950"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <UserCheck className="h-3.5 w-3.5 text-[#B87A3D]" />
                      <span className="truncate">{rep.salesRepName}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                      {rep.pendingCount} دفعة معلقة · منها{" "}
                      <strong>{rep.cashWithRepCount} نقدي مع المندوب</strong>
                    </div>
                  </div>
                  <div className="text-left">
                    <div
                      dir="ltr"
                      className="font-mono text-sm font-extrabold text-amber-900 dark:text-amber-300"
                    >
                      {formatSarMinor(rep.pendingAmountMinor)}
                    </div>
                    {rep.cashWithRepMinor > 0 && (
                      <div
                        dir="ltr"
                        className="font-mono text-[10px] font-bold text-[#99612B]"
                      >
                        نقدي: {formatSarMinor(rep.cashWithRepMinor)}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Queue List */}
      {displayed.length === 0 ? (
        <div className="rounded-2xl border border-[#E3D9CB] bg-white px-6 py-12 text-center dark:border-stone-800 dark:bg-stone-900">
          <CheckCircle2 className="mx-auto h-10 w-10 text-[#0E6B4E]" />
          <h3 className="mt-3 text-base font-bold">
            لا توجد دفعات معلقة بانتظار التأكيد ضمن هذا النطاق
          </h3>
          <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
            تمت معالجة جميع الدفعات المعلقة الحالية. يمكنك تسجيل دفعة جديدة أو استعراض سجل الدفعات الكامل.
          </p>
          {perms.canRecordPayment && (
            <button
              type="button"
              onClick={() => onOpenRecordPayment()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
            >
              <PlusCircle className="h-4 w-4" />
              تسجيل دفعة جديدة
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3" data-testid="pending-verification-list">
          {displayed.map((row) => {
            const p = row.payment;
            const methodMeta = PAYMENT_METHOD_META[p.method];
            const orderFin = orderByCode.get(p.orderCode);
            const hasFile = Boolean(p.receiptMetadata?.hasFile);

            return (
              <div
                key={p.paymentId}
                data-testid={`pending-card-${p.paymentId}`}
                className={`rounded-2xl border bg-white p-4 shadow-2xs transition dark:bg-stone-900 ${
                  methodMeta.isRepCash
                    ? "border-amber-400/90 dark:border-amber-600/60"
                    : "border-[#E3D9CB] dark:border-stone-800"
                }`}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  {/* Left: Identity & Financial Info */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectPayment(p.paymentId)}
                        dir="ltr"
                        className="font-mono text-sm font-extrabold text-[#171412] hover:text-[#0E6B4E] hover:underline dark:text-white"
                      >
                        {p.paymentId}
                      </button>
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                        <Clock className="h-3 w-3" />
                        بانتظار تأكيد استلام المصنع
                      </span>
                      {methodMeta.isRepCash ? (
                        <span className="rounded-full border border-[#B87A3D] bg-[#FAF1E6] px-2.5 py-0.5 text-[11px] font-bold text-[#7B4C1F] dark:bg-[#B87A3D]/20 dark:text-[#E5BC8B]">
                          نقدي مع المندوب ({p.salesRepName ?? p.recordedBy})
                        </span>
                      ) : (
                        <span className="rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-900 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-200">
                          {methodMeta.labelAr}
                        </span>
                      )}
                      {hasFile ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                          <FileCheck2 className="h-3 w-3" />
                          إيصال مرفق
                        </span>
                      ) : (
                        <span className="rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                          بدون صورة إيصال
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-x-5 gap-y-1 text-xs sm:grid-cols-2 xl:grid-cols-4">
                      <div>
                        <span className="text-[#5C534B] dark:text-stone-400">الطلب: </span>
                        <Link
                          href={`/orders/${p.orderCode}`}
                          dir="ltr"
                          className="font-mono font-bold text-[#0E6B4E] hover:underline"
                        >
                          {p.orderCode}
                        </Link>
                      </div>
                      <div>
                        <span className="text-[#5C534B] dark:text-stone-400">العميل: </span>
                        <span className="font-semibold">{row.customerName}</span>
                      </div>
                      <div>
                        <span className="text-[#5C534B] dark:text-stone-400">الملزم بالسداد: </span>
                        <span className="font-bold">{row.billingPartyName}</span>
                      </div>
                      <div>
                        <span className="text-[#5C534B] dark:text-stone-400">التسجيل: </span>
                        <span className="font-mono text-[11px]">
                          {formatRiyadhDateTimeAr(p.recordedAt)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5C534B] dark:text-stone-400">
                      <span>
                        المرجع: <strong dir="ltr" className="font-mono text-[#171412] dark:text-stone-200">{p.reference}</strong>
                      </span>
                      <span>
                        سجّلها: <strong>{p.recordedBy}</strong> ({p.recordedByRole})
                      </span>
                      {orderFin?.isReadyUnpaidHold && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-0.5 font-bold text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                          <Lock className="h-3 w-3" />
                          الطلب جاهز ومحجوز التسليم — تأكيد هذه الدفعة يعيد تقييم الأهلية
                        </span>
                      )}
                    </div>

                    {p.notesAr && (
                      <p className="rounded-xl bg-[#FAF8F5] px-3 py-1.5 text-[11px] text-[#4C443D] dark:bg-stone-950 dark:text-stone-300">
                        {p.notesAr}
                      </p>
                    )}
                  </div>

                  {/* Right: Amount + Action Buttons */}
                  <div className="flex flex-row flex-wrap items-center justify-between gap-3 border-t border-[#EFE8DE] pt-3 lg:flex-col lg:items-end lg:border-t-0 lg:border-r lg:pt-0 lg:pr-4 dark:border-stone-800">
                    <div className="text-right lg:text-left">
                      <div className="text-[10px] font-semibold text-[#5C534B] dark:text-stone-400">
                        مبلغ بانتظار التحقق
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span
                          dir="ltr"
                          className="font-mono text-xl font-extrabold text-[#171412] dark:text-white"
                        >
                          {formatSarMinorNumeric(p.amountMinor)}
                        </span>
                        <span className="text-xs font-bold text-[#5C534B]">ر.س</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectPayment(p.paymentId)}
                        data-testid={`inspect-btn-${p.paymentId}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold text-[#171412] transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        معاينة الإيصال
                      </button>

                      {perms.canConfirmPayment && (
                        <button
                          type="button"
                          onClick={() => onOpenConfirm(p.paymentId)}
                          data-testid={`confirm-btn-${p.paymentId}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B553E]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          تأكيد الاستلام
                        </button>
                      )}

                      {perms.canRejectPayment && (
                        <button
                          type="button"
                          onClick={() => onOpenReject(p.paymentId)}
                          data-testid={`reject-btn-${p.paymentId}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800 transition hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          رفض
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TAB 2: COMPLETE PAYMENT LEDGER + FINANCIAL AUDIT TRAIL (Sections 16 & 17)
// ============================================================================

interface PaymentLedgerTabProps {
  filteredRows: ComputedPaymentLedgerRow[];
  totalRowsCount: number;
  filters: PaymentsFiltersState;
  onFiltersChange: React.Dispatch<React.SetStateAction<PaymentsFiltersState>>;
  onResetFilters: () => void;
  availableOrders: string[];
  availableReps: Array<{ id: string; name: string }>;
  availableParties: Array<{ id: string; name: string }>;
  availableConfirmers: string[];
  auditEvents: FinanceAuditEventDto[];
  role: PaymentsRoleKey;
  onInspectPayment: (paymentId: string) => void;
  onOpenAdjustment: (paymentId: string) => void;
  onCopyReference: (ref: string) => void;
  onExportFilteredCsv: () => void;
}

export function PaymentLedgerTab({
  filteredRows,
  totalRowsCount,
  filters,
  onFiltersChange,
  onResetFilters,
  availableOrders,
  availableReps,
  availableParties,
  availableConfirmers,
  auditEvents,
  role,
  onInspectPayment,
  onOpenAdjustment,
  onCopyReference,
  onExportFilteredCsv,
}: PaymentLedgerTabProps) {
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const perms = PAYMENTS_ROLES[role];

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.status !== "ALL") count += 1;
    if (filters.method !== "ALL") count += 1;
    if (filters.salesRepId !== "ALL") count += 1;
    if (filters.billingPartyId !== "ALL") count += 1;
    if (filters.orderCode !== "ALL") count += 1;
    if (filters.confirmedBy !== "ALL") count += 1;
    if (filters.dateFrom) count += 1;
    if (filters.dateTo) count += 1;
    if (filters.minAmountSar) count += 1;
    if (filters.maxAmountSar) count += 1;
    if (filters.onlyConfirmedThisMonth) count += 1;
    return count;
  }, [filters]);

  return (
    <div className="space-y-4">
      {/* Search + Filter Toolbar */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#5C534B]" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) =>
                onFiltersChange((prev) => ({ ...prev, search: e.target.value }))
              }
              data-testid="ledger-search-input"
              placeholder="بحث برقم الدفعة، رقم الطلب، اسم العميل، المندوب، أو مرجع التحويل..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-2 pr-9 pl-3 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                filtersExpanded || activeFiltersCount > 0
                  ? "border-[#0E6B4E] bg-emerald-50 text-[#0E6B4E] dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              فلاتر متقدمة
              {activeFiltersCount > 0 && (
                <span className="rounded-full bg-[#0E6B4E] px-1.5 py-0.2 text-[10px] text-white">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAuditLog((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                showAuditLog
                  ? "border-[#B87A3D] bg-[#FAF1E6] text-[#7B4C1F]"
                  : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              سجل التدقيق ({auditEvents.length})
            </button>

            <button
              type="button"
              onClick={onExportFilteredCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
            >
              <Download className="h-3.5 w-3.5" />
              تصدير CSV
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Filters */}
        {filtersExpanded && (
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-[#EFE8DE] pt-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-stone-800">
            <select
              aria-label="فلترة حسب الحالة"
              value={filters.status}
              onChange={(e) =>
                onFiltersChange((prev) => ({
                  ...prev,
                  status: e.target.value,
                  onlyConfirmedThisMonth: false,
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ALL">كل الحالات</option>
              <option value="PENDING_CONFIRMATION">بانتظار التأكيد</option>
              <option value="CONFIRMED">مؤكدة الاستلام</option>
              <option value="CONFIRMED_ADJUSTED">مؤكدة مع تصحيح موثق</option>
              <option value="REJECTED">مرفوضة</option>
              <option value="CANCELLED_BEFORE_CONFIRMATION">ملغاة قبل التأكيد</option>
            </select>

            <select
              aria-label="فلترة حسب طريقة الدفع"
              value={filters.method}
              onChange={(e) =>
                onFiltersChange((prev) => ({ ...prev, method: e.target.value }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ALL">كل طرق الدفع</option>
              {(Object.keys(PAYMENT_METHOD_META) as PaymentMethodKey[]).map(
                (mk) => (
                  <option key={mk} value={mk}>
                    {PAYMENT_METHOD_META[mk].labelAr}
                  </option>
                )
              )}
            </select>

            <select
              aria-label="فلترة حسب المندوب"
              value={filters.salesRepId}
              onChange={(e) =>
                onFiltersChange((prev) => ({
                  ...prev,
                  salesRepId: e.target.value,
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ALL">كل المندوبين</option>
              {availableReps.map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.name}
                </option>
              ))}
            </select>

            <select
              aria-label="فلترة حسب الجهة الملزمة"
              value={filters.billingPartyId}
              onChange={(e) =>
                onFiltersChange((prev) => ({
                  ...prev,
                  billingPartyId: e.target.value,
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ALL">كل العملاء والموزعين</option>
              {availableParties.map((bp) => (
                <option key={bp.id} value={bp.id}>
                  {bp.name}
                </option>
              ))}
            </select>

            <select
              aria-label="فلترة حسب رقم الطلب"
              value={filters.orderCode}
              onChange={(e) =>
                onFiltersChange((prev) => ({
                  ...prev,
                  orderCode: e.target.value,
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 font-mono dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ALL">كل الطلبات</option>
              {availableOrders.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>

            <select
              aria-label="فلترة حسب المستخدم المؤكد"
              value={filters.confirmedBy}
              onChange={(e) =>
                onFiltersChange((prev) => ({
                  ...prev,
                  confirmedBy: e.target.value,
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-2 dark:border-stone-700 dark:bg-stone-950"
            >
              <option value="ALL">كل المؤكدين/الرافضين</option>
              {availableConfirmers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="من تاريخ"
                dir="ltr"
                value={filters.dateFrom}
                onChange={(e) =>
                  onFiltersChange((prev) => ({ ...prev, dateFrom: e.target.value }))
                }
                className="w-1/2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-2 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                type="date"
                aria-label="إلى تاريخ"
                dir="ltr"
                value={filters.dateTo}
                onChange={(e) =>
                  onFiltersChange((prev) => ({ ...prev, dateTo: e.target.value }))
                }
                className="w-1/2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-2 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                placeholder="أدنى مبلغ"
                value={filters.minAmountSar}
                onChange={(e) =>
                  onFiltersChange((prev) => ({
                    ...prev,
                    minAmountSar: e.target.value,
                  }))
                }
                className="w-1/2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-2 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                placeholder="أعلى مبلغ"
                value={filters.maxAmountSar}
                onChange={(e) =>
                  onFiltersChange((prev) => ({
                    ...prev,
                    maxAmountSar: e.target.value,
                  }))
                }
                className="w-1/2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-2 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
          <span>
            النتائج المعروضة:{" "}
            <strong className="text-[#171412] dark:text-stone-100">
              {filteredRows.length}
            </strong>{" "}
            من أصل {totalRowsCount} دفعة مسجلة
            {filters.onlyConfirmedThisMonth && (
              <span className="mr-2 rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900">
                فلتر: المؤكدة هذا الشهر (حسب confirmedAt)
              </span>
            )}
          </span>
          {(activeFiltersCount > 0 || filters.search.trim()) && (
            <button
              type="button"
              onClick={onResetFilters}
              className="font-bold text-[#0E6B4E] hover:underline"
            >
              مسح جميع الفلاتر
            </button>
          )}
        </div>
      </div>

      {/* Desktop & Tablet Table (Unified SindeanDataTableFrame with scroll cue) */}
      <SindeanDataTableFrame
        className="hidden md:block"
        title="سجل الدفعات الموحد"
        badge={
          <SindeanStatusBadge tone="neutral" mono>
            {filteredRows.length} / {totalRowsCount}
          </SindeanStatusBadge>
        }
      >
          <table className="w-full min-w-[920px] text-right text-xs">
            <thead className="border-b border-[#E3D9CB] bg-[#F6F3EE] text-[11px] font-bold text-[#5C534B] dark:border-stone-800 dark:bg-stone-950 dark:text-stone-400">
              <tr>
                <th className="px-3.5 py-3">مرجع الدفعة</th>
                <th className="px-3 py-3">الطلب</th>
                <th className="px-3 py-3">العميل / الجهة الدافعة</th>
                <th className="px-3 py-3">المندوب</th>
                <th className="px-3 py-3">المبلغ</th>
                <th className="px-3 py-3">الطريقة</th>
                <th className="px-3 py-3">التسجيل / التأكيد</th>
                <th className="px-3 py-3">الحالة</th>
                <th className="px-3 py-3">القرار بواسطة</th>
                <th className="px-3.5 py-3">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DE] dark:divide-stone-800">
              {filteredRows.map((row) => {
                const p = row.payment;
                const stMeta = PAYMENT_STATUS_META[row.effectiveDisplayStatus];
                const methodMeta = PAYMENT_METHOD_META[p.method];
                return (
                  <tr
                    key={p.paymentId}
                    className="transition hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40"
                  >
                    <td className="px-3.5 py-3">
                      <button
                        type="button"
                        onClick={() => onInspectPayment(p.paymentId)}
                        dir="ltr"
                        className="font-mono font-bold text-[#171412] hover:text-[#0E6B4E] hover:underline dark:text-stone-100"
                      >
                        {p.paymentId}
                      </button>
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[#5C534B]">
                        <span dir="ltr" className="font-mono">
                          {p.reference}
                        </span>
                        <button
                          type="button"
                          onClick={() => onCopyReference(p.reference)}
                          aria-label={`نسخ المرجع ${p.reference}`}
                          className="text-[#5C534B] hover:text-[#0E6B4E]"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <Link
                        href={`/orders/${p.orderCode}`}
                        dir="ltr"
                        className="font-mono font-bold text-[#0E6B4E] hover:underline"
                      >
                        {p.orderCode}
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-bold">{row.billingPartyName}</div>
                      {row.customerName !== row.billingPartyName && (
                        <div className="text-[10px] text-[#5C534B]">
                          العميل النهائي: {row.customerName}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[#5C534B] dark:text-stone-300">
                      {p.salesRepName ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      <div dir="ltr" className="text-right font-mono font-extrabold">
                        {formatSarMinor(p.amountMinor)}
                      </div>
                      {row.hasAdjustments && (
                        <div
                          dir="ltr"
                          className="text-right font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300"
                        >
                          صافي: {formatSarMinor(row.netEffectiveConfirmedMinor)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">{methodMeta.shortLabelAr}</td>
                    <td className="px-3 py-3 text-[11px]">
                      <div>تسجيل: {formatRiyadhDateAr(p.recordedAt)}</div>
                      {p.confirmedAt && (
                        <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                          تأكيد: {formatRiyadhDateAr(p.confirmedAt)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${stMeta.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`} />
                        {stMeta.shortLabelAr}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[11px]">
                      {p.confirmedBy ?? p.rejectedBy ?? p.cancelledBy ?? "—"}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectPayment(p.paymentId)}
                          className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-bold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950"
                        >
                          التفاصيل
                        </button>
                        {p.verificationStatus === "CONFIRMED" &&
                          perms.canCreateAdjustment && (
                            <button
                              type="button"
                              onClick={() => onOpenAdjustment(p.paymentId)}
                              title="تصحيح مالي موثق"
                              className="rounded-lg border border-indigo-300 bg-indigo-50 p-1 text-indigo-800 hover:bg-indigo-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
      </SindeanDataTableFrame>

      {/* Mobile Cards (<768px — Zero horizontal page overflow!) */}
      <div className="space-y-3 md:hidden">
        {filteredRows.map((row) => {
          const p = row.payment;
          const stMeta = PAYMENT_STATUS_META[row.effectiveDisplayStatus];
          return (
            <div
              key={p.paymentId}
              className="rounded-2xl border border-[#E3D9CB] bg-white p-4 text-xs shadow-2xs dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="flex items-center justify-between gap-2">
                <span dir="ltr" className="font-mono font-extrabold">
                  {p.paymentId}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${stMeta.badgeClass}`}
                >
                  {stMeta.shortLabelAr}
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="font-bold">{row.billingPartyName}</span>
                <span dir="ltr" className="font-mono text-base font-extrabold">
                  {formatSarMinor(p.amountMinor)}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap justify-between gap-2 text-[11px] text-[#5C534B]">
                <span dir="ltr" className="font-mono text-[#0E6B4E]">
                  {p.orderCode}
                </span>
                <span>{PAYMENT_METHOD_META[p.method].shortLabelAr}</span>
                <span>{formatRiyadhDateAr(p.recordedAt)}</span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onInspectPayment(p.paymentId)}
                  className="flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-2 font-bold dark:border-stone-700 dark:bg-stone-950"
                >
                  عرض التفاصيل والإيصال
                </button>
                <button
                  type="button"
                  onClick={() => onCopyReference(p.reference)}
                  className="rounded-xl border border-[#E3D9CB] px-3 py-2 font-bold"
                >
                  نسخ المرجع
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Expandable Financial Audit Trail (Section 17) */}
      {showAuditLog && (
        <div
          data-testid="financial-audit-log-panel"
          className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <History className="h-4 w-4 text-[#B87A3D]" />
              سجل التدقيق المالي الكامل (غير قابل للحذف)
            </div>
            <span className="text-xs text-[#5C534B]">
              أحدث {auditEvents.length} حدثاً موثقاً
            </span>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {auditEvents.map((ev) => (
              <div
                key={ev.eventId}
                className="flex flex-col justify-between gap-1 rounded-xl border border-[#EFE8DE] bg-[#FAF8F5] p-3 text-xs sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-950"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="font-mono text-[10px] font-bold text-[#99612B]">
                      {ev.eventId}
                    </span>
                    <span className="font-bold">
                      {ev.actorName} ({ev.actorRole})
                    </span>
                    {ev.orderCode && (
                      <span dir="ltr" className="font-mono text-[11px] font-bold text-[#0E6B4E]">
                        {ev.orderCode}
                      </span>
                    )}
                    {ev.paymentId && (
                      <span dir="ltr" className="font-mono text-[11px] text-[#5C534B]">
                        {ev.paymentId}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[#3F3833] dark:text-stone-300">
                    {ev.reasonAr}
                  </p>
                </div>
                <div className="shrink-0 text-left font-mono text-[11px] text-[#5C534B]">
                  {formatRiyadhDateTimeAr(ev.occurredAt)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TAB 3: CUSTOMER & DISTRIBUTOR ACCOUNT STATEMENTS (Sections 18, 19, 20, 21)
// ============================================================================

interface AccountStatementsTabProps {
  statements: ComputedBillingPartyStatement[];
  selectedPartyId: string | null;
  onSelectParty: (partyId: string) => void;
  onInspectPayment: (paymentId: string) => void;
  onOpenPrintStatement: (partyId: string, periodFrom: string, periodTo: string) => void;
  onExportPartyJson: (statement: ComputedBillingPartyStatement) => void;
}

export function AccountStatementsTab({
  statements,
  selectedPartyId,
  onSelectParty,
  onInspectPayment,
  onOpenPrintStatement,
  onExportPartyJson,
}: AccountStatementsTabProps) {
  const [partySearch, setPartySearch] = useState("");
  const [partyTypeFilter, setPartyTypeFilter] = useState<"ALL" | "CUSTOMER" | "DISTRIBUTOR">("ALL");
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");

  const filteredStatements = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    return statements.filter((st) => {
      if (partyTypeFilter !== "ALL" && st.party.partyType !== partyTypeFilter) {
        return false;
      }
      if (q && !st.party.displayName.toLowerCase().includes(q) && !st.party.partyId.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [statements, partySearch, partyTypeFilter]);

  const activeStatement =
    filteredStatements.find((st) => st.party.partyId === selectedPartyId) ??
    filteredStatements[0] ??
    null;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Party Selector List */}
      <div className="min-w-0 space-y-3 lg:col-span-4">
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[#5C534B]" />
            <input
              type="text"
              value={partySearch}
              onChange={(e) => setPartySearch(e.target.value)}
              placeholder="بحث باسم العميل أو الموزع..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-2 pr-8 pl-3 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <div className="mt-2.5 flex gap-1.5 text-xs">
            {(
              [
                { k: "ALL", l: "الكل" },
                { k: "CUSTOMER", l: "العملاء" },
                { k: "DISTRIBUTOR", l: "الموزعون" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setPartyTypeFilter(opt.k)}
                className={`flex-1 rounded-lg py-1.5 font-bold transition ${
                  partyTypeFilter === opt.k
                    ? "bg-[#171412] text-white dark:bg-[#0E6B4E]"
                    : "bg-[#FAF8F5] text-[#5C534B] hover:bg-stone-200/60 dark:bg-stone-950 dark:text-stone-300"
                }`}
              >
                {opt.l}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2" data-testid="billing-parties-list">
          {filteredStatements.map((st) => {
            const isSelected = activeStatement?.party.partyId === st.party.partyId;
            const typeMeta = BILLING_PARTY_TYPE_META[st.party.partyType];
            return (
              <button
                key={st.party.partyId}
                type="button"
                data-testid={`party-card-${st.party.partyId}`}
                onClick={() => onSelectParty(st.party.partyId)}
                className={`w-full rounded-2xl border p-3.5 text-right transition ${
                  isSelected
                    ? "border-[#0E6B4E] bg-emerald-50/60 shadow-xs dark:border-emerald-500 dark:bg-emerald-950/30"
                    : "border-[#E3D9CB] bg-white hover:border-[#B87A3D] dark:border-stone-800 dark:bg-stone-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-extrabold">
                      {st.party.displayName}
                    </div>
                    <span
                      className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeMeta.badgeClass}`}
                    >
                      {typeMeta.labelAr}
                    </span>
                  </div>
                  <div className="text-left">
                    <div className="text-[10px] text-[#5C534B]">الرصيد غير المسدد</div>
                    <div
                      dir="ltr"
                      className={`font-mono text-xs font-extrabold ${
                        st.totalUnpaidBalanceMinor > 0
                          ? "text-rose-700 dark:text-rose-300"
                          : "text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {formatSarMinor(st.totalUnpaidBalanceMinor)}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[#5C534B] dark:text-stone-400">
                  <span>{st.responsibleOrdersCount} طلبات ملزم بها</span>
                  {st.totalPendingPaymentsMinor > 0 && (
                    <span className="font-semibold text-amber-800 dark:text-amber-300">
                      معلق: {formatSarMinor(st.totalPendingPaymentsMinor)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Account Statement Detail */}
      <div className="min-w-0 space-y-4 lg:col-span-8">
        {!activeStatement ? (
          <div className="rounded-2xl border border-[#E3D9CB] bg-white p-10 text-center text-xs text-[#5C534B]">
            اختر عميلاً أو موزعاً لعرض كشف الحساب التفصيلي.
          </div>
        ) : (
          <div
            data-testid={`statement-detail-${activeStatement.party.partyId}`}
            className="space-y-4 rounded-2xl border border-[#E3D9CB] bg-white p-5 dark:border-stone-800 dark:bg-stone-900"
          >
            {/* Account Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE8DE] pb-4 dark:border-stone-800">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="h-5 w-5 text-[#0E6B4E]" />
                  <h3 className="text-base font-extrabold">
                    {activeStatement.party.displayName}
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      BILLING_PARTY_TYPE_META[activeStatement.party.partyType]
                        .badgeClass
                    }`}
                  >
                    {BILLING_PARTY_TYPE_META[activeStatement.party.partyType].labelAr}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
                  {activeStatement.party.paymentResponsibilityAr}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPrintStatement(
                      activeStatement.party.partyId,
                      periodFrom,
                      periodTo
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  طباعة كشف الحساب
                </button>
                <button
                  type="button"
                  onClick={() => onExportPartyJson(activeStatement)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950"
                >
                  <Download className="h-3.5 w-3.5" />
                  تصدير الحساب
                </button>
              </div>
            </div>

            {/* Period Selector */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-bold text-[#5C534B]">فترة الكشف:</span>
              <input
                type="date"
                dir="ltr"
                value={periodFrom}
                onChange={(e) => setPeriodFrom(e.target.value)}
                className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
              />
              <span>إلى</span>
              <input
                type="date"
                dir="ltr"
                value={periodTo}
                onChange={(e) => setPeriodTo(e.target.value)}
                className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            {/* Summary KPI Grid for Selected Party */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-950">
                <div className="text-[11px] text-[#5C534B]">الطلبات المعتمدة</div>
                <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold">
                  {formatSarMinor(activeStatement.totalApprovedOrdersMinor)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300">الدفعات المؤكدة</div>
                <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                  {formatSarMinor(activeStatement.totalConfirmedPaidMinor)}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-800 dark:bg-rose-950/30">
                <div className="text-[11px] text-rose-800 dark:text-rose-300">الرصيد غير المسدد</div>
                <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold text-rose-900 dark:text-rose-200">
                  {formatSarMinor(activeStatement.totalUnpaidBalanceMinor)}
                </div>
              </div>
              <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 dark:border-orange-800 dark:bg-orange-950/30">
                <div className="text-[11px] text-orange-800 dark:text-orange-300">المستحق حالياً</div>
                <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold text-orange-900 dark:text-orange-200">
                  {formatSarMinor(activeStatement.totalCurrentlyDueMinor)}
                </div>
              </div>
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="text-[11px] text-amber-900 dark:text-amber-300">دفعات معلقة (غير مخصومة)</div>
                <div dir="ltr" className="mt-1 font-mono text-sm font-extrabold text-amber-950 dark:text-amber-200">
                  {formatSarMinor(activeStatement.totalPendingPaymentsMinor)}
                </div>
              </div>
            </div>

            {activeStatement.totalCreditOverpaymentMinor > 0 && (
              <div className="rounded-xl border border-indigo-300 bg-indigo-50 p-3 text-xs font-bold text-indigo-950">
                رصيد دائن / زيادة مدفوعة تحتاج تسوية:{" "}
                <span dir="ltr" className="font-mono">
                  {formatSarMinor(activeStatement.totalCreditOverpaymentMinor)}
                </span>{" "}
                (ناتج عن تخفيض معتمد في إجمالي الطلب — لا يُنفذ استرداد تلقائي دون تسوية موثقة).
              </div>
            )}

            {/* Responsible Orders Table (Sole Billing Party — Zero Duplication!) */}
            <div>
              <h4 className="mb-2 text-xs font-bold">
                الطلبات المسجلة ذمتها على هذا الحساب ({activeStatement.responsibleOrdersCount})
              </h4>
              {activeStatement.responsibleOrders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D6C8B8] bg-[#FAF8F5] p-4 text-xs text-[#5C534B] dark:border-stone-700 dark:bg-stone-950">
                  لا توجد طلبات مسجلة كذمة مالية مباشرة على هذا الحساب (الرصيد غير المسدد = 0.00 ر.س).
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E3D9CB] dark:border-stone-800">
                  <table className="w-full min-w-[680px] text-right text-xs">
                    <thead className="bg-[#F6F3EE] text-[11px] text-[#5C534B] dark:bg-stone-950 dark:text-stone-400">
                      <tr>
                        <th className="px-3 py-2.5">الطلب</th>
                        <th className="px-3 py-2.5">الإجمالي المعتمد</th>
                        <th className="px-3 py-2.5">المؤكد</th>
                        <th className="px-3 py-2.5">الرصيد المتبقي</th>
                        <th className="px-3 py-2.5">المستحق حالياً</th>
                        <th className="px-3 py-2.5">مستقبلي غير مستحق</th>
                        <th className="px-3 py-2.5">أهلية التسليم</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE8DE] dark:divide-stone-800">
                      {activeStatement.responsibleOrders.map((o) => (
                        <tr key={o.order.orderCode}>
                          <td className="px-3 py-2.5">
                            <Link
                              href={`/orders/${o.order.orderCode}`}
                              dir="ltr"
                              className="inline-flex items-center gap-1 font-mono font-bold text-[#0E6B4E] hover:underline"
                            >
                              {o.order.orderCode}
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                            <div className="text-[10px] text-[#5C534B]">
                              العميل: {o.order.customerName} · {o.order.readyDoors}/{o.order.totalDoors} جاهز
                            </div>
                          </td>
                          <td dir="ltr" className="px-3 py-2.5 text-right font-mono font-semibold">
                            {formatSarMinor(o.approvedTotalMinor)}
                          </td>
                          <td dir="ltr" className="px-3 py-2.5 text-right font-mono text-emerald-800 dark:text-emerald-300">
                            {formatSarMinor(o.netConfirmedPaidMinor)}
                          </td>
                          <td dir="ltr" className="px-3 py-2.5 text-right font-mono font-bold text-rose-800 dark:text-rose-300">
                            {formatSarMinor(o.unpaidBalanceMinor)}
                          </td>
                          <td dir="ltr" className="px-3 py-2.5 text-right font-mono font-bold text-orange-800 dark:text-orange-300">
                            {formatSarMinor(o.currentlyDueMinor)}
                          </td>
                          <td dir="ltr" className="px-3 py-2.5 text-right font-mono text-sky-800 dark:text-sky-300">
                            {formatSarMinor(o.futureNotYetDueMinor)}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] font-semibold">
                            {o.deliveryEligibilityLabelAr}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Commercial Reference Only Orders (Section 19 Anti-Duplication Proof!) */}
            {activeStatement.commercialReferenceOnlyOrders.length > 0 && (
              <div
                data-testid="commercial-reference-only-section"
                className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs dark:border-sky-800 dark:bg-sky-950/30"
              >
                <div className="font-bold text-sky-950 dark:text-sky-200">
                  طلبات مرتبطة تجارياً فقط (الالتزام المالي على جهة أخرى — غير محتسبة في رصيد هذا الحساب منعاً للازدواجية)
                </div>
                <div className="mt-2 space-y-1.5">
                  {activeStatement.commercialReferenceOnlyOrders.map((o) => (
                    <div
                      key={o.order.orderCode}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-2 dark:bg-stone-900"
                    >
                      <span>
                        <strong dir="ltr" className="font-mono">
                          {o.order.orderCode}
                        </strong>{" "}
                        — الجهة الملزمة بالسداد:{" "}
                        <strong>{o.billingParty?.displayName}</strong>
                      </span>
                      <span className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                        ذمة الطلب (0.00 ر.س على هذا الحساب)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Account Collection History */}
            <div>
              <h4 className="mb-2 text-xs font-bold">
                سجل التحصيلات المرتبط بالحساب ({activeStatement.payments.length})
              </h4>
              {activeStatement.payments.length === 0 ? (
                <p className="text-xs text-[#5C534B]">لا توجد تحصيلات مسجلة لهذا الحساب.</p>
              ) : (
                <div className="space-y-1.5">
                  {activeStatement.payments.map((row) => {
                    const st = PAYMENT_STATUS_META[row.effectiveDisplayStatus];
                    return (
                      <div
                        key={row.payment.paymentId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EFE8DE] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-950"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectPayment(row.payment.paymentId)}
                            dir="ltr"
                            className="font-mono font-bold text-[#0E6B4E] hover:underline"
                          >
                            {row.payment.paymentId}
                          </button>
                          <span dir="ltr" className="font-mono text-[11px] text-[#5C534B]">
                            {row.payment.orderCode}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                          >
                            {st.shortLabelAr}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[11px] text-[#5C534B]">
                            {formatRiyadhDateAr(row.payment.recordedAt)}
                          </span>
                          <span dir="ltr" className="font-mono font-extrabold">
                            {formatSarMinor(row.payment.amountMinor)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// TAB 4: READY ORDERS ON PAYMENT HOLD + WHATSAPP REMINDERS (Sections 22-26)
// ============================================================================

interface ReadyUnpaidHoldTabProps {
  readyUnpaidOrders: ComputedOrderFinancials[];
  eligibleReadyOrders: ComputedOrderFinancials[];
  reminders: FinanceCollectionReminderDto[];
  role: PaymentsRoleKey;
  onOpenWhatsApp: (orderCode: string) => void;
  onOpenRecordPayment: (orderCode: string) => void;
  onOpenConfirmPending: (paymentId: string) => void;
}

export function ReadyUnpaidHoldTab({
  readyUnpaidOrders,
  eligibleReadyOrders,
  reminders,
  role,
  onOpenWhatsApp,
  onOpenRecordPayment,
  onOpenConfirmPending,
}: ReadyUnpaidHoldTabProps) {
  const perms = PAYMENTS_ROLES[role];

  return (
    <div className="space-y-5">
      {/* Rule Explainer Banner */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-4 text-xs dark:border-stone-800 dark:bg-stone-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B87A3D]" />
        <div>
          <span className="font-bold">قاعدة حجز التسليم الصارمة: </span>
          لا يدخل الطلب هذه القائمة إلا إذا اكتملت جاهزية جميع أبوابه 100% واجتازت فحص الجودة النهائي وبقي عليه رصيد مؤكد أكبر من صفر (الطلب المرجعي{" "}
          <span dir="ltr" className="font-mono font-bold">
            ORD-2026-0042
          </span>{" "}
          يحتوي على 7 من 12 باباً جاهزاً فقط ولذلك لا يظهر هنا). تسجيل دفعة معلقة لا يرفع الحجز، وتأكيد السداد الكامل يحدّث الأهلية دون إصدار إذن تسليم تلقائي.
        </div>
      </div>

      {/* Ready & Unpaid Cards */}
      {readyUnpaidOrders.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-6 py-10 text-center dark:border-emerald-800 dark:bg-emerald-950/30">
          <CheckCircle2 className="mx-auto h-10 w-10 text-[#0E6B4E]" />
          <h3 className="mt-2 text-base font-bold text-emerald-950 dark:text-emerald-200">
            لا توجد طلبات جاهزة محجوزة بسبب السداد حالياً
          </h3>
          <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
            جميع الطلبات مكتملة الجاهزية مسددة بالكامل ومؤهلة لمسار إذن التسليم.
          </p>
        </div>
      ) : (
        <div
          className="grid grid-cols-1 gap-4 xl:grid-cols-2"
          data-testid="ready-unpaid-list"
        >
          {readyUnpaidOrders.map((o) => {
            const firstPending = o.payments.find(
              (p) => p.verificationStatus === "PENDING_CONFIRMATION"
            );
            const hasVerifiedPhone = Boolean(
              o.billingParty?.whatsappVerified && o.billingParty?.mobile
            );

            return (
              <div
                key={o.order.orderCode}
                data-testid={`ready-hold-card-${o.order.orderCode}`}
                className="flex flex-col justify-between rounded-2xl border border-rose-300/90 bg-white p-5 shadow-2xs dark:border-rose-800/70 dark:bg-stone-900"
              >
                <div className="space-y-3">
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/orders/${o.order.orderCode}`}
                          dir="ltr"
                          className="font-mono text-base font-extrabold text-[#171412] hover:text-[#0E6B4E] hover:underline dark:text-white"
                        >
                          {o.order.orderCode}
                        </Link>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                          {o.order.readyDoors}/{o.order.totalDoors} أبواب جاهزة (100%)
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
                        العميل: <strong className="text-[#171412] dark:text-stone-200">{o.order.customerName}</strong>
                        {o.order.distributorName && (
                          <span> · الموزع: <strong>{o.order.distributorName}</strong></span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs">
                        <span className="text-[#5C534B]">الجهة الملزمة بالسداد: </span>
                        <strong className="text-[#7B4C1F] dark:text-[#E5BC8B]">
                          {o.billingParty?.displayName ?? o.order.customerName}
                        </strong>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400 bg-rose-50 px-2.5 py-1.5 text-[11px] font-extrabold text-rose-900 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
                      <Lock className="h-3.5 w-3.5" />
                      {o.deliveryEligibilityLabelAr}
                    </span>
                  </div>

                  {/* Financial Metrics Row */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-xl bg-[#FAF8F5] p-2.5 text-xs dark:bg-stone-950">
                      <div className="text-[10px] text-[#5C534B]">إجمالي الطلب</div>
                      <div dir="ltr" className="mt-0.5 font-mono font-bold">
                        {formatSarMinor(o.approvedTotalMinor)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 p-2.5 text-xs dark:bg-emerald-950/30">
                      <div className="text-[10px] text-emerald-800">المدفوع المؤكد</div>
                      <div dir="ltr" className="mt-0.5 font-mono font-bold text-emerald-900 dark:text-emerald-200">
                        {formatSarMinor(o.netConfirmedPaidMinor)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-rose-50 p-2.5 text-xs dark:bg-rose-950/40">
                      <div className="text-[10px] text-rose-800">الرصيد غير المسدد</div>
                      <div dir="ltr" className="mt-0.5 font-mono font-extrabold text-rose-900 dark:text-rose-200">
                        {formatSarMinor(o.unpaidBalanceMinor)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-orange-50 p-2.5 text-xs dark:bg-orange-950/40">
                      <div className="text-[10px] text-orange-800">مدة الانتظار</div>
                      <div className="mt-0.5 font-bold text-orange-950 dark:text-orange-200">
                        {formatWaitingDurationAr(o.waitingHoursSinceReady)}
                      </div>
                    </div>
                  </div>

                  {/* Pending payment notice (Scenario 11: pending payment does NOT lift hold!) */}
                  {firstPending && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <span>
                        <AlertTriangle className="ml-1 inline h-3.5 w-3.5 text-amber-600" />
                        توجد دفعة معلقة ({firstPending.paymentId}) بقيمة{" "}
                        <strong dir="ltr" className="font-mono">
                          {formatSarMinor(firstPending.amountMinor)}
                        </strong>{" "}
                        — يبقى التسليم محجوزاً حتى تأكيد استلامها!
                      </span>
                      {perms.canConfirmPayment && (
                        <button
                          type="button"
                          onClick={() => onOpenConfirmPending(firstPending.paymentId)}
                          className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E]"
                        >
                          مراجعة وتأكيد الآن
                        </button>
                      )}
                    </div>
                  )}

                  {/* Meta & Last Reminder */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                    <span>
                      تاريخ الجاهزية:{" "}
                      <strong>{formatRiyadhDateAr(o.order.readyCompletedAt)}</strong>
                    </span>
                    <span>
                      آخر تذكير:{" "}
                      <strong>
                        {o.lastReminder
                          ? `${formatRiyadhDateTimeAr(o.lastReminder.createdAt)} (${REMINDER_STATUS_META[o.lastReminder.actionStatus].labelAr})`
                          : "لم يُسجل تذكير بعد"}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE8DE] pt-3.5 dark:border-stone-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {perms.canComposeReminder && (
                      <button
                        type="button"
                        onClick={() => onOpenWhatsApp(o.order.orderCode)}
                        data-testid={`whatsapp-btn-${o.order.orderCode}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        تذكير بالسداد عبر واتساب
                      </button>
                    )}
                    {perms.canRecordPayment && (
                      <button
                        type="button"
                        onClick={() => onOpenRecordPayment(o.order.orderCode)}
                        data-testid={`record-final-btn-${o.order.orderCode}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        تسجيل دفعة
                      </button>
                    )}
                  </div>

                  {!hasVerifiedPhone && (
                    <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      لا يوجد رقم واتساب معتمد (نسخ فقط)
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Ready & Fully Paid Orders (Shows Live Unlock of Delivery Eligibility without Auto-Delivering!) */}
      {eligibleReadyOrders.length > 0 && (
        <div
          data-testid="delivery-eligible-orders-section"
          className="rounded-2xl border border-emerald-300 bg-emerald-50/50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/20"
        >
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold text-emerald-950 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-[#0E6B4E]" />
            طلبات جاهزة ومسددة بالكامل — مستوفية لأهلية إذن التسليم ({eligibleReadyOrders.length})
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {eligibleReadyOrders.map((o) => (
              <div
                key={o.order.orderCode}
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white p-3 text-xs dark:border-emerald-900 dark:bg-stone-900"
              >
                <div>
                  <div dir="ltr" className="font-mono font-extrabold text-[#0E6B4E]">
                    {o.order.orderCode}
                  </div>
                  <div className="text-[11px] text-[#5C534B]">
                    {o.billingParty?.displayName} · {o.order.readyDoors}/{o.order.totalDoors} جاهز
                  </div>
                </div>
                <Link
                  href={`/delivery?orderId=${o.order.orderCode}`}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  إصدار إذن التسليم ←
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Collection Reminders Log (Section 26) */}
      {reminders.length > 0 && (
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold">
            <MessageSquare className="h-4 w-4 text-[#B87A3D]" />
            سجل تذكيرات السداد المسجلة ({reminders.length})
          </div>
          <div className="space-y-2">
            {reminders.slice(0, 8).map((r) => (
              <div
                key={r.reminderId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EFE8DE] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-800 dark:bg-stone-950"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="font-mono font-bold text-[#0E6B4E]">
                      {r.orderCode}
                    </span>
                    <span className="font-bold">{r.recipientName}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        REMINDER_STATUS_META[r.actionStatus].badgeClass
                      }`}
                    >
                      {REMINDER_STATUS_META[r.actionStatus].labelAr}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-[#5C534B] dark:text-stone-400">
                    {r.messageAr}
                  </p>
                </div>
                <div className="text-left text-[11px] text-[#5C534B]">
                  <div>{r.createdBy}</div>
                  <div className="font-mono">{formatRiyadhDateTimeAr(r.createdAt)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
