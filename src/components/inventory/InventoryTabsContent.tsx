"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowUpDown,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  FileText,
  Filter,
  History,
  Info,
  Layers,
  Lock,
  Package,
  PackageCheck,
  Palette,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
  X,
} from "lucide-react";
import { SindeanDataTableFrame, SindeanStatusBadge } from "@/components/ui";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import {
  ALLOWED_MATERIAL_UNITS,
  DEFAULT_INVENTORY_FILTERS,
  ISSUE_ORDER_STATUS_META,
  MATERIAL_CATEGORY_META,
  STOCK_STATUS_META,
  type InventoryRolePermissions,
} from "@/domain/inventory/config";
import {
  evaluateFilmOrderSufficiency,
  formatQty,
  formatRiyadhDateTime,
  formatWastePct,
} from "@/domain/inventory/engine";
import type {
  ComputedFilmAvailability,
  ComputedIssueOrder,
  ComputedMaterialBalance,
  InventoryAuditEventDto,
  InventoryFiltersState,
  InventorySystemConfigDto,
  IssueOrderDerivedStatus,
  MaterialCategoryKey,
  MaterialStockStatus,
  ReorderCandidateItem,
  UnavailableFilmDisplayMode,
  UnifiedLedgerRow,
} from "@/domain/inventory/types";
import { FilmSwatchSvg } from "./FilmSwatchSvg";

// ============================================================================
// TAB 1: MATERIALS & STOCK BALANCES (SECTIONS 7, 8, 9, 10, 12, 35)
// ============================================================================

interface MaterialsBalanceTabProps {
  filteredBalances: ComputedMaterialBalance[];
  totalCount: number;
  reorderCandidates: ReorderCandidateItem[];
  availableOrderIds: string[];
  filters: InventoryFiltersState;
  perms: InventoryRolePermissions;
  onFiltersChange: (next: InventoryFiltersState) => void;
  onSelectMaterial: (materialId: string) => void;
  onOpenSupply: (materialId: string) => void;
  onOpenStocktake: (materialId: string) => void;
  onFilterLedgerByMaterial: (materialId: string) => void;
}

