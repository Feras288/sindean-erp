"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  History,
  Layers,
  Lock,
  Package,
  PauseCircle,
  PlayCircle,
  Printer,
  QrCode,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import { SindeanTabsBar } from "@/components/ui";
import {
  formatRiyadhDate,
  formatRiyadhDateTime,
  HOLD_REASON_OPTIONS,
  PRODUCTION_STATIONS_5,
  STATION_LABEL_MAP,
  WO_CROSS_SCREEN_LINKS,
  WO_HOLD_META,
  WO_PRIORITY_META,
  WO_ROLE_PERMISSIONS,
  WO_STATUS_META,
} from "@/domain/work-orders/constants";
import {
  assessMaterialReadiness,
  checkClosureEligibility,
  checkProductionCompletion,
  computeUnitReadiness,
  evaluateReleaseGate,
  isUnitReadyAfterQc,
} from "@/domain/work-orders/engine";
import type {
  StationCapacityMetric,
  WarehouseStockDto,
  WorkOrderCatalogOrderDto,
  WorkOrderDto,
  WorkOrderPriority,
  WorkOrderRoleKey,
  WorkOrderUnitDto,
} from "@/domain/work-orders/types";
import { DoorMiniPreview } from "./DoorMiniPreview";

export type DetailTabKey =
  | "plan"
  | "materials"
  | "execution"
  | "schedule"
  | "events";

interface WorkOrderDetailWorkspaceProps {
  workOrder: WorkOrderDto;
  catalogOrder: WorkOrderCatalogOrderDto | undefined;
  allWorkOrders: WorkOrderDto[];
  warehouseStock: WarehouseStockDto[];
  stationCapacity: StationCapacityMetric[];
  role: WorkOrderRoleKey;
  darkMode: boolean;
  busy: boolean;
  activeTab: DetailTabKey;
  onTabChange: (tab: DetailTabKey) => void;
  onAction: (payload: Record<string, unknown>) => Promise<boolean>;
  onOpenPrint: () => void;
  onExportSingleJson: (wo: WorkOrderDto) => void;
}

