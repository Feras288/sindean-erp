"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  Lock,
  Package,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  PRODUCTION_STATIONS_5,
  WO_PRIORITY_META,
} from "@/domain/work-orders/constants";
import {
  assessMaterialReadiness,
  evaluateReleaseGate,
  getActiveAssignedDoorsMap,
} from "@/domain/work-orders/engine";
import type {
  CatalogOrderDoorSpec,
  WarehouseStockDto,
  WorkOrderCatalogOrderDto,
  WorkOrderDto,
  WorkOrderPriority,
  WorkOrderRoleKey,
} from "@/domain/work-orders/types";
import { DoorMiniPreview } from "./DoorMiniPreview";

interface CreateWorkOrderWizardModalProps {
  role: WorkOrderRoleKey;
  catalogOrders: WorkOrderCatalogOrderDto[];
  workOrders: WorkOrderDto[];
  warehouseStock: WarehouseStockDto[];
  darkMode: boolean;
  initialOrderCode?: string | null;
  onClose: () => void;
  onCreated: (
    createdWo: WorkOrderDto,
    newSnapshot: {
      workOrders: WorkOrderDto[];
      warehouseStock: WarehouseStockDto[];
      catalogOrders: WorkOrderCatalogOrderDto[];
    },
    fullResponse: unknown
  ) => void;
}

const WIZARD_STEPS = [
  { num: 1, titleAr: "الطلب التجاري المعتمد" },
  { num: 2, titleAr: "اختيار الأبواب" },
  { num: 3, titleAr: "المواصفات والمسار" },
  { num: 4, titleAr: "التخطيط والدفعات" },
  { num: 5, titleAr: "فحص المواد BOM" },
  { num: 6, titleAr: "بوابة الإطلاق" },
  { num: 7, titleAr: "التأكيد والحفظ" },
] as const;

function buildClientBomPreview(doors: CatalogOrderDoorSpec[]) {
  const n = doors.length;
  const glassCount = doors.filter((d) => d.modelCode === "GLASS-S").length;
  const reqs = [
    {
      id: "tmp-lock",
      workOrderId: "tmp",
      batchCode: null,
      materialCode: "MAT-LOCK-STD",
      materialNameAr: "أقفال داخلية قياسية ومغناطيسية",
      unitAr: "قطعة",
      requiredQty: n,
      wastePolicyAr: "1 قفل / باب",
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
    },
    {
      id: "tmp-hinge",
      workOrderId: "tmp",
      batchCode: null,
      materialCode: "MAT-HINGE-SS",
      materialNameAr: "مفصلات ستانلس ستيل 304",
      unitAr: "قطعة",
      requiredQty: n * 4,
      wastePolicyAr: "4 مفصلات / باب",
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
    },
    {
      id: "tmp-arch",
      workOrderId: "tmp",
      batchCode: null,
      materialCode: "MAT-ARCH-WPC",
      materialNameAr: "براويز WPC مطابقة للتشطيب",
      unitAr: "قطعة",
      requiredQty: Math.ceil(n * 5 * 1.08),
      wastePolicyAr: "شامل هالك 8%",
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
    },
    {
      id: "tmp-rubber",
      workOrderId: "tmp",
      batchCode: null,
      materialCode: "MAT-RUBBER-EPDM",
      materialNameAr: "ربر EPDM مانع للاهتزاز",
      unitAr: "متر",
      requiredQty: Math.ceil(n * 6 * 1.05),
      wastePolicyAr: "شامل هالك 5%",
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
    },
    {
      id: "tmp-panel",
      workOrderId: "tmp",
      batchCode: null,
      materialCode: "MAT-WPC-PANEL",
      materialNameAr: "ألواح WPC خام 45 مم",
      unitAr: "لوح",
      requiredQty: Math.ceil(n * 1.04),
      wastePolicyAr: "شامل هالك 4%",
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
    },
  ];
  if (glassCount > 0) {
    reqs.push({
      id: "tmp-glass",
      workOrderId: "tmp",
      batchCode: null,
      materialCode: "MAT-GLASS-FR",
      materialNameAr: "شرائح زجاج أمان مصنفر 6 مم",
      unitAr: "وحدة",
      requiredQty: glassCount,
      wastePolicyAr: "1 شريحة / باب زجاجي",
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
    });
  }
  return reqs;
}

