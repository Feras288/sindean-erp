"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Download,
  ExternalLink,
  Filter,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  APPROVED_VALUE_NOT_REVENUE_DISCLAIMER_AR,
  DEFAULT_LOCAL_FILTERS,
  DOOR_FINISHES_META,
  DOOR_MODELS_META,
  INSUFFICIENT_ACTUAL_WASTE_DATA_AR,
  MATERIAL_CATEGORY_LABELS,
  MATERIAL_UNITS_ORDER,
  ORDER_STATUS_META,
  PLACEHOLDER_EXPORT_MESSAGE_AR,
  PRODUCT_SPEC_BASIS_META,
  QUALITY_REASON_CATALOG,
  REPORT_SECTIONS_META,
  STATIONS_5_META,
  STATIONS_5_ORDER,
} from "@/domain/reports/config";
import {
  formatRiyadhDateTime,
  formatSarAmount,
  minorToSar,
} from "@/domain/reports/engine";
import type {
  ComputedReportsBundle,
  DoorFinishCode,
  DoorModelCode,
  MaterialCategoryKey,
  MaterialUnitKey,
  OrderLifecycleStatus,
  ProductSpecBasis,
  ReportsLocalFilters,
  ReportSectionKey,
  ReportsWorkspaceResponse,
  StationCode5,
  VatDisplayMode,
} from "@/domain/reports/types";
import {
  ChartCardFrame,
  SvgDonutChart,
  SvgGroupedBarChart,
  SvgHeatmapMatrix,
  SvgHorizontalBarChart,
  SvgParetoChart,
  SvgTrendLineChart,
  SvgVerticalBarChart,
} from "./NativeSvgCharts";
import type { DrillDownPayload } from "./ReportsDrawersAndModals";
import { ReportsKpiCard } from "./ReportsKpiCard";

interface SectionSharedProps {
  workspace: ReportsWorkspaceResponse;
  bundle: ComputedReportsBundle;
  localFilters: ReportsLocalFilters;
  setLocalFilters: React.Dispatch<React.SetStateAction<ReportsLocalFilters>>;
  vatMode: VatDisplayMode;
  setVatMode: (mode: VatDisplayMode) => void;
  onNavigateSection: (section: ReportSectionKey) => void;
  onExportPlaceholder: (sectionTitleAr: string) => void;
  onOpenDrillDown: (payload: DrillDownPayload) => void;
}

