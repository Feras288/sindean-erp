import {
  PRODUCTION_STATIONS_5,
  WO_ROLE_PERMISSIONS,
} from "./constants";
import type {
  MaterialCoverageRow,
  MaterialReadinessSummary,
  ReleaseGateAssessment,
  ReleaseGateCheck,
  StationCapacityMetric,
  WarehouseStockDto,
  WorkOrderCatalogOrderDto,
  WorkOrderDto,
  WorkOrderRoleKey,
  WorkOrdersKpis,
  WorkOrderUnitDto,
} from "./types";

/**
 * Active work order statuses that lock a door unit against duplicate assignment.
 */
export function isActiveWorkOrderStatus(status: WorkOrderDto["status"]): boolean {
  return status !== "CANCELLED" && status !== "CLOSED";
}

/**
 * Returns a map of doorCode -> active workOrderNumber across all active work orders.
 */
export function getActiveAssignedDoorsMap(
  workOrders: WorkOrderDto[],
  excludeWorkOrderId?: string
): Map<string, string> {
  const assigned = new Map<string, string>();
  for (const wo of workOrders) {
    if (wo.id === excludeWorkOrderId) continue;
    if (!isActiveWorkOrderStatus(wo.status)) continue;
    for (const unit of wo.units) {
      assigned.set(unit.doorCode, wo.workOrderNumber);
    }
  }
  return assigned;
}

/**
 * A door unit is ONLY truly ready when it has PASSED Quality Check!
 * Packaging completion alone NEVER counts as Ready!
 */
export function isUnitReadyAfterQc(unit: WorkOrderUnitDto): boolean {
  return (
    unit.productionState === "COMPLETED" &&
    unit.qualityState === "PASSED" &&
    !unit.isRework
  );
}

/**
 * Computes unit readiness percentage (Ready Doors after QC / Total Included Doors * 100).
 * Always labeled "نسبة جاهزية الوحدات" — never "hours completed".
 */
export function computeUnitReadiness(wo: WorkOrderDto): {
  total: number;
  readyCount: number;
  startedCount: number;
  inProgressCount: number;
  waitingCount: number;
  heldCount: number;
  reworkCount: number;
  readinessPct: number;
} {
  const total = wo.units.length;
  let readyCount = 0;
  let startedCount = 0;
  let inProgressCount = 0;
  let waitingCount = 0;
  let heldCount = 0;
  let reworkCount = 0;

  for (const u of wo.units) {
    if (isUnitReadyAfterQc(u)) readyCount += 1;
    if (u.productionState !== "NOT_STARTED" && u.productionState !== "QUEUED") {
      startedCount += 1;
    }
    if (u.productionState === "IN_PROGRESS" && !u.isHeld && !u.isRework) {
      inProgressCount += 1;
    }
    if (u.productionState === "NOT_STARTED" || u.productionState === "QUEUED") {
      waitingCount += 1;
    }
    if (u.isHeld) heldCount += 1;
    if (u.isRework || u.qualityState === "REWORK_REQUIRED") reworkCount += 1;
  }

  const readinessPct = total > 0 ? Number(((readyCount / total) * 100).toFixed(1)) : 0;

  return {
    total,
    readyCount,
    startedCount,
    inProgressCount,
    waitingCount,
    heldCount,
    reworkCount,
    readinessPct,
  };
}

/**
 * Evaluates material readiness for a Work Order (or subset of doors via proportional ratio).
 * Strictly separates On-Hand, Reserved, Issued, and Incoming Stock:
 * Incoming stock NEVER counts as available stock before actual warehouse receipt!
 */
