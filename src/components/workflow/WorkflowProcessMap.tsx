"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  Layers,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  WORKFLOW_DEPARTMENT_META,
  WORKFLOW_DEPARTMENTS_ORDER,
  WORKFLOW_ORDER_STATUS_META,
  WORKFLOW_PRIORITY_META,
  WORKFLOW_ROLE_PERMISSIONS,
  WORKFLOW_STAGE_STATUS_META,
  WORKFLOW_TASK_STATUS_META,
} from "@/domain/workflow/config";
import type {
  WorkflowBlockerDto,
  WorkflowDefinitionDto,
  WorkflowDepartmentCode,
  WorkflowInstanceDto,
  WorkflowMajorStageCode,
  WorkflowTaskDto,
} from "@/domain/workflow/types";

interface WorkflowProcessMapProps {
  definition: WorkflowDefinitionDto;
  instances: WorkflowInstanceDto[];
  tasks: WorkflowTaskDto[];
  blockers: WorkflowBlockerDto[];
  selectedOrder: WorkflowInstanceDto | null;
  onSelectOrder: (orderCode: string) => void;
  onOpenTask: (task: WorkflowTaskDto) => void;
  onFilterByDepartment: (dept: WorkflowDepartmentCode) => void;
}

export function WorkflowProcessMap({
  definition,
  instances,
  tasks,
  blockers,
  selectedOrder,
  onSelectOrder,
  onOpenTask,
  onFilterByDepartment,
}: WorkflowProcessMapProps) {
  const [mapMode, setMapMode] = useState<"process_map" | "swimlanes">("process_map");
  const [selectedStageCode, setSelectedStageCode] =
    useState<WorkflowMajorStageCode>(
      selectedOrder?.currentMajorStage ?? "PRODUCTION"
    );
  const [expandedMobileDept, setExpandedMobileDept] =
    useState<WorkflowDepartmentCode | "ALL">("PRODUCTION_WO");

  const selectedStageDef = useMemo(
    () =>
      definition.stages.find((s) => s.stageCode === selectedStageCode) ??
      definition.stages[0]!,
    [definition.stages, selectedStageCode]
  );

  // Per-stage order counts & statuses (for either selected order or factory-wide)
  const stageStats = useMemo(() => {
    const map = new Map<
      WorkflowMajorStageCode,
      {
        orderCount: number;
        openTasksCount: number;
        openBlockersCount: number;
        displayStatus: keyof typeof WORKFLOW_STAGE_STATUS_META;
      }
    >();

    for (const st of definition.stages) {
      const stageOrders = instances.filter(
        (i) =>
          i.currentMajorStage === st.stageCode &&
          i.overallStatus !== "DELIVERED" &&
          i.overallStatus !== "CANCELLED"
      );
      const stageOrderIds = new Set(stageOrders.map((o) => o.workflowInstanceId));
      const stageTasks = tasks.filter(
        (t) =>
          WORKFLOW_TASK_STATUS_META[t.status].isOpen &&
          (t.departmentCode === st.responsibleDepartment ||
            stageOrderIds.has(t.workflowInstanceId))
      );
      const stageBlockers = blockers.filter(
        (b) => b.status !== "RESOLVED" && stageOrderIds.has(b.workflowInstanceId)
      );

      let displayStatus: keyof typeof WORKFLOW_STAGE_STATUS_META = "UPCOMING";
      if (selectedOrder) {
        const orderStage = selectedOrder.stages.find(
          (s) => s.stageCode === st.stageCode
        );
        displayStatus = orderStage?.status ?? "UPCOMING";
      } else if (stageBlockers.length > 0) {
        displayStatus = "STOPPED";
      } else if (stageTasks.some((t) => t.isOverdue)) {
        displayStatus = "DELAYED";
      } else if (stageOrders.length > 0) {
        displayStatus = "CURRENT";
      } else {
        displayStatus = "COMPLETED";
      }

      map.set(st.stageCode, {
        orderCount: stageOrders.length,
        openTasksCount: stageTasks.length,
        openBlockersCount: stageBlockers.length,
        displayStatus,
      });
    }

    return map;
  }, [definition.stages, instances, tasks, blockers, selectedOrder]);

  const stageOrdersList = useMemo(
    () => instances.filter((i) => i.currentMajorStage === selectedStageCode),
    [instances, selectedStageCode]
  );

  // Swimlane grouped open tasks
  const swimlaneData = useMemo(() => {
    return WORKFLOW_DEPARTMENTS_ORDER.map((dept) => {
      const deptTasks = tasks.filter(
        (t) =>
          t.departmentCode === dept &&
          WORKFLOW_TASK_STATUS_META[t.status].isOpen &&
          (!selectedOrder ||
            t.workflowInstanceId === selectedOrder.workflowInstanceId)
      );
      const allDeptOpenTasks = tasks.filter(
        (t) =>
          t.departmentCode === dept &&
          WORKFLOW_TASK_STATUS_META[t.status].isOpen
      );
      return {
        dept,
        meta: WORKFLOW_DEPARTMENT_META[dept],
        tasks: allDeptOpenTasks,
        selectedOrderTaskCount: deptTasks.length,
      };
    });
  }, [tasks, selectedOrder]);

  // SVG node x-positions (RTL flow: Creation on right x=930 -> Delivery on left x=30)
  const svgNodeX: Record<WorkflowMajorStageCode, number> = {
    CREATION: 930,
    REVIEW: 750,
    APPROVAL: 570,
    PRODUCTION: 390,
    QUALITY: 210,
    DELIVERY: 30,
  };

  return (
    <div className="space-y-4">
      {/* Sub-view Switcher: Interactive Process Map vs Department Swimlanes */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D9CB] bg-white p-3 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMapMode("process_map")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
              mapMode === "process_map"
                ? "bg-[#171412] text-white dark:bg-[#B87A3D]"
                : "bg-[#F2EDE6] text-[#171412] hover:bg-[#E6DDD1] dark:bg-stone-800 dark:text-stone-200"
            }`}
          >
            <GitBranch className="h-4 w-4" />
            <span>خريطة سير العمل التفاعلية (6 مراحل + استثناءات)</span>
          </button>
          <button
            type="button"
            onClick={() => setMapMode("swimlanes")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
              mapMode === "swimlanes"
                ? "bg-[#171412] text-white dark:bg-[#B87A3D]"
                : "bg-[#F2EDE6] text-[#171412] hover:bg-[#E6DDD1] dark:bg-stone-800 dark:text-stone-200"
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>مسارات الأقسام المتوازية (Swimlanes — 7 أقسام)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C534B] dark:text-stone-400">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 dark:border-stone-700 dark:bg-stone-800">
            <span className="font-semibold text-[#171412] dark:text-stone-100">
              إصدار التعريف:
            </span>
            <span dir="ltr" className="font-mono font-bold text-[#0E6B4E] dark:text-emerald-400">
              v{definition.version}
            </span>
          </span>
          {selectedOrder && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <span>إسقاط الطلب:</span>
              <span dir="ltr" className="font-mono font-bold">
                {selectedOrder.commercialOrderId}
              </span>
            </span>
          )}
        </div>
      </div>

      {mapMode === "process_map" ? (
        <div className="space-y-4">
          {/* Desktop & Tablet Native Interactive SVG Process Map */}
          <div className="hidden rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900 md:block">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#171412] dark:text-stone-100">
                  المخطط التفاعلي لدورة حياة الطلب — إنشاء ← مراجعة ← اعتماد ← إنتاج (أمر التشغيل) ← جودة ← تسليم
                </h3>
                <p className="text-xs text-[#5C534B] dark:text-stone-400">
                  انقر على أي مرحلة لاستعراض شروط الدخول والخروج، المسؤول، والطلبات النشطة — النقر للاستعراض فقط ولا يغير القواعد المنشورة ولا يفرض انتقالاً غير قانوني.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {(
                  [
                    "COMPLETED",
                    "CURRENT",
                    "AWAITING_ACTION",
                    "DELAYED",
                    "STOPPED",
                    "UPCOMING",
                  ] as const
                ).map((stKey) => (
                  <span
                    key={stKey}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${WORKFLOW_STAGE_STATUS_META[stKey].badgeClass}`}
                  >
                    {WORKFLOW_STAGE_STATUS_META[stKey].labelAr}
                  </span>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto pb-2">
              <svg
                viewBox="0 0 1120 340"
                className="h-auto min-w-[920px] w-full select-none"
                role="img"
                aria-label="خريطة سير العمل التفاعلية لمصنع سنديان عبر المراحل الست والمسارات الاستثنائية"
              >
                <defs>
                  <marker
                    id="wf-arrow-main"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#5C534B" />
                  </marker>
                  <marker
                    id="wf-arrow-exc"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#C2410C" />
                  </marker>
                  <marker
                    id="wf-arrow-par"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#0E6B4E" />
                  </marker>
                </defs>

                {/* Subtle Stage Band Background */}
                <rect
                  x="10"
                  y="14"
                  width="1100"
                  height="312"
                  rx="18"
                  fill="#FAF8F5"
                  stroke="#E6DDD1"
                  strokeWidth="1.5"
                />

                {/* Top Exception Loop: Review -> Correction -> Creation (ORD-2026-0039) */}
                <path
                  d="M 825 94 C 825 42, 1005 42, 1005 94"
                  fill="none"
                  stroke="#C2410C"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  markerEnd="url(#wf-arrow-exc)"
                />
                <rect
                  x="835"
                  y="24"
                  width="160"
                  height="24"
                  rx="8"
                  fill="#FFF7ED"
                  stroke="#FDBA74"
                />
                <text
                  x="915"
                  y="40"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#9A3412"
                >
                  تصحيح الطلب (ORD-0039)
                </text>

                {/* Top Exception Loop: Production -> Post-Approval Revision -> Approval (ORD-2026-0052) */}
                <path
                  d="M 465 94 C 465 40, 645 40, 645 94"
                  fill="none"
                  stroke="#B45309"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  markerEnd="url(#wf-arrow-exc)"
                />
                <rect
                  x="462"
                  y="24"
                  width="186"
                  height="24"
                  rx="8"
                  fill="#FEF3C7"
                  stroke="#FCD34D"
                />
                <text
                  x="555"
                  y="40"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#92400E"
                >
                  مراجعة مواصفات ECM (ORD-0052)
                </text>

                {/* Top Exception Loop: Quality -> Rework -> Production (DR-000492) */}
                <path
                  d="M 285 94 C 285 40, 445 40, 445 94"
                  fill="none"
                  stroke="#6D28D9"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  markerEnd="url(#wf-arrow-exc)"
                />
                <rect
                  x="276"
                  y="24"
                  width="174"
                  height="24"
                  rx="8"
                  fill="#F5F3FF"
                  stroke="#C4B5FD"
                />
                <text
                  x="363"
                  y="40"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#5B21B6"
                >
                  إعادة عمل وحدة (DR-000492)
                </text>

                {/* Main RTL Arrows between the 6 stages */}
                {[
                  [930, 902],
                  [750, 722],
                  [570, 542],
                  [390, 362],
                  [210, 182],
                ].map(([xStart, xEnd], idx) => (
                  <line
                    key={idx}
                    x1={xStart}
                    y1={146}
                    x2={xEnd}
                    y2={146}
                    stroke="#5C534B"
                    strokeWidth="2.5"
                    markerEnd="url(#wf-arrow-main)"
                  />
                ))}

                {/* Parallel Fork & Sub-nodes under Production / Approval / Delivery */}
                {/* Administrative Gate: Work Order Planning & Release (Screen 24) + Warehouse Check (14) */}
                <path
                  d="M 595 198 L 595 244 L 465 244 L 465 204"
                  fill="none"
                  stroke="#0E6B4E"
                  strokeWidth="2"
                  markerEnd="url(#wf-arrow-par)"
                />
                <rect
                  x="490"
                  y="224"
                  width="225"
                  height="42"
                  rx="10"
                  fill="#ECFDF5"
                  stroke="#0E6B4E"
                  strokeWidth="1.5"
                />
                <text
                  x="602"
                  y="242"
                  textAnchor="middle"
                  fontSize="11.5"
                  fontWeight="700"
                  fill="#065F46"
                >
                  بوابة أمر التشغيل (24) + تحقق المواد (14)
                </text>
                <text
                  x="602"
                  y="258"
                  textAnchor="middle"
                  fontSize="10"
                  fill="#047857"
                >
                  عمل متوازٍ: تخطيط، حجز، مستندات — نقص 18 برواز (0051)
                </text>

                {/* Parallel Bridge: Partial doors in Quality while others remain in Production */}
                <path
                  d="M 420 198 L 420 294 L 285 294 L 285 204"
                  fill="none"
                  stroke="#4338CA"
                  strokeWidth="1.8"
                  strokeDasharray="4 3"
                  markerEnd="url(#wf-arrow-par)"
                />
                <rect
                  x="275"
                  y="278"
                  width="180"
                  height="32"
                  rx="8"
                  fill="#EEF2FF"
                  stroke="#A5B4FC"
                />
                <text
                  x="365"
                  y="298"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="700"
                  fill="#3730A3"
                >
                  توازي الأبواب (7 جاهز + 5 قيد التصنيع)
                </text>

                {/* Delivery Financial Gate Sub-node (ORD-2026-0058) */}
                <path
                  d="M 105 200 L 105 232"
                  fill="none"
                  stroke="#0E6B4E"
                  strokeWidth="2"
                />
                <rect
                  x="24"
                  y="232"
                  width="196"
                  height="46"
                  rx="10"
                  fill="#FFF1F2"
                  stroke="#FDA4AF"
                  strokeWidth="1.5"
                />
                <text
                  x="122"
                  y="251"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#9F1239"
                >
                  بوابة السداد قبل التسليم (15)
                </text>
                <text
                  x="122"
                  y="267"
                  textAnchor="middle"
                  fontSize="10"
                  fill="#BE123C"
                >
                  مانع تسليم فقط (ORD-0058: 3,000 ر.س)
                </text>

                {/* 6 Interactive Stage Nodes */}
                {definition.stages.map((st) => {
                  const x = svgNodeX[st.stageCode];
                  const stats = stageStats.get(st.stageCode);
                  const statusKey = stats?.displayStatus ?? "UPCOMING";
                  const styleMeta = WORKFLOW_STAGE_STATUS_META[statusKey];
                  const isSelected = selectedStageCode === st.stageCode;
                  const deptMeta =
                    WORKFLOW_DEPARTMENT_META[st.responsibleDepartment];

                  return (
                    <g
                      key={st.stageCode}
                      role="button"
                      tabIndex={0}
                      aria-label={`مرحلة ${st.titleAr} — ${styleMeta.labelAr}`}
                      onClick={() => setSelectedStageCode(st.stageCode)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedStageCode(st.stageCode);
                        }
                      }}
                      className="cursor-pointer focus:outline-none"
                    >
                      <rect
                        x={x}
                        y={96}
                        width={150}
                        height={102}
                        rx={14}
                        fill={styleMeta.nodeFill}
                        stroke={isSelected ? "#171412" : styleMeta.nodeStroke}
                        strokeWidth={isSelected ? 3.2 : 2}
                      />
                      {/* Order Number Badge */}
                      <circle
                        cx={x + 132}
                        cy={114}
                        r={11}
                        fill={styleMeta.nodeStroke}
                      />
                      <text
                        x={x + 132}
                        y={118}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill="#FFFFFF"
                      >
                        {st.order}
                      </text>
                      {/* Stage Short Title */}
                      <text
                        x={x + 70}
                        y={120}
                        textAnchor="middle"
                        fontSize="14"
                        fontWeight="700"
                        fill="#171412"
                      >
                        {st.shortTitleAr}
                      </text>
                      {/* Department */}
                      <text
                        x={x + 75}
                        y={140}
                        textAnchor="middle"
                        fontSize="10.5"
                        fill="#5C534B"
                      >
                        {deptMeta.shortLabelAr}
                      </text>
                      {/* Status Pill inside Node */}
                      <rect
                        x={x + 18}
                        y={150}
                        width={114}
                        height={20}
                        rx={10}
                        fill="#FFFFFF"
                        stroke={styleMeta.nodeStroke}
                        strokeWidth="1"
                      />
                      <text
                        x={x + 75}
                        y={164}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill={styleMeta.textHex}
                      >
                        {styleMeta.labelAr}
                      </text>
                      {/* Live Counts Footer */}
                      <text
                        x={x + 75}
                        y={187}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="600"
                        fill="#221E1B"
                      >
                        {stats?.orderCount ?? 0} طلب · {stats?.openBlockersCount ?? 0} مانع
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Mobile Vertical Process Flow (390px — zero horizontal scroll, fully interactive!) */}
          <div className="space-y-2.5 md:hidden">
            <div className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="text-sm font-bold text-[#171412] dark:text-stone-100">
                مراحل سير العمل (عرض عمودي متجاوب)
              </h3>
              <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
                اضغط على أي مرحلة لعرض مسؤولياتها وشروطها والطلبات المرتبطة بها.
              </p>
            </div>
            {definition.stages.map((st) => {
              const stats = stageStats.get(st.stageCode);
              const statusKey = stats?.displayStatus ?? "UPCOMING";
              const stMeta = WORKFLOW_STAGE_STATUS_META[statusKey];
              const isSelected = selectedStageCode === st.stageCode;
              const deptMeta = WORKFLOW_DEPARTMENT_META[st.responsibleDepartment];
              return (
                <button
                  key={st.stageCode}
                  type="button"
                  onClick={() => setSelectedStageCode(st.stageCode)}
                  className={`w-full rounded-2xl border p-3.5 text-right transition ${
                    isSelected
                      ? "border-[#171412] bg-[#FAF8F5] ring-2 ring-[#B87A3D]/40 dark:border-[#B87A3D] dark:bg-stone-800"
                      : "border-[#E3D9CB] bg-white dark:border-stone-800 dark:bg-stone-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#171412] font-mono text-xs font-bold text-white dark:bg-[#B87A3D]">
                        {st.order}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#171412] dark:text-stone-100">
                          {st.titleAr}
                        </p>
                        <p className="text-xs text-[#5C534B] dark:text-stone-400">
                          {deptMeta.labelAr}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${stMeta.badgeClass}`}
                    >
                      {stMeta.labelAr}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-[#5C534B] dark:text-stone-400">
                    <span>الطلبات النشطة: {stats?.orderCount ?? 0}</span>
                    <span>الموانع المفتوحة: {stats?.openBlockersCount ?? 0}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Stage Detail Card (Section 9 & Scenario 3) */}
          <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DDD1] pb-3 dark:border-stone-800">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[#171412] px-2.5 py-1 font-mono text-xs font-bold text-white dark:bg-[#B87A3D]">
                    المرحلة {selectedStageDef.order}
                  </span>
                  <h4 className="text-base font-bold text-[#171412] dark:text-stone-100">
                    {selectedStageDef.titleAr}
                  </h4>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      WORKFLOW_DEPARTMENT_META[
                        selectedStageDef.responsibleDepartment
                      ].badgeClass
                    }`}
                  >
                    {
                      WORKFLOW_DEPARTMENT_META[
                        selectedStageDef.responsibleDepartment
                      ].labelAr
                    }
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-[#5C534B] dark:text-stone-300">
                  {selectedStageDef.descriptionAr}
                </p>
              </div>
              <Link
                href={selectedStageDef.primaryHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#0B563E]"
              >
                <span>فتح الشاشة التنفيذية ({selectedStageDef.primaryScreenCode})</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/50">
                <p className="mb-2 text-xs font-bold text-[#171412] dark:text-stone-200">
                  شروط الدخول السابقة (Prerequisites)
                </p>
                <ul className="space-y-1.5 text-xs text-[#5C534B] dark:text-stone-300">
                  {selectedStageDef.entryPrerequisitesAr.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0E6B4E]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/50">
                <p className="mb-2 text-xs font-bold text-[#171412] dark:text-stone-200">
                  شروط الإكمال والانتقال اللاحق
                </p>
                <ul className="space-y-1.5 text-xs text-[#5C534B] dark:text-stone-300">
                  {selectedStageDef.exitConditionsAr.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <ArrowLeft className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B87A3D]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                {selectedStageDef.parallelNoteAr && (
                  <p className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-[11px] font-medium text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
                    {selectedStageDef.parallelNoteAr}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/50">
                <p className="mb-2 text-xs font-bold text-[#171412] dark:text-stone-200">
                  المسؤول والطلبات في هذه المرحلة ({stageOrdersList.length})
                </p>
                <p className="mb-2 text-xs text-[#5C534B] dark:text-stone-400">
                  الدور المسؤول:{" "}
                  <strong className="text-[#171412] dark:text-stone-100">
                    {WORKFLOW_ROLE_PERMISSIONS[selectedStageDef.responsibleRole].titleAr}
                  </strong>
                </p>
                {stageOrdersList.length === 0 ? (
                  <p className="text-xs text-[#5C534B] dark:text-stone-400">
                    لا توجد طلبات متوقفة حالياً في هذه المرحلة.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {stageOrdersList.map((ord) => (
                      <button
                        key={ord.commercialOrderId}
                        type="button"
                        onClick={() => onSelectOrder(ord.commercialOrderId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-white px-2.5 py-1 text-xs font-semibold text-[#171412] transition hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      >
                        <span dir="ltr" className="font-mono">
                          {ord.commercialOrderId}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            WORKFLOW_ORDER_STATUS_META[ord.overallStatus].badgeClass
                          }`}
                        >
                          {WORKFLOW_ORDER_STATUS_META[ord.overallStatus].labelAr}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Exception Paths Legend */}
            <div className="mt-4 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
              <p className="mb-2 text-xs font-bold text-[#171412] dark:text-stone-200">
                المسارات الاستثنائية المعتمدة في هذا التعريف:
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {definition.exceptionPaths.map((ep) => (
                  <button
                    key={ep.pathId}
                    type="button"
                    onClick={() => onSelectOrder(ep.exampleOrderCode)}
                    className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-2.5 text-right transition hover:border-[#B87A3D] dark:border-stone-800 dark:bg-stone-800/40"
                  >
                    <p className="text-xs font-bold text-[#171412] dark:text-stone-100">
                      {ep.titleAr}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                      {ep.ruleGuaranteeAr}
                    </p>
                    <p
                      dir="ltr"
                      className="mt-1.5 font-mono text-[11px] font-bold text-[#B87A3D]"
                    >
                      {ep.exampleOrderCode}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* SWIMLANES VIEW (Section 10 & Scenario 2 — Desktop Matrix + Mobile Stacked Accordions!) */
        <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#171412] dark:text-stone-100">
                مسارات المسؤولية بحسب الأقسام السبعة (Swimlane Workflow)
              </h3>
              <p className="text-xs text-[#5C534B] dark:text-stone-400">
                توضح المهام المتوازية عبر الأقسام دون فرض تسلسل خطي مصطنع — انقر على أي مهمة لفتح التفاصيل أو الإسناد.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
              <Users className="h-3.5 w-3.5" />
              <span>7 مسارات أقسام متوازية</span>
            </span>
          </div>

          {/* Desktop & Tablet Swimlanes */}
          <div className="hidden space-y-2.5 md:block">
            {swimlaneData.map((lane) => (
              <div
                key={lane.dept}
                className="grid grid-cols-12 overflow-hidden rounded-xl border border-[#E6DDD1] dark:border-stone-800"
              >
                <div className="col-span-3 flex flex-col justify-between border-l border-[#E6DDD1] bg-[#FAF8F5] p-3 dark:border-stone-800 dark:bg-stone-800/60">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-xs font-bold ${lane.meta.badgeClass}`}
                      >
                        {lane.meta.labelAr}
                      </span>
                      <span className="font-mono text-xs font-bold text-[#171412] dark:text-stone-200">
                        {lane.tasks.length}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#5C534B] dark:text-stone-400">
                      {lane.meta.responsibilityAr}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFilterByDepartment(lane.dept)}
                    className="mt-2 self-start text-[11px] font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                  >
                    تصفية مهام القسم ←
                  </button>
                </div>

                <div className="col-span-9 overflow-x-auto bg-white p-2.5 dark:bg-stone-900">
                  {lane.tasks.length === 0 ? (
                    <div className="flex h-full min-h-[76px] items-center justify-center rounded-lg border border-dashed border-[#E6DDD1] text-xs text-[#5C534B] dark:border-stone-800 dark:text-stone-500">
                      لا توجد مهام مفتوحة على هذا القسم حالياً
                    </div>
                  ) : (
                    <div className="flex gap-2.5">
                      {lane.tasks.map((task) => {
                        const isForSelected =
                          selectedOrder?.workflowInstanceId ===
                          task.workflowInstanceId;
                        return (
                          <div
                            key={task.taskId}
                            className={`w-64 shrink-0 rounded-xl border p-2.5 transition ${
                              isForSelected
                                ? "border-[#B87A3D] bg-amber-50/40 dark:border-amber-600 dark:bg-amber-950/20"
                                : "border-[#E6DDD1] bg-[#FAF8F5] dark:border-stone-800 dark:bg-stone-800/40"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={() => onSelectOrder(task.commercialOrderId)}
                                dir="ltr"
                                className="font-mono text-[11px] font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                              >
                                {task.commercialOrderId}
                              </button>
                              <span
                                className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  WORKFLOW_PRIORITY_META[task.priority].badgeClass
                                }`}
                              >
                                {WORKFLOW_PRIORITY_META[task.priority].labelAr}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs font-bold text-[#171412] dark:text-stone-100">
                              {task.title}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  WORKFLOW_TASK_STATUS_META[task.status].badgeClass
                                }`}
                              >
                                {WORKFLOW_TASK_STATUS_META[task.status].labelAr}
                              </span>
                              {task.isOverdue && (
                                <span className="inline-flex items-center gap-0.5 rounded border border-rose-400 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                                  <Clock className="h-2.5 w-2.5" />
                                  متأخرة
                                </span>
                              )}
                            </div>
                            <div className="mt-2 flex items-center justify-between border-t border-[#E6DDD1] pt-1.5 text-[11px] dark:border-stone-700">
                              <span className="truncate text-[#5C534B] dark:text-stone-300">
                                {task.assignedUserName ?? "غير مسند"}
                              </span>
                              <button
                                type="button"
                                onClick={() => onOpenTask(task)}
                                className="font-bold text-[#171412] hover:text-[#B87A3D] dark:text-stone-100"
                              >
                                تفاصيل
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Mobile Friendly Vertical Swimlanes Accordion (Zero Horizontal Overflow!) */}
          <div className="space-y-2 md:hidden">
            {swimlaneData.map((lane) => {
              const isOpen =
                expandedMobileDept === "ALL" || expandedMobileDept === lane.dept;
              return (
                <div
                  key={lane.dept}
                  className="overflow-hidden rounded-xl border border-[#E6DDD1] dark:border-stone-800"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMobileDept(
                        expandedMobileDept === lane.dept ? "ALL" : lane.dept
                      )
                    }
                    className="flex w-full items-center justify-between bg-[#FAF8F5] px-3 py-2.5 text-right dark:bg-stone-800/70"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#171412] dark:text-stone-100">
                        {lane.meta.labelAr}
                      </p>
                      <p className="text-[11px] text-[#5C534B] dark:text-stone-400">
                        {lane.meta.responsibilityAr}
                      </p>
                    </div>
                    <span className="rounded-full bg-[#171412] px-2 py-0.5 font-mono text-xs font-bold text-white dark:bg-[#B87A3D]">
                      {lane.tasks.length}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="space-y-2 bg-white p-2.5 dark:bg-stone-900">
                      {lane.tasks.length === 0 ? (
                        <p className="text-xs text-[#5C534B] dark:text-stone-400">
                          لا توجد مهام مفتوحة على هذا القسم.
                        </p>
                      ) : (
                        lane.tasks.map((task) => (
                          <div
                            key={task.taskId}
                            className="rounded-xl border border-[#E6DDD1] bg-[#FAF8F5] p-2.5 dark:border-stone-800 dark:bg-stone-800/40"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                dir="ltr"
                                className="font-mono text-xs font-bold text-[#0E6B4E] dark:text-emerald-400"
                              >
                                {task.commercialOrderId}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  WORKFLOW_TASK_STATUS_META[task.status].badgeClass
                                }`}
                              >
                                {WORKFLOW_TASK_STATUS_META[task.status].labelAr}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-bold text-[#171412] dark:text-stone-100">
                              {task.title}
                            </p>
                            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                              <span className="text-[#5C534B] dark:text-stone-300">
                                {task.assignedUserName ?? "غير مسند"}
                              </span>
                              <button
                                type="button"
                                onClick={() => onOpenTask(task)}
                                className="rounded-lg bg-[#171412] px-2.5 py-1 text-[11px] font-bold text-white dark:bg-[#B87A3D]"
                              >
                                فتح المهمة
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Parallelism Guarantee Banner */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E6DDD1] bg-[#F2EDE6]/70 px-3.5 py-2.5 text-xs text-[#5C534B] dark:border-stone-800 dark:bg-stone-900/70 dark:text-stone-300">
        <ShieldAlert className="h-4 w-4 shrink-0 text-[#B87A3D]" />
        <span>
          <strong className="text-[#171412] dark:text-stone-100">
            الفرق المعماري:
          </strong>{" "}
          الشاشة <span dir="ltr" className="font-mono">17</span> تحدد القواعد المنشورة، الشاشة{" "}
          <span dir="ltr" className="font-mono">24</span> تدير أوامر التشغيل والدفعات، الشاشة{" "}
          <span dir="ltr" className="font-mono">10/11</span> تعرض وتنفذ المحطات الخمس، بينما الشاشة{" "}
          <span dir="ltr" className="font-mono">25</span> تنسق سير العمل والمسؤوليات والموانع عبر الأقسام دون تجاوزها.
        </span>
      </div>
    </div>
  );
}