export function CreateWorkOrderWizardModal({
  role,
  catalogOrders,
  workOrders,
  warehouseStock,
  darkMode,
  initialOrderCode,
  onClose,
  onCreated,
}: CreateWorkOrderWizardModalProps) {
  const assignedMap = useMemo(
    () => getActiveAssignedDoorsMap(workOrders),
    [workOrders]
  );

  // Sort catalogOrders so requested initialOrderCode + newly approved eligible orders come FIRST
  const orderedCatalogOrders = useMemo(() => {
    return [...catalogOrders].sort((a, b) => {
      if (initialOrderCode) {
        if (a.orderCode === initialOrderCode) return -1;
        if (b.orderCode === initialOrderCode) return 1;
      }
      const aElig =
        a.approvalStatus === "APPROVED" &&
        a.doors.some((d) => !assignedMap.has(d.doorCode))
          ? 1
          : 0;
      const bElig =
        b.approvalStatus === "APPROVED" &&
        b.doors.some((d) => !assignedMap.has(d.doorCode))
          ? 1
          : 0;
      if (aElig !== bElig) return bElig - aElig;
      const aTime = a.approvedAt ? new Date(a.approvedAt).getTime() : 0;
      const bTime = b.approvedAt ? new Date(b.approvedAt).getTime() : 0;
      if (aTime !== bTime) return bTime - aTime;
      return a.orderCode.localeCompare(b.orderCode);
    });
  }, [catalogOrders, assignedMap, initialOrderCode]);

  // Pick requested order (if eligible) or first eligible unassigned approved order by default
  const defaultOrderCode = useMemo(() => {
    if (initialOrderCode) {
      const requested = orderedCatalogOrders.find(
        (co) =>
          co.orderCode === initialOrderCode &&
          co.approvalStatus === "APPROVED" &&
          co.doors.some((d) => !assignedMap.has(d.doorCode))
      );
      if (requested) return requested.orderCode;
    }
    const eligible = orderedCatalogOrders.find(
      (co) =>
        co.approvalStatus === "APPROVED" &&
        co.doors.some((d) => !assignedMap.has(d.doorCode))
    );
    return eligible?.orderCode ?? orderedCatalogOrders[0]?.orderCode ?? "";
  }, [orderedCatalogOrders, assignedMap, initialOrderCode]);

  const [step, setStep] = useState<number>(1);
  const [selectedOrderCode, setSelectedOrderCode] = useState<string>(defaultOrderCode);

  const selectedCatalogOrder = useMemo(
    () => catalogOrders.find((c) => c.orderCode === selectedOrderCode),
    [catalogOrders, selectedOrderCode]
  );

  const unassignedDoorsForSelected = useMemo(() => {
    if (!selectedCatalogOrder) return [];
    return selectedCatalogOrder.doors.filter((d) => !assignedMap.has(d.doorCode));
  }, [selectedCatalogOrder, assignedMap]);

  const [selectedDoorCodes, setSelectedDoorCodes] = useState<string[]>(() =>
    unassignedDoorsForSelected.map((d) => d.doorCode)
  );
  const [priority, setPriority] = useState<WorkOrderPriority>("high");

  const todayStr = new Date().toISOString().slice(0, 10);
  const plus5Str = new Date(Date.now() + 5 * 86400 * 1000).toISOString().slice(0, 10);

  const [plannedStartDate, setPlannedStartDate] = useState<string>(todayStr);
  const [plannedCompletionDate, setPlannedCompletionDate] = useState<string>(plus5Str);
  const [productionManagerName, setProductionManagerName] = useState<string>(
    "م. راشد القحطاني"
  );
  const [splitIntoTwoBatches, setSplitIntoTwoBatches] = useState<boolean>(false);
  const [batch1Size, setBatch1Size] = useState<number>(5);
  const [notes, setNotes] = useState<string>("");
  const [initialStatus, setInitialStatus] = useState<"PLANNED" | "DRAFT">("PLANNED");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectOrder = (co: WorkOrderCatalogOrderDto) => {
    if (co.approvalStatus !== "APPROVED") {
      setErrorMsg(
        `الطلب ${co.orderCode} غير معتمد بعد (${co.approvalStatus}) — يمنع تحويله إلى أمر تشغيل قبل الاعتماد من شاشة 07-approval.`
      );
      return;
    }
    setErrorMsg(null);
    setSelectedOrderCode(co.orderCode);
    const freeDoors = co.doors.filter((d) => !assignedMap.has(d.doorCode));
    setSelectedDoorCodes(freeDoors.map((d) => d.doorCode));
    setBatch1Size(Math.max(1, Math.ceil(freeDoors.length / 2)));
  };

  const selectedDoors = useMemo(() => {
    if (!selectedCatalogOrder) return [];
    return selectedCatalogOrder.doors.filter((d) =>
      selectedDoorCodes.includes(d.doorCode)
    );
  }, [selectedCatalogOrder, selectedDoorCodes]);

  const previewWo: WorkOrderDto | null = useMemo(() => {
    if (!selectedCatalogOrder || selectedDoors.length === 0) return null;
    const bomReqs = buildClientBomPreview(selectedDoors);
    return {
      id: "preview-wo",
      workOrderNumber: `WO-${selectedCatalogOrder.orderCode.replace(/^ORD-/, "")}-NEW`,
      commercialOrderCode: selectedCatalogOrder.orderCode,
      customerName: selectedCatalogOrder.customerName,
      projectName: selectedCatalogOrder.projectName,
      status: initialStatus,
      priority,
      holdStatus: "NONE",
      holdReasonSummary: null,
      plannedStartAt: new Date(`${plannedStartDate}T08:00:00Z`).toISOString(),
      plannedCompletionAt: new Date(`${plannedCompletionDate}T17:00:00Z`).toISOString(),
      releasedAt: null,
      productionCompletedAt: null,
      closedAt: null,
      createdBy: "م. راشد القحطاني",
      productionManagerName,
      revisionNumber: 1,
      hasBomSnapshot: true,
      routingValid: true,
      notes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      batches: [],
      units: selectedDoors.map((d) => ({
        id: `tmp-${d.doorCode}`,
        workOrderId: "preview-wo",
        doorCode: d.doorCode,
        batchCode: null,
        modelCode: d.modelCode,
        colorNameAr: d.colorNameAr,
        colorCode: d.colorCode,
        widthMm: d.widthMm,
        heightMm: d.heightMm,
        wallThicknessMm: d.wallThicknessMm,
        swingAr: d.swingAr,
        lockAr: d.lockAr,
        frameAr: d.frameAr,
        approvedSpecRevision: d.approvedSpecRevision,
        bomSnapshotId: d.bomSnapshotId,
        routingSnapshotId: d.routingSnapshotId,
        releaseStatus: "NOT_RELEASED",
        currentStation: "QUEUE",
        productionState: "NOT_STARTED",
        qualityState: "PENDING",
        isHeld: false,
        holdReason: null,
        isRework: false,
        reworkReason: null,
        pendingRevisionImpact: d.pendingRevisionImpact ?? null,
        readyAt: null,
        lastEventAt: new Date().toISOString(),
      })),
      materialRequirements: bomReqs,
      issueOrders: [],
      holds: [],
      operations: [],
      events: [],
    };
  }, [
    selectedCatalogOrder,
    selectedDoors,
    initialStatus,
    priority,
    plannedStartDate,
    plannedCompletionDate,
    productionManagerName,
    notes,
  ]);

  const materialReadiness = useMemo(() => {
    if (!previewWo) return null;
    return assessMaterialReadiness(previewWo, warehouseStock);
  }, [previewWo, warehouseStock]);

  const releaseGatePreview = useMemo(() => {
    if (!previewWo) return null;
    return evaluateReleaseGate({
      workOrder: previewWo,
      catalogOrder: selectedCatalogOrder,
      allWorkOrders: workOrders,
      warehouseStock,
      role,
    });
  }, [previewWo, selectedCatalogOrder, workOrders, warehouseStock, role]);

  const dateInvalid =
    new Date(plannedCompletionDate).getTime() <
    new Date(plannedStartDate).getTime();

  const canAdvance = () => {
    if (step === 1) {
      return (
        selectedCatalogOrder?.approvalStatus === "APPROVED" &&
        unassignedDoorsForSelected.length > 0
      );
    }
    if (step === 2) return selectedDoorCodes.length > 0;
    if (step === 4) return !dateInvalid;
    return true;
  };

  const handleSubmit = async () => {
    if (!selectedCatalogOrder || selectedDoorCodes.length === 0 || dateInvalid) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          commercialOrderCode: selectedCatalogOrder.orderCode,
          selectedDoorCodes,
          priority,
          plannedStartAt: new Date(`${plannedStartDate}T08:00:00Z`).toISOString(),
          plannedCompletionAt: new Date(
            `${plannedCompletionDate}T17:00:00Z`
          ).toISOString(),
          initialStatus,
          splitIntoTwoBatches,
          batch1Size: splitIntoTwoBatches ? batch1Size : undefined,
          productionManagerName,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "تعذر إنشاء أمر التشغيل.");
        return;
      }
      onCreated(data.created, data.snapshot, data);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لحفظ أمر التشغيل.");
    } finally {
      setSubmitting(false);
    }
  };

  const surfaceCls = darkMode
    ? "bg-[#1C1917] text-stone-100 border-stone-700"
    : "bg-white text-[#171412] border-stone-200";
  const mutedCardCls = darkMode
    ? "bg-stone-900/70 border-stone-800 text-stone-300"
    : "bg-[#FAF8F5] border-stone-200 text-stone-700";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="معالج إنشاء أمر تشغيل جديد"
      data-testid="create-wo-wizard"
    >
      <div
        className={`flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            darkMode ? "border-stone-800 bg-[#171412]" : "border-stone-200 bg-[#FAF8F5]"
          }`}
        >
          <div>
            <h2 className="text-base font-bold sm:text-lg">
              معالج إنشاء أمر تشغيل جديد (7 خطوات هندسية)
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              تحويل طلب تجاري معتمد إلى خطة تصنيع موثقة — دون إطلاق تلقائي ودون خصم مخزون
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-200/60 hover:text-stone-900"
            aria-label="إغلاق المعالج"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 7-Step Stepper */}
        <div
          className={`flex items-center gap-1.5 overflow-x-auto border-b px-5 py-3 text-xs ${
            darkMode ? "border-stone-800 bg-stone-950/60" : "border-stone-200 bg-stone-50"
          }`}
        >
          {WIZARD_STEPS.map((st) => {
            const active = st.num === step;
            const done = st.num < step;
            return (
              <button
                key={st.num}
                type="button"
                onClick={() => {
                  if (st.num <= step) setStep(st.num);
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
                  active
                    ? "bg-[#171412] text-white"
                    : done
                      ? "bg-emerald-100 text-emerald-900"
                      : darkMode
                        ? "bg-stone-900 text-stone-400"
                        : "bg-white text-stone-500 border border-stone-200"
                }`}
              >
                <span className="font-mono text-[11px] font-bold">{st.num}</span>
                <span>{st.titleAr}</span>
              </button>
            );
          })}
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="mx-5 mt-4 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* STEP 1: Select Approved Commercial Order */}
          {step === 1 && (
            <div className="space-y-3">
              <div className="text-sm font-bold">
                1. اختر الطلب التجاري المعتمد لتحويله إلى أمر تشغيل
              </div>
              <p className="text-xs text-stone-500">
                تظهر الطلبات المعتمدة المؤهلة بوضوح، بينما تُمنع الطلبات غير المعتمدة (مثل{" "}
                <span className="font-mono font-semibold">ORD-2026-0046</span>) أو الطلبات المسندة
                بالكامل لمنع ازدواج الإسناد.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {orderedCatalogOrders.map((co) => {
                  const isApproved = co.approvalStatus === "APPROVED";
                  const freeCount = co.doors.filter(
                    (d) => !assignedMap.has(d.doorCode)
                  ).length;
                  const isSelected = selectedOrderCode === co.orderCode;
                  const eligible = isApproved && freeCount > 0;

                  return (
                    <button
                      key={co.id}
                      type="button"
                      onClick={() => handleSelectOrder(co)}
                      data-testid={`wizard-order-${co.orderCode}`}
                      className={`rounded-xl border p-3.5 text-right transition ${
                        isSelected && eligible
                          ? "border-[#B87A3D] bg-[#B87A3D]/10 ring-2 ring-[#B87A3D]/40"
                          : eligible
                            ? darkMode
                              ? "border-stone-700 bg-stone-900 hover:border-stone-500"
                              : "border-stone-200 bg-white hover:border-[#B87A3D]"
                            : darkMode
                              ? "border-stone-800 bg-stone-950/60 opacity-75"
                              : "border-stone-200 bg-stone-100/80 opacity-80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold">
                          {co.orderCode}
                        </span>
                        {!isApproved ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-900">
                            <Lock className="h-3 w-3" /> غير معتمد (ممنوع)
                          </span>
                        ) : freeCount === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                            مسند بالكامل
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                            <CheckCircle2 className="h-3 w-3" /> مؤهل ({freeCount} باب حر)
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-xs font-semibold">
                        {co.customerName}
                      </div>
                      <div className="text-[11px] text-stone-500">
                        {co.projectName} — {co.city} ({co.doors.length} أبواب إجمالاً)
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: Select Doors (with Duplicate Lock) */}
          {step === 2 && selectedCatalogOrder && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold">
                    2. اختيار وحدات الأبواب من الطلب {selectedCatalogOrder.orderCode}
                  </div>
                  <p className="text-xs text-stone-500">
                    تم تحديد {selectedDoorCodes.length} من أصل{" "}
                    {unassignedDoorsForSelected.length} باباً غير مسند. أي باب مسند لأمر فعال
                    مغلق تلقائياً لمنع الازدواج.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDoorCodes(
                        unassignedDoorsForSelected.map((d) => d.doorCode)
                      )
                    }
                    className="rounded-lg border border-stone-300 px-2.5 py-1 font-semibold hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    تحديد الكل المتاح
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDoorCodes([])}
                    className="rounded-lg border border-stone-300 px-2.5 py-1 font-semibold hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    إلغاء التحديد
                  </button>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {selectedCatalogOrder.doors.map((d) => {
                  const lockedBy = assignedMap.get(d.doorCode);
                  const checked = selectedDoorCodes.includes(d.doorCode);
                  return (
                    <label
                      key={d.doorCode}
                      className={`flex items-center gap-3 rounded-xl border p-3 text-xs transition ${
                        lockedBy
                          ? "cursor-not-allowed border-stone-300 bg-stone-100 opacity-65 dark:bg-stone-900"
                          : checked
                            ? "cursor-pointer border-[#0E6B4E] bg-emerald-50/70 dark:bg-emerald-950/30"
                            : "cursor-pointer border-stone-200 hover:border-stone-400 dark:border-stone-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={Boolean(lockedBy)}
                        checked={checked}
                        onChange={() => {
                          setSelectedDoorCodes((prev) =>
                            prev.includes(d.doorCode)
                              ? prev.filter((c) => c !== d.doorCode)
                              : [...prev, d.doorCode]
                          );
                        }}
                        className="h-4 w-4 accent-[#0E6B4E]"
                      />
                      <DoorMiniPreview
                        modelCode={d.modelCode}
                        colorCode={d.colorCode}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-bold">{d.doorCode}</div>
                        <div className="truncate text-[11px] text-stone-500">
                          {d.modelCode} · {d.colorNameAr}
                        </div>
                        <div className="font-mono text-[10px] text-stone-500">
                          {d.widthMm}×{d.heightMm} مم
                        </div>
                        {lockedBy && (
                          <div className="mt-0.5 text-[10px] font-semibold text-rose-700">
                            مسند لـ {lockedBy}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: Read-only Approved Specs & Routing */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div className="font-bold">
                    لقطة المواصفات المعتمدة للقراءة فقط (Immutable Approved Spec Snapshot)
                  </div>
                  <p className="mt-0.5">
                    يُحظر تعديل المقاسات أو اللون أو الموديل من داخل شاشة أوامر التشغيل؛ أي تعديل
                    مواصفات يجب أن يمر رسمياً عبر شاشة المراجعات{" "}
                    <span className="font-mono font-bold">08-revision</span>.
                  </p>
                </div>
              </div>

              <div className={`rounded-xl border p-4 ${mutedCardCls}`}>
                <div className="text-xs font-bold">
                  مسار المحطات الخمس القياسي + بوابة الجودة النهائية (RT-WPC-5ST-QC)
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                  {PRODUCTION_STATIONS_5.map((st, idx) => (
                    <React.Fragment key={st.code}>
                      <span className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold text-[#171412]">
                        {st.stepNumber}. {st.titleAr} ({st.minutesPerDoorRef} د/باب)
                      </span>
                      {idx < PRODUCTION_STATIONS_5.length - 1 && (
                        <span className="text-stone-400">←</span>
                      )}
                    </React.Fragment>
                  ))}
                  <span className="text-stone-400">←</span>
                  <span className="rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-900">
                    6. فحص الجودة النهائي
                  </span>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-xl border border-stone-200 dark:border-stone-700">
                <table className="w-full text-right text-xs">
                  <thead className="bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300">
                    <tr>
                      <th className="px-3 py-2">رمز الباب</th>
                      <th className="px-3 py-2">الموديل واللون</th>
                      <th className="px-3 py-2">المقاس (مم)</th>
                      <th className="px-3 py-2">النسخة المثبتة</th>
                      <th className="px-3 py-2">مرجع BOM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {selectedDoors.map((d) => (
                      <tr key={d.doorCode}>
                        <td className="px-3 py-2 font-mono font-bold">{d.doorCode}</td>
                        <td className="px-3 py-2">
                          {d.modelCode} — {d.colorNameAr}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {d.widthMm} × {d.heightMm} × {d.wallThicknessMm}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-emerald-700">
                          {d.approvedSpecRevision}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-stone-500">
                          {d.bomSnapshotId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 4: Priority, Dates & Optional 2-Batch Split */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold">
                    أولوية التشغيل
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["urgent", "high", "normal", "low"] as WorkOrderPriority[]).map(
                      (p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPriority(p)}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                            priority === p
                              ? "border-[#171412] bg-[#171412] text-white"
                              : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                          }`}
                        >
                          {WO_PRIORITY_META[p].labelAr}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold">
                    مدير الإنتاج المسؤول
                  </label>
                  <input
                    type="text"
                    value={productionManagerName}
                    onChange={(e) => setProductionManagerName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-xs dark:border-stone-700"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold">
                    تاريخ البدء المستهدف
                  </label>
                  <input
                    type="date"
                    value={plannedStartDate}
                    onChange={(e) => setPlannedStartDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-stone-700"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold">
                    تاريخ الإنجاز المستهدف
                  </label>
                  <input
                    type="date"
                    value={plannedCompletionDate}
                    onChange={(e) => setPlannedCompletionDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-stone-700"
                  />
                  {dateInvalid && (
                    <p className="mt-1 text-[11px] font-semibold text-rose-600">
                      تاريخ الإنجاز لا يمكن أن يسبق تاريخ البدء.
                    </p>
                  )}
                </div>
              </div>

              {/* Optional 2-Batch Split */}
              {selectedDoors.length >= 2 && (
                <div className={`rounded-xl border p-4 ${mutedCardCls}`}>
                  <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={splitIntoTwoBatches}
                      onChange={(e) => setSplitIntoTwoBatches(e.target.checked)}
                      className="h-4 w-4 accent-[#B87A3D]"
                    />
                    <Layers className="h-4 w-4 text-[#B87A3D]" />
                    <span>
                      تقسيم الإنتاج إلى دفعتين غير متداخلتين (B1 + B2) لدعم الإطلاق المرحلي
                    </span>
                  </label>
                  {splitIntoTwoBatches && (
                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                      <div>
                        <span className="font-semibold">حجم الدفعة الأولى (B1): </span>
                        <input
                          type="number"
                          min={1}
                          max={selectedDoors.length - 1}
                          value={batch1Size}
                          onChange={(e) =>
                            setBatch1Size(
                              Math.max(
                                1,
                                Math.min(
                                  selectedDoors.length - 1,
                                  Number(e.target.value) || 1
                                )
                              )
                            )
                          }
                          className="mx-1 w-20 rounded-md border border-stone-300 bg-white px-2 py-1 font-mono text-center text-[#171412]"
                        />
                        <span>باباً</span>
                      </div>
                      <div className="font-semibold text-stone-600 dark:text-stone-300">
                        الدفعة الثانية (B2):{" "}
                        <span className="font-mono font-bold">
                          {selectedDoors.length - batch1Size}
                        </span>{" "}
                        باباً
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold">
                  ملاحظات التخطيط والتشغيل (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: أولوية تسليم الطابق الأرضي أولاً..."
                  className="w-full rounded-lg border border-stone-300 bg-transparent px-3 py-2 text-xs dark:border-stone-700"
                />
              </div>
            </div>
          )}

          {/* STEP 5: Preliminary BOM & Stock Check */}
          {step === 5 && materialReadiness && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Package className="h-4 w-4 text-[#B87A3D]" />
                  <span>5. الفحص المبدئي للمواد (BOM) ومطابقة رصيد المستودع</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    materialReadiness.overallStatus === "COMPLETE"
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-950"
                  }`}
                >
                  {materialReadiness.overallStatus === "COMPLETE"
                    ? "تغطية كاملة للكمية المختارة"
                    : `نقص في ${materialReadiness.totalShortageItems} بند — أقصى تغطية: ${materialReadiness.maxCoverableDoors} باب`}
                </span>
              </div>
              <p className="text-xs text-stone-500">
                لا يُحتسب التوريد القادم ضمن المتاح قبل الاستلام الفعلي، ولا يخصم إنشاء الأمر أي
                كمية من رصيد المستودع.
              </p>
              <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-700">
                <table className="w-full text-right text-xs">
                  <thead className="bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300">
                    <tr>
                      <th className="px-3 py-2">المادة</th>
                      <th className="px-3 py-2">المطلوب (شامل الهالك)</th>
                      <th className="px-3 py-2">المتاح الحر بالمستودع</th>
                      <th className="px-3 py-2">الوارد القادم (غير محتسب)</th>
                      <th className="px-3 py-2">العجز</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {materialReadiness.rows.map((r) => (
                      <tr key={r.requirement.materialCode}>
                        <td className="px-3 py-2 font-semibold">
                          {r.requirement.materialNameAr}
                          <div className="text-[10px] font-normal text-stone-500">
                            {r.requirement.wastePolicyAr}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono font-bold">
                          {r.requirement.requiredQty} {r.requirement.unitAr}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {r.availableForIssueQty}
                        </td>
                        <td className="px-3 py-2 font-mono text-stone-500">
                          {r.incomingQty > 0 ? `+${r.incomingQty} (غير مستلم)` : "0"}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold">
                          {r.shortageQty > 0 ? (
                            <span className="text-rose-600">-{r.shortageQty}</span>
                          ) : (
                            <span className="text-emerald-700">0</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 6: 10-Point Release Gate Preview */}
          {step === 6 && releaseGatePreview && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <ClipboardCheck className="h-4 w-4 text-[#0E6B4E]" />
                  <span>6. معاينة بوابة الإطلاق العشرية (10 نقاط تحقق)</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    releaseGatePreview.canRelease
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-950"
                  }`}
                >
                  {releaseGatePreview.canRelease
                    ? "مستوفٍ مبدئياً للإطلاق بعد الحفظ"
                    : `${releaseGatePreview.blockingCount} مانع قبل الإطلاق`}
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {releaseGatePreview.checks.map((chk) => (
                  <div
                    key={chk.code}
                    className={`rounded-lg border p-2.5 text-xs ${
                      chk.status === "PASS"
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                        : "border-rose-200 bg-rose-50/70 text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        {chk.index}. {chk.titleAr}
                      </span>
                      <span>{chk.status === "PASS" ? "مستوفٍ" : "مانع"}</span>
                    </div>
                    <p className="mt-1 text-[11px] opacity-90">{chk.explanationAr}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 7: Confirm & Save (NEVER Auto-Release!) */}
          {step === 7 && selectedCatalogOrder && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 text-xs text-sky-950">
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="h-4 w-4 text-sky-700" />
                  <span>قاعدة الفصل التشغيلي: الحفظ لا يُطلق الإنتاج تلقائياً</span>
                </div>
                <p className="mt-1">
                  سيتم إنشاء أمر التشغيل بحالة «مسودة» أو «مخطط» فقط مع تثبيت لقطة المواصفات
                  المعتمدة وBOM، ولن تدخل أي وحدة طابور المحطات ولن يُخصم أي رصيد مخزني قبل
                  إتمام بوابة الإطلاق وأمر الصرف الموثق.
                </p>
              </div>

              <div className={`grid gap-3 rounded-xl border p-4 text-xs sm:grid-cols-2 ${mutedCardCls}`}>
                <div>
                  <span className="text-stone-500">الطلب التجاري المرجعي: </span>
                  <strong className="font-mono">{selectedCatalogOrder.orderCode}</strong>
                </div>
                <div>
                  <span className="text-stone-500">العميل: </span>
                  <strong>{selectedCatalogOrder.customerName}</strong>
                </div>
                <div>
                  <span className="text-stone-500">عدد الأبواب المشمولة: </span>
                  <strong className="font-mono">{selectedDoors.length} باب</strong>
                </div>
                <div>
                  <span className="text-stone-500">تقسيم الدفعات: </span>
                  <strong>
                    {splitIntoTwoBatches
                      ? `دفعتان (${batch1Size} + ${selectedDoors.length - batch1Size})`
                      : "دفعة واحدة موحدة"}
                  </strong>
                </div>
                <div>
                  <span className="text-stone-500">الأولوية: </span>
                  <strong>{WO_PRIORITY_META[priority].labelAr}</strong>
                </div>
                <div>
                  <span className="text-stone-500">الجدولة: </span>
                  <strong className="font-mono">
                    {plannedStartDate} ← {plannedCompletionDate}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 font-semibold">
                  <input
                    type="radio"
                    name="initStatus"
                    checked={initialStatus === "PLANNED"}
                    onChange={() => setInitialStatus("PLANNED")}
                    className="accent-[#0E6B4E]"
                  />
                  حفظ بحالة «مخطط» (PLANNED)
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 font-semibold">
                  <input
                    type="radio"
                    name="initStatus"
                    checked={initialStatus === "DRAFT"}
                    onChange={() => setInitialStatus("DRAFT")}
                    className="accent-[#0E6B4E]"
                  />
                  حفظ بحالة «مسودة» (DRAFT)
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation */}
        <div
          className={`flex items-center justify-between border-t px-5 py-3.5 ${
            darkMode ? "border-stone-800 bg-[#171412]" : "border-stone-200 bg-[#FAF8F5]"
          }`}
        >
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-semibold disabled:opacity-40 dark:border-stone-700"
          >
            <ArrowRight className="h-4 w-4" />
            السابق
          </button>

          <div className="text-xs text-stone-500 font-mono">
            الخطوة {step} / {WIZARD_STEPS.length}
          </div>

          {step < 7 ? (
            <button
              type="button"
              disabled={!canAdvance()}
              onClick={() => setStep((s) => Math.min(7, s + 1))}
              data-testid="wizard-next-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c2622] disabled:opacity-40"
            >
              التالي
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || !canAdvance()}
              onClick={handleSubmit}
              data-testid="wizard-submit-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B4E] px-5 py-2 text-xs font-bold text-white hover:bg-[#0a553d] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "جاري الحفظ..." : "إنشاء أمر التشغيل وحفظه"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