export function assessMaterialReadiness(
  wo: WorkOrderDto,
  warehouseStock: WarehouseStockDto[],
  targetDoorCount?: number
): MaterialReadinessSummary {
  if (!wo.hasBomSnapshot || wo.materialRequirements.length === 0) {
    return {
      overallStatus: "NEEDS_REVIEW",
      totalShortageItems: 0,
      maxCoverableDoors: 0,
      rows: [],
    };
  }

  const stockMap = new Map(warehouseStock.map((s) => [s.materialCode, s]));
  const totalDoors = Math.max(1, wo.units.length);
  const effectiveDoors =
    targetDoorCount !== undefined && targetDoorCount > 0
      ? Math.min(totalDoors, targetDoorCount)
      : totalDoors;
  const ratio = effectiveDoors / totalDoors;

  let totalShortageItems = 0;
  let maxCoverableDoors = totalDoors;
  const rows: MaterialCoverageRow[] = [];

  for (const req of wo.materialRequirements) {
    const stock = stockMap.get(req.materialCode);
    const onHandQty = stock?.onHandQty ?? 0;
    const warehouseReservedQty = stock?.reservedQty ?? 0;
    const incomingQty = stock?.incomingQty ?? 0;
    const incomingEta = stock?.incomingEta ?? null;

    // Available stock for THIS work order = free warehouse stock + already reserved specifically for this WO
    const freeWarehouseStock = Math.max(0, onHandQty - warehouseReservedQty);
    const availableForThisWo = Number((freeWarehouseStock + req.reservedQty).toFixed(2));

    const scopedRequired = Number((req.requiredQty * ratio).toFixed(2));
    const remainingToIssueQty = Math.max(
      0,
      Number((scopedRequired - req.issuedQty + req.returnedQty).toFixed(2))
    );

    const shortageQty = Math.max(
      0,
      Number((remainingToIssueQty - availableForThisWo).toFixed(2))
    );

    const perDoorNeed = req.requiredQty / totalDoors;
    if (perDoorNeed > 0) {
      const coveredTotal = req.issuedQty - req.returnedQty + availableForThisWo;
      const doorsCoveredByThisMat = Math.floor(coveredTotal / perDoorNeed);
      maxCoverableDoors = Math.min(maxCoverableDoors, Math.max(0, doorsCoveredByThisMat));
    }

    let coverageStatus: MaterialCoverageRow["coverageStatus"] = "COVERED";
    let impactNoteAr = "المادة مغطاة بالكامل للنطاق المطلوب.";
    let suggestedActionAr = "جاهزة للحجز أو الصرف عند الإطلاق.";

    if (shortageQty > 0) {
      totalShortageItems += 1;
      coverageStatus = availableForThisWo > 0 ? "PARTIAL" : "SHORTAGE";
      impactNoteAr = `نقص ${shortageQty} ${req.unitAr} (${
        incomingQty > 0
          ? `توجد شحنة واردة متوقعة ${incomingQty} ${req.unitAr} ولا تُحتسب قبل الاستلام الفعلي`
          : "لا يوجد توريد وارد مسجل حالياً"
      }).`;
      suggestedActionAr =
        maxCoverableDoors > 0
          ? `متابعة التوريد أو تنفيذ إطلاق جزئي مؤهل لعدد يصل إلى ${maxCoverableDoors} باباً.`
          : "إنشاء طلب متابعة توريد وتأجيل الإطلاق حتى استلام المادة.";
    }

    rows.push({
      requirement: req,
      onHandQty,
      warehouseReservedQty,
      availableForIssueQty: availableForThisWo,
      incomingQty,
      incomingEta,
      remainingToIssueQty,
      shortageQty,
      coverageStatus,
      impactNoteAr,
      suggestedActionAr,
    });
  }

  let overallStatus: MaterialReadinessSummary["overallStatus"] = "COMPLETE";
  if (totalShortageItems > 0) {
    overallStatus = maxCoverableDoors > 0 ? "PARTIAL" : "SHORTAGE";
  }

  return {
    overallStatus,
    totalShortageItems,
    maxCoverableDoors,
    rows,
  };
}

/**
 * 10-Point Manufacturing Release Gate Engine.
 * Blocks release if ANY mandatory condition fails; never allows silent override.
 */