function ReportSectionHeader({
  sectionKey,
  recordCountAr,
  onExportPlaceholder,
  extraControls,
}: {
  sectionKey: ReportSectionKey;
  recordCountAr?: string;
  onExportPlaceholder: (sectionTitleAr: string) => void;
  extraControls?: React.ReactNode;
}) {
  const meta = REPORT_SECTIONS_META.find((m) => m.key === sectionKey)!;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-bold text-[#171412] dark:text-stone-100">
            {meta.labelAr}
          </h2>
          {recordCountAr && (
            <span className="rounded-full border border-[#E6DDD1] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-bold text-[#7B4C1F] dark:border-stone-700 dark:bg-stone-800 dark:text-amber-300">
              {recordCountAr}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#5C534B] dark:text-stone-400">
          {meta.descriptionAr}
        </p>
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#0E6B4E] dark:text-emerald-400">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>{meta.eventDateBasisAr}</span>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {extraControls}
        <button
          type="button"
          onClick={() => onExportPlaceholder(meta.labelAr)}
          title={PLACEHOLDER_EXPORT_MESSAGE_AR}
          data-testid={`export-btn-${sectionKey}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] hover:bg-[#F2EDE6] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
        >
          <Download className="h-3.5 w-3.5 text-[#B87A3D]" />
          <span>تصدير التقرير</span>
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// SECTION 0: EXECUTIVE OVERVIEW (Synchronized 100% with Detailed Reports)
// ============================================================================

export function OverviewSection(props: SectionSharedProps) {
  const { workspace, bundle, onNavigateSection, onExportPlaceholder } = props;
  const ov = bundle.overview;
  const cmp = bundle.comparisonEnabled;
  const allowed = new Set(workspace.permissions.allowedSections);

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="overview"
        recordCountAr={`${bundle.dateWindow.labelAr} (${bundle.dateWindow.dayCount} يوماً)`}
        onExportPlaceholder={onExportPlaceholder}
      />

      {/* Executive Highlights Banner */}
      {ov.highlightsAr.length > 0 && (
        <div className="rounded-2xl border border-[#B87A3D]/35 bg-gradient-to-l from-[#FAF8F5] via-white to-[#F2EDE6]/60 p-4 dark:border-amber-800/50 dark:from-stone-900 dark:via-stone-900 dark:to-stone-950">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#7B4C1F] dark:text-amber-300">
            <Sparkles className="h-4 w-4 text-[#B87A3D]" />
            <span>ملخص الاتجاهات التنفيذية — من البيانات إلى الفهم والقرار</span>
          </div>
          <ul className="grid grid-cols-1 gap-2 text-xs text-[#221E1B] dark:text-stone-200 md:grid-cols-2">
            {ov.highlightsAr.map((h, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-xl bg-white/80 px-3 py-2 dark:bg-stone-800/60"
              >
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0E6B4E]" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 8 Executive KPI Cards — Clicking Opens Detailed Report Keeping Period! */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {allowed.has("orders") && (
          <ReportsKpiCard
            titleAr="عدد الطلبات الجديدة"
            valueAr={
              ov.newOrders.current !== null ? String(ov.newOrders.current) : "—"
            }
            unitAr="طلب"
            badgeAr="الطلبات"
            comparison={ov.newOrders}
            comparisonEnabled={cmp}
            onClick={() => onNavigateSection("orders")}
            testId="overview-kpi-new-orders"
          />
        )}

        {allowed.has("orders") && ov.approvedOrdersValueSar && (
          <ReportsKpiCard
            titleAr="قيمة الطلبات المعتمدة"
            valueAr={
              ov.approvedOrdersValueSar.current !== null
                ? ov.approvedOrdersValueSar.current.toLocaleString("en-US", {
                    maximumFractionDigits: 0,
                  })
                : "—"
            }
            unitAr="ر.س"
            badgeAr={bundle.orders.vatMode === "INCL_VAT" ? "شامل 15%" : "قبل 15%"}
            comparison={ov.approvedOrdersValueSar}
            comparisonEnabled={cmp}
            onClick={() => onNavigateSection("orders")}
            testId="overview-kpi-approved-value"
          />
        )}

        {(allowed.has("orders") || allowed.has("cycle_time")) && (
          <ReportsKpiCard
            titleAr="الطلبات المكتملة جاهزيتها"
            valueAr={
              ov.completedReadyOrders.current !== null
                ? String(ov.completedReadyOrders.current)
                : "—"
            }
            unitAr="طلب"
            badgeAr="جاهزية 100%"
            comparison={ov.completedReadyOrders}
            comparisonEnabled={cmp}
            onClick={() =>
              onNavigateSection(
                allowed.has("cycle_time") ? "cycle_time" : "orders"
              )
            }
          />
        )}

        {allowed.has("cycle_time") && (
          <ReportsKpiCard
            titleAr="متوسط زمن دورة الطلب"
            valueAr={
              ov.avgCycleDays.current !== null
                ? String(ov.avgCycleDays.current)
                : "غير متاح"
            }
            unitAr={ov.avgCycleDays.current !== null ? "يوم" : undefined}
            badgeAr="اعتماد ← جاهزية"
            comparison={ov.avgCycleDays}
            comparisonEnabled={cmp}
            onClick={() => onNavigateSection("cycle_time")}
            testId="overview-kpi-cycle-time"
          />
        )}

        {allowed.has("stations") && (
          <ReportsKpiCard
            titleAr="العمليات المتجاوزة للمدد المرجعية"
            valueAr={
              ov.stationOverrunRatePct.current !== null
                ? `${ov.stationOverrunRatePct.current}%`
                : "غير متاح"
            }
            badgeAr="المحطات الخمس"
            comparison={ov.stationOverrunRatePct}
            comparisonEnabled={cmp}
            onClick={() => onNavigateSection("stations")}
          />
        )}

        {allowed.has("quality") && (
          <ReportsKpiCard
            titleAr="معدل رفض الجودة وإعادة العمل"
            valueAr={
              ov.reworkRejectionRatePct.current !== null
                ? `${ov.reworkRejectionRatePct.current}%`
                : "غير متاح"
            }
            badgeAr="بوابة الجودة"
            comparison={ov.reworkRejectionRatePct}
            comparisonEnabled={cmp}
            onClick={() => onNavigateSection("quality")}
          />
        )}

        <ReportsKpiCard
          titleAr="الأبواب الجاهزة خلال الفترة"
          valueAr={
            ov.readyDoorsCount.current !== null
              ? String(ov.readyDoorsCount.current)
              : "—"
          }
          unitAr="باب"
          badgeAr="اجتياز QC"
          comparison={ov.readyDoorsCount}
          comparisonEnabled={cmp}
          onClick={
            allowed.has("products")
              ? () => onNavigateSection("products")
              : undefined
          }
        />

        {allowed.has("materials") && (
          <ReportsKpiCard
            titleAr="أعلى مادة في الفاقد الفعلي الموثق"
            valueAr={
              ov.highestWasteMaterial
                ? `${ov.highestWasteMaterial.actualWastePct}%`
                : "غير متوفر"
            }
            badgeAr="قياس فعلي"
            subtitleAr={
              ov.highestWasteMaterial
                ? `${ov.highestWasteMaterial.materialNameAr} (${ov.highestWasteMaterial.measuredWasteQty} ${ov.highestWasteMaterial.unit}${
                    ov.highestWasteMaterial.standardWastePct !== null
                      ? ` · معياري ${ov.highestWasteMaterial.standardWastePct}%`
                      : ""
                  })`
                : INSUFFICIENT_ACTUAL_WASTE_DATA_AR
            }
            comparisonEnabled={false}
            onClick={() => onNavigateSection("materials")}
          />
        )}
      </div>

      {/* Quick Synchronized Overview Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {allowed.has("orders") && (
          <ChartCardFrame
            titleAr="اتجاه عدد الطلبات الجديدة خلال الفترة"
            subtitleAr="تُحتسب حسب تاريخ إنشاء الطلب مقارنة بالفترة السابقة المماثلة."
            unitBadgeAr="طلب"
            isEmpty={bundle.orders.trendOrdersCount.every(
              (p) => p.currentValue === 0 && p.previousValue === 0
            )}
            tableColumns={[
              { key: "label", labelAr: "الفترة" },
              { key: "cur", labelAr: "الحالي (طلب)", mono: true },
              { key: "prev", labelAr: "السابق (طلب)", mono: true },
            ]}
            tableRows={bundle.orders.trendOrdersCount.map((p) => ({
              label: p.labelAr,
              cur: p.currentValue,
              prev: p.previousValue,
            }))}
          >
            <SvgTrendLineChart
              points={bundle.orders.trendOrdersCount.map((p) => ({
                key: p.key,
                labelAr: p.labelAr,
                current: p.currentValue,
                previous: p.previousValue,
                metaAr: p.metaAr,
              }))}
              unitAr="طلب"
              showComparison={cmp}
            />
          </ChartCardFrame>
        )}

        {allowed.has("stations") && (
          <ChartCardFrame
            titleAr="أداء المحطات الخمس: الفعلي النشط مقابل المرجعي"
            subtitleAr="العمليات المكتملة فقط — أوقات التوقف والانتظار مستبعدة تماماً من الزمن النشط."
            unitBadgeAr="دقيقة"
            isEmpty={bundle.stations.totalCompletedOps === 0}
            tableColumns={[
              { key: "station", labelAr: "المحطة" },
              { key: "exp", labelAr: "المرجعي (د)", mono: true },
              { key: "act", labelAr: "الفعلي (د)", mono: true },
              { key: "dev", labelAr: "الانحراف (%)", mono: true },
            ]}
            tableRows={bundle.stations.stations.map((s) => ({
              station: s.stationNameAr,
              exp: s.avgExpectedMinutes ?? "—",
              act: s.avgActiveMinutes ?? "—",
              dev: s.deviationPct !== null ? `${s.deviationPct > 0 ? "+" : ""}${s.deviationPct}%` : "—",
            }))}
          >
            <SvgGroupedBarChart
              items={bundle.stations.stations.map((s) => ({
                key: s.stationId,
                labelAr: s.stationNameAr,
                seriesA: s.avgExpectedMinutes ?? 0,
                seriesB: s.avgActiveMinutes ?? 0,
                seriesBColorHex:
                  (s.deviationPct ?? 0) > 0 ? "#E11D48" : "#0E6B4E",
                extraLines: [
                  {
                    label: "الانحراف",
                    value:
                      s.deviationPct !== null
                        ? `${s.deviationPct > 0 ? "+" : ""}${s.deviationPct}%`
                        : "—",
                  },
                  { label: "العمليات المكتملة", value: String(s.completedCount) },
                ],
              }))}
              seriesALabelAr="المدة المرجعية"
              seriesBLabelAr="المدة الفعلية النشطة"
              unitAr="دقيقة"
              onSelect={() => onNavigateSection("stations")}
            />
          </ChartCardFrame>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// SECTION 1: ORDERS & COMMERCIAL PERFORMANCE
// ============================================================================

export function OrdersReportSection(props: SectionSharedProps) {
  const {
    workspace,
    bundle,
    localFilters,
    setLocalFilters,
    vatMode,
    setVatMode,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.orders;
  const cmp = bundle.comparisonEnabled;
  const f = localFilters.orders;
  const [selectedStatus, setSelectedStatus] =
    useState<OrderLifecycleStatus | null>(null);

  const distributors = workspace.parties.filter(
    (p) => p.partyType === "DISTRIBUTOR"
  );
  const reps = workspace.parties.filter((p) => p.partyType === "SALES_REP");

  const visibleOrders = selectedStatus
    ? r.ordersInPeriod.filter((o) => o.status === selectedStatus)
    : r.ordersInPeriod;

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="orders"
        recordCountAr={`${r.recordCount} طلب منشأ · ${r.approvedOrdersInPeriod.length} طلب معتمد`}
        onExportPlaceholder={onExportPlaceholder}
        extraControls={
          workspace.permissions.canViewCommercialValues && (
            <div className="inline-flex rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-0.5 text-xs dark:border-stone-700 dark:bg-stone-800">
              <button
                type="button"
                onClick={() => setVatMode("INCL_VAT")}
                className={`rounded-lg px-2.5 py-1.5 font-bold transition ${
                  vatMode === "INCL_VAT"
                    ? "bg-[#0E6B4E] text-white"
                    : "text-[#5C534B] dark:text-stone-300"
                }`}
              >
                شامل ضريبة 15%
              </button>
              <button
                type="button"
                onClick={() => setVatMode("EXCL_VAT")}
                className={`rounded-lg px-2.5 py-1.5 font-bold transition ${
                  vatMode === "EXCL_VAT"
                    ? "bg-[#0E6B4E] text-white"
                    : "text-[#5C534B] dark:text-stone-300"
                }`}
              >
                قبل ضريبة 15%
              </button>
            </div>
          )
        }
      />

      {/* Strict Financial Terminology Disclaimer (Section 10 & Scenario 5) */}
      {workspace.permissions.canViewCommercialValues && (
        <div className="rounded-2xl border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <p className="font-bold">{APPROVED_VALUE_NOT_REVENUE_DISCLAIMER_AR}</p>
              <p className="mt-0.5 text-[11px] opacity-90">{r.vatNoticeAr}</p>
            </div>
          </div>
        </div>
      )}

      {/* Local Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="inline-flex items-center gap-1 font-bold text-[#5C534B] dark:text-stone-300">
          <Filter className="h-3.5 w-3.5" /> فلاتر الطلبات:
        </span>
        <select
          aria-label="تصفية حسب حالة الطلب"
          value={f.status}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              orders: {
                ...prev.orders,
                status: e.target.value as OrderLifecycleStatus | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
        >
          <option value="ALL">جميع الحالات</option>
          {(Object.keys(ORDER_STATUS_META) as OrderLifecycleStatus[]).map(
            (st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_META[st].labelAr}
              </option>
            )
          )}
        </select>

        {workspace.permissions.canViewDealerFinancials && (
          <>
            <select
              aria-label="تصفية حسب الموزع"
              value={f.distributorId}
              onChange={(e) =>
                setLocalFilters((prev) => ({
                  ...prev,
                  orders: { ...prev.orders, distributorId: e.target.value },
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
            >
              <option value="ALL">جميع الموزعين</option>
              {distributors.map((d) => (
                <option key={d.partyId} value={d.partyId}>
                  {d.displayName}
                </option>
              ))}
              <option value="UNASSIGNED">غير منسوب</option>
            </select>

            <select
              aria-label="تصفية حسب المندوب"
              value={f.salesRepId}
              onChange={(e) =>
                setLocalFilters((prev) => ({
                  ...prev,
                  orders: { ...prev.orders, salesRepId: e.target.value },
                }))
              }
              className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
            >
              <option value="ALL">جميع المندوبين</option>
              {reps.map((rep) => (
                <option key={rep.partyId} value={rep.partyId}>
                  {rep.displayName}
                </option>
              ))}
              <option value="UNASSIGNED">غير منسوب</option>
            </select>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            setSelectedStatus(null);
            setLocalFilters((prev) => ({
              ...prev,
              orders: { ...DEFAULT_LOCAL_FILTERS.orders },
            }));
          }}
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] px-2.5 py-1.5 font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
        >
          <RotateCcw className="h-3 w-3" /> إعادة ضبط
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <ReportsKpiCard
          titleAr="الطلبات الجديدة"
          valueAr={String(r.newOrdersCount.current ?? 0)}
          unitAr="طلب"
          comparison={r.newOrdersCount}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="الطلبات المعتمدة"
          valueAr={String(r.approvedOrdersCount.current ?? 0)}
          unitAr="طلب"
          badgeAr="لا تُكرر المراجعات"
          comparison={r.approvedOrdersCount}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="الأبواب المطلوبة"
          valueAr={String(r.requestedDoorsCount.current ?? 0)}
          unitAr="باب"
          comparison={r.requestedDoorsCount}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="يحتاج تصحيحاً / مرفوض"
          valueAr={`${r.correctionOrdersCount} / ${r.rejectedOrdersCount}`}
          unitAr="طلب"
          subtitleAr="ضمن الطلبات المنشأة في الفترة المحددة"
          comparisonEnabled={false}
        />

        {workspace.permissions.canViewCommercialValues &&
          r.approvedOrdersValueSar && (
            <>
              <ReportsKpiCard
                titleAr="قيمة الطلبات المعتمدة (النشاط التجاري)"
                valueAr={
                  r.approvedOrdersValueSar.current !== null
                    ? r.approvedOrdersValueSar.current.toLocaleString("en-US", {
                        maximumFractionDigits: 2,
                      })
                    : "—"
                }
                unitAr="ر.س"
                badgeAr="ليس إيراداً محاسبياً"
                comparison={r.approvedOrdersValueSar}
                comparisonEnabled={cmp}
              />
              <ReportsKpiCard
                titleAr="قيمة العقود الأولية + فروقات المراجعات المعتمدة"
                valueAr={
                  r.initialApprovedValueSar !== null
                    ? r.initialApprovedValueSar.toLocaleString("en-US", {
                        maximumFractionDigits: 0,
                      })
                    : "—"
                }
                unitAr="ر.س"
                subtitleAr={`فروقات المراجعات المعتمدة خلال الفترة: ${formatSarAmount(
                  r.periodApprovedRevisionsDeltaSar ?? 0,
                  2
                )} (${r.periodRevisions.length} مراجعة معتمدة فقط)`}
                comparisonEnabled={false}
              />
              <ReportsKpiCard
                titleAr="متوسط قيمة الطلب المعتمد"
                valueAr={
                  r.averageApprovedOrderValueSar?.current !== null &&
                  r.averageApprovedOrderValueSar?.current !== undefined
                    ? r.averageApprovedOrderValueSar.current.toLocaleString(
                        "en-US",
                        { maximumFractionDigits: 0 }
                      )
                    : "غير متاح"
                }
                unitAr="ر.س"
                comparison={r.averageApprovedOrderValueSar}
                comparisonEnabled={cmp}
              />
              <ReportsKpiCard
                titleAr="التحصيلات المؤكدة (منفصلة عن القيمة المعتمدة)"
                valueAr={
                  r.confirmedCollectionsSar?.current !== null &&
                  r.confirmedCollectionsSar?.current !== undefined
                    ? r.confirmedCollectionsSar.current.toLocaleString(
                        "en-US",
                        { maximumFractionDigits: 0 }
                      )
                    : "—"
                }
                unitAr="ر.س"
                badgeAr="مبالغ مؤكدة فعلياً"
                comparison={r.confirmedCollectionsSar}
                comparisonEnabled={cmp}
              />
            </>
          )}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr="اتجاه عدد الطلبات الجديدة"
          subtitleAr="عدد الطلبات المنشأة عبر الزمن مقارنة بالفترة السابقة."
          unitBadgeAr="طلب"
          isEmpty={r.trendOrdersCount.every(
            (t) => t.currentValue === 0 && t.previousValue === 0
          )}
          tableColumns={[
            { key: "bucket", labelAr: "الفترة" },
            { key: "cur", labelAr: "الحالي (طلب)", mono: true },
            { key: "prev", labelAr: "السابق (طلب)", mono: true },
            { key: "app", labelAr: "المعتمد (طلب)", mono: true },
          ]}
          tableRows={r.trendOrdersCount.map((t) => ({
            bucket: t.labelAr,
            cur: t.currentValue,
            prev: t.previousValue,
            app: t.secondaryValue ?? 0,
          }))}
        >
          <SvgTrendLineChart
            points={r.trendOrdersCount.map((t) => ({
              key: t.key,
              labelAr: t.labelAr,
              current: t.currentValue,
              previous: t.previousValue,
              metaAr: t.metaAr,
            }))}
            unitAr="طلب"
            showComparison={cmp}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr="توزيع الحالات الحالية للطلبات المنشأة خلال الفترة"
          subtitleAr="يعكس الحالة الراهنة لمجموعة الطلبات التي أُنشئت ضمن الفترة المحددة فقط."
          unitBadgeAr="طلب"
          selectedLabelAr={
            selectedStatus ? ORDER_STATUS_META[selectedStatus].labelAr : null
          }
          onClearSelection={() => setSelectedStatus(null)}
          isEmpty={r.statusDistributionCreatedInPeriod.length === 0}
          tableColumns={[
            { key: "status", labelAr: "الحالة" },
            { key: "count", labelAr: "عدد الطلبات", mono: true },
            { key: "share", labelAr: "النسبة (%)", mono: true },
          ]}
          tableRows={r.statusDistributionCreatedInPeriod.map((s) => ({
            status: s.labelAr,
            count: s.count,
            share: `${s.sharePct}%`,
          }))}
        >
          <SvgDonutChart
            slices={r.statusDistributionCreatedInPeriod.map((s) => ({
              key: s.status,
              labelAr: s.labelAr,
              value: s.count,
              sharePct: s.sharePct,
              colorHex: s.colorHex,
            }))}
            centerValueAr={String(r.ordersInPeriod.length)}
            centerLabelAr="طلب منشأ"
            unitAr="طلب"
            selectedKey={selectedStatus}
            onSelect={(slice) => {
              const st = slice.key as OrderLifecycleStatus;
              setSelectedStatus((prev) => (prev === st ? null : st));
            }}
          />
        </ChartCardFrame>
      </div>

      {workspace.permissions.canViewCommercialValues && (
        <ChartCardFrame
          titleAr="قيمة الطلبات والمراجعات المعتمدة عبر الفترة"
          subtitleAr={`يشمل العقود المعتمدة + فروقات المراجعات المعتمدة في تاريخ اعتمادها (${vatMode === "INCL_VAT" ? "شامل 15% VAT" : "قبل 15% VAT"}).`}
          unitBadgeAr="ر.س"
          isEmpty={r.trendApprovedValueSar.every(
            (t) => t.currentValue === 0 && t.previousValue === 0
          )}
          tableColumns={[
            { key: "bucket", labelAr: "الفترة" },
            { key: "cur", labelAr: "الحالي (ر.س)", mono: true },
            { key: "prev", labelAr: "السابق (ر.س)", mono: true },
          ]}
          tableRows={r.trendApprovedValueSar.map((t) => ({
            bucket: t.labelAr,
            cur: t.currentValue.toLocaleString("en-US"),
            prev: t.previousValue.toLocaleString("en-US"),
          }))}
        >
          <SvgVerticalBarChart
            items={r.trendApprovedValueSar.map((t) => ({
              key: t.key,
              labelAr: t.labelAr,
              value: t.currentValue,
              previousValue: t.previousValue,
            }))}
            unitAr="ر.س"
            showComparison={cmp}
            defaultColor="#B87A3D"
            formatVal={(v) => Math.round(v).toLocaleString("en-US")}
          />
        </ChartCardFrame>
      )}

      {/* Orders Detail Table */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
            سجل الطلبات الداخلة في التحليل ({visibleOrders.length} طلب)
          </h3>
          <button
            type="button"
            onClick={() =>
              onOpenDrillDown({
                kind: "ORDERS",
                titleAr: "تفاصيل الطلبات المنشأة في الفترة",
                subtitleAr: `${visibleOrders.length} طلب مطابق للفلاتر الحالية`,
                orders: visibleOrders,
                canViewCommercialValues:
                  workspace.permissions.canViewCommercialValues,
              })
            }
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
          >
            <span>فتح درج التفاصيل</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        {visibleOrders.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#5C534B]">
            لا توجد طلبات منشأة مطابقة في هذه الفترة.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-right text-xs">
              <thead>
                <tr className="border-b border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/70 dark:text-stone-300">
                  <th className="px-3 py-2.5">رقم الطلب</th>
                  <th className="px-3 py-2.5">العميل</th>
                  <th className="px-3 py-2.5">الحالة</th>
                  <th className="px-3 py-2.5">الأبواب</th>
                  {workspace.permissions.canViewCommercialValues && (
                    <th className="px-3 py-2.5">القيمة المعتمدة</th>
                  )}
                  <th className="px-3 py-2.5">تاريخ الإنشاء</th>
                  <th className="px-3 py-2.5">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
                {visibleOrders.map((o) => {
                  const st = ORDER_STATUS_META[o.status];
                  return (
                    <tr
                      key={o.orderId}
                      className="hover:bg-[#FAF8F5]/70 dark:hover:bg-stone-800/40"
                    >
                      <td className="px-3 py-2.5 font-mono font-bold">
                        <span dir="ltr">{o.orderId}</span>
                      </td>
                      <td className="px-3 py-2.5 font-semibold">
                        {o.customerName}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${st?.badgeClass ?? ""}`}
                        >
                          {st?.labelAr ?? o.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold">
                        <span dir="ltr">{o.doorCount}</span>
                      </td>
                      {workspace.permissions.canViewCommercialValues && (
                        <td className="px-3 py-2.5 font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                          <span dir="ltr">
                            {o.approvedAt && o.approvedTotalMinor !== null
                              ? formatSarAmount(
                                  minorToSar(o.approvedTotalMinor),
                                  2
                                )
                              : "غير معتمد"}
                          </span>
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-[#5C534B] dark:text-stone-400">
                        {formatRiyadhDateTime(o.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/orders/${encodeURIComponent(o.orderId)}`}
                          className="inline-flex items-center gap-1 font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                        >
                          <span>فتح الطلب</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// SECTION 2: ORDER CYCLE TIME (Approved -> 100% Ready after QC)
// ============================================================================

export function CycleTimeReportSection(props: SectionSharedProps) {
  const {
    workspace,
    bundle,
    localFilters,
    setLocalFilters,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.cycleTime;
  const cmp = bundle.comparisonEnabled;
  const f = localFilters.cycleTime;
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);

  const visibleCompleted = selectedBucket
    ? r.completedRows.filter((row) => {
        const b = r.distributionBuckets.find((x) => x.key === selectedBucket);
        return b ? b.orderIds.includes(row.orderId) : true;
      })
    : r.completedRows;

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="cycle_time"
        recordCountAr={`${r.completedCount} طلب مكتمل الجاهزية · ${r.openInProgressCount} قيد الإنجاز (مستبعدة من المتوسط)`}
        onExportPlaceholder={onExportPlaceholder}
      />

      {/* Local Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="inline-flex items-center gap-1 font-bold text-[#5C534B]">
          <Filter className="h-3.5 w-3.5" /> فلاتر زمن الدورة:
        </span>
        <select
          aria-label="تصفية حسب الموديل"
          value={f.modelId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              cycleTime: {
                ...prev.cycleTime,
                modelId: e.target.value as DoorModelCode | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع الموديلات</option>
          <option value="FLAT">FLAT</option>
          <option value="LINE-H">LINE-H</option>
          <option value="GLASS-S">GLASS-S</option>
        </select>

        <select
          aria-label="تصفية حسب حجم الطلب"
          value={f.orderSize}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              cycleTime: {
                ...prev.cycleTime,
                orderSize: e.target
                  .value as ReportsLocalFilters["cycleTime"]["orderSize"],
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع الأحجام</option>
          <option value="SMALL_1_5">صغير (1–5 أبواب)</option>
          <option value="MEDIUM_6_15">متوسط (6–15 باباً)</option>
          <option value="LARGE_16_PLUS">كبير (16+ باباً)</option>
        </select>

        <select
          aria-label="تصفية حسب إعادة العمل"
          value={f.reworkFilter}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              cycleTime: {
                ...prev.cycleTime,
                reworkFilter: e.target
                  .value as ReportsLocalFilters["cycleTime"]["reworkFilter"],
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">مع أو بدون إعادة عمل</option>
          <option value="WITH_REWORK">تضمن إعادة عمل فقط</option>
          <option value="WITHOUT_REWORK">دون إعادة عمل فقط</option>
        </select>

        <button
          type="button"
          onClick={() => {
            setSelectedBucket(null);
            setLocalFilters((prev) => ({
              ...prev,
              cycleTime: { ...DEFAULT_LOCAL_FILTERS.cycleTime },
            }));
          }}
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] px-2.5 py-1.5 font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
        >
          <RotateCcw className="h-3 w-3" /> إعادة ضبط
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <ReportsKpiCard
          titleAr="متوسط زمن دورة الطلب المكتمل"
          valueAr={
            r.avgCycleDays.current !== null
              ? String(r.avgCycleDays.current)
              : "لا توجد بيانات"
          }
          unitAr={r.avgCycleDays.current !== null ? "يوم" : undefined}
          badgeAr={`${r.completedCount} طلب مكتمل`}
          comparison={r.avgCycleDays}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="الوسيط (Median) لزمن الدورة"
          valueAr={
            r.medianCycleDays.current !== null
              ? String(r.medianCycleDays.current)
              : "لا توجد بيانات"
          }
          unitAr={r.medianCycleDays.current !== null ? "يوم" : undefined}
          comparison={r.medianCycleDays}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="أسرع / أبطأ طلب مكتمل"
          valueAr={
            r.fastestOrder && r.slowestOrder
              ? `${r.fastestOrder.cycleDays} / ${r.slowestOrder.cycleDays}`
              : "—"
          }
          unitAr="يوم"
          subtitleAr={
            r.fastestOrder && r.slowestOrder
              ? `الأسرع: ${r.fastestOrder.orderId} · الأبطأ: ${r.slowestOrder.orderId}`
              : "لا توجد طلبات مكتملة في هذه الفترة"
          }
          comparisonEnabled={false}
        />
        <ReportsKpiCard
          titleAr="طلبات ما زالت قيد الإنجاز (مفتوحة)"
          valueAr={String(r.openInProgressCount)}
          unitAr="طلب"
          badgeAr="مستبعدة من المتوسط"
          subtitleAr="تشمل ORD-2026-0042 (7/12 جاهز) — لا تدخل في متوسط الدورات المكتملة"
          comparisonEnabled={false}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr="اتجاه متوسط زمن الدورة (أيام)"
          subtitleAr="يُقاس من لحظة الاعتماد حتى جاهزية آخر باب بعد اجتياز الجودة (وليس التسليم)."
          unitBadgeAr="يوم"
          isEmpty={r.completedCount === 0}
          tableColumns={[
            { key: "bucket", labelAr: "الفترة" },
            { key: "cur", labelAr: "المتوسط الحالي (يوم)", mono: true },
            { key: "prev", labelAr: "السابق (يوم)", mono: true },
            { key: "cnt", labelAr: "الطلبات المكتملة", mono: true },
          ]}
          tableRows={r.weeklyTrendDays.map((t) => ({
            bucket: t.labelAr,
            cur: t.currentValue,
            prev: t.previousValue,
            cnt: t.secondaryValue ?? 0,
          }))}
        >
          <SvgTrendLineChart
            points={r.weeklyTrendDays.map((t) => ({
              key: t.key,
              labelAr: t.labelAr,
              current: t.currentValue,
              previous: t.previousValue,
              metaAr: t.metaAr,
            }))}
            unitAr="يوم"
            primaryColor="#B87A3D"
            showComparison={cmp}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr="توزيع الطلبات المكتملة حسب نطاق زمن الدورة"
          subtitleAr="انقر على أي نطاق زمني لتصفية جدول الطلبات المكتملة أدناه."
          unitBadgeAr="طلب"
          selectedLabelAr={
            selectedBucket
              ? r.distributionBuckets.find((b) => b.key === selectedBucket)
                  ?.labelAr ?? null
              : null
          }
          onClearSelection={() => setSelectedBucket(null)}
          isEmpty={r.completedCount === 0}
          tableColumns={[
            { key: "range", labelAr: "النطاق الزمني" },
            { key: "count", labelAr: "عدد الطلبات", mono: true },
            { key: "share", labelAr: "النسبة (%)", mono: true },
          ]}
          tableRows={r.distributionBuckets.map((b) => ({
            range: b.labelAr,
            count: b.count,
            share: `${b.sharePct}%`,
          }))}
        >
          <SvgVerticalBarChart
            items={r.distributionBuckets.map((b, idx) => ({
              key: b.key,
              labelAr: b.labelAr,
              value: b.count,
              colorHex:
                idx === 0
                  ? "#10B981"
                  : idx === 1
                    ? "#0E6B4E"
                    : idx === 2
                      ? "#D97706"
                      : "#DC2626",
              extraLines: [{ label: "النسبة", value: `${b.sharePct}%` }],
            }))}
            unitAr="طلب"
            selectedKey={selectedBucket}
            onSelect={(it) =>
              setSelectedBucket((prev) => (prev === it.key ? null : it.key))
            }
          />
        </ChartCardFrame>
      </div>

      {/* Completed Orders Cycle Table */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
            الطلبات المكتملة جاهزيتها الداخلة في حساب زمن الدورة ({visibleCompleted.length})
          </h3>
          <button
            type="button"
            onClick={() =>
              onOpenDrillDown({
                kind: "ORDERS",
                titleAr: "الطلبات المكتملة الجاهزية",
                subtitleAr: "يُحتسب زمن الدورة من الاعتماد إلى الجاهزية النهائية بعد QC",
                orders: workspace.orders.filter((o) =>
                  visibleCompleted.some((c) => c.orderId === o.orderId)
                ),
                canViewCommercialValues:
                  workspace.permissions.canViewCommercialValues,
              })
            }
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0E6B4E] hover:underline"
          >
            <span>تفاصيل الطلبات</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        {visibleCompleted.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#5C534B]">
            لا توجد طلبات مكتملة جاهزيتها في هذه الفترة.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-right text-xs">
              <thead>
                <tr className="border-b border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/70">
                  <th className="px-3 py-2.5">رقم الطلب</th>
                  <th className="px-3 py-2.5">تاريخ الاعتماد</th>
                  <th className="px-3 py-2.5">تاريخ الجاهزية الكاملة</th>
                  <th className="px-3 py-2.5">الزمن الكلي</th>
                  <th className="px-3 py-2.5">عدد الأبواب</th>
                  <th className="px-3 py-2.5">إعادة عمل؟</th>
                  <th className="px-3 py-2.5">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
                {visibleCompleted.map((row) => (
                  <tr key={row.orderId}>
                    <td className="px-3 py-2.5 font-mono font-bold">
                      <span dir="ltr">{row.orderId}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      {formatRiyadhDateTime(row.approvedAt)}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#0E6B4E] dark:text-emerald-400">
                      {formatRiyadhDateTime(row.readyAt)}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold">
                      <span dir="ltr">
                        {row.cycleDays} يوم ({row.cycleHours} س)
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      <span dir="ltr">{row.doorCount}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      {row.hasRework ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                          نعم (مشمول في الدورة)
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          لا
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Link
                        href={`/orders/${encodeURIComponent(row.orderId)}`}
                        className="inline-flex items-center gap-1 font-bold text-[#0E6B4E] hover:underline"
                      >
                        <span>فتح الطلب</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Open In-Progress Orders (ORD-2026-0042 strictly here!) */}
      <div className="rounded-2xl border border-amber-300/70 bg-amber-50/40 p-4 dark:border-amber-800/50 dark:bg-stone-900">
        <h3 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
          طلبات ما زالت قيد الإنجاز — المدة المنقضية منذ الاعتماد ({r.openInProgressRows.length})
        </h3>
        <p className="mt-0.5 text-xs text-[#5C534B] dark:text-stone-400">
          تُعرض هذه الطلبات بشكل مستقل ولا تدخل إطلاقاً في متوسط زمن الدورة المكتملة حتى تكتمل جاهزية جميع أبوابها بعد الجودة.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-right text-xs">
            <thead>
              <tr className="border-b border-amber-200 text-[#7B4C1F] dark:border-stone-700 dark:text-amber-300">
                <th className="px-3 py-2">رقم الطلب</th>
                <th className="px-3 py-2">العميل</th>
                <th className="px-3 py-2">تاريخ الاعتماد</th>
                <th className="px-3 py-2">الجاهزية الحالية</th>
                <th className="px-3 py-2">المنقضي منذ الاعتماد</th>
                <th className="px-3 py-2">فتح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-200/60 dark:divide-stone-800">
              {r.openInProgressRows.map((row) => (
                <tr key={row.orderId}>
                  <td className="px-3 py-2 font-mono font-bold">
                    <span dir="ltr">{row.orderId}</span>
                  </td>
                  <td className="px-3 py-2 font-semibold">{row.customerName}</td>
                  <td className="px-3 py-2">
                    {formatRiyadhDateTime(row.approvedAt)}
                  </td>
                  <td className="px-3 py-2 font-mono font-bold">
                    <span dir="ltr">
                      {row.readyDoorsCount} / {row.totalDoorsCount}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono font-bold text-amber-800 dark:text-amber-400">
                    <span dir="ltr">{row.elapsedDays} يوم</span>
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/orders/${encodeURIComponent(row.orderId)}`}
                      className="font-bold text-[#0E6B4E] hover:underline"
                    >
                      فتح الطلب
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SECTION 3: STATION PERFORMANCE (Strict 5 Stations, Active != Paused != Queue)
// ============================================================================

export function StationsReportSection(props: SectionSharedProps) {
  const {
    bundle,
    localFilters,
    setLocalFilters,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.stations;
  const cmp = bundle.comparisonEnabled;
  const f = localFilters.stations;
  const [selectedStation, setSelectedStation] = useState<StationCode5 | null>(
    null
  );

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="stations"
        recordCountAr={`${r.totalCompletedOps} عملية مكتملة (${r.totalFirstPassOps} مرور أول · ${r.totalReworkOps} إعادة عمل)`}
        onExportPlaceholder={onExportPlaceholder}
        extraControls={
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/production-board"
              className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-2.5 py-2 text-xs font-bold text-[#0E6B4E] hover:bg-[#FAF8F5] dark:border-stone-700 dark:bg-stone-800 dark:text-emerald-400"
            >
              <span>لوحة الإنتاج (10)</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
            <Link
              href="/delays"
              className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-2.5 py-2 text-xs font-bold text-[#B87A3D] hover:bg-[#FAF8F5] dark:border-stone-700 dark:bg-stone-800 dark:text-amber-300"
            >
              <span>المتأخرات (13)</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        }
      />

      {/* Explicit Separation Banner (Section 17) */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3 text-xs text-[#221E1B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
        <strong>قاعدة القياس الموثق:</strong> تُقارن المحطات الخمس باستخدام{" "}
        <strong>وقت العمل النشط الفعلي (Active Time)</strong> مقابل{" "}
        <strong>المدة المرجعية التاريخية المحفوظة عند بدء العملية</strong>. يتم
        فصل <strong>وقت التوقف ({r.totalPausedMinutes} دقيقة)</strong> و
        <strong>متوسط وقت الانتظار ({r.avgQueueMinutes ?? "—"} دقيقة)</strong>{" "}
        في مؤشرات مستقلة، وتُستبعد العمليات النشطة غير المكتملة ({r.totalActiveNonCompletedOps}) من المتوسط.
      </div>

      {/* Local Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="inline-flex items-center gap-1 font-bold text-[#5C534B]">
          <Filter className="h-3.5 w-3.5" /> فلاتر المحطات:
        </span>
        <select
          aria-label="تصفية حسب المحطة"
          value={f.stationId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              stations: {
                ...prev.stations,
                stationId: e.target.value as StationCode5 | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع المحطات الخمس</option>
          {STATIONS_5_ORDER.map((st) => (
            <option key={st} value={st}>
              {STATIONS_5_META[st].step}. {STATIONS_5_META[st].nameAr}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية المرور الأول أو إعادة العمل"
          value={f.passType}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              stations: {
                ...prev.stations,
                passType: e.target
                  .value as ReportsLocalFilters["stations"]["passType"],
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">المرور الأول + إعادة العمل (مع التمييز)</option>
          <option value="FIRST_PASS">المرور الإنتاجي الأول فقط</option>
          <option value="REWORK_ONLY">عمليات إعادة العمل فقط</option>
        </select>

        <button
          type="button"
          onClick={() => {
            setSelectedStation(null);
            setLocalFilters((prev) => ({
              ...prev,
              stations: { ...DEFAULT_LOCAL_FILTERS.stations },
            }));
          }}
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] px-2.5 py-1.5 font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
        >
          <RotateCcw className="h-3 w-3" /> إعادة ضبط
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <ReportsKpiCard
          titleAr="نسبة العمليات المتجاوزة للمرجع"
          valueAr={
            r.overallOverrunRatePct.current !== null
              ? `${r.overallOverrunRatePct.current}%`
              : "لا توجد بيانات"
          }
          comparison={r.overallOverrunRatePct}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="متوسط الانحراف الزمني العام"
          valueAr={
            r.overallAvgDeviationPct.current !== null
              ? `${r.overallAvgDeviationPct.current > 0 ? "+" : ""}${r.overallAvgDeviationPct.current}%`
              : "لا توجد بيانات"
          }
          comparison={r.overallAvgDeviationPct}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="إجمالي وقت التوقف (منفصل عن العمل النشط)"
          valueAr={String(r.totalPausedMinutes)}
          unitAr="دقيقة"
          subtitleAr={`متوسط وقت الانتظار قبل المحطات: ${r.avgQueueMinutes ?? "—"} دقيقة`}
          comparisonEnabled={false}
        />
        <ReportsKpiCard
          titleAr="العمليات المكتملة (مرور أول / إعادة عمل)"
          valueAr={`${r.totalFirstPassOps} / ${r.totalReworkOps}`}
          unitAr="عملية"
          subtitleAr={`عمليات نشطة أو موقوفة غير مكتملة: ${r.totalActiveNonCompletedOps}`}
          comparisonEnabled={false}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr="مقارنة المدة الفعلية النشطة بالمدة المرجعية (المحطات الخمس)"
          subtitleAr="انقر على أي محطة لفتح تفاصيل عملياتها المكتملة."
          unitBadgeAr="دقيقة"
          selectedLabelAr={
            selectedStation ? STATIONS_5_META[selectedStation].nameAr : null
          }
          onClearSelection={() => setSelectedStation(null)}
          isEmpty={r.totalCompletedOps === 0}
          tableColumns={[
            { key: "station", labelAr: "المحطة" },
            { key: "count", labelAr: "المكتمل", mono: true },
            { key: "exp", labelAr: "المرجعي (د)", mono: true },
            { key: "act", labelAr: "الفعلي النشط (د)", mono: true },
            { key: "dev", labelAr: "الانحراف (%)", mono: true },
          ]}
          tableRows={r.stations.map((s) => ({
            station: s.stationNameAr,
            count: s.completedCount,
            exp: s.avgExpectedMinutes ?? "—",
            act: s.avgActiveMinutes ?? "—",
            dev:
              s.deviationPct !== null
                ? `${s.deviationPct > 0 ? "+" : ""}${s.deviationPct}%`
                : "—",
          }))}
        >
          <SvgGroupedBarChart
            items={r.stations.map((s) => ({
              key: s.stationId,
              labelAr: s.stationNameAr,
              seriesA: s.avgExpectedMinutes ?? 0,
              seriesB: s.avgActiveMinutes ?? 0,
              seriesBColorHex: (s.deviationPct ?? 0) > 0 ? "#E11D48" : "#0E6B4E",
              extraLines: [
                {
                  label: "الانحراف",
                  value:
                    s.deviationPct !== null
                      ? `${s.deviationPct > 0 ? "+" : ""}${s.deviationPct}%`
                      : "—",
                },
                { label: "العمليات", value: String(s.completedCount) },
              ],
            }))}
            seriesALabelAr="المدة المرجعية"
            seriesBLabelAr="المدة الفعلية النشطة"
            unitAr="دقيقة"
            selectedKey={selectedStation}
            onSelect={(it) => {
              const code = it.key as StationCode5;
              setSelectedStation(code);
              const stRow = r.stations.find((s) => s.stationId === code);
              if (stRow) {
                onOpenDrillDown({
                  kind: "OPERATIONS",
                  titleAr: `عمليات محطة «${stRow.stationNameAr}»`,
                  subtitleAr: `${stRow.completedCount} عملية مكتملة (${stRow.firstPassCompletedCount} مرور أول · ${stRow.reworkCompletedCount} إعادة عمل)`,
                  operations: stRow.operations,
                });
              }
            }}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr="نسبة العمليات التي تجاوزت المدة المرجعية حسب المحطة"
          subtitleAr="تُظهر المحطات التي تعاني اختناقاً متكرراً في التنفيذ النشط."
          unitBadgeAr="%"
          isEmpty={r.totalCompletedOps === 0}
          tableColumns={[
            { key: "station", labelAr: "المحطة" },
            { key: "overruns", labelAr: "مرات التجاوز", mono: true },
            { key: "rate", labelAr: "نسبة التجاوز (%)", mono: true },
          ]}
          tableRows={r.stations.map((s) => ({
            station: s.stationNameAr,
            overruns: s.overrunCount,
            rate: s.overrunRatePct !== null ? `${s.overrunRatePct}%` : "—",
          }))}
        >
          <SvgVerticalBarChart
            items={r.stations.map((s) => ({
              key: s.stationId,
              labelAr: s.stationNameAr,
              value: s.overrunRatePct ?? 0,
              colorHex:
                (s.overrunRatePct ?? 0) >= 50
                  ? "#DC2626"
                  : (s.overrunRatePct ?? 0) >= 25
                    ? "#D97706"
                    : "#0E6B4E",
              extraLines: [
                { label: "مرات التجاوز", value: `${s.overrunCount} / ${s.completedCount}` },
                { label: "إجمالي التوقف", value: `${s.totalPausedMinutes} دقيقة` },
              ],
            }))}
            unitAr="%"
          />
        </ChartCardFrame>
      </div>

      {/* Detailed Stations Table */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <h3 className="mb-3 font-display text-sm font-bold text-[#171412] dark:text-stone-100">
          الجدول التحليلي لأداء المحطات الخمس
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-right text-xs">
            <thead>
              <tr className="border-b border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/70">
                <th className="px-3 py-2.5">المحطة</th>
                <th className="px-3 py-2.5">المكتملة</th>
                <th className="px-3 py-2.5">متوسط الفعلي (نشط)</th>
                <th className="px-3 py-2.5">متوسط المرجعي</th>
                <th className="px-3 py-2.5">الانحراف</th>
                <th className="px-3 py-2.5">مرات التجاوز</th>
                <th className="px-3 py-2.5">إعادة العمل</th>
                <th className="px-3 py-2.5">إجمالي التوقف</th>
                <th className="px-3 py-2.5">متوسط الانتظار</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
              {r.stations.map((s) => (
                <tr
                  key={s.stationId}
                  className="cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-stone-800/40"
                  onClick={() =>
                    onOpenDrillDown({
                      kind: "OPERATIONS",
                      titleAr: `سجل عمليات محطة «${s.stationNameAr}»`,
                      subtitleAr: `العمليات المكتملة خلال ${bundle.dateWindow.labelAr}`,
                      operations: s.operations,
                    })
                  }
                >
                  <td className="px-3 py-2.5 font-bold">
                    {s.stepOrder}. {s.stationNameAr}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold">
                    <span dir="ltr">{s.completedCount}</span>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold">
                    <span dir="ltr">
                      {s.avgActiveMinutes !== null
                        ? `${s.avgActiveMinutes} د`
                        : "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <span dir="ltr">
                      {s.avgExpectedMinutes !== null
                        ? `${s.avgExpectedMinutes} د`
                        : "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold">
                    {s.deviationPct !== null ? (
                      <span
                        dir="ltr"
                        className={
                          s.deviationPct > 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-700 dark:text-emerald-400"
                        }
                      >
                        {s.deviationPct > 0
                          ? `+${s.deviationPct}%`
                          : `${s.deviationPct}%`}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <span dir="ltr">
                      {s.overrunCount} ({s.overrunRatePct ?? 0}%)
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-amber-700 dark:text-amber-400">
                    <span dir="ltr">{s.reworkCompletedCount}</span>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <span dir="ltr">{s.totalPausedMinutes} د</span>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <span dir="ltr">
                      {s.avgQueueMinutes !== null
                        ? `${s.avgQueueMinutes} د`
                        : "—"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SECTION 4: QUALITY & REWORK ANALYTICS (Pareto + Unique Doors + Attribution Toggle)
// ============================================================================

export function QualityReportSection(props: SectionSharedProps) {
  const {
    bundle,
    localFilters,
    setLocalFilters,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.quality;
  const cmp = bundle.comparisonEnabled;
  const f = localFilters.quality;

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="quality"
        recordCountAr={`${r.inspectionsInPeriod.length} فحص جودة · ${r.failedInspectionsCount.current ?? 0} حالة رفض · ${r.uniqueAffectedDoorsCount.current ?? 0} باب متأثر فريد`}
        onExportPlaceholder={onExportPlaceholder}
        extraControls={
          <Link
            href="/quality"
            className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-2.5 py-2 text-xs font-bold text-[#0E6B4E] hover:bg-[#FAF8F5] dark:border-stone-700 dark:bg-stone-800 dark:text-emerald-400"
          >
            <span>شاشة الجودة (12)</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        }
      />

      {/* Local Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="inline-flex items-center gap-1 font-bold text-[#5C534B]">
          <Filter className="h-3.5 w-3.5" /> فلاتر الجودة:
        </span>

        <select
          aria-label="تصفية حسب سبب الرفض"
          value={f.reasonId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              quality: { ...prev.quality, reasonId: e.target.value },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع أسباب الرفض</option>
          {Object.values(QUALITY_REASON_CATALOG).map((rc) => (
            <option key={rc.id} value={rc.id}>
              {rc.labelAr}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب المحطة المسؤولة"
          value={f.responsibleStationId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              quality: {
                ...prev.quality,
                responsibleStationId: e.target.value as StationCode5 | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع المحطات المسؤولة</option>
          {STATIONS_5_ORDER.map((st) => (
            <option key={st} value={st}>
              {STATIONS_5_META[st].nameAr}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب الموديل"
          value={f.modelId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              quality: {
                ...prev.quality,
                modelId: e.target.value as DoorModelCode | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع الموديلات</option>
          <option value="FLAT">FLAT</option>
          <option value="LINE-H">LINE-H</option>
          <option value="GLASS-S">GLASS-S</option>
        </select>

        <button
          type="button"
          onClick={() =>
            setLocalFilters((prev) => ({
              ...prev,
              quality: { ...DEFAULT_LOCAL_FILTERS.quality },
            }))
          }
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] px-2.5 py-1.5 font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
        >
          <RotateCcw className="h-3 w-3" /> إعادة ضبط
        </button>
      </div>

      {/* KPIs — Explicit Distinction between Rejections Count vs Unique Affected Doors (Scenario 12!) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <ReportsKpiCard
          titleAr="عدد فحوص الجودة (مطابق / مرفوض)"
          valueAr={`${r.totalInspections.current ?? 0}`}
          unitAr="فحص"
          subtitleAr={`مطابق: ${r.passedCount} · مرفوض: ${r.failedInspectionsCount.current ?? 0}`}
          comparison={r.totalInspections}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr="حالات رفض الفحص (إجمالي الأحداث)"
          valueAr={String(r.failedInspectionsCount.current ?? 0)}
          unitAr="حالة رفض"
          badgeAr="كل رفض موثق"
          comparison={r.failedInspectionsCount}
          comparisonEnabled={cmp}
          testId="quality-kpi-failed-events"
        />
        <ReportsKpiCard
          titleAr="الأبواب المتأثرة (فريدة)"
          valueAr={String(r.uniqueAffectedDoorsCount.current ?? 0)}
          unitAr="باب فريد"
          badgeAr={
            r.multiRejectedDoorsCount > 0
              ? `${r.multiRejectedDoorsCount} رُفض أكثر من مرة`
              : "أبواب فريدة"
          }
          subtitleAr={`متوسط مرات إعادة العمل لكل باب متأثر: ${r.avgReworkAttemptsPerAffectedDoor ?? "—"} · اجتازت بعد المعالجة: ${r.passedAfterReworkCount}`}
          comparison={r.uniqueAffectedDoorsCount}
          comparisonEnabled={cmp}
          testId="quality-kpi-unique-doors"
        />
        <ReportsKpiCard
          titleAr="معدل النجاح من الفحص الأول (FPY)"
          valueAr={
            r.firstPassYieldPct.current !== null
              ? `${r.firstPassYieldPct.current}%`
              : "لا توجد بيانات"
          }
          badgeAr={`معدل الرفض ${r.rejectionRatePct.current ?? 0}%`}
          comparison={r.firstPassYieldPct}
          comparisonEnabled={cmp}
        />
      </div>

      {/* Pareto + Station Attribution Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr="مخطط باريتو لأسباب إعادة العمل والرفض"
          subtitleAr="مرتب ديناميكياً تنازلياً حسب الفترة — انقر على أي سبب لتطبيق الفلتر واستعراض الحالات."
          unitBadgeAr="حالة / %"
          selectedLabelAr={
            f.reasonId !== "ALL"
              ? QUALITY_REASON_CATALOG[f.reasonId]?.labelAr ?? f.reasonId
              : null
          }
          onClearSelection={() =>
            setLocalFilters((prev) => ({
              ...prev,
              quality: { ...prev.quality, reasonId: "ALL" },
            }))
          }
          isEmpty={r.paretoReasons.length === 0}
          tableColumns={[
            { key: "reason", labelAr: "سبب الرفض" },
            { key: "count", labelAr: "حالات الرفض", mono: true },
            { key: "share", labelAr: "النسبة (%)", mono: true },
            { key: "cum", labelAr: "التراكمي (%)", mono: true },
          ]}
          tableRows={r.paretoReasons.map((p) => ({
            reason: p.labelAr,
            count: p.count,
            share: `${p.sharePct}%`,
            cum: `${p.cumulativePct}%`,
          }))}
        >
          <SvgParetoChart
            items={r.paretoReasons.map((p) => ({
              key: p.reasonId,
              labelAr: p.labelAr,
              count: p.count,
              sharePct: p.sharePct,
              cumulativePct: p.cumulativePct,
              extraNoteAr: `الأبواب المتأثرة: ${p.affectedDoorIds.length} باب`,
            }))}
            selectedKey={f.reasonId === "ALL" ? null : f.reasonId}
            onSelect={(it) => {
              setLocalFilters((prev) => ({
                ...prev,
                quality: { ...prev.quality, reasonId: it.key },
              }));
              onOpenDrillDown({
                kind: "INSPECTIONS",
                titleAr: `حالات الرفض بسبب «${it.labelAr}»`,
                subtitleAr: `${it.count} حالة رفض (${it.sharePct}% من الإجمالي · التراكمي ${it.cumulativePct}%)`,
                inspections: r.inspectionsInPeriod.filter((ins) =>
                  ins.rejectionReasonIds.includes(it.key)
                ),
              });
            }}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr="توزيع إعادة العمل على المحطات"
          subtitleAr={
            r.stationAttributionMode === "RESPONSIBLE"
              ? "يعرض المحطة المسؤولة عن حدوث العيب (وليس بالضرورة محطة بدء مسار إعادة العمل)."
              : "يعرض المحطة التي بدأ منها مسار إعادة العمل (قد تسبق المحطة المسؤولة عن العيب)."
          }
          unitBadgeAr="حالة"
          isEmpty={r.stationDistribution.every((s) => s.count === 0)}
          headerRight={
            <div className="inline-flex rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] p-0.5 text-[11px] dark:border-stone-700 dark:bg-stone-800">
              <button
                type="button"
                data-testid="quality-mode-responsible"
                onClick={() =>
                  setLocalFilters((prev) => ({
                    ...prev,
                    quality: {
                      ...prev.quality,
                      stationAttributionMode: "RESPONSIBLE",
                    },
                  }))
                }
                className={`rounded-md px-2 py-1 font-bold transition ${
                  r.stationAttributionMode === "RESPONSIBLE"
                    ? "bg-[#0E6B4E] text-white"
                    : "text-[#5C534B] dark:text-stone-300"
                }`}
              >
                حسب المحطة المسؤولة
              </button>
              <button
                type="button"
                data-testid="quality-mode-rework-start"
                onClick={() =>
                  setLocalFilters((prev) => ({
                    ...prev,
                    quality: {
                      ...prev.quality,
                      stationAttributionMode: "REWORK_START",
                    },
                  }))
                }
                className={`rounded-md px-2 py-1 font-bold transition ${
                  r.stationAttributionMode === "REWORK_START"
                    ? "bg-[#B87A3D] text-white"
                    : "text-[#5C534B] dark:text-stone-300"
                }`}
              >
                حسب محطة بدء إعادة العمل
              </button>
            </div>
          }
          tableColumns={[
            { key: "station", labelAr: "المحطة" },
            { key: "count", labelAr: "الحالات", mono: true },
            { key: "share", labelAr: "النسبة (%)", mono: true },
            { key: "doors", labelAr: "الأبواب الفريدة", mono: true },
          ]}
          tableRows={r.stationDistribution.map((s) => ({
            station: s.stationNameAr,
            count: s.count,
            share: `${s.sharePct}%`,
            doors: s.affectedDoorIds.length,
          }))}
        >
          <SvgVerticalBarChart
            items={r.stationDistribution.map((s) => ({
              key: s.stationId,
              labelAr: s.stationNameAr,
              value: s.count,
              colorHex:
                r.stationAttributionMode === "RESPONSIBLE"
                  ? "#DC2626"
                  : "#B87A3D",
              extraLines: [
                { label: "النسبة", value: `${s.sharePct}%` },
                { label: "أبواب فريدة", value: String(s.affectedDoorIds.length) },
              ],
            }))}
            unitAr="حالة"
            onSelect={(it) => {
              const code = it.key as StationCode5;
              onOpenDrillDown({
                kind: "INSPECTIONS",
                titleAr: `حالات الرفض — ${STATIONS_5_META[code].nameAr}`,
                subtitleAr:
                  r.stationAttributionMode === "RESPONSIBLE"
                    ? "حسب المحطة المسؤولة عن العيب"
                    : "حسب محطة بدء مسار إعادة العمل",
                inspections: r.inspectionsInPeriod.filter((ins) =>
                  r.stationAttributionMode === "RESPONSIBLE"
                    ? ins.responsibleStationId === code
                    : ins.reworkStartStationId === code
                ),
              });
            }}
          />
        </ChartCardFrame>
      </div>

      {/* Weekly Quality Trend (Volume + Rate side-by-side!) */}
      <ChartCardFrame
        titleAr="الاتجاه الزمني للجودة: حالات الرفض مقابل نسبة النجاح من الفحص الأول"
        subtitleAr="يُعرض معدل النجاح الأولي بجانب العدد حتى لا يُفسّر انخفاض الحالات خطأً دون مراعاة تغير حجم الفحوص."
        unitBadgeAr="%"
        isEmpty={r.weeklyTrend.every((w) => w.totalInspections === 0)}
        tableColumns={[
          { key: "label", labelAr: "الفترة" },
          { key: "total", labelAr: "إجمالي الفحوص", mono: true },
          { key: "failed", labelAr: "حالات الرفض", mono: true },
          { key: "rework", labelAr: "أبواب إعادة العمل", mono: true },
          { key: "fpy", labelAr: "النجاح من الفحص الأول (%)", mono: true },
        ]}
        tableRows={r.weeklyTrend.map((w) => ({
          label: w.labelAr,
          total: w.totalInspections,
          failed: w.failedCount,
          rework: w.reworkCount,
          fpy: w.firstPassYieldPct !== null ? `${w.firstPassYieldPct}%` : "—",
        }))}
      >
        <SvgTrendLineChart
          points={r.weeklyTrend.map((w) => ({
            key: w.key,
            labelAr: w.labelAr,
            current: w.firstPassYieldPct ?? 0,
            metaAr: `فحوص: ${w.totalInspections} | رفض: ${w.failedCount} | إعادة عمل: ${w.reworkCount}`,
          }))}
          unitAr="%"
          showComparison={false}
          primaryColor="#0E6B4E"
        />
      </ChartCardFrame>
    </div>
  );
}

// ============================================================================
// SECTION 5: DEALERS & SALES REPRESENTATIVES (Strict Anti-Duplication)
// ============================================================================

export function SalesReportSection(props: SectionSharedProps) {
  const {
    workspace,
    bundle,
    localFilters,
    setLocalFilters,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.sales;
  const f = localFilters.sales;
  const canVal = workspace.permissions.canViewCommercialValues;

  const metricUnit =
    f.metric === "doors"
      ? "باب"
      : f.metric === "value" && canVal
        ? "ر.س"
        : "طلب";

  const pickVal = (row: (typeof r.distributors)[number]) => {
    if (f.metric === "doors") return row.doorsCount;
    if (f.metric === "value" && canVal) return row.approvedValueSar ?? 0;
    return row.ordersCount;
  };

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="sales"
        recordCountAr={`إجمالي المصنع الفريد: ${r.factoryUniqueOrdersCount} طلب · ${r.factoryUniqueDoorsCount} باب`}
        onExportPlaceholder={onExportPlaceholder}
        extraControls={
          <div className="inline-flex rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-0.5 text-xs dark:border-stone-700 dark:bg-stone-800">
            <button
              type="button"
              onClick={() =>
                setLocalFilters((prev) => ({
                  ...prev,
                  sales: { ...prev.sales, metric: "orders" },
                }))
              }
              className={`rounded-lg px-2.5 py-1.5 font-bold ${
                f.metric === "orders"
                  ? "bg-[#0E6B4E] text-white"
                  : "text-[#5C534B] dark:text-stone-300"
              }`}
            >
              عدد الطلبات
            </button>
            <button
              type="button"
              onClick={() =>
                setLocalFilters((prev) => ({
                  ...prev,
                  sales: { ...prev.sales, metric: "doors" },
                }))
              }
              className={`rounded-lg px-2.5 py-1.5 font-bold ${
                f.metric === "doors"
                  ? "bg-[#0E6B4E] text-white"
                  : "text-[#5C534B] dark:text-stone-300"
              }`}
            >
              عدد الأبواب
            </button>
            {canVal && (
              <button
                type="button"
                onClick={() =>
                  setLocalFilters((prev) => ({
                    ...prev,
                    sales: { ...prev.sales, metric: "value" },
                  }))
                }
                className={`rounded-lg px-2.5 py-1.5 font-bold ${
                  f.metric === "value"
                    ? "bg-[#0E6B4E] text-white"
                    : "text-[#5C534B] dark:text-stone-300"
                }`}
              >
                القيمة المعتمدة
              </button>
            )}
          </div>
        }
      />

      {/* Anti-Duplication Factory Unique Totals Banner (Section 25 & Scenario 15!) */}
      <div className="rounded-2xl border border-[#0E6B4E]/35 bg-emerald-50/60 p-4 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0E6B4E] dark:text-emerald-400" />
            <div>
              <p className="font-bold">ضمان منع ازدواج احتساب الطلبات التجارية</p>
              <p className="mt-0.5 text-[11px]">{r.antiDuplicationNoticeAr}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 font-mono text-xs font-extrabold">
            <span className="rounded-lg bg-white px-2.5 py-1 text-[#171412] dark:bg-stone-900 dark:text-stone-100">
              إجمالي فريد: {r.factoryUniqueOrdersCount} طلب
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 text-[#171412] dark:bg-stone-900 dark:text-stone-100">
              {r.factoryUniqueDoorsCount} باب
            </span>
            {canVal && r.factoryUniqueApprovedValueSar !== null && (
              <span
                dir="ltr"
                className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-white"
              >
                {formatSarAmount(r.factoryUniqueApprovedValueSar, 0)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr="أفضل الموزعين المعتمدين"
          subtitleAr="انقر على أي موزع لتطبيق فلتره وعرض طلباته المرتبطة فقط."
          unitBadgeAr={metricUnit}
          selectedLabelAr={
            f.distributorId !== "ALL"
              ? r.distributors.find((d) => d.partyId === f.distributorId)
                  ?.displayName ?? f.distributorId
              : null
          }
          onClearSelection={() =>
            setLocalFilters((prev) => ({
              ...prev,
              sales: { ...prev.sales, distributorId: "ALL" },
            }))
          }
          isEmpty={r.distributors.length === 0}
          tableColumns={[
            { key: "name", labelAr: "الموزع" },
            { key: "orders", labelAr: "الطلبات", mono: true },
            { key: "doors", labelAr: "الأبواب", mono: true },
            ...(canVal
              ? [{ key: "val", labelAr: "القيمة المعتمدة (ر.س)", mono: true }]
              : []),
          ]}
          tableRows={r.distributors.map((d) => ({
            name: d.displayName,
            orders: d.ordersCount,
            doors: d.doorsCount,
            ...(canVal
              ? {
                  val:
                    d.approvedValueSar !== null
                      ? d.approvedValueSar.toLocaleString("en-US")
                      : "—",
                }
              : {}),
          }))}
        >
          <SvgHorizontalBarChart
            items={r.distributors.map((d) => ({
              key: d.partyId,
              labelAr: d.displayName,
              value: pickVal(d),
              colorHex: d.isUnassigned ? "#78716C" : "#0E6B4E",
              subLabelAr: `${d.ordersCount} طلب · ${d.doorsCount} باب · مكتمل: ${d.completedReadyCount} · تصحيح: ${d.correctionRequiredCount}`,
              extraLines: [
                {
                  label: "متوسط الطلب",
                  value:
                    d.avgOrderValueSar !== null
                      ? formatSarAmount(d.avgOrderValueSar, 0)
                      : "—",
                },
                {
                  label: "التغير عن الفترة السابقة",
                  value:
                    d.ordersComparison.percentChange !== null
                      ? `${d.ordersComparison.percentChange > 0 ? "+" : ""}${d.ordersComparison.percentChange}%`
                      : "فترة سابقة صفرية",
                },
              ],
            }))}
            unitAr={metricUnit}
            selectedKey={f.distributorId === "ALL" ? null : f.distributorId}
            formatVal={(v) => Math.round(v).toLocaleString("en-US")}
            onSelect={(it) => {
              setLocalFilters((prev) => ({
                ...prev,
                sales: {
                  ...prev.sales,
                  distributorId:
                    prev.sales.distributorId === it.key ? "ALL" : it.key,
                },
              }));
            }}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr="أداء مندوبي المبيعات"
          subtitleAr="بُعد تحليلي مستقل للطلبات نفسها — الطلبات دون مندوب تظهر تحت «غير منسوب»."
          unitBadgeAr={metricUnit}
          selectedLabelAr={
            f.salesRepId !== "ALL"
              ? r.representatives.find((x) => x.partyId === f.salesRepId)
                  ?.displayName ?? f.salesRepId
              : null
          }
          onClearSelection={() =>
            setLocalFilters((prev) => ({
              ...prev,
              sales: { ...prev.sales, salesRepId: "ALL" },
            }))
          }
          isEmpty={r.representatives.length === 0}
          tableColumns={[
            { key: "name", labelAr: "المندوب" },
            { key: "orders", labelAr: "الطلبات", mono: true },
            { key: "app", labelAr: "معتمد", mono: true },
            { key: "unapp", labelAr: "غير معتمد", mono: true },
            { key: "doors", labelAr: "الأبواب", mono: true },
          ]}
          tableRows={r.representatives.map((rep) => ({
            name: rep.displayName,
            orders: rep.ordersCount,
            app: rep.approvedOrdersCount,
            unapp: rep.unapprovedOrPendingCount,
            doors: rep.doorsCount,
          }))}
        >
          <SvgVerticalBarChart
            items={r.representatives.map((rep) => ({
              key: rep.partyId,
              labelAr: rep.displayName,
              value: pickVal(rep),
              colorHex: rep.isUnassigned ? "#78716C" : "#B87A3D",
              extraLines: [
                { label: "طلبات معتمدة", value: String(rep.approvedOrdersCount) },
                {
                  label: "طلبات لم تُعتمد",
                  value: String(rep.unapprovedOrPendingCount),
                },
                { label: "الأبواب", value: String(rep.doorsCount) },
              ],
            }))}
            unitAr={metricUnit}
            selectedKey={f.salesRepId === "ALL" ? null : f.salesRepId}
            formatVal={(v) => Math.round(v).toLocaleString("en-US")}
            onSelect={(it) => {
              setLocalFilters((prev) => ({
                ...prev,
                sales: {
                  ...prev.sales,
                  salesRepId:
                    prev.sales.salesRepId === it.key ? "ALL" : it.key,
                },
              }));
            }}
          />
        </ChartCardFrame>
      </div>

      {/* Activity Trend & Related Orders Button */}
      <ChartCardFrame
        titleAr="اتجاه النشاط التجاري عبر الفترات الزمنية"
        subtitleAr="مقارنة النشاط التجاري (دون ازدواج) بين الفترة الحالية والسابقة."
        unitBadgeAr={metricUnit}
        isEmpty={r.activityTrend.every(
          (a) => a.currentValue === 0 && a.previousValue === 0
        )}
        headerRight={
          <button
            type="button"
            onClick={() =>
              onOpenDrillDown({
                kind: "ORDERS",
                titleAr: "الطلبات التجارية المرتبطة بالفلتر الحالي",
                subtitleAr: `${r.filteredOrders.length} طلب فريد دون تكرار`,
                orders: r.filteredOrders,
                canViewCommercialValues: canVal,
              })
            }
            className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E]"
          >
            استعراض الطلبات ({r.filteredOrders.length})
          </button>
        }
        tableColumns={[
          { key: "label", labelAr: "الفترة" },
          { key: "cur", labelAr: `الحالي (${metricUnit})`, mono: true },
          { key: "prev", labelAr: `السابق (${metricUnit})`, mono: true },
        ]}
        tableRows={r.activityTrend.map((a) => ({
          label: a.labelAr,
          cur: a.currentValue.toLocaleString("en-US"),
          prev: a.previousValue.toLocaleString("en-US"),
        }))}
      >
        <SvgTrendLineChart
          points={r.activityTrend.map((a) => ({
            key: a.key,
            labelAr: a.labelAr,
            current: a.currentValue,
            previous: a.previousValue,
          }))}
          unitAr={metricUnit}
          showComparison={bundle.comparisonEnabled}
          formatVal={(v) => Math.round(v).toLocaleString("en-US")}
        />
      </ChartCardFrame>
    </div>
  );
}

// ============================================================================
// SECTION 6: MATERIAL CONSUMPTION & WASTE (Strict Unit Isolation + No Fake Waste)
// ============================================================================

export function MaterialsReportSection(props: SectionSharedProps) {
  const {
    bundle,
    localFilters,
    setLocalFilters,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.materials;
  const cmp = bundle.comparisonEnabled;
  const f = localFilters.materials;

  const measuredInUnit = r.materialsInSelectedUnit.filter(
    (m) => m.hasMeasuredWasteData && m.actualWastePct !== null
  );

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="materials"
        recordCountAr={`الوحدة المختارة: ${r.selectedUnit} (${r.materialsInSelectedUnit.length} مادة) · موثّق فاقد فعلي: ${r.measuredWasteMaterialsCount} · غير مقاس: ${r.unmeasuredWasteMaterialsCount}`}
        onExportPlaceholder={onExportPlaceholder}
        extraControls={
          <Link
            href="/inventory"
            className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-2.5 py-2 text-xs font-bold text-[#0E6B4E] hover:bg-[#FAF8F5] dark:border-stone-700 dark:bg-stone-800 dark:text-emerald-400"
          >
            <span>شاشة المخزون (14)</span>
            <ExternalLink className="h-3 w-3" />
          </Link>
        }
      />

      {/* Strict Unit Isolation & Reservation Separation Banner (Sections 27-29) */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 text-xs text-[#221E1B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>ضوابط تحليل المواد والهالك:</strong> لا تُجمع{" "}
            <strong>القطع</strong> مع <strong>الأمتار</strong> أو{" "}
            <strong>الأمتار المربعة</strong> في رقم واحد. كما أن{" "}
            <strong>حجز المواد عند الاعتماد ليس استهلاكاً فعلياً</strong>، ونسبة
            الهالك المعيارية في BOM لا تُعد فاقداً فعلياً دون قياس موثق.
          </div>
          <div className="flex flex-wrap gap-1.5">
            {r.allMaterialsByUnitSummary.map((u) => (
              <button
                key={u.unit}
                type="button"
                data-testid={`materials-unit-btn-${u.unit}`}
                onClick={() =>
                  setLocalFilters((prev) => ({
                    ...prev,
                    materials: {
                      ...prev.materials,
                      unit: u.unit,
                      materialId: "ALL",
                    },
                  }))
                }
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  r.selectedUnit === u.unit
                    ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                    : "border-[#E3D9CB] bg-white text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                }`}
              >
                {u.unit} ({u.netConsumedQty})
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Local Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="inline-flex items-center gap-1 font-bold text-[#5C534B]">
          <Filter className="h-3.5 w-3.5" /> فلاتر المواد:
        </span>
        <select
          aria-label="تصفية حسب تصنيف المادة"
          value={f.category}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              materials: {
                ...prev.materials,
                category: e.target.value as MaterialCategoryKey | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع التصنيفات</option>
          {(Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategoryKey[]).map(
            (cat) => (
              <option key={cat} value={cat}>
                {MATERIAL_CATEGORY_LABELS[cat]}
              </option>
            )
          )}
        </select>

        <select
          aria-label="اختيار وحدة القياس"
          value={f.unit}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              materials: {
                ...prev.materials,
                unit: e.target.value as MaterialUnitKey,
                materialId: "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          {MATERIAL_UNITS_ORDER.map((u) => (
            <option key={u} value={u}>
              وحدة القياس: {u}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() =>
            setLocalFilters((prev) => ({
              ...prev,
              materials: { ...DEFAULT_LOCAL_FILTERS.materials },
            }))
          }
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] px-2.5 py-1.5 font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
        >
          <RotateCcw className="h-3 w-3" /> إعادة ضبط
        </button>
      </div>

      {/* KPIs strictly in selected unit */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <ReportsKpiCard
          titleAr={`المصروف الفعلي للإنتاج (${r.selectedUnit})`}
          valueAr={String(r.totalIssuedInSelectedUnit.current ?? 0)}
          unitAr={r.selectedUnit}
          comparison={r.totalIssuedInSelectedUnit}
          comparisonEnabled={cmp}
        />
        <ReportsKpiCard
          titleAr={`المرتجع الفعلي (${r.selectedUnit})`}
          valueAr={String(r.totalReturnedInSelectedUnit)}
          unitAr={r.selectedUnit}
          subtitleAr="مواد أُعيد استلامها فعلياً للمستودع"
          comparisonEnabled={false}
        />
        <ReportsKpiCard
          titleAr={`صافي الاستهلاك الفعلي (${r.selectedUnit})`}
          valueAr={String(r.totalNetConsumedInSelectedUnit.current ?? 0)}
          unitAr={r.selectedUnit}
          badgeAr="المصروف − المرتجع"
          comparison={r.totalNetConsumedInSelectedUnit}
          comparisonEnabled={cmp}
          testId="materials-kpi-net-consumed"
        />
        <ReportsKpiCard
          titleAr={`حجوزات اعتماد مستبعدة (${r.selectedUnit})`}
          valueAr={String(r.totalReservedExcludedInSelectedUnit)}
          unitAr={r.selectedUnit}
          badgeAr="ليست استهلاكاً"
          subtitleAr="لا تدخل الحجوزات في الاستهلاك قبل تنفيذ الصرف الفعلي"
          comparisonEnabled={false}
          testId="materials-kpi-reserved-excluded"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr={`المواد الأعلى استهلاكاً فعلياً (بوحدة ${r.selectedUnit})`}
          subtitleAr={`يُعرض الاستهلاك مقترناً بـ ${r.completedDoorsInPeriod} باب مكتمل في الفترة دون خلط الوحدات.`}
          unitBadgeAr={r.selectedUnit}
          isEmpty={r.materialsInSelectedUnit.length === 0}
          tableColumns={[
            { key: "name", labelAr: "المادة" },
            { key: "issued", labelAr: "مصروف", mono: true },
            { key: "ret", labelAr: "مرتجع", mono: true },
            { key: "net", labelAr: "الصافي", mono: true },
            { key: "res", labelAr: "حجز (مستبعد)", mono: true },
          ]}
          tableRows={r.materialsInSelectedUnit.map((m) => ({
            name: m.materialNameAr,
            issued: m.issuedQty,
            ret: m.returnedQty,
            net: m.netConsumedQty,
            res: m.reservedQtyExcluded,
          }))}
        >
          <SvgHorizontalBarChart
            items={r.materialsInSelectedUnit.map((m) => ({
              key: m.materialId,
              labelAr: m.materialNameAr,
              value: m.netConsumedQty,
              subLabelAr: `مصروف: ${m.issuedQty} · مرتجع: ${m.returnedQty} · حجز مستبعد: ${m.reservedQtyExcluded}${
                m.consumptionPerCompletedDoor !== null
                  ? ` · لكل باب مكتمل: ${m.consumptionPerCompletedDoor} ${m.unit}`
                  : ""
              }`,
              extraLines: [
                {
                  label: "الهالك الفعلي الموثق",
                  value: m.hasMeasuredWasteData
                    ? `${m.actualWastePct}% (${m.measuredWasteQty} ${m.unit})`
                    : "غير مقاس",
                },
              ],
            }))}
            unitAr={r.selectedUnit}
            onSelect={(it) => {
              onOpenDrillDown({
                kind: "MOVEMENTS",
                titleAr: `الحركات المخزنية — ${it.labelAr}`,
                subtitleAr: `الحركات المسجلة خلال ${bundle.dateWindow.labelAr}`,
                movements: r.movementsInPeriod.filter(
                  (m) => m.materialId === it.key
                ),
              });
            }}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr={`مقارنة الهالك المعياري (BOM) بالفاقد الفعلي الموثق (${r.selectedUnit})`}
          subtitleAr="تُعرض فقط المواد التي لديها قياسات فاقد فعلي موثقة — المواد غير المقاسة لا تُختلق لها أرقام."
          unitBadgeAr="%"
          isEmpty={measuredInUnit.length === 0}
          emptyMessageAr={INSUFFICIENT_ACTUAL_WASTE_DATA_AR}
          tableColumns={[
            { key: "name", labelAr: "المادة" },
            { key: "std", labelAr: "المعياري BOM (%)", mono: true },
            { key: "act", labelAr: "الفعلي الموثق (%)", mono: true },
            { key: "diff", labelAr: "الفارق (نقطة %)", mono: true },
          ]}
          tableRows={measuredInUnit.map((m) => ({
            name: m.materialNameAr,
            std: m.bomStandardWastePct !== null ? `${m.bomStandardWastePct}%` : "—",
            act: m.actualWastePct !== null ? `${m.actualWastePct}%` : "—",
            diff:
              m.wasteVariancePctPoints !== null
                ? `${m.wasteVariancePctPoints > 0 ? "+" : ""}${m.wasteVariancePctPoints}%`
                : "—",
          }))}
        >
          <SvgGroupedBarChart
            items={measuredInUnit.map((m) => ({
              key: m.materialId,
              labelAr:
                m.materialNameAr.length > 16
                  ? `${m.materialNameAr.slice(0, 15)}…`
                  : m.materialNameAr,
              seriesA: m.bomStandardWastePct ?? 0,
              seriesB: m.actualWastePct ?? 0,
              seriesBColorHex:
                (m.wasteVariancePctPoints ?? 0) > 0 ? "#DC2626" : "#0E6B4E",
              extraLines: [
                {
                  label: "الفاقد المقاس",
                  value: `${m.measuredWasteQty} ${m.unit}`,
                },
              ],
            }))}
            seriesALabelAr="الهالك المعياري BOM"
            seriesBLabelAr="الفاقد الفعلي الموثق"
            unitAr="%"
          />
        </ChartCardFrame>
      </div>

      {/* Detailed Materials Table (explicitly highlighting unmeasured waste materials!) */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <h3 className="mb-3 font-display text-sm font-bold text-[#171412] dark:text-stone-100">
          تفصيل الاستهلاك والهالك الفعلي ({r.selectedUnit})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-right text-xs">
            <thead>
              <tr className="border-b border-[#E3D9CB] bg-[#FAF8F5] text-[#5C534B] dark:border-stone-800 dark:bg-stone-800/70">
                <th className="px-3 py-2.5">المادة</th>
                <th className="px-3 py-2.5">صافي الاستهلاك</th>
                <th className="px-3 py-2.5">حجز مستبعد</th>
                <th className="px-3 py-2.5">المعياري BOM</th>
                <th className="px-3 py-2.5">الفاقد الفعلي الموثق</th>
                <th className="px-3 py-2.5">استهلاك/باب مكتمل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
              {r.materialsInSelectedUnit.map((m) => (
                <tr key={m.materialId}>
                  <td className="px-3 py-2.5">
                    <div className="font-bold">{m.materialNameAr}</div>
                    <div className="font-mono text-[11px] text-[#5C534B]">
                      {m.materialCode} · {m.categoryLabelAr}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
                    <span dir="ltr">
                      {m.netConsumedQty} {m.unit}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-amber-700 dark:text-amber-400">
                    <span dir="ltr">
                      {m.reservedQtyExcluded} {m.unit}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <span dir="ltr">
                      {m.bomStandardWastePct !== null
                        ? `${m.bomStandardWastePct}%`
                        : "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    {m.hasMeasuredWasteData && m.actualWastePct !== null ? (
                      <span
                        dir="ltr"
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono font-bold ${
                          (m.wasteVariancePctPoints ?? 0) > 0
                            ? "bg-rose-100 text-rose-900"
                            : "bg-emerald-100 text-emerald-900"
                        }`}
                      >
                        {m.actualWastePct}% ({m.measuredWasteQty} {m.unit})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-dashed border-stone-300 bg-stone-50 px-2 py-1 text-[11px] font-semibold text-[#5C534B] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                        {INSUFFICIENT_ACTUAL_WASTE_DATA_AR}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <span dir="ltr">
                      {m.consumptionPerCompletedDoor !== null
                        ? `${m.consumptionPerCompletedDoor} ${m.unit}`
                        : "—"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SECTION 7: POPULAR MODELS & FINISHES (Strictly by Door Units + Spec Basis)
// ============================================================================

export function ProductsReportSection(props: SectionSharedProps) {
  const {
    workspace,
    bundle,
    localFilters,
    setLocalFilters,
    onExportPlaceholder,
    onOpenDrillDown,
  } = props;
  const r = bundle.products;
  const f = localFilters.products;

  return (
    <div className="space-y-4">
      <ReportSectionHeader
        sectionKey="products"
        recordCountAr={`${r.totalDoorsRanked} باب مصنّف عبر ${r.totalOrdersCovered} طلب (الترتيب بعدد وحدات الأبواب)`}
        onExportPlaceholder={onExportPlaceholder}
        extraControls={
          <select
            aria-label="مرجعية مواصفات المراجعات"
            value={f.specBasis}
            onChange={(e) =>
              setLocalFilters((prev) => ({
                ...prev,
                products: {
                  ...prev.products,
                  specBasis: e.target.value as ProductSpecBasis,
                },
              }))
            }
            className="rounded-xl border border-[#B87A3D]/50 bg-[#FAF8F5] px-3 py-2 text-xs font-bold text-[#171412] dark:border-amber-700 dark:bg-stone-800 dark:text-stone-100"
          >
            {(Object.keys(PRODUCT_SPEC_BASIS_META) as ProductSpecBasis[]).map(
              (b) => (
                <option key={b} value={b}>
                  المرجعية: {PRODUCT_SPEC_BASIS_META[b].labelAr}
                </option>
              )
            )}
          </select>
        }
      />

      {/* Spec Basis Clarification Banner (Section 32) */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3 text-xs text-[#221E1B] dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
        <strong>مرجعية المواصفات النشطة ({r.specBasisLabelAr}):</strong>{" "}
        {r.specBasisDescriptionAr}
      </div>

      {/* Local Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E3D9CB] bg-white p-3 text-xs dark:border-stone-800 dark:bg-stone-900">
        <span className="inline-flex items-center gap-1 font-bold text-[#5C534B]">
          <Filter className="h-3.5 w-3.5" /> فلاتر المنتجات:
        </span>
        <select
          aria-label="تصفية حسب الموديل"
          value={f.modelId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              products: {
                ...prev.products,
                modelId: e.target.value as DoorModelCode | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع الموديلات</option>
          {(Object.keys(DOOR_MODELS_META) as DoorModelCode[]).map((m) => (
            <option key={m} value={m}>
              {DOOR_MODELS_META[m].labelAr}
            </option>
          ))}
        </select>

        <select
          aria-label="تصفية حسب لون التشطيب"
          value={f.finishId}
          onChange={(e) =>
            setLocalFilters((prev) => ({
              ...prev,
              products: {
                ...prev.products,
                finishId: e.target.value as DoorFinishCode | "ALL",
              },
            }))
          }
          className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1.5 font-semibold dark:border-stone-700 dark:bg-stone-800"
        >
          <option value="ALL">جميع ألوان التشطيب</option>
          {(Object.keys(DOOR_FINISHES_META) as DoorFinishCode[]).map((fin) => (
            <option key={fin} value={fin}>
              {DOOR_FINISHES_META[fin].labelAr}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() =>
            setLocalFilters((prev) => ({
              ...prev,
              products: { ...DEFAULT_LOCAL_FILTERS.products },
            }))
          }
          className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] px-2.5 py-1.5 font-semibold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
        >
          <RotateCcw className="h-3 w-3" /> إعادة ضبط
        </button>
      </div>

      {/* Charts: Popular Models + Finishes Donut */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCardFrame
          titleAr="الموديلات الأكثر طلباً (حسب عدد وحدات الأبواب)"
          subtitleAr="الترتيب يعتمد حصراً على عدد الأبواب المطلوبة وليس عدد الطلبات — انقر لتحديث الألوان."
          unitBadgeAr="باب"
          selectedLabelAr={
            f.modelId !== "ALL" ? DOOR_MODELS_META[f.modelId].labelAr : null
          }
          onClearSelection={() =>
            setLocalFilters((prev) => ({
              ...prev,
              products: { ...prev.products, modelId: "ALL" },
            }))
          }
          isEmpty={r.models.every((m) => m.doorsCount === 0)}
          tableColumns={[
            { key: "model", labelAr: "الموديل" },
            { key: "doors", labelAr: "عدد الأبواب", mono: true },
            { key: "share", labelAr: "الحصة (%)", mono: true },
            { key: "orders", labelAr: "الطلبات المذكورة", mono: true },
          ]}
          tableRows={r.models.map((m) => ({
            model: m.labelAr,
            doors: m.doorsCount,
            share: `${m.sharePct}%`,
            orders: m.ordersCount,
          }))}
        >
          <SvgHorizontalBarChart
            items={r.models.map((m) => ({
              key: m.modelId,
              labelAr: m.labelAr,
              value: m.doorsCount,
              colorHex: DOOR_MODELS_META[m.modelId].accentHex,
              subLabelAr: `الحصة: ${m.sharePct}% · ظهر في ${m.ordersCount} طلب · الفترة السابقة: ${m.previousDoorsCount} باب`,
              extraLines: [
                { label: "الحصة من الأبواب", value: `${m.sharePct}%` },
                { label: "عدد الطلبات", value: `${m.ordersCount} طلب` },
              ],
            }))}
            unitAr="باب"
            selectedKey={f.modelId === "ALL" ? null : f.modelId}
            onSelect={(it) => {
              const code = it.key as DoorModelCode;
              setLocalFilters((prev) => ({
                ...prev,
                products: {
                  ...prev.products,
                  modelId: prev.products.modelId === code ? "ALL" : code,
                },
              }));
            }}
          />
        </ChartCardFrame>

        <ChartCardFrame
          titleAr={
            f.modelId !== "ALL"
              ? `توزيع ألوان التشطيب داخل موديل ${f.modelId}`
              : "توزيع ألوان التشطيب الأكثر انتشاراً"
          }
          subtitleAr="يتحدث تلقائياً عند اختيار موديل محدد — انقر على أي لون للتصفية."
          unitBadgeAr="باب"
          selectedLabelAr={
            f.finishId !== "ALL"
              ? DOOR_FINISHES_META[f.finishId].labelAr
              : null
          }
          onClearSelection={() =>
            setLocalFilters((prev) => ({
              ...prev,
              products: { ...prev.products, finishId: "ALL" },
            }))
          }
          isEmpty={r.finishes.every((x) => x.doorsCount === 0)}
          tableColumns={[
            { key: "finish", labelAr: "اللون" },
            { key: "doors", labelAr: "عدد الأبواب", mono: true },
            { key: "share", labelAr: "النسبة (%)", mono: true },
            { key: "prev", labelAr: "الفترة السابقة", mono: true },
          ]}
          tableRows={r.finishes.map((fin) => ({
            finish: fin.labelAr,
            doors: fin.doorsCount,
            share: `${fin.sharePct}%`,
            prev: fin.previousDoorsCount,
          }))}
        >
          <SvgDonutChart
            slices={r.finishes.map((fin) => ({
              key: fin.finishId,
              labelAr: fin.labelAr,
              value: fin.doorsCount,
              sharePct: fin.sharePct,
              colorHex: DOOR_FINISHES_META[fin.finishId].chartHex,
              extraLines: [
                {
                  label: "الفترة السابقة",
                  value: `${fin.previousDoorsCount} باب`,
                },
              ],
            }))}
            centerValueAr={String(
              r.finishes.reduce((s, x) => s + x.doorsCount, 0)
            )}
            centerLabelAr="باب"
            unitAr="باب"
            selectedKey={f.finishId === "ALL" ? null : f.finishId}
            onSelect={(slice) => {
              const code = slice.key as DoorFinishCode;
              setLocalFilters((prev) => ({
                ...prev,
                products: {
                  ...prev.products,
                  finishId: prev.products.finishId === code ? "ALL" : code,
                },
              }));
            }}
          />
        </ChartCardFrame>
      </div>

      {/* Model × Finish Heatmap Matrix */}
      <ChartCardFrame
        titleAr="مصفوفة تقاطع الموديلات × ألوان التشطيب (Heatmap)"
        subtitleAr="كم باباً طُلب من كل موديل بكل لون؟ انقر على أي خلية لفتح الطلبات المرتبطة بها."
        unitBadgeAr="باب"
        isEmpty={r.heatmap.every((c) => c.doorsCount === 0)}
        tableColumns={[
          { key: "pair", labelAr: "الموديل × اللون" },
          { key: "doors", labelAr: "عدد الأبواب", mono: true },
          { key: "modelPct", labelAr: "حصة من الموديل (%)", mono: true },
          { key: "totalPct", labelAr: "حصة من الإجمالي (%)", mono: true },
        ]}
        tableRows={r.heatmap
          .filter((c) => c.doorsCount > 0)
          .sort((a, b) => b.doorsCount - a.doorsCount)
          .map((c) => ({
            pair: `${c.modelLabelAr} × ${c.finishLabelAr}`,
            doors: c.doorsCount,
            modelPct: `${c.shareOfModelPct}%`,
            totalPct: `${c.shareOfTotalPct}%`,
          }))}
      >
        <SvgHeatmapMatrix
          rows={(["FLAT", "LINE-H", "GLASS-S"] as DoorModelCode[]).map((m) => ({
            key: m,
            labelAr: DOOR_MODELS_META[m].shortAr,
          }))}
          cols={(
            [
              "snow_white",
              "light_oak",
              "natural_teak",
              "charcoal_gray",
              "dark_walnut",
            ] as DoorFinishCode[]
          ).map((fin) => ({
            key: fin,
            labelAr: DOOR_FINISHES_META[fin].labelAr,
            swatchHex: DOOR_FINISHES_META[fin].swatchHex,
          }))}
          cells={r.heatmap.map((c) => ({
            rowKey: c.modelId,
            rowLabelAr: c.modelLabelAr,
            colKey: c.finishId,
            colLabelAr: c.finishLabelAr,
            value: c.doorsCount,
            sharePct: c.shareOfTotalPct,
            subInfoAr: `حصة من موديل ${c.modelLabelAr}: ${c.shareOfModelPct}% · في ${c.orderIds.length} طلب`,
          }))}
          unitAr="باب"
          selectedCellKey={
            f.modelId !== "ALL" && f.finishId !== "ALL"
              ? `${f.modelId}::${f.finishId}`
              : null
          }
          onSelectCell={(cell) => {
            const matchedCell = r.heatmap.find(
              (c) => c.modelId === cell.rowKey && c.finishId === cell.colKey
            );
            if (!matchedCell) return;
            onOpenDrillDown({
              kind: "ORDERS",
              titleAr: `طلبات ${cell.rowLabelAr} × ${cell.colLabelAr}`,
              subtitleAr: `${cell.value} باب ضمن ${matchedCell.orderIds.length} طلب`,
              orders: workspace.orders.filter((o) =>
                matchedCell.orderIds.includes(o.orderId)
              ),
              canViewCommercialValues:
                workspace.permissions.canViewCommercialValues,
            });
          }}
        />
      </ChartCardFrame>
    </div>
  );
}