export function WorkOrderDetailWorkspace({
  workOrder,
  catalogOrder,
  allWorkOrders,
  warehouseStock,
  stationCapacity,
  role,
  darkMode,
  busy,
  activeTab,
  onTabChange,
  onAction,
  onOpenPrint,
  onExportSingleJson,
}: WorkOrderDetailWorkspaceProps) {
  const perms = WO_ROLE_PERMISSIONS[role];
  const readiness = useMemo(() => computeUnitReadiness(workOrder), [workOrder]);
  const matReadiness = useMemo(
    () => assessMaterialReadiness(workOrder, warehouseStock),
    [workOrder, warehouseStock]
  );

  // Release Gate scope selector: null = full WO, string = specific batchCode
  const [gateBatchScope, setGateBatchScope] = useState<string | null>(null);
  const effectiveBatchScope = useMemo(() => {
    if (!gateBatchScope) return null;
    return workOrder.batches.some((b) => b.batchCode === gateBatchScope)
      ? gateBatchScope
      : null;
  }, [gateBatchScope, workOrder.batches]);

  const scopedBatchObj = useMemo(
    () => workOrder.batches.find((b) => b.batchCode === effectiveBatchScope),
    [workOrder.batches, effectiveBatchScope]
  );

  const releaseGate = useMemo(
    () =>
      evaluateReleaseGate({
        workOrder,
        catalogOrder,
        allWorkOrders,
        warehouseStock,
        role,
        batchCode: effectiveBatchScope,
        targetDoorCodes: scopedBatchObj?.unitCodes,
      }),
    [
      workOrder,
      catalogOrder,
      allWorkOrders,
      warehouseStock,
      role,
      effectiveBatchScope,
      scopedBatchObj,
    ]
  );

  const completionCheck = useMemo(
    () => checkProductionCompletion(workOrder),
    [workOrder]
  );
  const closureCheck = useMemo(
    () => checkClosureEligibility(workOrder, role),
    [workOrder, role]
  );

  // Plan editor local state (keyed on workOrder.id via controlled sync)
  const [editPriority, setEditPriority] = useState<WorkOrderPriority>(
    workOrder.priority
  );
  const [editStart, setEditStart] = useState<string>(
    workOrder.plannedStartAt.slice(0, 10)
  );
  const [editEnd, setEditEnd] = useState<string>(
    workOrder.plannedCompletionAt.slice(0, 10)
  );
  const [editManager, setEditManager] = useState<string>(
    workOrder.productionManagerName
  );
  const [editNotes, setEditNotes] = useState<string>(workOrder.notes ?? "");
  const [splitCount, setSplitCount] = useState<number>(
    Math.max(1, Math.floor(workOrder.units.length / 2))
  );

  // Sync form state whenever selected workOrder changes
  const [trackedWoKey, setTrackedWoKey] = useState<string>(
    `${workOrder.id}-${workOrder.revisionNumber}`
  );
  const currentWoKey = `${workOrder.id}-${workOrder.revisionNumber}`;
  if (trackedWoKey !== currentWoKey) {
    setTrackedWoKey(currentWoKey);
    setEditPriority(workOrder.priority);
    setEditStart(workOrder.plannedStartAt.slice(0, 10));
    setEditEnd(workOrder.plannedCompletionAt.slice(0, 10));
    setEditManager(workOrder.productionManagerName);
    setEditNotes(workOrder.notes ?? "");
    setSplitCount(Math.max(1, Math.floor(workOrder.units.length / 2)));
  }

  // Unit filter in Tab 3
  const [unitFilter, setUnitFilter] = useState<
    "all" | "ready" | "in_progress" | "waiting_qc" | "held" | "rework" | "revision"
  >("all");
  const [inspectSpecUnit, setInspectSpecUnit] = useState<WorkOrderUnitDto | null>(
    null
  );

  // Operational modals
  const [showReleaseModal, setShowReleaseModal] = useState<boolean>(false);
  const [showHoldModal, setShowHoldModal] = useState<boolean>(false);
  const [holdScope, setHoldScope] = useState<"FULL" | "BATCH" | "UNITS">("FULL");
  const [holdBatchCode, setHoldBatchCode] = useState<string>(
    workOrder.batches[0]?.batchCode ?? ""
  );
  const [holdDoorCodes, setHoldDoorCodes] = useState<string[]>([]);
  const [holdReasonCode, setHoldReasonCode] = useState<string>("OPERATIONAL_ISSUE");
  const [holdDesc, setHoldDesc] = useState<string>("");

  const [showResumeModal, setShowResumeModal] = useState<boolean>(false);
  const [resumeNote, setResumeNote] = useState<string>(
    "تم التحقق من زوال سبب الإيقاف واعتماد استئناف التشغيل."
  );

  const [showCancelModal, setShowCancelModal] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [ackCancelStarted, setAckCancelStarted] = useState<boolean>(false);

  const filteredUnits = useMemo(() => {
    return workOrder.units.filter((u) => {
      if (unitFilter === "all") return true;
      if (unitFilter === "ready") return isUnitReadyAfterQc(u);
      if (unitFilter === "in_progress")
        return u.productionState === "IN_PROGRESS" && !u.isHeld && !u.isRework;
      if (unitFilter === "waiting_qc")
        return (
          (u.currentStation === "PACKAGING" ||
            u.currentStation === "QUALITY_CHECK") &&
          !isUnitReadyAfterQc(u)
        );
      if (unitFilter === "held") return u.isHeld;
      if (unitFilter === "rework")
        return u.isRework || u.qualityState === "REWORK_REQUIRED";
      if (unitFilter === "revision") return Boolean(u.pendingRevisionImpact);
      return true;
    });
  }, [workOrder.units, unitFilter]);

  const stationCounts = useMemo(() => {
    const map: Record<string, number> = {
      QUEUE: 0,
      CLADDING: 0,
      CUTTING: 0,
      AUTO_LINE: 0,
      FRAMES: 0,
      PACKAGING: 0,
      QUALITY_CHECK: 0,
      FINISHED: 0,
    };
    for (const u of workOrder.units) {
      map[u.currentStation] = (map[u.currentStation] ?? 0) + 1;
    }
    return map;
  }, [workOrder.units]);

  const hasStartedOrIssued =
    workOrder.units.some(
      (u) => u.productionState !== "NOT_STARTED" && u.productionState !== "QUEUED"
    ) || workOrder.issueOrders.some((i) => i.status === "EXECUTED");

  const cardBg = darkMode
    ? "bg-[#1C1917] border-stone-800 text-stone-100"
    : "bg-white border-stone-200 text-[#171412]";
  const subCardBg = darkMode
    ? "bg-stone-900/70 border-stone-800"
    : "bg-[#FAF8F5] border-stone-200";

  const tabs: Array<{ key: DetailTabKey; labelAr: string; badge?: string }> = [
    { key: "plan", labelAr: "التخطيط والإصدار" },
    {
      key: "materials",
      labelAr: "المواد والجاهزية",
      badge:
        matReadiness.totalShortageItems > 0
          ? `نقص ${matReadiness.totalShortageItems}`
          : undefined,
    },
    {
      key: "execution",
      labelAr: "تقدم التنفيذ والوحدات",
      badge: `${readiness.readyCount}/${readiness.total}`,
    },
    { key: "schedule", labelAr: "الجدولة وقدرة المحطات" },
    {
      key: "events",
      labelAr: "الأحداث والمستندات والطباعة",
      badge: String(workOrder.events.length),
    },
  ];

  return (
    <section
      className={`rounded-2xl border shadow-xs ${cardBg}`}
      data-testid="wo-detail-workspace"
    >
      {/* Top Detail Header */}
      <div
        className={`border-b p-4 sm:p-5 ${
          darkMode ? "border-stone-800" : "border-stone-200"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="font-mono text-lg font-extrabold tracking-tight sm:text-xl"
                data-testid="detail-wo-number"
              >
                {workOrder.workOrderNumber}
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                  WO_STATUS_META[workOrder.status].badgeClass
                }`}
              >
                {WO_STATUS_META[workOrder.status].labelAr}
              </span>
              {workOrder.holdStatus !== "NONE" && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    WO_HOLD_META[workOrder.holdStatus].badgeClass
                  }`}
                >
                  {WO_HOLD_META[workOrder.holdStatus].labelAr}
                </span>
              )}
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  WO_PRIORITY_META[workOrder.priority].badgeClass
                }`}
              >
                أولوية: {WO_PRIORITY_META[workOrder.priority].labelAr}
              </span>
              {workOrder.publishedRulesVersion && (
                <Link
                  href="/rules"
                  data-testid="wo-frozen-rules-badge"
                  className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                >
                  مرجع القواعد:{" "}
                  <span dir="ltr" className="font-mono">
                    {workOrder.publishedRulesVersion}
                  </span>
                </Link>
              )}
              {workOrder.publishedCatalogVersion && (
                <Link
                  href="/catalog-studio"
                  data-testid="wo-frozen-catalog-badge"
                  className="rounded-full border border-[#D19A5E]/50 bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-bold text-[#99612B] hover:bg-[#F2EDE6] dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  الكتالوج:{" "}
                  <span dir="ltr" className="font-mono">
                    {workOrder.publishedCatalogVersion}
                  </span>
                </Link>
              )}
              <Link
                href={`/workflow?orderId=${encodeURIComponent(workOrder.commercialOrderCode)}`}
                data-testid="wo-open-workflow-link"
                className="rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
              >
                فتح في سير العمل (25)
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
              <span>
                الطلب التجاري:{" "}
                <strong className="font-mono text-stone-800 dark:text-stone-200">
                  {workOrder.commercialOrderCode}
                </strong>
              </span>
              <span>
                العميل:{" "}
                <strong className="text-stone-800 dark:text-stone-200">
                  {workOrder.customerName}
                </strong>
              </span>
              <span>المشروع: {workOrder.projectName}</span>
              <span>
                الموعد المستهدف:{" "}
                <strong className="font-mono">
                  {formatRiyadhDate(workOrder.plannedCompletionAt)}
                </strong>
              </span>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Fast Path 1: Reserve Materials directly from header when PLANNED/DRAFT */}
            {perms.canPlan &&
              (workOrder.status === "DRAFT" || workOrder.status === "PLANNED") &&
              workOrder.materialRequirements.some(
                (m) => m.reservedQty + m.issuedQty < m.requiredQty
              ) && (
                <button
                  type="button"
                  disabled={busy}
                  data-testid="quick-reserve-materials-btn"
                  onClick={() =>
                    onAction({
                      action: "RESERVE_MATERIALS",
                      role,
                      workOrderId: workOrder.id,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#B87A3D] px-3 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#99612B] disabled:opacity-50"
                >
                  <Package className="h-3.5 w-3.5" />
                  حجز المواد المطلوبة
                </button>
              )}

            {/* Fast Path 2: Release directly from header once 10-point Release Gate passes */}
            {perms.canRelease &&
              releaseGate.canRelease &&
              (workOrder.status === "PLANNED" ||
                workOrder.status === "READY_TO_RELEASE" ||
                workOrder.status === "DRAFT") && (
                <button
                  type="button"
                  disabled={busy}
                  data-testid="quick-release-wo-btn"
                  onClick={() => {
                    setGateBatchScope(null);
                    setShowReleaseModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#0a553d] disabled:opacity-50"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  إطلاق أمر التشغيل للإنتاج
                </button>
              )}

            {(workOrder.status === "RELEASED" ||
              workOrder.status === "IN_PROGRESS" ||
              workOrder.status === "PRODUCTION_COMPLETE") && (
              <Link
                href={`/production-board?orderId=${encodeURIComponent(workOrder.commercialOrderCode)}`}
                data-testid="open-wo-production-board-link"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:text-emerald-300"
              >
                <Gauge className="h-3.5 w-3.5" />
                لوحة الإنتاج (10)
              </Link>
            )}

            <Link
              href={`/orders/${encodeURIComponent(workOrder.commercialOrderCode)}`}
              data-testid="open-wo-order-detail-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
            >
              <FileText className="h-3.5 w-3.5 text-[#B87A3D]" />
              تفاصيل الطلب (06)
            </Link>
            <button
              type="button"
              onClick={onOpenPrint}
              data-testid="open-print-card-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة البطاقة
            </button>
            <Link
              href={buildDocumentsCenterUrl({
                orderId: workOrder.commercialOrderCode,
                doc: "work_order",
              })}
              data-testid="open-wo-documents-center-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0E6B4E]/50 bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E] hover:text-white dark:text-emerald-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              مركز المستندات (09)
            </Link>
            <Link
              href={buildDocumentsCenterUrl({
                orderId: workOrder.commercialOrderCode,
                doc: "qr_labels",
              })}
              data-testid="open-wo-qr-labels-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-3 py-1.5 text-xs font-bold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
            >
              <QrCode className="h-3.5 w-3.5" />
              ملصقات QR
            </Link>
            {(workOrder.status === "RELEASED" ||
              workOrder.status === "IN_PROGRESS" ||
              workOrder.status === "CLOSED") && (
              <Link
                href={`/track?code=${encodeURIComponent(workOrder.commercialOrderCode)}`}
                data-testid="open-wo-live-track-link"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                تتبع الإنتاج الحي (MES)
              </Link>
            )}
            <button
              type="button"
              onClick={() => onExportSingleJson(workOrder)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>

            {perms.canHoldResume &&
              workOrder.status !== "CLOSED" &&
              workOrder.status !== "CANCELLED" && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setHoldDoorCodes(
                        workOrder.units[0] ? [workOrder.units[0].doorCode] : []
                      );
                      setShowHoldModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    إيقاف
                  </button>
                  {workOrder.holdStatus !== "NONE" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setShowResumeModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      استئناف
                    </button>
                  )}
                </>
              )}

            {perms.canCompleteAndClose &&
              workOrder.status === "IN_PROGRESS" &&
              completionCheck.eligible && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction({
                      action: "MARK_PRODUCTION_COMPLETE",
                      role,
                      workOrderId: workOrder.id,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0a553d] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  اعتماد اكتمال الإنتاج
                </button>
              )}

            {perms.canCompleteAndClose &&
              workOrder.status === "PRODUCTION_COMPLETE" && (
                <button
                  type="button"
                  disabled={busy || !closureCheck.eligible}
                  title={
                    closureCheck.eligible
                      ? "إغلاق أمر التشغيل إدارياً"
                      : closureCheck.reasonsAr.join(" — ")
                  }
                  onClick={() =>
                    onAction({
                      action: "CLOSE_WORK_ORDER",
                      role,
                      workOrderId: workOrder.id,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#171412] px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-40"
                >
                  <Lock className="h-3.5 w-3.5" />
                  إغلاق أمر التشغيل
                </button>
              )}

            {perms.canCancel &&
              workOrder.status !== "CLOSED" &&
              workOrder.status !== "CANCELLED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCancelModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  إلغاء
                </button>
              )}
          </div>
        </div>

        {/* Unit Readiness Bar + Hold / Commercial Separation Notices */}
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          <div className={`rounded-xl border p-3 ${subCardBg}`}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">نسبة جاهزية الوحدات (بعد فحص الجودة)</span>
              <span
                className="font-mono font-extrabold text-[#0E6B4E]"
                data-testid="detail-readiness-pct"
              >
                {readiness.readyCount} / {readiness.total} ({readiness.readinessPct}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
              <div
                className="h-full rounded-full bg-[#0E6B4E] transition-all"
                style={{ width: `${readiness.readinessPct}%` }}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-stone-500">
              <span>قيد التنفيذ: {readiness.inProgressCount}</span>
              <span>· منتظر: {readiness.waitingCount}</span>
              {readiness.heldCount > 0 && (
                <span className="font-semibold text-amber-700">
                  · موقوف: {readiness.heldCount}
                </span>
              )}
              {readiness.reworkCount > 0 && (
                <span className="font-semibold text-rose-700">
                  · إعادة عمل: {readiness.reworkCount}
                </span>
              )}
            </div>
          </div>

          {workOrder.holdReasonSummary && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-950">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                <span>تنبيه إيقاف نشط ({WO_HOLD_META[workOrder.holdStatus].labelAr})</span>
              </div>
              <p className="mt-1 leading-relaxed">{workOrder.holdReasonSummary}</p>
            </div>
          )}

          {catalogOrder && catalogOrder.unpaidBalanceHalala > 0 && (
            <div className="rounded-xl border border-teal-300 bg-teal-50/90 p-3 text-xs text-teal-950">
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
                <span>فصل اكتمال الإنتاج عن التحصيل المالي</span>
              </div>
              <p className="mt-1 leading-relaxed">
                {catalogOrder.deliveryHoldReason ??
                  `يوجد رصيد تجاري غير مسدد (${(
                    catalogOrder.unpaidBalanceHalala / 100
                  ).toLocaleString("en-US")} ر.س) يحجز التسليم التجاري فقط، ولا يمنع اكتمال الإنتاج أو إغلاق أمر التشغيل.`}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 5 Tabs Bar (Unified Single-Row SindeanTabsBar) */}
      <div className="border-b border-[#EAE2D6] bg-[#FAF8F5]/70 px-4 py-2.5 dark:border-stone-800 dark:bg-stone-950/40">
        <SindeanTabsBar
          ariaLabel="أقسام تفاصيل أمر التشغيل"
          variant="charcoal"
          activeKey={activeTab}
          onChange={onTabChange}
          items={tabs.map((t) => ({
            key: t.key,
            label: t.labelAr,
            badge: t.badge,
            badgeTone: t.key === "materials" ? "danger" : "neutral",
            testId: `wo-tab-${t.key}`,
          }))}
        />
      </div>

      {/* TAB CONTENT */}
      <div className="p-4 sm:p-5">
        {/* ================================================================ */}
        {/* TAB 1: PLANNING, BATCHES & 10-POINT RELEASE GATE                  */}
        {/* ================================================================ */}
        {activeTab === "plan" && (
          <div className="grid gap-5 xl:grid-cols-12">
            {/* Left column: Plan Form + Batches */}
            <div className="space-y-5 xl:col-span-5">
              <div className={`rounded-xl border p-4 ${subCardBg}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">تخطيط الأمر والجدول المعتمد</h3>
                  <span className="font-mono text-[11px] text-stone-500">
                    REV-{workOrder.revisionNumber}
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                      الأولوية
                    </label>
                    <select
                      disabled={!perms.canPlan || workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"}
                      value={editPriority}
                      onChange={(e) =>
                        setEditPriority(e.target.value as WorkOrderPriority)
                      }
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    >
                      <option value="urgent">عاجل</option>
                      <option value="high">مرتفع</option>
                      <option value="normal">عادي</option>
                      <option value="low">منخفض</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                      مسؤول الإنتاج
                    </label>
                    <input
                      type="text"
                      disabled={!perms.canPlan || workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"}
                      value={editManager}
                      onChange={(e) => setEditManager(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                      تاريخ البدء المستهدف
                    </label>
                    <input
                      type="date"
                      disabled={!perms.canPlan || workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"}
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                      تاريخ الإنجاز المستهدف
                    </label>
                    <input
                      type="date"
                      disabled={!perms.canPlan || workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"}
                      value={editEnd}
                      onChange={(e) => setEditEnd(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-stone-500">
                      ملاحظات التخطيط والتشغيل
                    </label>
                    <textarea
                      rows={2}
                      disabled={!perms.canPlan || workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>
                </div>
                {perms.canPlan &&
                  workOrder.status !== "CLOSED" &&
                  workOrder.status !== "CANCELLED" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAction({
                            action: "UPDATE_PLAN",
                            role,
                            workOrderId: workOrder.id,
                            priority: editPriority,
                            plannedStartAt: new Date(`${editStart}T08:00:00Z`).toISOString(),
                            plannedCompletionAt: new Date(`${editEnd}T17:00:00Z`).toISOString(),
                            productionManagerName: editManager,
                            notes: editNotes,
                            promoteToPlanned: workOrder.status === "DRAFT",
                          })
                        }
                        className="rounded-lg bg-[#171412] px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
                      >
                        حفظ تعديلات الخطة
                      </button>
                      <span className="text-[11px] text-stone-500">
                        تعديل الخطة لا يغير مواقع الأبواب الفعلية.
                      </span>
                    </div>
                  )}
              </div>

              {/* Batches Management */}
              <div className={`rounded-xl border p-4 ${subCardBg}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Layers className="h-4 w-4 text-[#B87A3D]" />
                    <span>الدفعات الإنتاجية ({workOrder.batches.length})</span>
                  </div>
                  {perms.canPlan &&
                    workOrder.units.length >= 2 &&
                    workOrder.status !== "CLOSED" &&
                    workOrder.status !== "CANCELLED" && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <input
                          type="number"
                          min={1}
                          max={workOrder.units.length - 1}
                          value={splitCount}
                          onChange={(e) =>
                            setSplitCount(
                              Math.max(
                                1,
                                Math.min(
                                  workOrder.units.length - 1,
                                  Number(e.target.value) || 1
                                )
                              )
                            )
                          }
                          className="w-14 rounded-md border border-stone-300 bg-white px-1.5 py-1 text-center font-mono text-xs text-[#171412]"
                          aria-label="عدد أبواب الدفعة الأولى"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onAction({
                              action: "SPLIT_BATCH",
                              role,
                              workOrderId: workOrder.id,
                              batch1Count: splitCount,
                            })
                          }
                          className="rounded-md border border-[#B87A3D] px-2.5 py-1 text-[11px] font-bold text-[#99612B] hover:bg-[#B87A3D]/10"
                        >
                          تقسيم إلى دفعتين
                        </button>
                      </div>
                    )}
                </div>

                {workOrder.batches.length === 0 ? (
                  <p className="mt-2.5 text-xs text-stone-500">
                    لا توجد دفعات منفصلة حالياً — يعمل الأمر كدفعة موحدة ({workOrder.units.length} باب).
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {workOrder.batches.map((b) => {
                      const batchGate = evaluateReleaseGate({
                        workOrder,
                        catalogOrder,
                        allWorkOrders,
                        warehouseStock,
                        role,
                        batchCode: b.batchCode,
                        targetDoorCodes: b.unitCodes,
                      });
                      const isReleasedBatch = b.status === "RELEASED" || b.status === "IN_PROGRESS" || b.status === "COMPLETE";
                      return (
                        <div
                          key={b.id}
                          className={`rounded-lg border p-3 text-xs ${
                            darkMode
                              ? "border-stone-700 bg-stone-950/60"
                              : "border-stone-200 bg-white"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold">{b.batchCode}</span>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700">
                                {b.unitCodes.length} باب
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  b.holdStatus !== "NONE"
                                    ? "border-amber-300 bg-amber-50 text-amber-900"
                                    : isReleasedBatch
                                      ? "border-indigo-300 bg-indigo-50 text-indigo-900"
                                      : "border-sky-300 bg-sky-50 text-sky-900"
                                }`}
                              >
                                {b.holdStatus !== "NONE"
                                  ? "موقوفة"
                                  : isReleasedBatch
                                    ? "مُطلقة"
                                    : "مخططة"}
                              </span>
                            </div>
                          </div>
                          {b.notes && (
                            <p className="mt-1 text-[11px] text-stone-500">{b.notes}</p>
                          )}
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setGateBatchScope(b.batchCode)}
                              className="text-[11px] font-semibold text-[#99612B] underline-offset-2 hover:underline"
                            >
                              فحص بوابة الإطلاق لهذه الدفعة
                            </button>
                            {!isReleasedBatch && batchGate.canRelease && perms.canRelease && (
                              <button
                                type="button"
                                disabled={busy}
                                data-testid={`partial-release-${b.batchCode}`}
                                onClick={() => {
                                  setGateBatchScope(b.batchCode);
                                  setShowReleaseModal(true);
                                }}
                                className="rounded-md bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0a553d]"
                              >
                                إطلاق جزئي مؤهل ({b.unitCodes.length} باب)
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right column: 10-Point Manufacturing Release Gate */}
            <div className="xl:col-span-7">
              <div
                className={`rounded-xl border p-4 ${subCardBg}`}
                data-testid="release-gate-panel"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <ClipboardCheck className="h-4 w-4 text-[#0E6B4E]" />
                      <span>بوابة الإطلاق للإنتاج — 10 شروط تحقق إلزامية</span>
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500">
                      لا يُسمح بالإطلاق إلا عند استيفاء الشروط العشرة بالكامل، والإطلاق يدخل
                      الوحدات طابور التلبيس فقط دون بدء تلقائي ودون خصم مخزون.
                    </p>
                  </div>

                  {/* Scope Selector */}
                  {workOrder.batches.length > 0 && (
                    <select
                      value={effectiveBatchScope ?? ""}
                      onChange={(e) =>
                        setGateBatchScope(e.target.value || null)
                      }
                      aria-label="نطاق فحص بوابة الإطلاق"
                      className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171412] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    >
                      <option value="">
                        كامل الأمر ({workOrder.units.length} باب)
                      </option>
                      {workOrder.batches.map((b) => (
                        <option key={b.id} value={b.batchCode}>
                          الدفعة {b.batchCode} ({b.unitCodes.length} باب)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Summary Banner + Release Button */}
                <div
                  className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                    releaseGate.canRelease
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-rose-300 bg-rose-50 text-rose-950"
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-xs">
                    {releaseGate.canRelease ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                    ) : (
                      <ShieldAlert className="h-5 w-5 shrink-0 text-rose-700" />
                    )}
                    <div>
                      <div className="font-bold">
                        {releaseGate.canRelease
                          ? `جميع الشروط العشرة مستوفاة — مؤهل لإطلاق ${releaseGate.targetDoorCodes.length} باباً`
                          : `الإطلاق محجوب (${releaseGate.blockingCount} شرط مانع)`}
                      </div>
                      <div className="text-[11px] opacity-85">
                        النطاق الحالي:{" "}
                        <span className="font-mono font-semibold">
                          {effectiveBatchScope ?? workOrder.workOrderNumber}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy || !releaseGate.canRelease}
                    data-testid="trigger-release-btn"
                    onClick={() => setShowReleaseModal(true)}
                    className="rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0a553d] disabled:cursor-not-allowed disabled:bg-stone-400"
                  >
                    {effectiveBatchScope
                      ? `إطلاق الدفعة ${effectiveBatchScope}`
                      : "إطلاق أمر التشغيل للإنتاج"}
                  </button>
                </div>

                {/* 10 Checks Grid */}
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {releaseGate.checks.map((chk) => {
                    const isPass = chk.status === "PASS";
                    return (
                      <div
                        key={chk.code}
                        data-testid={`gate-check-${chk.code}`}
                        className={`rounded-lg border p-3 text-xs ${
                          isPass
                            ? darkMode
                              ? "border-emerald-900/70 bg-emerald-950/20 text-emerald-200"
                              : "border-emerald-200 bg-white text-stone-800"
                            : darkMode
                              ? "border-rose-900 bg-rose-950/30 text-rose-200"
                              : "border-rose-300 bg-rose-50/80 text-rose-950"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold">
                            {chk.index}. {chk.titleAr}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                              isPass
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-200 text-rose-900"
                            }`}
                          >
                            {isPass ? "مستوفٍ" : "مانع"}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed opacity-85">
                          {chk.explanationAr}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: MATERIALS READINESS, RESERVATION VS PHYSICAL ISSUE         */}
        {/* ================================================================ */}
        {activeTab === "materials" && (
          <div className="space-y-5">
            {/* Material Readiness Summary & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-stone-900/60">
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <Package className="h-4 w-4 text-[#B87A3D]" />
                  <span>
                    تقييم جاهزية المواد:{" "}
                    {matReadiness.overallStatus === "COMPLETE"
                      ? "تغطية كاملة"
                      : matReadiness.overallStatus === "PARTIAL"
                        ? `نقص في ${matReadiness.totalShortageItems} بند (يمكن تغطية حتى ${matReadiness.maxCoverableDoors} باباً بإطلاق جزئي)`
                        : "نقص مواد مانع للإطلاق"}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  التوريد القادم يُعرض للمعلومة فقط ولا يُحتسب ضمن الرصيد المتاح قبل الاستلام الفعلي.
                  كما أن الحجز يخصص الكمية دون خصم الرصيد الفعلي، بينما ينفذ «مسؤول المستودع»
                  حركة الصرف الفعلي حصراً.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(perms.canPlan || perms.canRequestIssue) &&
                  workOrder.status !== "CLOSED" &&
                  workOrder.status !== "CANCELLED" && (
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="reserve-materials-btn"
                      onClick={() =>
                        onAction({
                          action: "RESERVE_MATERIALS",
                          role,
                          workOrderId: workOrder.id,
                        })
                      }
                      className="rounded-lg border border-sky-400 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-950 hover:bg-sky-100 disabled:opacity-50"
                    >
                      تأكيد الحجز المخزني (دون خصم)
                    </button>
                  )}

                {perms.canRequestIssue &&
                  workOrder.status !== "CLOSED" &&
                  workOrder.status !== "CANCELLED" && (
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="request-issue-btn"
                      onClick={() =>
                        onAction({
                          action: "REQUEST_MATERIAL_ISSUE",
                          role,
                          workOrderId: workOrder.id,
                        })
                      }
                      className="rounded-lg bg-[#171412] px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      إنشاء طلب صرف مواد
                    </button>
                  )}
              </div>
            </div>

            {/* Materials Table */}
            <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
              <table className="w-full text-right text-xs">
                <thead className="bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300">
                  <tr>
                    <th className="px-3 py-2.5">المادة والسياسة</th>
                    <th className="px-3 py-2.5">المطلوب</th>
                    <th className="px-3 py-2.5">الرصيد الفعلي</th>
                    <th className="px-3 py-2.5">المحجوز للأمر</th>
                    <th className="px-3 py-2.5">المصروف فعلياً</th>
                    <th className="px-3 py-2.5">المتاح لهذا الأمر</th>
                    <th className="px-3 py-2.5">التوريد القادم (غير مستلم)</th>
                    <th className="px-3 py-2.5">العجز</th>
                    <th className="px-3 py-2.5">التقييم والتوصية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {matReadiness.rows.map((row) => (
                    <tr key={row.requirement.id} className="align-top">
                      <td className="px-3 py-3">
                        <div className="font-bold">{row.requirement.materialNameAr}</div>
                        <div className="font-mono text-[10px] text-stone-500">
                          {row.requirement.materialCode} · {row.requirement.wastePolicyAr}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono font-bold">
                        {row.requirement.requiredQty} {row.requirement.unitAr}
                      </td>
                      <td className="px-3 py-3 font-mono">{row.onHandQty}</td>
                      <td className="px-3 py-3 font-mono text-sky-700 dark:text-sky-400">
                        {row.requirement.reservedQty}
                      </td>
                      <td className="px-3 py-3 font-mono font-bold text-[#0E6B4E]">
                        {row.requirement.issuedQty}
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold">
                        {row.availableForIssueQty}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-stone-500">
                        {row.incomingQty > 0 ? (
                          <div>
                            <span className="font-mono font-bold text-amber-700">
                              +{row.incomingQty} {row.requirement.unitAr}
                            </span>
                            <div className="text-[10px]">{row.incomingEta}</div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono font-extrabold">
                        {row.shortageQty > 0 ? (
                          <span
                            className="rounded-md bg-rose-100 px-2 py-0.5 text-rose-800"
                            data-testid={`shortage-${row.requirement.materialCode}`}
                          >
                            نقص {row.shortageQty}
                          </span>
                        ) : (
                          <span className="text-emerald-700">0</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-[11px]">
                        <div className="font-semibold">{row.impactNoteAr}</div>
                        <div className="mt-0.5 text-stone-500">
                          {row.suggestedActionAr}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Material Issue Orders (Warehouse-gated physical deduction) */}
            <div className={`rounded-xl border p-4 ${subCardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">
                  أوامر صرف المواد الموثقة ({workOrder.issueOrders.length})
                </h3>
                <span className="text-[11px] text-stone-500">
                  تنفيذ الصرف الفعلي محصور بدور «مسؤول المستودع» لمنع الصرف المزدوج
                </span>
              </div>

              {workOrder.issueOrders.length === 0 ? (
                <p className="mt-2.5 text-xs text-stone-500">
                  لم يتم إنشاء أي أمر صرف مواد لهذا الأمر بعد.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {workOrder.issueOrders.map((io) => (
                    <div
                      key={io.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-xs ${
                        darkMode
                          ? "border-stone-700 bg-stone-950/60"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold">{io.issueNumber}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              io.status === "EXECUTED"
                                ? "bg-emerald-100 text-emerald-900"
                                : io.status === "CANCELLED"
                                  ? "bg-rose-100 text-rose-900"
                                  : "bg-amber-100 text-amber-950"
                            }`}
                          >
                            {io.status === "EXECUTED"
                              ? "مُنفّذ فعلياً"
                              : io.status === "CANCELLED"
                                ? "ملغى"
                                : "معتمد بانتظار صرف المستودع"}
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-500">
                          طلب بواسطة: {io.createdBy}
                          {io.executedBy &&
                            ` · نُفذ بواسطة: ${io.executedBy} (${formatRiyadhDateTime(
                              io.executedAt
                            )})`}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {io.lines.map((ln) => (
                            <span
                              key={ln.materialCode}
                              className="rounded border border-stone-200 bg-stone-50 px-2 py-0.5 font-mono text-[10px] text-stone-700"
                            >
                              {ln.materialNameAr}: {ln.requestedQty} {ln.unitAr}
                            </span>
                          ))}
                        </div>
                      </div>

                      {io.status !== "EXECUTED" && io.status !== "CANCELLED" && (
                        <button
                          type="button"
                          disabled={busy || !perms.canExecuteIssue}
                          data-testid={`execute-issue-${io.issueNumber}`}
                          title={
                            perms.canExecuteIssue
                              ? "تنفيذ الصرف الفعلي وخصم الرصيد من المستودع"
                              : "بدّل الدور إلى «مسؤول المستودع» لتنفيذ الصرف الفعلي"
                          }
                          onClick={() =>
                            onAction({
                              action: "EXECUTE_MATERIAL_ISSUE",
                              role,
                              workOrderId: workOrder.id,
                              issueId: io.id,
                            })
                          }
                          className="rounded-lg bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0a553d] disabled:cursor-not-allowed disabled:bg-stone-400"
                        >
                          {perms.canExecuteIssue
                            ? "تنفيذ الصرف الفعلي (خصم المستودع)"
                            : "مقفل — يتطلب مسؤول المستودع"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: EXECUTION PROGRESS, 5 STATIONS FLOW & DOOR UNITS           */}
        {/* ================================================================ */}
        {activeTab === "execution" && (
          <div className="space-y-5">
            {/* 5-Station + QC Visual Flow */}
            <div className={`rounded-xl border p-4 ${subCardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold">
                  توزيع وحدات الأمر على المحطات الخمس وبوابة الجودة النهائية
                </span>
                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-400">
                  إتمام التغليف لا يعني الجاهزية قبل اجتياز فحص الجودة النهائي
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {[
                  { code: "QUEUE", label: "الطابور" },
                  ...PRODUCTION_STATIONS_5.map((s) => ({
                    code: s.code,
                    label: `${s.stepNumber}. ${s.titleAr}`,
                  })),
                  { code: "QUALITY_CHECK", label: "فحص الجودة" },
                  { code: "FINISHED", label: "جاهز بعد الجودة" },
                ].map((node) => {
                  const count = stationCounts[node.code] ?? 0;
                  const isFinished = node.code === "FINISHED";
                  return (
                    <div
                      key={node.code}
                      className={`rounded-lg border p-2.5 text-center ${
                        isFinished
                          ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                          : count > 0
                            ? "border-[#B87A3D]/60 bg-white text-[#171412] dark:bg-stone-900 dark:text-stone-100"
                            : "border-stone-200 bg-stone-50/70 text-stone-400 dark:border-stone-800 dark:bg-stone-950/50"
                      }`}
                    >
                      <div className="text-[11px] font-semibold">{node.label}</div>
                      <div className="mt-1 font-mono text-lg font-extrabold">
                        {count}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Unit Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: "all", label: `الكل (${workOrder.units.length})` },
                  { id: "ready", label: `جاهز بعد الجودة (${readiness.readyCount})` },
                  {
                    id: "in_progress",
                    label: `قيد التنفيذ (${readiness.inProgressCount})`,
                  },
                  { id: "waiting_qc", label: "تغليف / بانتظار الجودة" },
                  { id: "held", label: `موقوف (${readiness.heldCount})` },
                  { id: "rework", label: `إعادة عمل (${readiness.reworkCount})` },
                  {
                    id: "revision",
                    label: `متأثر بمراجعة (${
                      workOrder.units.filter((u) => Boolean(u.pendingRevisionImpact))
                        .length
                    })`,
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setUnitFilter(pill.id)}
                  className={`rounded-full border px-3 py-1 font-semibold transition ${
                    unitFilter === pill.id
                      ? "border-[#171412] bg-[#171412] text-white"
                      : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Door Unit Cards Grid */}
            <div className="grid gap-3 md:grid-cols-2">
              {filteredUnits.map((u) => {
                const ready = isUnitReadyAfterQc(u);
                const isStarted =
                  u.productionState === "IN_PROGRESS" ||
                  u.productionState === "COMPLETED";

                return (
                  <div
                    key={u.id}
                    data-testid={`unit-card-${u.doorCode}`}
                    className={`rounded-xl border p-3.5 text-xs transition ${
                      u.isRework
                        ? "border-rose-300 bg-rose-50/50 dark:border-rose-900 dark:bg-rose-950/20"
                        : u.pendingRevisionImpact
                          ? "border-amber-400 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/20"
                          : ready
                            ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20"
                            : darkMode
                              ? "border-stone-800 bg-stone-900/50"
                              : "border-stone-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <DoorMiniPreview
                        modelCode={u.modelCode}
                        colorCode={u.colorCode}
                        size="md"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-sm font-extrabold">
                              {u.doorCode}
                            </span>
                            {u.batchCode && (
                              <span className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-stone-700">
                                {u.batchCode.split("-").pop()}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspectSpecUnit(u)}
                            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                          >
                            <Lock className="h-2.5 w-2.5" />
                            لقطة {u.approvedSpecRevision}
                          </button>
                        </div>

                        <div className="text-[11px] text-stone-600 dark:text-stone-300">
                          {u.modelCode} · {u.colorNameAr} ·{" "}
                          <span className="font-mono">
                            {u.widthMm}×{u.heightMm} مم
                          </span>
                        </div>

                        {/* Status Badges */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-800">
                            {STATION_LABEL_MAP[u.currentStation]}
                          </span>
                          {ready ? (
                            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              جاهز بعد الجودة
                            </span>
                          ) : u.currentStation === "QUALITY_CHECK" ? (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                              مغلّف — بانتظار فحص الجودة (غير جاهز بعد)
                            </span>
                          ) : null}
                          {u.isHeld && (
                            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                              موقوف
                            </span>
                          )}
                          {u.isRework && (
                            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              إعادة عمل
                            </span>
                          )}
                        </div>

                        {u.reworkReason && (
                          <div className="rounded-lg border border-rose-200 bg-rose-100/70 p-2 text-[11px] text-rose-950">
                            <Wrench className="ml-1 inline h-3 w-3" />
                            {u.reworkReason}
                          </div>
                        )}

                        {u.holdReason && (
                          <div className="rounded-lg border border-amber-200 bg-amber-100/70 p-2 text-[11px] text-amber-950">
                            سبب الإيقاف: {u.holdReason}
                          </div>
                        )}

                        {/* Pending Revision Impact Handler (ORD-2026-0052) */}
                        {u.pendingRevisionImpact && (
                          <div className="rounded-lg border border-amber-400 bg-amber-100/80 p-2.5 text-[11px] text-amber-950 space-y-2">
                            <div className="font-bold">
                              أثر مراجعة مواصفات: {u.pendingRevisionImpact}
                            </div>
                            <div className="text-[10px]">
                              {isStarted
                                ? "هذه الوحدة بدأ تصنيعهـا بالفعل — يُمنع استبدال مواصفاتها التاريخية تلقائياً! اختر إجراءً مضبوطاً:"
                                : "هذه الوحدة لم يبدأ تصنيعها بعد — يمكن تحديث خطتها إلى النسخة المعتمدة R02:"}
                            </div>
                            {(perms.canPlan || perms.canHoldResume) && (
                              <div className="flex flex-wrap gap-1.5">
                                {!isStarted ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    data-testid={`rev-apply-${u.doorCode}`}
                                    onClick={() =>
                                      onAction({
                                        action: "HANDLE_REVISION",
                                        role,
                                        workOrderId: workOrder.id,
                                        doorCode: u.doorCode,
                                        decision: "APPLY_UNSTARTED",
                                      })
                                    }
                                    className="rounded bg-[#0E6B4E] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#0a553d]"
                                  >
                                    تطبيق R02 على الوحدة غير المبدوءة
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      data-testid={`rev-rework-${u.doorCode}`}
                                      onClick={() =>
                                        onAction({
                                          action: "HANDLE_REVISION",
                                          role,
                                          workOrderId: workOrder.id,
                                          doorCode: u.doorCode,
                                          decision: "REWORK_NEW_SPEC",
                                        })
                                      }
                                      className="rounded bg-amber-800 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-amber-900"
                                    >
                                      فتح معالجة / إعادة عمل مضبوطة
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        onAction({
                                          action: "HANDLE_REVISION",
                                          role,
                                          workOrderId: workOrder.id,
                                          doorCode: u.doorCode,
                                          decision: "KEEP_ORIGINAL_SPEC",
                                        })
                                      }
                                      className="rounded border border-stone-400 bg-white px-2.5 py-1 text-[10px] font-bold text-stone-800"
                                    >
                                      الاستمرار على R01 التاريخية
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Shop-Floor & Quality Action Controls */}
                        {workOrder.status !== "CLOSED" &&
                          workOrder.status !== "CANCELLED" &&
                          !ready && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {perms.canSimulateShopFloor &&
                                u.releaseStatus === "RELEASED" &&
                                !u.isHeld &&
                                u.productionState === "QUEUED" && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      onAction({
                                        action: "RECORD_SHOP_FLOOR_EVENT",
                                        role,
                                        workOrderId: workOrder.id,
                                        doorCode: u.doorCode,
                                        eventKind: "START_STATION",
                                      })
                                    }
                                    className="rounded-md bg-[#171412] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-stone-800"
                                  >
                                    بدء التشغيل في {STATION_LABEL_MAP[u.currentStation]}
                                  </button>
                                )}

                              {perms.canSimulateShopFloor &&
                                u.releaseStatus === "RELEASED" &&
                                !u.isHeld &&
                                u.productionState === "IN_PROGRESS" &&
                                u.currentStation !== "QUALITY_CHECK" && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      onAction({
                                        action: "RECORD_SHOP_FLOOR_EVENT",
                                        role,
                                        workOrderId: workOrder.id,
                                        doorCode: u.doorCode,
                                        eventKind: "COMPLETE_STATION",
                                      })
                                    }
                                    className="rounded-md border border-[#171412] px-2.5 py-1 text-[10px] font-bold hover:bg-stone-100 dark:border-stone-500 dark:hover:bg-stone-800"
                                  >
                                    إتمام {STATION_LABEL_MAP[u.currentStation]} ← المحطة التالية
                                  </button>
                                )}

                              {perms.canRecordQuality &&
                                u.releaseStatus === "RELEASED" &&
                                !u.isHeld &&
                                (u.currentStation === "QUALITY_CHECK" ||
                                  u.isRework) && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        onAction({
                                          action: "RECORD_SHOP_FLOOR_EVENT",
                                          role,
                                          workOrderId: workOrder.id,
                                          doorCode: u.doorCode,
                                          eventKind: "PASS_QUALITY",
                                        })
                                      }
                                      className="rounded-md bg-[#0E6B4E] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#0a553d]"
                                    >
                                      اعتماد اجتياز الجودة (جاهز)
                                    </button>
                                    {!u.isRework && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          onAction({
                                            action: "RECORD_SHOP_FLOOR_EVENT",
                                            role,
                                            workOrderId: workOrder.id,
                                            doorCode: u.doorCode,
                                            eventKind: "RECORD_REWORK",
                                            reworkReason:
                                              "ملاحظة تشطيب في فحص الجودة النهائي — أعيد للتلبيس.",
                                            reworkStation: "CLADDING",
                                          })
                                        }
                                        className="rounded-md border border-rose-400 bg-rose-50 px-2.5 py-1 text-[10px] font-bold text-rose-900"
                                      >
                                        تسجيل إعادة عمل
                                      </button>
                                    )}
                                  </>
                                )}
                            </div>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 4: SCHEDULING & 5-STATION CAPACITY ESTIMATION                 */}
        {/* ================================================================ */}
        {activeTab === "schedule" && (
          <div className="space-y-5">
            {/* Explicit Non-Guarantee Disclaimer Banner */}
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <Gauge className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <div className="font-bold">
                  تقدير مبدئي لعبء المحطات، وليس موعد إنجاز مضموناً
                </div>
                <p className="mt-0.5">
                  تُحسب الأزمنة أدناه من متوسط التشغيل المرجعي لكل محطة، وتُميّز بوضوح بين{" "}
                  <strong>التعارض التخطيطي</strong> (إشغال نظري &gt; 90% من الوردية) و
                  <strong>التأخر التشغيلي الفعلي</strong> المسجل من أرضية المصنع.
                </p>
              </div>
            </div>

            {/* Work Order Theoretical Estimate Breakdown */}
            <div className={`rounded-xl border p-4 ${subCardBg}`}>
              <h3 className="text-sm font-bold">
                العبء النظري المرجعي لهذا الأمر ({workOrder.workOrderNumber} —{" "}
                {workOrder.units.length} باب)
              </h3>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-5">
                {PRODUCTION_STATIONS_5.map((st) => {
                  const totalMin = workOrder.units.length * st.minutesPerDoorRef;
                  return (
                    <div
                      key={st.code}
                      className={`rounded-lg border p-3 text-center ${
                        darkMode
                          ? "border-stone-700 bg-stone-950/60"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="text-[11px] font-bold">
                        {st.stepNumber}. {st.titleAr}
                      </div>
                      <div className="mt-1 font-mono text-lg font-extrabold text-[#99612B]">
                        {totalMin} د
                      </div>
                      <div className="text-[10px] text-stone-500">
                        {workOrder.units.length} × {st.minutesPerDoorRef} دقيقة
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Factory-Wide 5-Station Theoretical Load Chart */}
            <div className={`rounded-xl border p-4 ${subCardBg}`}>
              <h3 className="text-sm font-bold">
                إجمالي العبء النظري على محطات المصنع الخمس (جميع أوامر التشغيل المفتوحة)
              </h3>
              <div className="mt-4 space-y-3.5">
                {stationCapacity.map((sc) => {
                  const clamped = Math.min(100, sc.occupancyPct);
                  return (
                    <div key={sc.stationCode} className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold">
                          <span>
                            {sc.stepNumber}. {sc.titleAr}
                          </span>
                          {sc.isPlanningConflict ? (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                              تعارض تخطيطي (&gt;90%)
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              ضمن السعة التخطيطية
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-stone-600 dark:text-stone-300">
                          {sc.theoreticalLoadMinutes} / {sc.dailyShiftCapacityMinutes} د (
                          <strong>{sc.occupancyPct}%</strong>) · نشط: {sc.activeDoors} ·
                          منتظر: {sc.waitingDoors} · منجز: {sc.completedDoors}
                        </div>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            sc.isPlanningConflict
                              ? "bg-rose-600"
                              : sc.occupancyPct > 65
                                ? "bg-amber-500"
                                : "bg-[#0E6B4E]"
                          }`}
                          style={{ width: `${clamped}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 5: IMMUTABLE EVENT TIMELINE, HOLDS, OPERATIONS & LINKS        */}
        {/* ================================================================ */}
        {activeTab === "events" && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Event Timeline */}
            <div className="space-y-4 lg:col-span-7">
              <div className={`rounded-xl border p-4 ${subCardBg}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <History className="h-4 w-4 text-[#B87A3D]" />
                    <span>
                      السجل الزمني للأحداث (Immutable Event Log — {workOrder.events.length})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={buildDocumentsCenterUrl({
                        orderId: workOrder.commercialOrderCode,
                        doc: "material_issue",
                      })}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#0E6B4E] hover:bg-[#0E6B4E] hover:text-white dark:text-emerald-300"
                    >
                      <Package className="h-3.5 w-3.5" />
                      أمر الصرف (09)
                    </Link>
                    <Link
                      href={buildDocumentsCenterUrl({
                        orderId: workOrder.commercialOrderCode,
                        doc: "qr_labels",
                      })}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      ملصقات QR (09)
                    </Link>
                    <button
                      type="button"
                      onClick={onOpenPrint}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#171412] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-stone-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      طباعة بطاقة التشغيل
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {workOrder.events.map((ev) => (
                    <div
                      key={ev.id}
                      className={`relative rounded-lg border p-3 text-xs ${
                        darkMode
                          ? "border-stone-800 bg-stone-950/60"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">{ev.titleAr}</span>
                        <span className="font-mono text-[10px] text-stone-500">
                          {formatRiyadhDateTime(ev.occurredAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                        <span>
                          بواسطة: <strong>{ev.actorName}</strong> ({ev.actorRole})
                        </span>
                        {ev.entityRef && (
                          <span className="font-mono text-[10px]">· {ev.entityRef}</span>
                        )}
                        {ev.beforeState && ev.afterState && (
                          <span className="font-mono text-[10px] text-[#99612B]">
                            ({ev.beforeState} ← {ev.afterState})
                          </span>
                        )}
                      </div>
                      {ev.reasonAr && (
                        <p className="mt-1 text-[11px] text-stone-600 dark:text-stone-400">
                          {ev.reasonAr}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right column: Hold History + Operations + Cross-Screen Links */}
            <div className="space-y-4 lg:col-span-5">
              {/* Hold Records (never deleted!) */}
              <div className={`rounded-xl border p-4 ${subCardBg}`}>
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Clock className="h-4 w-4 text-amber-700" />
                  <span>سجل الإيقاف والاستئناف ({workOrder.holds.length})</span>
                </div>
                {workOrder.holds.length === 0 ? (
                  <p className="mt-2 text-xs text-stone-500">
                    لا توجد سجلات إيقاف مسجلة على هذا الأمر.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    {workOrder.holds.map((h) => (
                      <div
                        key={h.id}
                        className={`rounded-lg border p-2.5 ${
                          h.endedAt
                            ? "border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-950/60"
                            : "border-amber-300 bg-amber-50 text-amber-950"
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span className="font-mono">{h.holdCode}</span>
                          <span>{h.endedAt ? "مغلق / مستأنف" : "مفتوح حالياً"}</span>
                        </div>
                        <p className="mt-1 text-[11px]">{h.descriptionAr}</p>
                        <div className="mt-1 text-[10px] opacity-80">
                          بدأ بواسطة {h.startedBy} ({formatRiyadhDateTime(h.startedAt)})
                          {h.endedAt &&
                            ` · استؤنف بواسطة ${h.endedBy} (${formatRiyadhDateTime(
                              h.endedAt
                            )})`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Shop-Floor Operations Ref */}
              <div className={`rounded-xl border p-4 ${subCardBg}`}>
                <div className="flex items-center gap-2 text-sm font-bold">
                  <FileText className="h-4 w-4 text-[#0E6B4E]" />
                  <span>سجل عمليات المحطات ({workOrder.operations.length})</span>
                </div>
                {workOrder.operations.length === 0 ? (
                  <p className="mt-2 text-xs text-stone-500">
                    لم تُسجل عمليات محطة منفصلة بعد.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    {workOrder.operations.map((op) => (
                      <div
                        key={op.id}
                        className={`rounded-lg border p-2.5 ${
                          darkMode
                            ? "border-stone-800 bg-stone-950/60"
                            : "border-stone-200 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span className="font-mono">
                            {op.doorCode} — {STATION_LABEL_MAP[op.stationCode]}
                          </span>
                          <span className="text-[10px] font-mono">{op.status}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-stone-500">
                          المشغل: {op.operatorName} · {op.notesAr}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cross-screen navigation links */}
              <div className={`rounded-xl border p-4 ${subCardBg}`}>
                <h3 className="text-sm font-bold">الربط المباشر بشاشات منصة سنديان</h3>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  {WO_CROSS_SCREEN_LINKS.map((lnk) => {
                    const resolvedHref =
                      lnk.screenCode === "09-documents"
                        ? buildDocumentsCenterUrl({
                            orderId: workOrder.commercialOrderCode,
                            doc: "work_order",
                          })
                        : lnk.screenCode === "06-order-detail"
                          ? `/orders/${encodeURIComponent(workOrder.commercialOrderCode)}`
                          : lnk.href;
                    return lnk.live && resolvedHref ? (
                      <Link
                        key={lnk.screenCode}
                        href={resolvedHref}
                        className="flex items-center justify-between rounded-lg border border-stone-300 bg-white px-2.5 py-2 font-semibold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      >
                        <span className="truncate">{lnk.labelAr}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-[#B87A3D]" />
                      </Link>
                    ) : (
                      <div
                        key={lnk.screenCode}
                        className="flex items-center justify-between rounded-lg border border-dashed border-stone-300 px-2.5 py-2 text-stone-400 dark:border-stone-800"
                        title={`شاشة ${lnk.screenCode} — في المراحل القادمة`}
                      >
                        <span className="truncate">{lnk.labelAr}</span>
                        <span className="font-mono text-[9px]">{lnk.screenCode}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================== */}
      {/* MODAL: RELEASE CONFIRMATION                                        */}
      {/* ================================================================== */}
      {showReleaseModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">تأكيد إطلاق الإنتاج</h3>
              <button
                type="button"
                onClick={() => setShowReleaseModal(false)}
                className="rounded p-1 hover:bg-stone-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
              أنت على وشك إطلاق{" "}
              <strong className="font-mono">
                {releaseGate.targetDoorCodes.length}
              </strong>{" "}
              وحدة من{" "}
              <strong className="font-mono">
                {effectiveBatchScope ?? workOrder.workOrderNumber}
              </strong>{" "}
              إلى طابور محطة التلبيس (المحطة الأولى).
            </p>
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
              • اجتاز بوابة الإطلاق العشرية بالكامل (10/10).
              <br />• لن تبدأ المحطة الأولى تلقائياً قبل استلام المشغل.
              <br />• لن يُخصم الرصيد الفعلي في المستودع قبل تنفيذ أمر الصرف من مسؤول المستودع.
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReleaseModal(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                data-testid="confirm-release-btn"
                onClick={async () => {
                  const ok = await onAction({
                    action: "RELEASE_WORK_ORDER",
                    role,
                    workOrderId: workOrder.id,
                    batchCode: effectiveBatchScope,
                  });
                  if (ok) setShowReleaseModal(false);
                }}
                className="rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0a553d]"
              >
                تأكيد الإطلاق الآن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: HOLD WORK ORDER (FULL / BATCH / UNITS)                      */}
      {/* ================================================================== */}
      {showHoldModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">توثيق إيقاف أمر التشغيل / وحدات محددة</h3>
              <button
                type="button"
                onClick={() => setShowHoldModal(false)}
                className="rounded p-1 hover:bg-stone-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              {(["FULL", "BATCH", "UNITS"] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  disabled={sc === "BATCH" && workOrder.batches.length === 0}
                  onClick={() => setHoldScope(sc)}
                  className={`rounded-lg border py-2 font-bold disabled:opacity-40 ${
                    holdScope === sc
                      ? "border-[#171412] bg-[#171412] text-white"
                      : "border-stone-300"
                  }`}
                >
                  {sc === "FULL"
                    ? "كامل الأمر"
                    : sc === "BATCH"
                      ? "دفعة محددة"
                      : "أبواب محددة"}
                </button>
              ))}
            </div>

            {holdScope === "BATCH" && workOrder.batches.length > 0 && (
              <select
                value={holdBatchCode}
                onChange={(e) => setHoldBatchCode(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-[#171412]"
              >
                {workOrder.batches.map((b) => (
                  <option key={b.id} value={b.batchCode}>
                    {b.batchCode} ({b.unitCodes.length} باب)
                  </option>
                ))}
              </select>
            )}

            {holdScope === "UNITS" && (
              <div className="max-h-32 overflow-y-auto rounded-lg border border-stone-200 p-2 grid grid-cols-2 gap-1.5 text-xs">
                {workOrder.units.map((u) => (
                  <label key={u.id} className="flex items-center gap-1.5 font-mono">
                    <input
                      type="checkbox"
                      checked={holdDoorCodes.includes(u.doorCode)}
                      onChange={() =>
                        setHoldDoorCodes((prev) =>
                          prev.includes(u.doorCode)
                            ? prev.filter((c) => c !== u.doorCode)
                            : [...prev, u.doorCode]
                        )
                      }
                    />
                    {u.doorCode}
                  </label>
                ))}
              </div>
            )}

            <select
              value={holdReasonCode}
              onChange={(e) => setHoldReasonCode(e.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-[#171412]"
            >
              {HOLD_REASON_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.labelAr}
                </option>
              ))}
            </select>

            <textarea
              rows={2}
              value={holdDesc}
              onChange={(e) => setHoldDesc(e.target.value)}
              placeholder="اكتب وصفاً واضحاً وموثقاً لسبب الإيقاف (إلزامي)..."
              className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-xs"
            />

            <p className="text-[11px] text-stone-500">
              يُحفظ الإيقاف كحالة مستقلة دون مسح حالة الأمر الأساسية أو حذف العمليات الجارية.
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowHoldModal(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={busy || !holdDesc.trim()}
                onClick={async () => {
                  const ok = await onAction({
                    action: "HOLD_WORK_ORDER",
                    role,
                    workOrderId: workOrder.id,
                    scope: holdScope,
                    batchCode: holdScope === "BATCH" ? holdBatchCode : null,
                    doorCodes: holdScope === "UNITS" ? holdDoorCodes : undefined,
                    reasonCode: holdReasonCode,
                    descriptionAr: holdDesc,
                  });
                  if (ok) {
                    setHoldDesc("");
                    setShowHoldModal(false);
                  }
                }}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-40"
              >
                تأكيد الإيقاف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: RESUME WORK ORDER                                           */}
      {/* ================================================================== */}
      {showResumeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-3 ${cardBg}`}>
            <h3 className="text-base font-bold">استئناف التشغيل وتوثيق إنهاء الإيقاف</h3>
            <p className="text-xs text-stone-500">
              سيُغلق سجل الإيقاف المفتوح مع حفظه في التاريخ، ولن يُسمح بالاستئناف إذا بقيت
              مراجعة مواصفات غير محسومة.
            </p>
            <textarea
              rows={2}
              value={resumeNote}
              onChange={(e) => setResumeNote(e.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowResumeModal(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const ok = await onAction({
                    action: "RESUME_WORK_ORDER",
                    role,
                    workOrderId: workOrder.id,
                    resumeNoteAr: resumeNote,
                  });
                  if (ok) setShowResumeModal(false);
                }}
                className="rounded-lg bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
              >
                تأكيد الاستئناف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: CANCEL WORK ORDER                                           */}
      {/* ================================================================== */}
      {showCancelModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-3 ${cardBg}`}>
            <div className="flex items-center gap-2 text-base font-bold text-rose-700">
              <AlertCircle className="h-5 w-5" />
              <span>إلغاء أمر التشغيل {workOrder.workOrderNumber}</span>
            </div>
            {hasStartedOrIssued ? (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 space-y-2">
                <p>
                  <strong>تحذير:</strong> هذا الأمر بدأ تنفيذه أو صُرفت له مواد فعلياً. سيتم
                  الإلغاء بشكل مضبوط مع <strong>حفظ جميع العمليات والمواد المصروفة</strong>{" "}
                  لأغراض التسوية والتدقيق.
                </p>
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={ackCancelStarted}
                    onChange={(e) => setAckCancelStarted(e.target.checked)}
                  />
                  أؤكد فهمي لحفظ سجل العمليات والمصروفات دون حذف.
                </label>
              </div>
            ) : (
              <p className="text-xs text-stone-500">
                سيتم تحرير جميع الحجوزات المخزنية غير المصروفة وإتاحة الأبواب لإعادة التخطيط.
              </p>
            )}
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="اكتب سبب الإلغاء الموثق (إلزامي)..."
              className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  !cancelReason.trim() ||
                  (hasStartedOrIssued && !ackCancelStarted)
                }
                onClick={async () => {
                  const ok = await onAction({
                    action: "CANCEL_WORK_ORDER",
                    role,
                    workOrderId: workOrder.id,
                    reasonAr: cancelReason,
                    acknowledgeStarted: ackCancelStarted,
                  });
                  if (ok) {
                    setCancelReason("");
                    setAckCancelStarted(false);
                    setShowCancelModal(false);
                  }
                }}
                className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                تأكيد الإلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: READ-ONLY APPROVED SPEC SNAPSHOT INSPECTOR                  */}
      {/* ================================================================== */}
      {inspectSpecUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <Lock className="h-4 w-4 text-[#B87A3D]" />
                <span>
                  لقطة المواصفات المعتمدة —{" "}
                  <span className="font-mono">{inspectSpecUnit.doorCode}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectSpecUnit(null)}
                className="rounded p-1 hover:bg-stone-200/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              هذه المواصفات مثبتة للقراءة فقط داخل أوامر التشغيل. لأي تعديل فني معتمد، يرجى
              التوجه إلى شاشة المراجعات <strong className="font-mono">08-revision</strong>.
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <span className="text-stone-500">الموديل: </span>
                <strong className="font-mono">{inspectSpecUnit.modelCode}</strong>
              </div>
              <div>
                <span className="text-stone-500">اللون: </span>
                <strong>{inspectSpecUnit.colorNameAr}</strong>
              </div>
              <div>
                <span className="text-stone-500">المقاس الصافي: </span>
                <strong className="font-mono">
                  {inspectSpecUnit.widthMm} × {inspectSpecUnit.heightMm} مم
                </strong>
              </div>
              <div>
                <span className="text-stone-500">سماكة الجدار: </span>
                <strong className="font-mono">{inspectSpecUnit.wallThicknessMm} مم</strong>
              </div>
              <div>
                <span className="text-stone-500">اتجاه الفتح: </span>
                <strong>{inspectSpecUnit.swingAr}</strong>
              </div>
              <div>
                <span className="text-stone-500">القفل: </span>
                <strong>{inspectSpecUnit.lockAr}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-stone-500">الحلق والبراويز: </span>
                <strong>{inspectSpecUnit.frameAr}</strong>
              </div>
              <div>
                <span className="text-stone-500">نسخة المواصفة: </span>
                <strong className="font-mono text-[#0E6B4E]">
                  {inspectSpecUnit.approvedSpecRevision}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">مرجع المسار: </span>
                <strong className="font-mono">{inspectSpecUnit.routingSnapshotId}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-stone-500">مرجع BOM Snapshot: </span>
                <strong className="font-mono text-[11px]">
                  {inspectSpecUnit.bomSnapshotId}
                </strong>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectSpecUnit(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-4 py-2 text-xs font-bold text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                إغلاق المعاينة
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