export function evaluateReleaseGate(params: {
  workOrder: WorkOrderDto;
  catalogOrder: WorkOrderCatalogOrderDto | undefined;
  allWorkOrders: WorkOrderDto[];
  warehouseStock: WarehouseStockDto[];
  role: WorkOrderRoleKey;
  targetDoorCodes?: string[];
  batchCode?: string | null;
}): ReleaseGateAssessment {
  const { workOrder, catalogOrder, allWorkOrders, warehouseStock, role } = params;
  const perms = WO_ROLE_PERMISSIONS[role];

  const scopedUnits =
    params.targetDoorCodes && params.targetDoorCodes.length > 0
      ? workOrder.units.filter((u) => params.targetDoorCodes!.includes(u.doorCode))
      : workOrder.units;

  const unreleasedUnits = scopedUnits.filter((u) => u.releaseStatus !== "RELEASED");
  const assignedElsewhere = getActiveAssignedDoorsMap(allWorkOrders, workOrder.id);

  const checks: ReleaseGateCheck[] = [];

  // 1. Commercial order approved
  const isApproved = catalogOrder ? catalogOrder.approvalStatus === "APPROVED" : true;
  checks.push({
    code: "ORDER_APPROVED",
    index: 1,
    titleAr: "اعتماد الطلب التجاري المرجعي",
    status: isApproved ? "PASS" : "BLOCKING",
    explanationAr: isApproved
      ? `الطلب ${workOrder.commercialOrderCode} معتمد رسمياً ومؤهل للإنتاج.`
      : `الطلب ${workOrder.commercialOrderCode} غير معتمد بعد (${catalogOrder?.approvalStatus}) — يمنع إطلاق الإنتاج.`,
    actionTab: "plan",
  });

  // 2. Units eligible & not duplicated in another active WO
  const duplicatedUnits = scopedUnits.filter((u) => assignedElsewhere.has(u.doorCode));
  checks.push({
    code: "UNITS_UNIQUE",
    index: 2,
    titleAr: "أهلية الوحدات ومنع ازدواج الإسناد",
    status:
      scopedUnits.length === 0
        ? "BLOCKING"
        : duplicatedUnits.length > 0
          ? "BLOCKING"
          : "PASS",
    explanationAr:
      scopedUnits.length === 0
        ? "لا توجد وحدات أبواب محددة في نطاق الإطلاق."
        : duplicatedUnits.length > 0
          ? `تعارض إسناد: الباب ${duplicatedUnits[0]!.doorCode} مرتبط بأمر تشغيل فعال آخر (${assignedElsewhere.get(duplicatedUnits[0]!.doorCode)}).`
          : `جميع الوحدات المختارة (${scopedUnits.length} باب) فريدة ولا يوجد تكرار إسناد.`,
    actionTab: "execution",
  });

  // 3. Approved Specification Snapshot locked per unit
  const missingSpec = scopedUnits.filter((u) => !u.approvedSpecRevision);
  checks.push({
    code: "SPECS_SNAPSHOT",
    index: 3,
    titleAr: "تثبيت نسخة المواصفات المعتمدة لكل باب",
    status: missingSpec.length > 0 ? "BLOCKING" : "PASS",
    explanationAr:
      missingSpec.length > 0
        ? `${missingSpec.length} وحدة تفتقر إلى مرجع مواصفات معتمد.`
        : "جميع الوحدات مرتبطة بلقطة مواصفات معتمدة وغير قابلة للتعديل العشوائي.",
    actionTab: "execution",
  });

  // 4. Pending revisions affecting selected units resolved
  const impactedByRevision = scopedUnits.filter((u) => Boolean(u.pendingRevisionImpact));
  checks.push({
    code: "REVISIONS_RESOLVED",
    index: 4,
    titleAr: "حسم المراجعات المعتمدة أو المعلقة للوحدات",
    status: impactedByRevision.length > 0 ? "BLOCKING" : "PASS",
    explanationAr:
      impactedByRevision.length > 0
        ? `توجد ${impactedByRevision.length} وحدة متأثرة بمراجعة مواصفات غير محسومة (${impactedByRevision[0]!.pendingRevisionImpact}) — يمنع إطلاق الوحدات المتأثرة.`
        : "لا توجد مراجعات مواصفات معلقة تعارض إطلاق هذه الوحدات.",
    actionTab: "execution",
  });

  // 5. Approved BOM Snapshot available
  const hasBom = workOrder.hasBomSnapshot && workOrder.materialRequirements.length > 0;
  checks.push({
    code: "BOM_SNAPSHOT",
    index: 5,
    titleAr: "توفر قائمة المواد المعتمدة (BOM Snapshot)",
    status: hasBom ? "PASS" : "BLOCKING",
    explanationAr: hasBom
      ? `تم ربط ${workOrder.materialRequirements.length} بنود مواد معتمدة بأمر التشغيل.`
      : "لا توجد قائمة مواد معتمدة (BOM) مرتبطة بأمر التشغيل — لا يجوز الإطلاق بدون BOM.",
    actionTab: "materials",
  });

  // 6. Manufacturing Routing Valid
  checks.push({
    code: "ROUTING_VALID",
    index: 6,
    titleAr: "صلاحية مسار التصنيع المعتمد",
    status: workOrder.routingValid ? "PASS" : "BLOCKING",
    explanationAr: workOrder.routingValid
      ? "مسار المحطات الخمس + بوابة الجودة النهائية معتمد وصالح للتشغيل."
      : "مسار التصنيع غير مكتمل أو يحتاج مراجعة من القواعد والمحطات.",
    actionTab: "schedule",
  });

  // 7. Five Required Stations Defined
  const invalidStationRef = scopedUnits.some((u) => !u.routingSnapshotId);
  checks.push({
    code: "STATIONS_KNOWN",
    index: 7,
    titleAr: "تحديد المحطات الخمس المطلوبة",
    status: invalidStationRef ? "BLOCKING" : "PASS",
    explanationAr: invalidStationRef
      ? "بعض الوحدات تفتقر إلى مرجع مسار المحطات."
      : "المحطات الخمس (التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف) + الجودة معرفة بالكامل.",
    actionTab: "schedule",
  });

  // 8. Material Availability & Coverage for Target Release Scope
  const matReadiness = assessMaterialReadiness(
    workOrder,
    warehouseStock,
    scopedUnits.length
  );
  const matPassed = matReadiness.overallStatus === "COMPLETE";
  checks.push({
    code: "MATERIALS_ELIGIBLE",
    index: 8,
    titleAr: "أهلية وتغطية المواد لنطاق الإطلاق",
    status: !hasBom
      ? "UNVERIFIED"
      : matPassed
        ? "PASS"
        : "BLOCKING",
    explanationAr: !hasBom
      ? "تعذر التحقق من المواد لعدم وجود BOM معتمد."
      : matPassed
        ? `المواد متوفرة ومؤهلة بالكامل لتغطية ${scopedUnits.length} باباً في هذا الإطلاق.`
        : `يوجد نقص مواد في ${matReadiness.totalShortageItems} بند — أقصى عدد أبواب مؤهل للإطلاق الجزئي حالياً: ${matReadiness.maxCoverableDoors} باباً.`,
    actionTab: "materials",
  });

  // 9. Clear, Unreleased Scope + Valid Dates (Prevents duplicate releases!)
  const badDates =
    new Date(workOrder.plannedCompletionAt).getTime() <
    new Date(workOrder.plannedStartAt).getTime();
  const alreadyReleasedAll = scopedUnits.length > 0 && unreleasedUnits.length === 0;
  checks.push({
    code: "RELEASE_SCOPE_CLEAR",
    index: 9,
    titleAr: "وضوح نطاق الإطلاق وسلامة الجدول ومنع التكرار",
    status:
      alreadyReleasedAll || badDates || workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"
        ? "BLOCKING"
        : "PASS",
    explanationAr: alreadyReleasedAll
      ? "جميع الوحدات المحددة مُطلقة مسبقاً — لا يُسمح بتكرار إطلاق الوحدات نفسها."
      : badDates
        ? "تاريخ الإنجاز المستهدف يسبق تاريخ البدء المستهدف — يرجى تصحيح الجدولة."
        : workOrder.status === "CLOSED" || workOrder.status === "CANCELLED"
          ? "الأمر في حالة ختامية ولا يقبل الإطلاق."
          : `النطاق محدد بدقة: ${unreleasedUnits.length} وحدة جاهزة للإصدار التشغيلي.`,
    actionTab: "plan",
  });

  // 10. User Role Authority to Release
  checks.push({
    code: "ROLE_AUTHORITY",
    index: 10,
    titleAr: "صلاحية المستخدم لإطلاق الإنتاج",
    status: perms.canRelease ? "PASS" : "BLOCKING",
    explanationAr: perms.canRelease
      ? `الدور الحالي (${perms.titleAr}) مخوّل بإصدار تصريح الإطلاق للإنتاج.`
      : `الدور الحالي (${perms.titleAr}) لا يمتلك صلاحية إطلاق أوامر التشغيل (تتطلب مدير الإنتاج أو مدير المصنع).`,
    actionTab: "plan",
  });

  const blockingCount = checks.filter(
    (c) => c.status === "BLOCKING" || c.status === "UNVERIFIED"
  ).length;
  const warningCount = checks.filter((c) => c.status === "WARNING").length;

  return {
    workOrderNumber: workOrder.workOrderNumber,
    targetDoorCodes: unreleasedUnits.map((u) => u.doorCode),
    batchCode: params.batchCode ?? null,
    canRelease: blockingCount === 0 && unreleasedUnits.length > 0,
    blockingCount,
    warningCount,
    checks,
  };
}