export function MaterialsBalanceTab({
  filteredBalances,
  totalCount,
  reorderCandidates,
  availableOrderIds,
  filters,
  perms,
  onFiltersChange,
  onSelectMaterial,
  onOpenSupply,
  onOpenStocktake,
  onFilterLedgerByMaterial,
}: MaterialsBalanceTabProps) {
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [showReplenishmentModal, setShowReplenishmentModal] = useState(false);

  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filters.search.trim()) {
    activeChips.push({
      key: "search",
      label: `بحث: ${filters.search}`,
      clear: () => onFiltersChange({ ...filters, search: "" }),
    });
  }
  if (filters.category !== "ALL") {
    activeChips.push({
      key: "category",
      label: `التصنيف: ${MATERIAL_CATEGORY_META[filters.category].labelAr}`,
      clear: () => onFiltersChange({ ...filters, category: "ALL" }),
    });
  }
  if (filters.unit !== "ALL") {
    activeChips.push({
      key: "unit",
      label: `الوحدة: ${filters.unit}`,
      clear: () => onFiltersChange({ ...filters, unit: "ALL" }),
    });
  }
  if (filters.status !== "ALL") {
    activeChips.push({
      key: "status",
      label: `الحالة: ${STOCK_STATUS_META[filters.status].labelAr}`,
      clear: () => onFiltersChange({ ...filters, status: "ALL" }),
    });
  }
  if (filters.onlyBelowReorder) {
    activeChips.push({
      key: "below",
      label: "تحت حد إعادة الطلب",
      clear: () => onFiltersChange({ ...filters, onlyBelowReorder: false }),
    });
  }
  if (filters.onlyZeroAvailable) {
    activeChips.push({
      key: "zero",
      label: "نافد المتاح (0)",
      clear: () => onFiltersChange({ ...filters, onlyZeroAvailable: false }),
    });
  }
  if (filters.onlyWithReservations) {
    activeChips.push({
      key: "res",
      label: "لديه حجوزات نشطة",
      clear: () => onFiltersChange({ ...filters, onlyWithReservations: false }),
    });
  }
  if (filters.orderId !== "ALL") {
    activeChips.push({
      key: "order",
      label: `مرتبط بالطلب: ${filters.orderId}`,
      clear: () => onFiltersChange({ ...filters, orderId: "ALL" }),
    });
  }

  return (
    <div className="space-y-5" data-testid="tab-panel-materials">
      {/* Search & Filters Toolbar */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#5C534B]" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) =>
                onFiltersChange({ ...filters, search: e.target.value })
              }
              data-testid="materials-search-input"
              placeholder="ابحث برمز المادة، الاسم العربي، التصنيف، أو موقع التخزين..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] py-2.5 pr-9 pl-3 text-xs text-[#171412] placeholder-[#5C534B] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
            >
              <Filter className="h-3.5 w-3.5 text-[#B87A3D]" />
              الفلاتر والفرز
            </button>
            <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold text-[#5C534B] dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300">
              عرض <strong className="font-mono text-[#171412] dark:text-stone-100">{filteredBalances.length}</strong> من{" "}
              <strong className="font-mono text-[#171412] dark:text-stone-100">{totalCount}</strong> صنف
            </div>
          </div>
        </div>

        {filtersOpen && (
          <div className="mt-3 space-y-3 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <select
                aria-label="تصفية حسب التصنيف"
                value={filters.category}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    category: e.target.value as MaterialCategoryKey | "ALL",
                  })
                }
                data-testid="filter-category-select"
                className="h-9 min-w-0 truncate rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="ALL">جميع التصنيفات</option>
                {(Object.keys(MATERIAL_CATEGORY_META) as MaterialCategoryKey[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {MATERIAL_CATEGORY_META[cat].labelAr}
                    </option>
                  )
                )}
              </select>

              <select
                aria-label="تصفية حسب وحدة القياس"
                value={filters.unit}
                onChange={(e) =>
                  onFiltersChange({ ...filters, unit: e.target.value })
                }
                className="h-9 min-w-0 truncate rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="ALL">جميع وحدات القياس</option>
                {ALLOWED_MATERIAL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>

              <select
                aria-label="تصفية حسب الحالة"
                value={filters.status}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    status: e.target.value as MaterialStockStatus | "ALL",
                  })
                }
                data-testid="filter-status-select"
                className="h-9 min-w-0 truncate rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="ALL">جميع الحالات</option>
                <option value="NORMAL">متوفر (طبيعي)</option>
                <option value="LOW_STOCK">منخفض (تحت الحد)</option>
                <option value="ZERO_AVAILABLE">نافد المتاح</option>
                <option value="DATA_INCONSISTENCY">خلل اتساق بيانات</option>
              </select>

              <select
                aria-label="تصفية حسب الطلب المرتبط"
                value={filters.orderId}
                onChange={(e) =>
                  onFiltersChange({ ...filters, orderId: e.target.value })
                }
                className="h-9 min-w-0 truncate rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="ALL">كل الطلبات المرتبطة</option>
                {availableOrderIds.map((oid) => (
                  <option key={oid} value={oid}>
                    {oid}
                  </option>
                ))}
              </select>

              <div className="flex min-w-0 items-center gap-1.5">
                <select
                  aria-label="ترتيب المواد"
                  value={filters.sortBy}
                  onChange={(e) =>
                    onFiltersChange({
                      ...filters,
                      sortBy: e.target.value as InventoryFiltersState["sortBy"],
                    })
                  }
                  className="h-9 min-w-0 flex-1 truncate rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="nearDepletion">الفرز: قرب النفاد والنقص</option>
                  <option value="name">الفرز: الاسم</option>
                  <option value="code">الفرز: الرمز</option>
                  <option value="onHand">الفرز: الرصيد الفعلي</option>
                  <option value="available">الفرز: المتاح للتخصيص</option>
                  <option value="wasteRate">الفرز: نسبة الهالك</option>
                  <option value="lastMovement">الفرز: آخر حركة</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    onFiltersChange({
                      ...filters,
                      sortDir: filters.sortDir === "asc" ? "desc" : "asc",
                    })
                  }
                  title="عكس اتجاه الفرز"
                  aria-label="عكس اتجاه الفرز"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-950 cursor-pointer"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Quick toggle pills */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({
                    ...filters,
                    onlyBelowReorder: !filters.onlyBelowReorder,
                  })
                }
                className={`rounded-full border px-3 py-1 font-semibold transition ${
                  filters.onlyBelowReorder
                    ? "border-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200"
                    : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300"
                }`}
              >
                تحت حد إعادة الطلب
              </button>
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({
                    ...filters,
                    onlyZeroAvailable: !filters.onlyZeroAvailable,
                  })
                }
                className={`rounded-full border px-3 py-1 font-semibold transition ${
                  filters.onlyZeroAvailable
                    ? "border-rose-500 bg-rose-100 text-rose-950 dark:bg-rose-950 dark:text-rose-200"
                    : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300"
                }`}
              >
                نفاد المتاح (0)
              </button>
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({
                    ...filters,
                    onlyWithReservations: !filters.onlyWithReservations,
                  })
                }
                className={`rounded-full border px-3 py-1 font-semibold transition ${
                  filters.onlyWithReservations
                    ? "border-blue-500 bg-blue-100 text-blue-950 dark:bg-blue-950 dark:text-blue-200"
                    : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-950 dark:text-stone-300"
                }`}
              >
                لديه حجوزات نشطة
              </button>
            </div>
          </div>
        )}

        {/* Active Filter Chips */}
        {activeChips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#E6DDD1] pt-3 text-[11px] dark:border-stone-800">
            <span className="font-semibold text-[#5C534B] dark:text-stone-400">
              الفلاتر النشطة:
            </span>
            {activeChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1 rounded-full border border-[#0E6B4E]/30 bg-[#0E6B4E]/10 px-2.5 py-0.5 font-semibold text-[#0E6B4E] dark:text-emerald-300"
              >
                {chip.label}
                <button
                  type="button"
                  onClick={chip.clear}
                  aria-label={`إزالة فلتر ${chip.label}`}
                  className="rounded-full p-0.5 hover:bg-black/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => onFiltersChange(DEFAULT_INVENTORY_FILTERS)}
              className="mr-auto font-bold text-rose-700 hover:underline dark:text-rose-400"
            >
              مسح جميع الفلاتر
            </button>
          </div>
        )}
      </div>

      {/* Formula Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6DDD1] bg-[#F2EDE6]/70 px-4 py-2.5 text-[11px] text-[#5C534B] dark:border-stone-800 dark:bg-stone-900/70 dark:text-stone-300">
        <div className="flex items-center gap-2">
          <Info className="h-3.5 w-3.5 shrink-0 text-[#0E6B4E] dark:text-emerald-400" />
          <span>
            <strong>المعادلة المركزية:</strong> المتاح للتخصيص = الرصيد الفعلي (المشتق من سجل الحركات) − الحجوزات النشطة للطلبات المعتمدة.
          </span>
        </div>
        <span className="font-medium text-[#7B4C1F] dark:text-amber-300">
          لا تُجمع وحدات غير متجانسة (القطع والأمتار والأمتار المربعة) في رقم واحد
        </span>
      </div>

      {/* Desktop 12-Column Table inside Scroll-Aware Data Table Frame */}
      <SindeanDataTableFrame
        className="hidden md:block"
        title="المواد والأرصدة المخزنية"
        badge={
          <SindeanStatusBadge tone="neutral" mono size="xs">
            {filteredBalances.length} / {totalCount}
          </SindeanStatusBadge>
        }
      >
        <table
          className="w-full min-w-[980px] text-right text-xs"
          data-testid="materials-table"
        >
            <thead className="border-b border-[#E3D9CB] bg-[#F2EDE6]/80 text-[11px] font-bold text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/80 dark:text-stone-300">
              <tr>
                <th className="px-3 py-3">رمز المادة</th>
                <th className="px-3 py-3">اسم المادة</th>
                <th className="px-2.5 py-3">التصنيف</th>
                <th className="px-2 py-3 text-center">الوحدة</th>
                <th className="px-2.5 py-3 text-center">الرصيد الفعلي</th>
                <th className="px-2.5 py-3 text-center">المحجوز</th>
                <th className="px-2.5 py-3 text-center">المتاح للتخصيص</th>
                <th className="px-2 py-3 text-center">حد إعادة الطلب</th>
                <th className="px-2 py-3 text-center">الهالك</th>
                <th className="px-3 py-3">مستوى المخزون</th>
                <th className="px-2.5 py-3 text-center">الحالة</th>
                <th className="px-3 py-3 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
              {filteredBalances.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-[#5C534B] dark:text-stone-400">
                    لا توجد مواد مطابقة لمعايير البحث والتصفية الحالية.
                  </td>
                </tr>
              ) : (
                filteredBalances.map((b) => {
                  const m = b.material;
                  const catMeta = MATERIAL_CATEGORY_META[m.category];
                  const stMeta = STOCK_STATUS_META[b.stockStatus];
                  return (
                    <tr
                      key={m.materialId}
                      data-testid={`material-row-${m.materialId}`}
                      onClick={() => onSelectMaterial(m.materialId)}
                      className="cursor-pointer transition hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40"
                    >
                      <td className="px-3 py-3">
                        <span
                          dir="ltr"
                          className="inline-block rounded-md bg-[#F2EDE6] px-2 py-0.5 font-mono text-[11px] font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-200"
                        >
                          {m.code}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-[#171412] dark:text-stone-100">
                          {m.nameAr}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-[#5C534B] dark:text-stone-400">
                          {b.linkedOrderIds.length > 0 && (
                            <span>{b.linkedOrderIds.length} طلبات مرتبطة</span>
                          )}
                          {b.openShortageQty > 0 && (
                            <span className="font-bold text-rose-700 dark:text-rose-400">
                              · نقص {formatQty(b.openShortageQty, m.unitKind)} {m.unit}
                            </span>
                          )}
                          {m.incomingQty > 0 && (
                            <span className="text-[#B87A3D] dark:text-amber-400">
                              · متوقع +{formatQty(m.incomingQty, m.unitKind)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-3">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${catMeta.badgeClass}`}
                        >
                          {catMeta.shortAr}
                        </span>
                      </td>
                      <td className="px-2 py-3 text-center text-[#5C534B] dark:text-stone-300">
                        {m.unit}
                      </td>
                      <td
                        dir="ltr"
                        data-testid={`cell-onhand-${m.materialId}`}
                        className="px-2.5 py-3 text-center font-mono text-xs font-bold text-[#171412] dark:text-stone-100"
                      >
                        {formatQty(b.onHand, m.unitKind)}
                      </td>
                      <td
                        dir="ltr"
                        data-testid={`cell-reserved-${m.materialId}`}
                        className="px-2.5 py-3 text-center font-mono text-xs font-semibold text-blue-700 dark:text-blue-400"
                      >
                        {formatQty(b.reserved, m.unitKind)}
                      </td>
                      <td
                        dir="ltr"
                        data-testid={`cell-available-${m.materialId}`}
                        className={`px-2.5 py-3 text-center font-mono text-xs font-extrabold ${
                          b.available < 0
                            ? "text-red-700 dark:text-red-400"
                            : b.available === 0
                              ? "text-rose-700 dark:text-rose-400"
                              : b.available <= m.reorderPoint
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-[#0E6B4E] dark:text-emerald-400"
                        }`}
                      >
                        {formatQty(b.available, m.unitKind)}
                      </td>
                      <td
                        dir="ltr"
                        className="px-2 py-3 text-center font-mono text-[11px] text-[#5C534B] dark:text-stone-400"
                      >
                        {formatQty(m.reorderPoint, m.unitKind)}
                      </td>
                      <td
                        dir="ltr"
                        className="px-2 py-3 text-center font-mono text-[11px] font-semibold text-[#5C534B] dark:text-stone-300"
                      >
                        {formatWastePct(m.wasteRate)}
                      </td>
                      <td className="w-40 px-3 py-3">
                        <div
                          className="space-y-1"
                          title={`${b.levelBasisLabelAr} · الفعلي: ${formatQty(b.onHand, m.unitKind)} · المحجوز: ${formatQty(b.reserved, m.unitKind)} · المتاح: ${formatQty(b.available, m.unitKind)} · الحد: ${formatQty(m.reorderPoint, m.unitKind)}`}
                        >
                          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#F2EDE6] dark:bg-stone-800">
                            <div
                              className={`h-full rounded-full ${stMeta.barClass}`}
                              style={{ width: `${b.levelPercent}%` }}
                            />
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-[#171412]/80 dark:bg-amber-300"
                              style={{ right: `${b.reorderMarkerPercent}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[#5C534B] dark:text-stone-400">
                            <span dir="ltr" className="font-mono">
                              {formatQty(b.available, m.unitKind)} / {formatQty(b.levelReferenceQty, m.unitKind)}
                            </span>
                            <span>حد: {formatQty(m.reorderPoint, m.unitKind)}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-2.5 py-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${stMeta.badgeClass}`}
                        >
                          {b.stockStatus === "NORMAL" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : b.stockStatus === "LOW_STOCK" ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <AlertOctagon className="h-3 w-3" />
                          )}
                          {stMeta.shortAr}
                        </span>
                      </td>
                      <td
                        className="px-3 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectMaterial(m.materialId)}
                            title="عرض التفاصيل"
                            className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#171412] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                          >
                            تفاصيل
                          </button>
                          <button
                            type="button"
                            onClick={() => onFilterLedgerByMaterial(m.materialId)}
                            title="سجل حركات المادة"
                            aria-label={`سجل حركات ${m.nameAr}`}
                            className="rounded-lg border border-[#E3D9CB] p-1 text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                          {perms.canRecordSupply && (
                            <button
                              type="button"
                              onClick={() => onOpenSupply(m.materialId)}
                              title="تسجيل توريد"
                              aria-label={`تسجيل توريد ${m.nameAr}`}
                              className="rounded-lg border border-emerald-300 bg-emerald-50 p-1 text-[#0E6B4E] hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            >
                              <ArrowDownCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {perms.canPerformStocktake && (
                            <button
                              type="button"
                              onClick={() => onOpenStocktake(m.materialId)}
                              title="تسوية جرد"
                              aria-label={`تسوية جرد ${m.nameAr}`}
                              className="rounded-lg border border-amber-300 bg-amber-50 p-1 text-[#99612B] hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
      </SindeanDataTableFrame>

      {/* Mobile Cards View (390px zero-overflow — NEVER shrinks desktop table!) */}
      <div className="space-y-3 md:hidden" data-testid="materials-mobile-cards">
        {filteredBalances.map((b) => {
          const m = b.material;
          const stMeta = STOCK_STATUS_META[b.stockStatus];
          const catMeta = MATERIAL_CATEGORY_META[m.category];
          return (
            <div
              key={m.materialId}
              onClick={() => onSelectMaterial(m.materialId)}
              className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span dir="ltr" className="rounded bg-[#F2EDE6] px-2 py-0.5 font-mono text-[10px] font-bold dark:bg-stone-800">
                      {m.code}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}>
                      {catMeta.shortAr}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-[#171412] dark:text-stone-100">
                    {m.nameAr}
                  </h3>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeClass}`}>
                  {stMeta.shortAr}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#FAF8F5] p-2.5 text-center dark:bg-stone-950">
                <div>
                  <div className="text-[10px] text-[#5C534B] dark:text-stone-400">الفعلي</div>
                  <div dir="ltr" className="font-mono text-sm font-bold">{formatQty(b.onHand, m.unitKind)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5C534B] dark:text-stone-400">المحجوز</div>
                  <div dir="ltr" className="font-mono text-sm font-bold text-blue-700 dark:text-blue-400">{formatQty(b.reserved, m.unitKind)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5C534B] dark:text-stone-400">المتاح</div>
                  <div dir="ltr" className="font-mono text-sm font-extrabold text-[#0E6B4E] dark:text-emerald-400">{formatQty(b.available, m.unitKind)}</div>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#5C534B] dark:text-stone-400">
                <span>الوحدة: {m.unit} · هالك {formatWastePct(m.wasteRate)}</span>
                <span>حد إعادة الطلب: <strong dir="ltr" className="font-mono">{formatQty(m.reorderPoint, m.unitKind)}</strong></span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Reorder Priority & Replenishment Candidates Panel (Section 35) */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#171412] dark:text-stone-100">
              <Truck className="h-4 w-4 text-[#B87A3D]" />
              مؤشرات التوريد والأصناف المرشحة لإعادة الطلب ({reorderCandidates.length})
            </h3>
            <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
              قائمة استرشادية لأولويات التوريد — لا تُعد طلب شراء تلقائياً، وتميّز الكمية المتوقعة عن الرصيد المستلم فعلياً.
            </p>
          </div>
          {reorderCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowReplenishmentModal(true)}
              className="rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3 py-1.5 text-xs font-bold text-[#7B4C1F] hover:bg-[#B87A3D]/20 dark:text-amber-300"
            >
              عرض احتياج التوريد
            </button>
          )}
        </div>

        {reorderCandidates.length === 0 ? (
          <p className="rounded-xl bg-emerald-50/70 p-3 text-center text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            جميع المواد النشطة فوق حدود إعادة الطلب ولا توجد احتياجات توريد عاجلة حالياً.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {reorderCandidates.slice(0, 6).map((c) => (
              <div
                key={c.materialId}
                className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-950"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span dir="ltr" className="font-mono text-[10px] font-bold text-[#5C534B] dark:text-stone-400">
                      {c.materialCode}
                    </span>
                    <div className="font-bold text-[#171412] dark:text-stone-100">
                      {c.materialNameAr}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      c.priority === "URGENT"
                        ? "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200"
                        : c.priority === "HIGH"
                          ? "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200"
                          : "bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200"
                    }`}
                  >
                    {c.priorityLabelAr}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <div>
                    المتاح: <strong dir="ltr" className="font-mono">{c.available}</strong>
                  </div>
                  <div>
                    الحد: <strong dir="ltr" className="font-mono">{c.reorderPoint}</strong>
                  </div>
                  <div>
                    الفرق: <strong dir="ltr" className="font-mono text-rose-700 dark:text-rose-400">-{c.gapBelowReorder}</strong>
                  </div>
                </div>
                {c.incomingQty > 0 && (
                  <div className="text-[10px] font-semibold text-[#B87A3D] dark:text-amber-400">
                    متوقع وصوله (غير مستلم): +{c.incomingQty} {c.unit}
                  </div>
                )}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-[#5C534B] dark:text-stone-400">
                    {c.affectedOrders.length > 0
                      ? `طلبات مرتبطة: ${c.affectedOrders.join("، ")}`
                      : "لا توجد طلبات متوقفة"}
                  </span>
                  {perms.canRecordSupply && (
                    <button
                      type="button"
                      onClick={() => onOpenSupply(c.materialId)}
                      className="font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                    >
                      تسجيل استلام ←
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Replenishment Summary Modal */}
      {showReplenishmentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="ملخص احتياج التوريد المقترح"
          onClick={() => setShowReplenishmentModal(false)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-2xl dark:border-stone-700 dark:bg-stone-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-4 dark:border-stone-800 dark:bg-stone-950">
              <h3 className="font-display text-base font-bold">
                احتياج التوريد الاسترشادي (ليس أمر شراء)
              </h3>
              <button
                type="button"
                onClick={() => setShowReplenishmentModal(false)}
                className="rounded-lg p-1.5 hover:bg-[#F2EDE6] dark:hover:bg-stone-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-5 text-xs">
              <table className="w-full text-right">
                <thead className="border-b border-[#E3D9CB] text-[11px] font-bold text-[#5C534B] dark:border-stone-700">
                  <tr>
                    <th className="py-2">المادة</th>
                    <th className="py-2 text-center">المتاح / الحد</th>
                    <th className="py-2 text-center">نقص طلبات</th>
                    <th className="py-2 text-center">مقترح توريد</th>
                    <th className="py-2 text-center">الأولوية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
                  {reorderCandidates.map((c) => (
                    <tr key={c.materialId}>
                      <td className="py-2.5">
                        <div className="font-bold">{c.materialNameAr}</div>
                        <div dir="ltr" className="font-mono text-[10px] text-[#5C534B]">{c.materialCode}</div>
                      </td>
                      <td dir="ltr" className="py-2.5 text-center font-mono">
                        {c.available} / {c.reorderPoint} {c.unit}
                      </td>
                      <td dir="ltr" className="py-2.5 text-center font-mono text-rose-700 dark:text-rose-400">
                        {c.openShortageQty} {c.unit}
                      </td>
                      <td dir="ltr" className="py-2.5 text-center font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                        +{c.suggestedReplenishmentQty} {c.unit}
                      </td>
                      <td className="py-2.5 text-center">{c.priorityLabelAr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TAB 2: DECORATIVE FILMS & FINISH AVAILABILITY (SECTIONS 13, 14, 15)
// ============================================================================

interface DecorativeFilmsTabProps {
  films: ComputedFilmAvailability[];
  config: InventorySystemConfigDto;
  perms: InventoryRolePermissions;
  busy: boolean;
  onUpdateFilmSettings: (payload: {
    materialId: string;
    customerAvailabilityThreshold?: number;
    customerVisibilityEnabled?: boolean;
  }) => Promise<void>;
  onUpdateDisplayMode: (mode: UnavailableFilmDisplayMode) => Promise<void>;
  onExportFilmsJson: () => void;
  onOpenSupply: (materialId: string) => void;
  onSelectMaterial: (materialId: string) => void;
}

export function DecorativeFilmsTab({
  films,
  config,
  perms,
  busy,
  onUpdateFilmSettings,
  onUpdateDisplayMode,
  onExportFilmsJson,
  onOpenSupply,
  onSelectMaterial,
}: DecorativeFilmsTabProps) {
  const [thresholdDrafts, setThresholdDrafts] = useState<Record<string, string>>({});
  const [simFilmId, setSimFilmId] = useState<string>(
    films[1]?.materialBalance.material.materialId ??
      films[0]?.materialBalance.material.materialId ??
      ""
  );
  const [simDoorCount, setSimDoorCount] = useState("30");
  const [simModel, setSimModel] = useState<"FLAT" | "LINE-H" | "GLASS-S">("GLASS-S");

  const selectedSimFilm =
    films.find((f) => f.materialBalance.material.materialId === simFilmId) ??
    films[0] ??
    null;

  const sufficiencyResult = useMemo(() => {
    if (!selectedSimFilm) return null;
    return evaluateFilmOrderSufficiency({
      film: selectedSimFilm,
      doorCount: Math.max(1, Number(simDoorCount) || 1),
      modelCode: simModel,
    });
  }, [selectedSimFilm, simDoorCount, simModel]);

  return (
    <div className="space-y-5" data-testid="tab-panel-films">
      {/* Screen 03 Policy & JSON Export Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#171412] dark:text-stone-100">
            <Palette className="h-4 w-4 text-[#B87A3D]" />
            إدارة أفلام الألوان وإتاحة التشطيبات لشاشة تكوين الأبواب (03-configurator)
          </h2>
          <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
            <strong>قاعدة فاصلة:</strong> «حد إتاحة اللون للعميل» مستقل تماماً عن «حد إعادة الطلب»، كما أن توفر اللون في المخزون <strong>لا يتجاوز قواعد توافق الموديل واللون</strong> (مثل عدم توافق <span dir="ltr" className="font-mono">GLASS-S</span> مع الجوز الداكن).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="سياسة عرض الألوان غير المتوفرة في شاشة 03"
            disabled={!perms.canEditPoliciesAndThresholds || busy}
            value={config.unavailableFilmDisplayMode}
            onChange={(e) =>
              onUpdateDisplayMode(e.target.value as UnavailableFilmDisplayMode)
            }
            data-testid="film-display-mode-select"
            className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800"
          >
            <option value="SHOW_UNAVAILABLE_BADGE">
              في شاشة 03: إظهار بشارة «غير متوفر حالياً»
            </option>
            <option value="HIDE_FROM_CONFIGURATOR">
              في شاشة 03: إخفاء اللون غير المتاح من الخيارات
            </option>
          </select>

          <button
            type="button"
            onClick={onExportFilmsJson}
            data-testid="films-tab-export-json-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#221E1B] dark:bg-stone-800 dark:hover:bg-stone-700"
          >
            <Download className="h-3.5 w-3.5 text-[#D19A5E]" />
            تصدير JSON توفر الألوان (03)
          </button>
        </div>
      </div>

      {/* Swatch Gallery Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {films.map((film) => {
          const b = film.materialBalance;
          const m = b.material;
          const draftVal =
            thresholdDrafts[m.materialId] ?? String(film.threshold);

          return (
            <div
              key={m.materialId}
              data-testid={`film-card-${m.materialId}`}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-xs transition hover:shadow-md dark:border-stone-800 dark:bg-stone-900"
            >
              {/* Visual SVG Swatch */}
              <div className="relative overflow-hidden border-b border-[#E3D9CB] dark:border-stone-800">
                <FilmSwatchSvg
                  pattern={film.visualPattern}
                  finishNameAr={film.finishNameAr}
                  finishSku={film.finishSku}
                  className="h-36 w-full"
                />
                <div className="absolute top-2.5 right-2.5 flex flex-wrap items-center gap-1.5">
                  <span
                    dir="ltr"
                    className="rounded-md bg-[#171412]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-xs"
                  >
                    {film.finishSku}
                  </span>
                  <span
                    dir="ltr"
                    className="rounded-md bg-white/90 px-2 py-0.5 font-mono text-[10px] font-bold text-[#171412] backdrop-blur-xs"
                  >
                    {m.code}
                  </span>
                </div>
                <div className="absolute bottom-2.5 left-2.5">
                  <span
                    data-testid={`film-status-${m.materialId}`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-xs backdrop-blur-xs ${
                      film.availableForNewOrders
                        ? "border-emerald-300 bg-emerald-50/95 text-emerald-950"
                        : "border-rose-400 bg-rose-50/95 text-rose-950"
                    }`}
                  >
                    {film.availableForNewOrders ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B4E]" />
                    ) : (
                      <AlertOctagon className="h-3.5 w-3.5 text-rose-700" />
                    )}
                    {film.statusLabelAr}
                  </span>
                </div>
              </div>

              {/* Card Body */}
              <div className="flex flex-1 flex-col justify-between space-y-3 p-4 text-xs">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                        {film.finishNameAr}
                      </h3>
                      <div className="text-[11px] font-medium text-[#B87A3D] dark:text-amber-400">
                        {film.finishTypeAr} · الوحدة: {m.unit}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectMaterial(m.materialId)}
                      className="rounded-lg border border-[#E3D9CB] px-2 py-1 text-[10px] font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
                    >
                      التفاصيل
                    </button>
                  </div>

                  {m.descriptionAr && (
                    <p className="text-[11px] leading-relaxed text-[#5C534B] dark:text-stone-400">
                      {m.descriptionAr}
                    </p>
                  )}

                  {/* 3 Derived Balances */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-2.5 text-center dark:border-stone-800 dark:bg-stone-950">
                    <div>
                      <div className="text-[10px] text-[#5C534B] dark:text-stone-400">الفعلي</div>
                      <div dir="ltr" className="font-mono text-sm font-bold">
                        {formatQty(b.onHand, m.unitKind)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#5C534B] dark:text-stone-400">المحجوز</div>
                      <div dir="ltr" className="font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
                        {formatQty(b.reserved, m.unitKind)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#5C534B] dark:text-stone-400">المتاح</div>
                      <div
                        dir="ltr"
                        className={`font-mono text-sm font-extrabold ${
                          film.availableForNewOrders
                            ? "text-[#0E6B4E] dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {formatQty(b.available, m.unitKind)}
                      </div>
                    </div>
                  </div>

                  {/* Distinct Thresholds Row */}
                  <div className="flex items-center justify-between rounded-lg bg-[#F2EDE6]/60 px-3 py-1.5 text-[11px] dark:bg-stone-800/60">
                    <span>
                      حد إعادة الطلب:{" "}
                      <strong dir="ltr" className="font-mono">
                        {formatQty(m.reorderPoint, m.unitKind)} م²
                      </strong>
                    </span>
                    <span>
                      السعة التقريبية:{" "}
                      <strong className="font-mono">~{film.approxDoorsCapacity} باب</strong>
                    </span>
                  </div>

                  {film.blockingReasonAr && (
                    <div className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                      <strong>سبب عدم الإتاحة:</strong> {film.blockingReasonAr}
                    </div>
                  )}

                  {film.incompatibleModels.length > 0 && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                      <strong>قيد توافق مستقل عن المخزون:</strong> غير متوافق مع{" "}
                      <span dir="ltr" className="font-mono font-bold">
                        {film.incompatibleModels.join(", ")}
                      </span>
                      {film.incompatibilityNoteAr ? ` — ${film.incompatibilityNoteAr}` : ""}
                    </div>
                  )}
                </div>

                {/* Independent Customer Availability Threshold Control (Scenario 14) */}
                <div className="space-y-2 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#171412] dark:text-stone-200">
                      حد إتاحة اللون للعميل (م²):
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step="1"
                        disabled={!perms.canEditPoliciesAndThresholds || busy}
                        value={draftVal}
                        onChange={(e) =>
                          setThresholdDrafts((prev) => ({
                            ...prev,
                            [m.materialId]: e.target.value,
                          }))
                        }
                        data-testid={`film-threshold-input-${m.materialId}`}
                        className="w-20 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-1 text-center font-mono text-xs font-bold disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800"
                      />
                      {perms.canEditPoliciesAndThresholds && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            const num = Number(draftVal);
                            if (Number.isFinite(num) && num >= 0) {
                              onUpdateFilmSettings({
                                materialId: m.materialId,
                                customerAvailabilityThreshold: num,
                              });
                            }
                          }}
                          data-testid={`film-threshold-save-${m.materialId}`}
                          className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
                        >
                          تحديث
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {perms.canEditPoliciesAndThresholds ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onUpdateFilmSettings({
                            materialId: m.materialId,
                            customerVisibilityEnabled: !film.customerVisibilityEnabled,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C534B] hover:text-[#171412] dark:text-stone-400"
                      >
                        {film.customerVisibilityEnabled ? (
                          <>
                            <Eye className="h-3.5 w-3.5 text-[#0E6B4E]" />
                            ظاهر في الخيارات (اضغط للإخفاء)
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5 text-rose-600" />
                            موقوف يدوياً (اضغط للتفعيل)
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#5C534B] dark:text-stone-400">
                        تعديل الحد متاح لمدير المصنع فقط
                      </span>
                    )}

                    {perms.canRecordSupply && (
                      <button
                        type="button"
                        onClick={() => onOpenSupply(m.materialId)}
                        className="text-[11px] font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                      >
                        توريد رصيد +
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Large-Order Sufficiency & Model Compatibility Verifier (Sections 14 & 15) */}
      <div
        className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
        data-testid="film-order-sufficiency-checker"
      >
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#B87A3D]" />
          <h3 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
            محاكي التحقق من احتياج التكوين الفعلي وتوافق الموديل (شاشة 03)
          </h3>
        </div>
        <p className="mb-3 text-[11px] text-[#5C534B] dark:text-stone-400">
          الحد الأدنى العام لعرض اللون لا يضمن وحده كفايته لطلب كبير (مثل 30 باباً)، وتوفر المخزون لا يلغي قيود توافق الموديل (مثل <span dir="ltr" className="font-mono">GLASS-S</span> + الجوز الداكن).
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold">
            اختر فيلم اللون
            <select
              value={simFilmId}
              onChange={(e) => setSimFilmId(e.target.value)}
              data-testid="sim-film-select"
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
            >
              {films.map((f) => (
                <option
                  key={f.materialBalance.material.materialId}
                  value={f.materialBalance.material.materialId}
                >
                  {f.finishNameAr} (متاح: {f.materialBalance.available} م²)
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            موديل الباب
            <select
              value={simModel}
              onChange={(e) =>
                setSimModel(e.target.value as "FLAT" | "LINE-H" | "GLASS-S")
              }
              data-testid="sim-model-select"
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
            >
              <option value="FLAT">FLAT — سادة</option>
              <option value="LINE-H">LINE-H — خطوط أفقية</option>
              <option value="GLASS-S">GLASS-S — زجاج مصنفر</option>
            </select>
          </label>
          <label className="text-xs font-semibold">
            عدد الأبواب المطلوبة
            <input
              type="number"
              min={1}
              max={500}
              value={simDoorCount}
              onChange={(e) => setSimDoorCount(e.target.value)}
              data-testid="sim-doors-input"
              className="mt-1 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
            />
          </label>
        </div>

        {sufficiencyResult && (
          <div
            data-testid="sim-sufficiency-result"
            className={`mt-3 rounded-xl border p-3 text-xs font-semibold ${
              sufficiencyResult.canProceed
                ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            }`}
          >
            {sufficiencyResult.messageAr}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// TAB 3: APPEND-ONLY INVENTORY LEDGER & AUDIT TRAIL (SECTIONS 16, 17, 18, 33)
// ============================================================================

interface InventoryLedgerTabProps {
  ledgerRows: UnifiedLedgerRow[];
  auditEvents: InventoryAuditEventDto[];
  materials: Array<{ materialId: string; code: string; nameAr: string }>;
  materialFilter: string;
  onMaterialFilterChange: (materialId: string) => void;
  onSelectLedgerRow: (row: UnifiedLedgerRow) => void;
}

export function InventoryLedgerTab({
  ledgerRows,
  auditEvents,
  materials,
  materialFilter,
  onMaterialFilterChange,
  onSelectLedgerRow,
}: InventoryLedgerTabProps) {
  const [subView, setSubView] = useState<"ledger" | "audit">("ledger");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "PHYSICAL" | "RESERVATION">("ALL");
  const [search, setSearch] = useState("");

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ledgerRows.filter((row) => {
      if (scopeFilter === "PHYSICAL" && row.recordKind !== "PHYSICAL_MOVEMENT") {
        return false;
      }
      if (scopeFilter === "RESERVATION" && row.recordKind !== "RESERVATION_EVENT") {
        return false;
      }
      if (materialFilter !== "ALL" && row.materialId !== materialFilter) {
        return false;
      }
      if (q) {
        const hay = `${row.refCode} ${row.materialCode} ${row.materialNameAr} ${row.typeLabelAr} ${row.orderId ?? ""} ${row.documentId ?? ""} ${row.actorName} ${row.reasonAr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledgerRows, scopeFilter, materialFilter, search]);

  return (
    <div className="space-y-4" data-testid="tab-panel-ledger">
      {/* Append-Only Integrity Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B87A3D]/40 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#99612B] dark:text-amber-400" />
          <div>
            <strong>سجل حركات إضافي فقط (Append-Only):</strong> لا تتوفر أزرار تعديل أو حذف للقيود التاريخية. أي تصحيح لخطأ سابق يتم حصراً عبر إنشاء <strong>حركة تصحيح / عكس مستقلة</strong> مرتبطة بمرجع القيد الأصلي. كما أن أحداث الحجز مفصولة عن حركات الرصيد الفعلي (أثرها على الفعلي = 0).
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white p-1 dark:border-stone-700 dark:bg-stone-900">
          <button
            type="button"
            onClick={() => setSubView("ledger")}
            data-testid="ledger-subview-movements"
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              subView === "ledger"
                ? "bg-[#171412] text-white dark:bg-stone-700"
                : "text-[#5C534B] dark:text-stone-400"
            }`}
          >
            سجل الحركات ({ledgerRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView("audit")}
            data-testid="ledger-subview-audit"
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              subView === "audit"
                ? "bg-[#171412] text-white dark:bg-stone-700"
                : "text-[#5C534B] dark:text-stone-400"
            }`}
          >
            سجل التدقيق الإداري ({auditEvents.length})
          </button>
        </div>
      </div>

      {subView === "ledger" ? (
        <>
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: "ALL", label: "جميع الأحداث" },
                  { id: "PHYSICAL", label: "الحركات الفعلية" },
                  { id: "RESERVATION", label: "أحداث الحجز" },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setScopeFilter(pill.id)}
                  data-testid={`ledger-scope-${pill.id}`}
                  className={`rounded-full border px-3 py-1.5 font-bold transition ${
                    scopeFilter === pill.id
                      ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                      : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="تصفية السجل حسب المادة"
                value={materialFilter}
                onChange={(e) => onMaterialFilterChange(e.target.value)}
                className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              >
                <option value="ALL">جميع المواد</option>
                {materials.map((m) => (
                  <option key={m.materialId} value={m.materialId}>
                    {m.code} — {m.nameAr}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث برقم الحركة، الطلب، أو السبب..."
                className="w-56 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          {/* Desktop Ledger Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-xs md:block dark:border-stone-800 dark:bg-stone-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-right text-xs" data-testid="ledger-table">
                <thead className="border-b border-[#E3D9CB] bg-[#F2EDE6]/80 text-[11px] font-bold text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/80 dark:text-stone-300">
                  <tr>
                    <th className="px-3 py-3">رقم القيد</th>
                    <th className="px-2.5 py-3">التاريخ والوقت</th>
                    <th className="px-2.5 py-3">النوع ونطاق الأثر</th>
                    <th className="px-3 py-3">المادة</th>
                    <th className="px-2.5 py-3 text-center">الأثر الفعلي</th>
                    <th className="px-2.5 py-3 text-center">أثر الحجز</th>
                    <th className="px-2.5 py-3 text-center">الرصيد قبل ← بعد</th>
                    <th className="px-2.5 py-3">الطلب / المستند</th>
                    <th className="px-2.5 py-3">المنفذ</th>
                    <th className="px-3 py-3">السبب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.rowId}
                      data-testid={`ledger-row-${row.refCode}`}
                      onClick={() => onSelectLedgerRow(row)}
                      className="cursor-pointer transition hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40"
                    >
                      <td className="px-3 py-2.5">
                        <span dir="ltr" className="font-mono text-[11px] font-bold text-[#171412] dark:text-stone-200">
                          {row.refCode}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 text-[11px] whitespace-nowrap text-[#5C534B] dark:text-stone-400">
                        {formatRiyadhDateTime(row.createdAt)}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="font-bold text-[#171412] dark:text-stone-100">
                          {row.typeLabelAr}
                        </div>
                        <span
                          className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            row.recordKind === "PHYSICAL_MOVEMENT"
                              ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                          }`}
                        >
                          {row.impactScopeLabelAr}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold">{row.materialNameAr}</div>
                        <div dir="ltr" className="font-mono text-[10px] text-[#5C534B] dark:text-stone-400">
                          {row.materialCode} ({row.unit})
                        </div>
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono font-bold">
                        {row.recordKind === "PHYSICAL_MOVEMENT" ? (
                          <span
                            className={
                              row.signedPhysicalDelta > 0
                                ? "text-[#0E6B4E] dark:text-emerald-400"
                                : row.signedPhysicalDelta < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-amber-600"
                            }
                          >
                            {row.signedPhysicalDelta > 0 ? "+" : ""}
                            {row.signedPhysicalDelta}
                          </span>
                        ) : (
                          <span className="text-[#5C534B] dark:text-stone-500">0</span>
                        )}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono font-bold">
                        {row.recordKind === "RESERVATION_EVENT" ? (
                          <span
                            className={
                              row.signedReservationDelta > 0
                                ? "text-blue-700 dark:text-blue-400"
                                : row.signedReservationDelta < 0
                                  ? "text-teal-700 dark:text-teal-400"
                                  : "text-rose-600"
                            }
                          >
                            {row.signedReservationDelta !== 0
                              ? `${row.signedReservationDelta > 0 ? "+" : ""}${row.signedReservationDelta}`
                              : row.shortageDelta > 0
                                ? `نقص ${row.shortageDelta}`
                                : "0"}
                          </span>
                        ) : (
                          <span className="text-[#5C534B] dark:text-stone-500">—</span>
                        )}
                      </td>
                      <td dir="ltr" className="px-2.5 py-2.5 text-center font-mono text-[11px] text-[#5C534B] dark:text-stone-300">
                        {row.previousBalance !== null
                          ? `${row.previousBalance} → ${row.resultingBalance}`
                          : "—"}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div dir="ltr" className="font-mono text-[11px] font-semibold">
                          {row.orderId ?? "—"}
                        </div>
                        {row.documentId && (
                          <div dir="ltr" className="font-mono text-[10px] text-[#5C534B] dark:text-stone-400">
                            {row.documentId}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-[11px]">
                        <div className="font-semibold">{row.actorName}</div>
                        <div className="text-[10px] text-[#5C534B] dark:text-stone-400">
                          {row.actorRole}
                        </div>
                      </td>
                      <td className="max-w-[240px] px-3 py-2.5 text-[11px] text-[#5C534B] dark:text-stone-300">
                        <div className="line-clamp-2">{row.reasonAr}</div>
                        {row.relatedMovementId && (
                          <div dir="ltr" className="mt-0.5 font-mono text-[10px] text-purple-700 dark:text-purple-400">
                            ↩ {row.relatedMovementId}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Timeline Cards */}
          <div className="space-y-2.5 md:hidden">
            {filteredRows.map((row) => (
              <div
                key={row.rowId}
                onClick={() => onSelectLedgerRow(row)}
                className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 text-xs shadow-xs dark:border-stone-800 dark:bg-stone-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono text-[11px] font-bold">
                    {row.refCode}
                  </span>
                  <span className="text-[10px] text-[#5C534B] dark:text-stone-400">
                    {formatRiyadhDateTime(row.createdAt)}
                  </span>
                </div>
                <div className="mt-1 font-bold text-[#171412] dark:text-stone-100">
                  {row.typeLabelAr} — {row.materialNameAr}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span>{row.impactScopeLabelAr}</span>
                  <span dir="ltr" className="font-mono font-bold">
                    {row.recordKind === "PHYSICAL_MOVEMENT"
                      ? `${row.signedPhysicalDelta > 0 ? "+" : ""}${row.signedPhysicalDelta} ${row.unit}`
                      : `حجز ${row.signedReservationDelta > 0 ? "+" : ""}${row.signedReservationDelta} ${row.unit}`}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                  {row.reasonAr}
                </p>
              </div>
            ))}
          </div>
        </>
      ) : (
        /* Admin Audit Trail View (Section 33) */
        <div
          className="space-y-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
          data-testid="audit-trail-panel"
        >
          <h3 className="flex items-center gap-2 font-display text-sm font-bold">
            <ShieldCheck className="h-4 w-4 text-[#0E6B4E]" />
            سجل التدقيق الإداري والسياسات (Append-Only Audit Trail)
          </h3>
          <div className="space-y-2">
            {auditEvents.map((ev) => (
              <div
                key={ev.eventId}
                className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="rounded bg-[#171412] px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-stone-800">
                      {ev.eventId}
                    </span>
                    <span dir="ltr" className="font-mono text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-400">
                      {ev.eventType}
                    </span>
                    <span dir="ltr" className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[10px] dark:bg-stone-800">
                      {ev.entityType}: {ev.entityId}
                    </span>
                  </div>
                  <span className="text-[10px] text-[#5C534B] dark:text-stone-400">
                    {ev.actorName} ({ev.actorRole}) · {formatRiyadhDateTime(ev.occurredAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-[#171412] dark:text-stone-200">{ev.reasonAr}</p>
                {(ev.beforeValueAr || ev.afterValueAr) && (
                  <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-[#5C534B] dark:text-stone-400">
                    {ev.beforeValueAr && <span>السابق: <strong>{ev.beforeValueAr}</strong></span>}
                    {ev.afterValueAr && <span>الجديد: <strong className="text-[#0E6B4E] dark:text-emerald-400">{ev.afterValueAr}</strong></span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TAB 4: MATERIAL ISSUE ORDERS (SECTIONS 25, 26, 27)
// ============================================================================

interface IssueOrdersTabProps {
  computedIssues: ComputedIssueOrder[];
  perms: InventoryRolePermissions;
  busy: boolean;
  onSelectIssue: (issueOrderId: string) => void;
  onOpenExecuteIssue: (issueOrderId: string) => void;
  onCoverShortage: (issueOrderId: string) => Promise<void>;
}

export function IssueOrdersTab({
  computedIssues,
  perms,
  busy,
  onSelectIssue,
  onOpenExecuteIssue,
  onCoverShortage,
}: IssueOrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<IssueOrderDerivedStatus | "ALL">("ALL");

  const filtered = useMemo(() => {
    if (statusFilter === "ALL") return computedIssues;
    return computedIssues.filter((io) => io.derivedStatus === statusFilter);
  }, [computedIssues, statusFilter]);

  return (
    <div className="space-y-4" data-testid="tab-panel-issues">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: "ALL", label: `الكل (${computedIssues.length})` },
              { id: "NEEDS_MATERIALS", label: "يحتاج استكمال مواد" },
              { id: "AWAITING_EXECUTION", label: "بانتظار التنفيذ" },
              { id: "PARTIALLY_ISSUED", label: "مصروف جزئياً" },
              { id: "FULLY_ISSUED", label: "مصروف بالكامل" },
              { id: "CANCELLED", label: "ملغى" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-full border px-3 py-1.5 font-semibold transition ${
                statusFilter === f.id
                  ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                  : "border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
          تُشتق حالة كل أمر من الحركات الفعلية — الطباعة لا تخصم المخزون
        </div>
      </div>

      {/* Desktop Issue Orders Table */}
      <div className="hidden overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white shadow-xs md:block dark:border-stone-800 dark:bg-stone-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-right text-xs" data-testid="issues-table">
            <thead className="border-b border-[#E3D9CB] bg-[#F2EDE6]/80 text-[11px] font-bold text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/80 dark:text-stone-300">
              <tr>
                <th className="px-3.5 py-3">رقم أمر الصرف</th>
                <th className="px-3 py-3">رقم الطلب والعميل</th>
                <th className="px-3 py-3">تاريخ الإنشاء</th>
                <th className="px-2.5 py-3 text-center">المواد / البنود</th>
                <th className="px-3 py-3 text-center">الحالة المشتقة</th>
                <th className="px-3 py-3">الجهة المسؤولة</th>
                <th className="px-3.5 py-3 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD1] dark:divide-stone-800">
              {filtered.map((io) => {
                const stMeta = ISSUE_ORDER_STATUS_META[io.derivedStatus];
                const docsUrl = buildDocumentsCenterUrl({
                  orderId: io.order.orderId,
                  doc: "material_issue",
                  role: "warehouse_manager",
                });
                return (
                  <tr
                    key={io.order.issueOrderId}
                    data-testid={`issue-row-${io.order.issueOrderId}`}
                    onClick={() => onSelectIssue(io.order.issueOrderId)}
                    className="cursor-pointer transition hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40"
                  >
                    <td className="px-3.5 py-3">
                      <span dir="ltr" className="rounded bg-[#F2EDE6] px-2 py-0.5 font-mono text-[11px] font-bold dark:bg-stone-800">
                        {io.order.issueOrderId}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                          {io.order.orderId}
                        </span>
                        <span className="text-[10px] text-[#5C534B] dark:text-stone-400">
                          ({io.order.specVersion})
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5C534B] dark:text-stone-400">
                        {io.order.customerName}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[11px] whitespace-nowrap text-[#5C534B] dark:text-stone-400">
                      {formatRiyadhDateTime(io.order.createdAt)}
                    </td>
                    <td className="px-2.5 py-3 text-center">
                      <div className="font-mono font-bold">
                        {io.materialsCount} مواد · {io.totalLinesCount} بنود
                      </div>
                      {io.hasShortage && (
                        <div className="text-[10px] font-bold text-rose-700 dark:text-rose-400">
                          {io.totalShortageLines} بند به نقص
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        data-testid={`issue-status-${io.order.issueOrderId}`}
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${stMeta.badgeClass}`}
                      >
                        {io.derivedStatusLabelAr}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-[#5C534B] dark:text-stone-300">
                      {io.order.responsibleAr}
                    </td>
                    <td
                      className="px-3.5 py-3 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectIssue(io.order.issueOrderId)}
                          className="rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800"
                        >
                          التفاصيل
                        </button>
                        {io.canCoverShortageNow && perms.canManageReservations && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onCoverShortage(io.order.issueOrderId)}
                            data-testid={`cover-shortage-${io.order.issueOrderId}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                          >
                            <PackageCheck className="h-3 w-3" />
                            تغطية النقص
                          </button>
                        )}
                        {perms.canExecuteIssue &&
                          !io.order.isCancelled &&
                          !io.allFullyIssued && (
                            <button
                              type="button"
                              onClick={() => onOpenExecuteIssue(io.order.issueOrderId)}
                              data-testid={`execute-issue-${io.order.issueOrderId}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E]"
                            >
                              <ArrowUpCircle className="h-3 w-3" />
                              تنفيذ صرف
                            </button>
                          )}
                        <Link
                          href={docsUrl}
                          title="طباعة أمر الصرف في شاشة 09 (لا يخصم المخزون)"
                          className="rounded-lg border border-[#E3D9CB] p-1 text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Issue Order Cards */}
      <div className="space-y-3 md:hidden">
        {filtered.map((io) => {
          const stMeta = ISSUE_ORDER_STATUS_META[io.derivedStatus];
          return (
            <div
              key={io.order.issueOrderId}
              onClick={() => onSelectIssue(io.order.issueOrderId)}
              className="rounded-2xl border border-[#E3D9CB] bg-white p-4 text-xs shadow-xs dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="flex items-center justify-between gap-2">
                <span dir="ltr" className="font-mono text-xs font-bold">
                  {io.order.issueOrderId}
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeClass}`}>
                  {io.derivedStatusLabelAr}
                </span>
              </div>
              <div className="mt-1 font-bold text-[#171412] dark:text-stone-100">
                <span dir="ltr" className="font-mono text-[#0E6B4E] dark:text-emerald-400">
                  {io.order.orderId}
                </span>{" "}
                — {io.order.customerName}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-[#5C534B] dark:text-stone-400">
                <span>{io.materialsCount} مواد</span>
                <span>{formatRiyadhDateTime(io.order.createdAt)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Export unused icons guard cleanly
export { FileText, Layers, Package, ShieldAlert, SlidersHorizontal };