/**
 * Derives all 8 Executive KPIs purely from active Work Orders and Units (Single Source of Truth).
 */
export function computeWorkOrdersKpis(
  workOrders: WorkOrderDto[],
  warehouseStock: WarehouseStockDto[]
): WorkOrdersKpis {
  let openWorkOrders = 0;
  let readyToRelease = 0;
  let inProgress = 0;
  let onHold = 0;
  let withMaterialShortage = 0;
  let productionComplete = 0;

  // Deduplicate door units by doorCode so no unit is ever double-counted!
  const seenDoors = new Map<string, WorkOrderUnitDto>();

  for (const wo of workOrders) {
    const isClosedOrCancelled = wo.status === "CLOSED" || wo.status === "CANCELLED";
    if (!isClosedOrCancelled) {
      openWorkOrders += 1;
      if (wo.status === "READY_TO_RELEASE") readyToRelease += 1;
      if (wo.status === "IN_PROGRESS" || wo.status === "RELEASED") inProgress += 1;
      if (wo.holdStatus !== "NONE") onHold += 1;
      if (wo.status === "PRODUCTION_COMPLETE") productionComplete += 1;

      const mat = assessMaterialReadiness(wo, warehouseStock);
      if (mat.totalShortageItems > 0) withMaterialShortage += 1;

      for (const u of wo.units) {
        if (!seenDoors.has(u.doorCode)) {
          seenDoors.set(u.doorCode, u);
        }
      }
    }
  }

  let doorsInManufacturing = 0;
  let doorsReadyAfterQc = 0;

  for (const unit of seenDoors.values()) {
    if (isUnitReadyAfterQc(unit)) {
      doorsReadyAfterQc += 1;
    } else if (
      unit.releaseStatus === "RELEASED" &&
      (unit.productionState === "IN_PROGRESS" ||
        unit.productionState === "QUEUED" ||
        unit.isRework ||
        unit.qualityState === "PENDING")
    ) {
      // Only doors whose production has actually been released/started (NOT mere planning!)
      if (unit.productionState !== "NOT_STARTED") {
        doorsInManufacturing += 1;
      }
    }
  }

  return {
    openWorkOrders,
    readyToRelease,
    inProgress,
    onHold,
    withMaterialShortage,
    doorsInManufacturing,
    doorsReadyAfterQc,
    productionComplete,
  };
}

/**
 * Estimates theoretical station workload across the 5 manufacturing stations.
 * Clearly marks planning conflicts vs actual operational delays.
 */
export function computeStationCapacity(
  workOrders: WorkOrderDto[]
): StationCapacityMetric[] {
  const openOrders = workOrders.filter(
    (wo) => wo.status !== "CLOSED" && wo.status !== "CANCELLED"
  );

  return PRODUCTION_STATIONS_5.map((st) => {
    let waitingDoors = 0;
    let activeDoors = 0;
    let completedDoors = 0;

    for (const wo of openOrders) {
      for (const u of wo.units) {
        if (u.currentStation === st.code) {
          if (u.productionState === "IN_PROGRESS") activeDoors += 1;
          else waitingDoors += 1;
        } else {
          // Check if unit has already progressed past this station
          const orderStations = ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING", "QUALITY_CHECK", "FINISHED"];
          const currentIdx = orderStations.indexOf(u.currentStation);
          const thisIdx = orderStations.indexOf(st.code);
          if (currentIdx > thisIdx) {
            completedDoors += 1;
          }
        }
      }
    }

    const expectedPendingOps = waitingDoors + activeDoors;
    const theoreticalLoadMinutes = expectedPendingOps * st.minutesPerDoorRef;
    const occupancyPct = Math.round(
      (theoreticalLoadMinutes / st.dailyShiftCapacityMinutes) * 100
    );

    return {
      stationCode: st.code,
      titleAr: st.titleAr,
      stepNumber: st.stepNumber,
      minutesPerDoorRef: st.minutesPerDoorRef,
      waitingDoors,
      activeDoors,
      completedDoors,
      theoreticalLoadMinutes,
      dailyShiftCapacityMinutes: st.dailyShiftCapacityMinutes,
      occupancyPct,
      isPlanningConflict: occupancyPct > 90,
    };
  });
}

/**
 * Validates whether a Work Order qualifies for PRODUCTION_COMPLETE.
 * Explicitly independent of commercial payment balance or delivery status!
 */
export function checkProductionCompletion(wo: WorkOrderDto): {
  eligible: boolean;
  reasonsAr: string[];
} {
  const reasonsAr: string[] = [];
  if (wo.units.length === 0) {
    reasonsAr.push("لا توجد وحدات أبواب مشمولة في الأمر.");
  }
  const notReady = wo.units.filter((u) => !isUnitReadyAfterQc(u));
  if (notReady.length > 0) {
    reasonsAr.push(
      `لا تزال هناك ${notReady.length} وحدة غير جاهزة بعد الجودة (مثل ${notReady[0]!.doorCode}).`
    );
  }
  const activeRework = wo.units.filter((u) => u.isRework || u.qualityState === "REWORK_REQUIRED");
  if (activeRework.length > 0) {
    reasonsAr.push(`توجد ${activeRework.length} وحدة تحت إعادة العمل ولم تجتز الجودة.`);
  }
  const heldUnits = wo.units.filter((u) => u.isHeld);
  if (heldUnits.length > 0) {
    reasonsAr.push(`توجد ${heldUnits.length} وحدة موقوفة غير محسومة.`);
  }
  if (wo.status === "CLOSED" || wo.status === "CANCELLED") {
    reasonsAr.push("الأمر مغلق أو ملغى بالفعل.");
  }

  return { eligible: reasonsAr.length === 0, reasonsAr };
}

/**
 * Validates whether a Work Order qualifies for Administrative Closure (CLOSED).
 * Does NOT auto-settle commercial payments or inventory adjustments!
 */
export function checkClosureEligibility(
  wo: WorkOrderDto,
  role: WorkOrderRoleKey
): { eligible: boolean; reasonsAr: string[] } {
  const reasonsAr: string[] = [];
  const perms = WO_ROLE_PERMISSIONS[role];
  if (!perms.canCompleteAndClose) {
    reasonsAr.push(`الدور الحالي (${perms.titleAr}) غير مخول بإغلاق أمر التشغيل.`);
  }
  if (wo.status !== "PRODUCTION_COMPLETE") {
    reasonsAr.push("يجب أن يكون أمر التشغيل في حالة «مكتمل إنتاجياً» أولاً قبل الإغلاق.");
  }
  const activeOps = wo.operations.filter((o) => o.status === "ACTIVE");
  if (activeOps.length > 0) {
    reasonsAr.push(`توجد ${activeOps.length} عملية تشغيل نشطة لم تُغلق في المحطات.`);
  }
  const openIssues = wo.issueOrders.filter(
    (io) => io.status === "DRAFT" || io.status === "APPROVED_FOR_ISSUE" || io.status === "PARTIAL"
  );
  if (openIssues.length > 0) {
    reasonsAr.push(
      `توجد ${openIssues.length} أوامر صرف مواد مفتوحة (${openIssues[0]!.issueNumber}) تحتاج تسوية أو تنفيذ قبل الإغلاق.`
    );
  }
  const openHolds = wo.holds.filter((h) => !h.endedAt);
  if (openHolds.length > 0) {
    reasonsAr.push("يوجد سجل إيقاف مفتوح يجب إنهاؤه قبل الإغلاق.");
  }
  return { eligible: reasonsAr.length === 0, reasonsAr };
}

/**
 * Validates an imported Work Orders JSON bundle without mutating or silently overwriting existing records.
 */
export function validateWorkOrderJsonImport(
  rawText: string,
  existingWorkOrders: WorkOrderDto[]
): {
  ok: boolean;
  errorsAr: string[];
  importableOrders: WorkOrderDto[];
  skippedDuplicates: string[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorsAr: ["صيغة ملف JSON غير صالحة — لم يتم تعديل أي بيانات."],
      importableOrders: [],
      skippedDuplicates: [],
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      errorsAr: ["بنية الملف غير متوافقة مع مخطط أوامر تشغيل سنديان."],
      importableOrders: [],
      skippedDuplicates: [],
    };
  }

  const obj = parsed as Record<string, unknown>;
  const errorsAr: string[] = [];

  if (obj.schemaVersion !== "1.0.0") {
    errorsAr.push(`إصدار المخطط غير مدعوم (${String(obj.schemaVersion ?? "غير محدد")}). المتوقع 1.0.0.`);
  }
  if (!Array.isArray(obj.workOrders)) {
    errorsAr.push("الملف لا يحتوي على مصفوفة أوامر التشغيل (workOrders).");
    return { ok: false, errorsAr, importableOrders: [], skippedDuplicates: [] };
  }

  const existingWoNums = new Set(existingWorkOrders.map((w) => w.workOrderNumber));
  const activeAssignedDoors = getActiveAssignedDoorsMap(existingWorkOrders);
  const validStatuses = new Set([
    "DRAFT",
    "PLANNED",
    "READY_TO_RELEASE",
    "RELEASED",
    "IN_PROGRESS",
    "PRODUCTION_COMPLETE",
    "CLOSED",
    "CANCELLED",
  ]);

  const importableOrders: WorkOrderDto[] = [];
  const skippedDuplicates: string[] = [];

  for (let i = 0; i < obj.workOrders.length; i += 1) {
    const raw = obj.workOrders[i] as Partial<WorkOrderDto>;
    if (!raw?.workOrderNumber || !raw.commercialOrderCode) {
      errorsAr.push(`السجل رقم ${i + 1}: يفتقر إلى رقم أمر التشغيل أو رقم الطلب التجاري.`);
      continue;
    }
    if (!validStatuses.has(String(raw.status))) {
      errorsAr.push(`الأمر ${raw.workOrderNumber}: حالة غير صالحة (${String(raw.status)}).`);
      continue;
    }
    if (
      raw.plannedStartAt &&
      raw.plannedCompletionAt &&
      new Date(raw.plannedCompletionAt).getTime() < new Date(raw.plannedStartAt).getTime()
    ) {
      errorsAr.push(`الأمر ${raw.workOrderNumber}: تاريخ الإنجاز المستهدف يسبق تاريخ البدء.`);
      continue;
    }

    if (existingWoNums.has(raw.workOrderNumber)) {
      // Idempotent re-import: never overwrite or duplicate existing orders/events!
      skippedDuplicates.push(raw.workOrderNumber);
      continue;
    }

    const units = Array.isArray(raw.units) ? raw.units : [];
    const conflictingDoor = units.find((u) => activeAssignedDoors.has(u.doorCode));
    if (conflictingDoor && isActiveWorkOrderStatus(raw.status as WorkOrderDto["status"])) {
      errorsAr.push(
        `الأمر ${raw.workOrderNumber}: الباب ${conflictingDoor.doorCode} مسند مسبقاً إلى الأمر الفعال ${activeAssignedDoors.get(conflictingDoor.doorCode)}.`
      );
      continue;
    }

    importableOrders.push(raw as WorkOrderDto);
  }

  return {
    ok: errorsAr.length === 0,
    errorsAr,
    importableOrders,
    skippedDuplicates,
  };
}
