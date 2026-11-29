import {
  WorkOrderHoldStatus,
  WorkOrderStatus,
  type Prisma,
} from "@prisma/client";
import { seedWorkOrdersData } from "../../../prisma/seed-work-orders";
import {
  PRODUCTION_STATIONS_5,
  WO_ROLE_PERMISSIONS,
} from "@/domain/work-orders/constants";
import {
  assessMaterialReadiness,
  checkClosureEligibility,
  checkProductionCompletion,
  computeStationCapacity,
  computeWorkOrdersKpis,
  evaluateReleaseGate,
  getActiveAssignedDoorsMap,
  validateWorkOrderJsonImport,
} from "@/domain/work-orders/engine";
import type {
  CatalogOrderDoorSpec,
  MaterialIssueLine,
  WarehouseStockDto,
  WorkOrderBatchDto,
  WorkOrderCatalogOrderDto,
  WorkOrderDto,
  WorkOrderEventDto,
  WorkOrderHoldDto,
  WorkOrderHoldStatusType,
  WorkOrderMaterialIssueDto,
  WorkOrderMaterialReqDto,
  WorkOrderOperationDto,
  WorkOrderPriority,
  WorkOrderRoleKey,
  WorkOrderStationCode,
  WorkOrderStatusType,
  WorkOrderUnitDto,
  WorkOrdersSnapshot,
} from "@/domain/work-orders/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";
import {
  fetchLivePublishedGovernanceRefs,
  syncWorkOrderIssueExecutionToInventory,
  syncWorkOrderIssueRequestToInventory,
} from "./inventory-work-order-bridge";
import {
  reconcileApprovedToWorkOrderCatalog,
} from "./order-lifecycle-sync";

export class WorkOrderDomainError extends Error {
  statusCode: number;
  details?: string[];

  constructor(message: string, statusCode = 400, details?: string[]) {
    super(message);
    this.name = "WorkOrderDomainError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

const WORK_ORDER_INCLUDE = {
  batches: { orderBy: { batchCode: "asc" as const } },
  units: { orderBy: { doorCode: "asc" as const } },
  materialRequirements: { orderBy: { materialCode: "asc" as const } },
  issueOrders: { orderBy: { createdAt: "desc" as const } },
  holds: { orderBy: { startedAt: "desc" as const } },
  operations: { orderBy: { startedAt: "desc" as const } },
  events: { orderBy: { occurredAt: "desc" as const } },
} satisfies Prisma.WorkOrderInclude;

type WorkOrderRowWithRelations = Prisma.WorkOrderGetPayload<{
  include: typeof WORK_ORDER_INCLUDE;
}>;

function makeCode(prefix: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ts = Date.now().toString().slice(-5);
  return `${prefix}-${ts}-${rand}`;
}

function mapWorkOrderRow(row: WorkOrderRowWithRelations): WorkOrderDto {
  const batches: WorkOrderBatchDto[] = row.batches.map((b) => ({
    id: b.id,
    batchCode: b.batchCode,
    workOrderId: b.workOrderId,
    unitCodes: Array.isArray(b.unitCodesJson) ? (b.unitCodesJson as string[]) : [],
    status: b.status as WorkOrderBatchDto["status"],
    priority: b.priority as WorkOrderPriority,
    plannedStartAt: b.plannedStartAt.toISOString(),
    plannedCompletionAt: b.plannedCompletionAt.toISOString(),
    releasedAt: b.releasedAt ? b.releasedAt.toISOString() : null,
    releasedBy: b.releasedBy,
    holdStatus: b.holdStatus as WorkOrderHoldStatusType,
    notes: b.notes,
  }));

  const units: WorkOrderUnitDto[] = row.units.map((u) => ({
    id: u.id,
    workOrderId: u.workOrderId,
    doorCode: u.doorCode,
    batchCode: u.batchCode,
    modelCode: u.modelCode as WorkOrderUnitDto["modelCode"],
    colorNameAr: u.colorNameAr,
    colorCode: u.colorCode,
    widthMm: u.widthMm,
    heightMm: u.heightMm,
    wallThicknessMm: u.wallThicknessMm,
    swingAr: u.swingAr,
    lockAr: u.lockAr,
    frameAr: u.frameAr,
    approvedSpecRevision: u.approvedSpecRevision,
    bomSnapshotId: u.bomSnapshotId,
    routingSnapshotId: u.routingSnapshotId,
    releaseStatus: u.releaseStatus as WorkOrderUnitDto["releaseStatus"],
    currentStation: u.currentStation as WorkOrderStationCode,
    productionState: u.productionState as WorkOrderUnitDto["productionState"],
    qualityState: u.qualityState as WorkOrderUnitDto["qualityState"],
    isHeld: u.isHeld,
    holdReason: u.holdReason,
    isRework: u.isRework,
    reworkReason: u.reworkReason,
    pendingRevisionImpact: u.pendingRevisionImpact,
    readyAt: u.readyAt ? u.readyAt.toISOString() : null,
    lastEventAt: u.lastEventAt.toISOString(),
  }));

  const materialRequirements: WorkOrderMaterialReqDto[] =
    row.materialRequirements.map((m) => ({
      id: m.id,
      workOrderId: m.workOrderId,
      batchCode: m.batchCode,
      materialCode: m.materialCode,
      materialNameAr: m.materialNameAr,
      unitAr: m.unitAr,
      requiredQty: m.requiredQty,
      wastePolicyAr: m.wastePolicyAr,
      reservedQty: m.reservedQty,
      issuedQty: m.issuedQty,
      returnedQty: m.returnedQty,
    }));

  const issueOrders: WorkOrderMaterialIssueDto[] = row.issueOrders.map((io) => ({
    id: io.id,
    issueNumber: io.issueNumber,
    workOrderId: io.workOrderId,
    batchCode: io.batchCode,
    status: io.status as WorkOrderMaterialIssueDto["status"],
    lines: Array.isArray(io.linesJson)
      ? (io.linesJson as unknown as MaterialIssueLine[])
      : [],
    createdBy: io.createdBy,
    executedBy: io.executedBy,
    executedAt: io.executedAt ? io.executedAt.toISOString() : null,
    createdAt: io.createdAt.toISOString(),
  }));

  const holds: WorkOrderHoldDto[] = row.holds.map((h) => ({
    id: h.id,
    holdCode: h.holdCode,
    workOrderId: h.workOrderId,
    scope: h.scope as WorkOrderHoldDto["scope"],
    affectedDoorCodes: Array.isArray(h.affectedDoorCodesJson)
      ? (h.affectedDoorCodesJson as string[])
      : [],
    reasonCode: h.reasonCode,
    descriptionAr: h.descriptionAr,
    startedBy: h.startedBy,
    startedAt: h.startedAt.toISOString(),
    endedBy: h.endedBy,
    endedAt: h.endedAt ? h.endedAt.toISOString() : null,
  }));

  const operations: WorkOrderOperationDto[] = row.operations.map((op) => ({
    id: op.id,
    operationCode: op.operationCode,
    workOrderId: op.workOrderId,
    doorCode: op.doorCode,
    stationCode: op.stationCode as WorkOrderStationCode,
    status: op.status as WorkOrderOperationDto["status"],
    operatorName: op.operatorName,
    startedAt: op.startedAt.toISOString(),
    completedAt: op.completedAt ? op.completedAt.toISOString() : null,
    qualityRelated: op.qualityRelated,
    notesAr: op.notesAr,
  }));

  const events: WorkOrderEventDto[] = row.events.map((ev) => ({
    id: ev.id,
    eventCode: ev.eventCode,
    workOrderId: ev.workOrderId,
    eventType: ev.eventType,
    titleAr: ev.titleAr,
    actorName: ev.actorName,
    actorRole: ev.actorRole,
    reasonAr: ev.reasonAr,
    entityRef: ev.entityRef,
    beforeState: ev.beforeState,
    afterState: ev.afterState,
    correlationId: ev.correlationId,
    occurredAt: ev.occurredAt.toISOString(),
  }));

  return {
    id: row.id,
    workOrderNumber: row.workOrderNumber,
    commercialOrderCode: row.commercialOrderCode,
    customerName: row.customerName,
    projectName: row.projectName,
    status: row.status as WorkOrderStatusType,
    priority: row.priority as WorkOrderPriority,
    holdStatus: row.holdStatus as WorkOrderHoldStatusType,
    holdReasonSummary: row.holdReasonSummary,
    plannedStartAt: row.plannedStartAt.toISOString(),
    plannedCompletionAt: row.plannedCompletionAt.toISOString(),
    releasedAt: row.releasedAt ? row.releasedAt.toISOString() : null,
    productionCompletedAt: row.productionCompletedAt
      ? row.productionCompletedAt.toISOString()
      : null,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    createdBy: row.createdBy,
    productionManagerName: row.productionManagerName,
    revisionNumber: row.revisionNumber,
    publishedRulesVersion: row.publishedRulesVersion ?? null,
    publishedCatalogVersion: row.publishedCatalogVersion ?? null,
    hasBomSnapshot: row.hasBomSnapshot,
    routingValid: row.routingValid,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    batches,
    units,
    materialRequirements,
    issueOrders,
    holds,
    operations,
    events,
  };
}

let activeWorkOrderSeedPromise: Promise<void> | null = null;

async function ensureWorkOrdersSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeWorkOrderSeedPromise) {
    await activeWorkOrderSeedPromise;
    return;
  }
  const existingCount = await prisma.workOrder.count();
  if (existingCount > 0) return;

  activeWorkOrderSeedPromise = seedWorkOrdersData(prisma, false)
    .catch((err: unknown) => {
      // Tolerate concurrent seed P2002 races cleanly
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeWorkOrderSeedPromise = null;
    });
  await activeWorkOrderSeedPromise;
}

export async function getWorkOrdersSnapshot(): Promise<WorkOrdersSnapshot> {
  // Ensure seed data exists on fresh database (concurrency-safe)
  await ensureWorkOrdersSeededSafe();
  await reconcileApprovedToWorkOrderCatalog();

  const [workOrderRows, stockRows, catalogRows, govRefs] = await Promise.all([
    prisma.workOrder.findMany({
      include: WORK_ORDER_INCLUDE,
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.workOrderWarehouseStock.findMany({
      orderBy: { materialCode: "asc" },
    }),
    prisma.workOrderCatalogOrder.findMany({
      orderBy: { orderCode: "asc" },
    }),
    fetchLivePublishedGovernanceRefs(),
  ]);

  const workOrders = workOrderRows.map(mapWorkOrderRow);

  const warehouseStock: WarehouseStockDto[] = stockRows.map((s) => ({
    id: s.id,
    materialCode: s.materialCode,
    nameAr: s.nameAr,
    category: s.category,
    unitAr: s.unitAr,
    onHandQty: s.onHandQty,
    reservedQty: s.reservedQty,
    // Strictly available = max(0, onHand - reserved); NEVER includes incomingQty!
    availableQty: Math.max(0, Number((s.onHandQty - s.reservedQty).toFixed(2))),
    incomingQty: s.incomingQty,
    incomingEta: s.incomingEta,
    wastePct: s.wastePct,
  }));

  const catalogOrders: WorkOrderCatalogOrderDto[] = catalogRows.map((co) => ({
    id: co.id,
    orderCode: co.orderCode,
    customerName: co.customerName,
    projectName: co.projectName,
    distributorName: co.distributorName,
    salesRepName: co.salesRepName,
    city: co.city,
    approvalStatus: co.approvalStatus as WorkOrderCatalogOrderDto["approvalStatus"],
    approvedAt: co.approvedAt ? co.approvedAt.toISOString() : null,
    approvedBy: co.approvedBy,
    unpaidBalanceHalala: co.unpaidBalanceHalala,
    deliveryHoldReason: co.deliveryHoldReason,
    pendingRevisionCode: co.pendingRevisionCode,
    revisionSummaryAr: co.revisionSummaryAr,
    doors: Array.isArray(co.doorsJson)
      ? (co.doorsJson as unknown as CatalogOrderDoorSpec[])
      : [],
  }));

  const kpis = computeWorkOrdersKpis(workOrders, warehouseStock);
  const stationCapacity = computeStationCapacity(workOrders);

  return {
    generatedAt: new Date().toISOString(),
    activePublishedRulesVersion: govRefs.rulesVersion,
    activePublishedCatalogVersion: govRefs.catalogVersion,
    workOrders,
    warehouseStock,
    catalogOrders,
    kpis,
    stationCapacity,
  };
}

export function buildBomRequirementsForDoors(doors: CatalogOrderDoorSpec[]): Array<{
  materialCode: string;
  materialNameAr: string;
  unitAr: string;
  requiredQty: number;
  wastePolicyAr: string;
}> {
  const n = doors.length;
  const glassCount = doors.filter((d) => d.modelCode === "GLASS-S").length;

  const list = [
    {
      materialCode: "MAT-LOCK-STD",
      materialNameAr: "أقفال داخلية قياسية ومغناطيسية",
      unitAr: "قطعة",
      requiredQty: n,
      wastePolicyAr: "1 قفل / باب (صافي)",
    },
    {
      materialCode: "MAT-HINGE-SS",
      materialNameAr: "مفصلات ستانلس ستيل 304",
      unitAr: "قطعة",
      requiredQty: n * 4,
      wastePolicyAr: "4 مفصلات / باب",
    },
    {
      materialCode: "MAT-ARCH-WPC",
      materialNameAr: "براويز WPC مطابقة للتشطيب",
      unitAr: "قطعة",
      requiredQty: Math.ceil(n * 5 * 1.08),
      wastePolicyAr: "شامل هالك معياري 8%",
    },
    {
      materialCode: "MAT-RUBBER-EPDM",
      materialNameAr: "ربر EPDM مانع للاهتزاز والصوت",
      unitAr: "متر",
      requiredQty: Math.ceil(n * 6 * 1.05),
      wastePolicyAr: "شامل هالك معياري 5%",
    },
    {
      materialCode: "MAT-WPC-PANEL",
      materialNameAr: "ألواح WPC خام 45 مم عالية الكثافة",
      unitAr: "لوح",
      requiredQty: Math.ceil(n * 1.04),
      wastePolicyAr: "شامل هالك معياري 4%",
    },
  ];

  if (glassCount > 0) {
    list.push({
      materialCode: "MAT-GLASS-FR",
      materialNameAr: "شرائح زجاج أمان مصنفر 6 مم (GLASS-S)",
      unitAr: "وحدة",
      requiredQty: glassCount,
      wastePolicyAr: "1 شريحة / باب زجاجي",
    });
  }

  return list;
}

export interface CreateWorkOrderInput {
  role: WorkOrderRoleKey;
  commercialOrderCode: string;
  selectedDoorCodes: string[];
  priority: WorkOrderPriority;
  plannedStartAt: string;
  plannedCompletionAt: string;
  initialStatus?: "DRAFT" | "PLANNED";
  splitIntoTwoBatches?: boolean;
  batch1Size?: number;
  productionManagerName?: string;
  notes?: string;
}

export async function createWorkOrder(input: CreateWorkOrderInput): Promise<{
  created: WorkOrderDto;
  snapshot: WorkOrdersSnapshot;
}> {
  const perms = WO_ROLE_PERMISSIONS[input.role];
  if (!perms || !perms.canCreate) {
    throw new WorkOrderDomainError(
      `الدور الحالي (${perms?.titleAr ?? input.role}) لا يمتلك صلاحية إنشاء أوامر تشغيل جديدة.`,
      403
    );
  }

  await ensureWorkOrdersSeededSafe();
  await reconcileApprovedToWorkOrderCatalog();

  const catalogRow = await prisma.workOrderCatalogOrder.findUnique({
    where: { orderCode: input.commercialOrderCode },
  });
  if (!catalogRow) {
    throw new WorkOrderDomainError(
      `الطلب التجاري ${input.commercialOrderCode} غير موجود في سجل الطلبات.`,
      404
    );
  }
  if (catalogRow.approvalStatus !== "APPROVED") {
    throw new WorkOrderDomainError(
      `لا يمكن إنشاء أمر تشغيل من الطلب ${catalogRow.orderCode} لأنه غير معتمد بعد (${catalogRow.approvalStatus}). يجب استكمال الاعتماد أولاً من شاشة الاعتماد 07-approval.`,
      400
    );
  }

  const start = new Date(input.plannedStartAt);
  const end = new Date(input.plannedCompletionAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new WorkOrderDomainError("تواريخ الجدولة غير صالحة.", 400);
  }
  if (end.getTime() < start.getTime()) {
    throw new WorkOrderDomainError(
      "تاريخ الإنجاز المستهدف لا يمكن أن يسبق تاريخ البدء المستهدف.",
      400
    );
  }

  const catalogDoors = (
    Array.isArray(catalogRow.doorsJson) ? catalogRow.doorsJson : []
  ) as unknown as CatalogOrderDoorSpec[];
  const selectedDoors = catalogDoors.filter((d) =>
    input.selectedDoorCodes.includes(d.doorCode)
  );
  if (selectedDoors.length === 0) {
    throw new WorkOrderDomainError(
      "يجب اختيار باب واحد على الأقل من الطلب التجاري المعتمد.",
      400
    );
  }

  // Strictly enforce Double-Assignment Prevention across all active Work Orders!
  const currentSnapshot = await getWorkOrdersSnapshot();
  const activeAssigned = getActiveAssignedDoorsMap(currentSnapshot.workOrders);
  const duplicates = selectedDoors.filter((d) => activeAssigned.has(d.doorCode));
  if (duplicates.length > 0) {
    throw new WorkOrderDomainError(
      `منع ازدواج الإسناد: الباب ${duplicates[0]!.doorCode} مسند مسبقاً إلى أمر التشغيل الفعال ${activeAssigned.get(duplicates[0]!.doorCode)}.`,
      409,
      duplicates.map(
        (d) => `${d.doorCode} ← ${activeAssigned.get(d.doorCode)}`
      )
    );
  }

  // Determine sequential suffix for this commercial order (e.g., WO-2026-0061-01, -02)
  const existingForOrder = await prisma.workOrder.findMany({
    where: { commercialOrderCode: catalogRow.orderCode },
    select: { workOrderNumber: true },
  });
  const baseOrderNum = catalogRow.orderCode.replace(/^ORD-/, "");
  let seq = existingForOrder.length + 1;
  let woNumber = `WO-${baseOrderNum}-${String(seq).padStart(2, "0")}`;
  const existingSet = new Set(existingForOrder.map((e) => e.workOrderNumber));
  while (existingSet.has(woNumber)) {
    seq += 1;
    woNumber = `WO-${baseOrderNum}-${String(seq).padStart(2, "0")}`;
  }

  const initialStatus =
    input.initialStatus === "DRAFT"
      ? WorkOrderStatus.DRAFT
      : WorkOrderStatus.PLANNED;

  // Optional 2-batch split
  const doSplit =
    Boolean(input.splitIntoTwoBatches) && selectedDoors.length >= 2;
  const splitIdx = doSplit
    ? Math.max(
        1,
        Math.min(
          selectedDoors.length - 1,
          input.batch1Size ?? Math.ceil(selectedDoors.length / 2)
        )
      )
    : selectedDoors.length;

  const b1Doors = selectedDoors.slice(0, splitIdx);
  const b2Doors = doSplit ? selectedDoors.slice(splitIdx) : [];

  const midDate = new Date(
    start.getTime() + Math.floor((end.getTime() - start.getTime()) / 2)
  );

  const batchesCreate = doSplit
    ? [
        {
          batchCode: `${woNumber}-B1`,
          unitCodesJson: b1Doors.map((d) => d.doorCode),
          status: "PLANNED",
          priority: input.priority,
          plannedStartAt: start,
          plannedCompletionAt: midDate,
          holdStatus: WorkOrderHoldStatus.NONE,
          notes: `الدفعة الأولى (${b1Doors.length} باب)`,
        },
        {
          batchCode: `${woNumber}-B2`,
          unitCodesJson: b2Doors.map((d) => d.doorCode),
          status: "PLANNED",
          priority: input.priority,
          plannedStartAt: midDate,
          plannedCompletionAt: end,
          holdStatus: WorkOrderHoldStatus.NONE,
          notes: `الدفعة الثانية (${b2Doors.length} باب)`,
        },
      ]
    : [
        {
          batchCode: `${woNumber}-B1`,
          unitCodesJson: selectedDoors.map((d) => d.doorCode),
          status: "PLANNED",
          priority: input.priority,
          plannedStartAt: start,
          plannedCompletionAt: end,
          holdStatus: WorkOrderHoldStatus.NONE,
          notes: `الدفعة الموحدة (${selectedDoors.length} باب)`,
        },
      ];

  const bomReqs = buildBomRequirementsForDoors(selectedDoors);
  const govRefs = await fetchLivePublishedGovernanceRefs();
  const frozenRulesVersion = govRefs.rulesVersion ?? "RULES-V3";
  const frozenCatalogVersion = govRefs.catalogVersion ?? "CAT-V3";

  const createdRow = await prisma.workOrder.create({
    data: {
      workOrderNumber: woNumber,
      commercialOrderCode: catalogRow.orderCode,
      customerName: catalogRow.customerName,
      projectName: catalogRow.projectName,
      status: initialStatus,
      priority: input.priority,
      holdStatus: WorkOrderHoldStatus.NONE,
      plannedStartAt: start,
      plannedCompletionAt: end,
      createdBy: perms.actorName,
      productionManagerName:
        input.productionManagerName?.trim() || "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: frozenRulesVersion,
      publishedCatalogVersion: frozenCatalogVersion,
      hasBomSnapshot: true,
      routingValid: true,
      notes: input.notes?.trim() || null,
      batches: { create: batchesCreate },
      units: {
        create: selectedDoors.map((d, idx) => ({
          doorCode: d.doorCode,
          batchCode:
            doSplit && idx >= splitIdx ? `${woNumber}-B2` : `${woNumber}-B1`,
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
          isRework: false,
          pendingRevisionImpact: d.pendingRevisionImpact ?? null,
        })),
      },
      materialRequirements: {
        create: bomReqs.map((m) => ({
          ...m,
          reservedQty: 0,
          issuedQty: 0,
          returnedQty: 0,
        })),
      },
      events: {
        create: [
          {
            eventCode: makeCode("EVT-CRT"),
            eventType: "WO_CREATED",
            titleAr: `إنشاء أمر التشغيل ${woNumber} من الطلب المعتمد ${catalogRow.orderCode} (${selectedDoors.length} باب${doSplit ? " — مقسم إلى دفعتين" : ""})`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: woNumber,
            afterState: initialStatus,
            reasonAr:
              "تم تثبيت لقطة المواصفات المعتمدة وBOM دون إطلاق تلقائي للإنتاج ودون خصم مخزني.",
          },
        ],
      },
    },
    include: WORK_ORDER_INCLUDE,
  });

  const createdDto = mapWorkOrderRow(createdRow);
  await runLifecycleJobs([{ kind: "WF_WORK_ORDER_EVENT", payload: {
    workOrder: createdDto,
    eventKind: "WO_CREATED",
    actorName: perms.actorName,
    actorRole: input.role,
    actorRoleLabelAr: perms.titleAr,
    reasonAr: `تثبيت القواعد المنشورة (${frozenRulesVersion}) والكتالوج (${frozenCatalogVersion}) دون إطلاق تلقائي للإنتاج.`,
  } }]);

  const snapshot = await getWorkOrdersSnapshot();
  return {
    created: createdDto,
    snapshot,
  };
}

export type WorkOrderActionPayload =
  | {
      action: "UPDATE_PLAN";
      role: WorkOrderRoleKey;
      workOrderId: string;
      priority: WorkOrderPriority;
      plannedStartAt: string;
      plannedCompletionAt: string;
      productionManagerName: string;
      notes?: string;
      promoteToPlanned?: boolean;
    }
  | {
      action: "SPLIT_BATCH";
      role: WorkOrderRoleKey;
      workOrderId: string;
      batch1Count: number;
    }
  | {
      action: "RESERVE_MATERIALS";
      role: WorkOrderRoleKey;
      workOrderId: string;
    }
  | {
      action: "REQUEST_MATERIAL_ISSUE";
      role: WorkOrderRoleKey;
      workOrderId: string;
      batchCode?: string | null;
    }
  | {
      action: "EXECUTE_MATERIAL_ISSUE";
      role: WorkOrderRoleKey;
      workOrderId: string;
      issueId: string;
    }
  | {
      action: "RELEASE_WORK_ORDER";
      role: WorkOrderRoleKey;
      workOrderId: string;
      batchCode?: string | null;
      targetDoorCodes?: string[];
    }
  | {
      action: "HOLD_WORK_ORDER";
      role: WorkOrderRoleKey;
      workOrderId: string;
      scope: "FULL" | "BATCH" | "UNITS";
      batchCode?: string | null;
      doorCodes?: string[];
      reasonCode: string;
      descriptionAr: string;
    }
  | {
      action: "RESUME_WORK_ORDER";
      role: WorkOrderRoleKey;
      workOrderId: string;
      holdId?: string;
      resumeNoteAr: string;
    }
  | {
      action: "HANDLE_REVISION";
      role: WorkOrderRoleKey;
      workOrderId: string;
      doorCode: string;
      decision: "APPLY_UNSTARTED" | "REWORK_NEW_SPEC" | "KEEP_ORIGINAL_SPEC";
    }
  | {
      action: "RECORD_SHOP_FLOOR_EVENT";
      role: WorkOrderRoleKey;
      workOrderId: string;
      doorCode: string;
      eventKind:
        | "START_STATION"
        | "COMPLETE_STATION"
        | "PASS_QUALITY"
        | "RECORD_REWORK";
      reworkReason?: string;
      reworkStation?: WorkOrderStationCode;
    }
  | {
      action: "MARK_PRODUCTION_COMPLETE";
      role: WorkOrderRoleKey;
      workOrderId: string;
    }
  | {
      action: "CLOSE_WORK_ORDER";
      role: WorkOrderRoleKey;
      workOrderId: string;
      closureNoteAr?: string;
    }
  | {
      action: "CANCEL_WORK_ORDER";
      role: WorkOrderRoleKey;
      workOrderId: string;
      reasonAr: string;
      acknowledgeStarted?: boolean;
    }
  | {
      action: "IMPORT_JSON";
      role: WorkOrderRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: WorkOrderRoleKey;
    };

const NEXT_STATION_MAP: Record<WorkOrderStationCode, WorkOrderStationCode> = {
  QUEUE: "CLADDING",
  CLADDING: "CUTTING",
  CUTTING: "AUTO_LINE",
  AUTO_LINE: "FRAMES",
  FRAMES: "PACKAGING",
  PACKAGING: "QUALITY_CHECK",
  QUALITY_CHECK: "QUALITY_CHECK",
  FINISHED: "FINISHED",
};

export async function executeWorkOrderAction(
  payload: WorkOrderActionPayload
): Promise<{
  messageAr: string;
  snapshot: WorkOrdersSnapshot;
  meta?: Record<string, unknown>;
}> {
  const perms = WO_ROLE_PERMISSIONS[payload.role];
  if (!perms) {
    throw new WorkOrderDomainError("دور المستخدم غير معروف.", 400);
  }

  if (payload.action === "RESET_DEMO_DATA") {
    await seedWorkOrdersData(prisma, true);
    const snapshot = await getWorkOrdersSnapshot();
    return {
      messageAr: "تمت إعادة تعيين جميع أوامر التشغيل والمخزون للبيانات المرجعية القياسية.",
      snapshot,
    };
  }

  if (payload.action === "IMPORT_JSON") {
    if (!perms.canCreate) {
      throw new WorkOrderDomainError(
        `الدور (${perms.titleAr}) لا يمتلك صلاحية استيراد أوامر التشغيل.`,
        403
      );
    }
    const current = await getWorkOrdersSnapshot();
    const validation = validateWorkOrderJsonImport(
      payload.rawJson,
      current.workOrders
    );
    if (!validation.ok) {
      throw new WorkOrderDomainError(
        validation.errorsAr[0] ?? "فشل التحقق من ملف JSON المستورد.",
        400,
        validation.errorsAr
      );
    }

    await prisma.$transaction(async (tx) => {
      for (const wo of validation.importableOrders) {
        await tx.workOrder.create({
          data: {
            workOrderNumber: wo.workOrderNumber,
            commercialOrderCode: wo.commercialOrderCode,
            customerName: wo.customerName || "عميل مستورد",
            projectName: wo.projectName || "مشروع مستورد",
            status: wo.status as WorkOrderStatus,
            priority: wo.priority || "normal",
            holdStatus: (wo.holdStatus || "NONE") as WorkOrderHoldStatus,
            holdReasonSummary: wo.holdReasonSummary ?? null,
            plannedStartAt: new Date(wo.plannedStartAt || Date.now()),
            plannedCompletionAt: new Date(
              wo.plannedCompletionAt || Date.now() + 86400000
            ),
            releasedAt: wo.releasedAt ? new Date(wo.releasedAt) : null,
            productionCompletedAt: wo.productionCompletedAt
              ? new Date(wo.productionCompletedAt)
              : null,
            closedAt: wo.closedAt ? new Date(wo.closedAt) : null,
            createdBy: wo.createdBy || perms.actorName,
            productionManagerName:
              wo.productionManagerName || "م. راشد القحطاني",
            revisionNumber: wo.revisionNumber || 1,
            hasBomSnapshot: wo.hasBomSnapshot ?? true,
            routingValid: wo.routingValid ?? true,
            notes: wo.notes ?? null,
            units: {
              create: (wo.units || []).map((u) => ({
                doorCode: u.doorCode,
                batchCode: u.batchCode ?? null,
                modelCode: u.modelCode || "FLAT",
                colorNameAr: u.colorNameAr || "بلوط فاتح",
                colorCode: u.colorCode || "light_oak",
                widthMm: u.widthMm || 900,
                heightMm: u.heightMm || 2100,
                wallThicknessMm: u.wallThicknessMm || 150,
                swingAr: u.swingAr || "يمين دفع",
                lockAr: u.lockAr || "قفل داخلي قياسي",
                frameAr: u.frameAr || "مع حلق + براويز",
                approvedSpecRevision: u.approvedSpecRevision || "R01",
                bomSnapshotId: u.bomSnapshotId || `BOM-IMP-${u.doorCode}`,
                routingSnapshotId: u.routingSnapshotId || "RT-WPC-5ST-QC",
                releaseStatus: u.releaseStatus || "NOT_RELEASED",
                currentStation: u.currentStation || "QUEUE",
                productionState: u.productionState || "NOT_STARTED",
                qualityState: u.qualityState || "PENDING",
                isHeld: Boolean(u.isHeld),
                holdReason: u.holdReason ?? null,
                isRework: Boolean(u.isRework),
                reworkReason: u.reworkReason ?? null,
                pendingRevisionImpact: u.pendingRevisionImpact ?? null,
                readyAt: u.readyAt ? new Date(u.readyAt) : null,
              })),
            },
            materialRequirements: {
              create: (wo.materialRequirements || []).map((m) => ({
                materialCode: m.materialCode,
                materialNameAr: m.materialNameAr,
                unitAr: m.unitAr,
                requiredQty: m.requiredQty,
                wastePolicyAr: m.wastePolicyAr || "معياري",
                reservedQty: m.reservedQty || 0,
                issuedQty: m.issuedQty || 0,
                returnedQty: m.returnedQty || 0,
              })),
            },
            events: {
              create: [
                {
                  eventCode: makeCode("EVT-IMP"),
                  eventType: "WO_IMPORTED",
                  titleAr: `استيراد أمر التشغيل ${wo.workOrderNumber} عبر JSON بشكل آمن`,
                  actorName: perms.actorName,
                  actorRole: perms.titleAr,
                  entityRef: wo.workOrderNumber,
                  afterState: wo.status,
                },
              ],
            },
          },
        });
      }
    });

    const snapshot = await getWorkOrdersSnapshot();
    return {
      messageAr: `اكتمل الاستيراد الآمن: تم استيراد ${validation.importableOrders.length} أمر جديد وتجاوز ${validation.skippedDuplicates.length} أمر موجود مسبقاً دون تكرار.`,
      snapshot,
      meta: {
        importedCount: validation.importableOrders.length,
        skippedDuplicates: validation.skippedDuplicates,
      },
    };
  }

  // Load target Work Order and current snapshot for stateful actions
  const snapshotBefore = await getWorkOrdersSnapshot();
  const targetWo = snapshotBefore.workOrders.find(
    (w) => w.id === payload.workOrderId
  );
  if (!targetWo) {
    throw new WorkOrderDomainError("أمر التشغيل المطلوب غير موجود.", 404);
  }
  const catalogOrder = snapshotBefore.catalogOrders.find(
    (c) => c.orderCode === targetWo.commercialOrderCode
  );

  switch (payload.action) {
    case "UPDATE_PLAN": {
      if (!perms.canPlan) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية تعديل خطة أمر التشغيل.`,
          403
        );
      }
      if (targetWo.status === "CLOSED" || targetWo.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          "لا يمكن تعديل أمر تشغيل مغلق أو ملغى.",
          400
        );
      }
      const start = new Date(payload.plannedStartAt);
      const end = new Date(payload.plannedCompletionAt);
      if (
        Number.isNaN(start.getTime()) ||
        Number.isNaN(end.getTime()) ||
        end.getTime() < start.getTime()
      ) {
        throw new WorkOrderDomainError(
          "تاريخ الإنجاز المستهدف يجب أن يكون مساوياً لتاريخ البدء أو لاحقاً له.",
          400
        );
      }

      const nextStatus =
        payload.promoteToPlanned && targetWo.status === "DRAFT"
          ? WorkOrderStatus.PLANNED
          : (targetWo.status as WorkOrderStatus);

      await prisma.$transaction(async (tx) => {
        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            priority: payload.priority,
            plannedStartAt: start,
            plannedCompletionAt: end,
            productionManagerName:
              payload.productionManagerName.trim() ||
              targetWo.productionManagerName,
            notes: payload.notes ?? targetWo.notes,
            status: nextStatus,
            revisionNumber: targetWo.revisionNumber + 1,
          },
        });
        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-PLN"),
            eventType: "PLAN_UPDATED",
            titleAr: `تحديث تخطيط أمر التشغيل ${targetWo.workOrderNumber} (المراجعة ${targetWo.revisionNumber + 1})`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: targetWo.workOrderNumber,
            beforeState: `الأولوية: ${targetWo.priority} | الحالة: ${targetWo.status}`,
            afterState: `الأولوية: ${payload.priority} | الحالة: ${nextStatus}`,
            reasonAr:
              "تعديل خطة التخطيط والجدولة دون تغيير مواقع الأبواب الفعلية في المحطات.",
          },
        });
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم تحديث خطة أمر التشغيل ${targetWo.workOrderNumber} وتوثيق التعديل في سجل الأحداث.`,
        snapshot,
      };
    }

    case "SPLIT_BATCH": {
      if (!perms.canPlan) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية تقسيم الدفعات.`,
          403
        );
      }
      if (targetWo.status === "CLOSED" || targetWo.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          "لا يمكن تقسيم دفعات أمر تشغيل مغلق أو ملغى.",
          400
        );
      }
      if (targetWo.units.length < 2) {
        throw new WorkOrderDomainError(
          "يلزم وجود بابين على الأقل لتقسيم الإنتاج إلى دفعتين.",
          400
        );
      }
      const b1Count = Math.max(
        1,
        Math.min(targetWo.units.length - 1, Math.floor(payload.batch1Count))
      );
      const b1Units = targetWo.units.slice(0, b1Count);
      const b2Units = targetWo.units.slice(b1Count);
      const b1Code = `${targetWo.workOrderNumber}-B1`;
      const b2Code = `${targetWo.workOrderNumber}-B2`;
      const start = new Date(targetWo.plannedStartAt);
      const end = new Date(targetWo.plannedCompletionAt);
      const mid = new Date(
        start.getTime() + Math.floor((end.getTime() - start.getTime()) / 2)
      );

      await prisma.$transaction(async (tx) => {
        await tx.workOrderBatch.deleteMany({
          where: { workOrderId: targetWo.id },
        });
        await tx.workOrderBatch.createMany({
          data: [
            {
              workOrderId: targetWo.id,
              batchCode: b1Code,
              unitCodesJson: b1Units.map((u) => u.doorCode),
              status: b1Units.every((u) => u.releaseStatus === "RELEASED")
                ? "RELEASED"
                : "PLANNED",
              priority: targetWo.priority,
              plannedStartAt: start,
              plannedCompletionAt: mid,
              holdStatus: b1Units.every((u) => u.isHeld)
                ? WorkOrderHoldStatus.FULL
                : b1Units.some((u) => u.isHeld)
                  ? WorkOrderHoldStatus.PARTIAL
                  : WorkOrderHoldStatus.NONE,
              notes: `الدفعة الأولى (${b1Units.length} باب)`,
            },
            {
              workOrderId: targetWo.id,
              batchCode: b2Code,
              unitCodesJson: b2Units.map((u) => u.doorCode),
              status: b2Units.every((u) => u.releaseStatus === "RELEASED")
                ? "RELEASED"
                : b2Units.some((u) => u.isHeld)
                  ? "HELD"
                  : "PLANNED",
              priority: targetWo.priority,
              plannedStartAt: mid,
              plannedCompletionAt: end,
              holdStatus: b2Units.every((u) => u.isHeld)
                ? WorkOrderHoldStatus.FULL
                : b2Units.some((u) => u.isHeld)
                  ? WorkOrderHoldStatus.PARTIAL
                  : WorkOrderHoldStatus.NONE,
              notes: `الدفعة الثانية (${b2Units.length} باب)`,
            },
          ],
        });
        await tx.workOrderUnit.updateMany({
          where: {
            workOrderId: targetWo.id,
            doorCode: { in: b1Units.map((u) => u.doorCode) },
          },
          data: { batchCode: b1Code },
        });
        await tx.workOrderUnit.updateMany({
          where: {
            workOrderId: targetWo.id,
            doorCode: { in: b2Units.map((u) => u.doorCode) },
          },
          data: { batchCode: b2Code },
        });
        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-BCH"),
            eventType: "BATCHES_SPLIT",
            titleAr: `تقسيم الأمر ${targetWo.workOrderNumber} إلى دفعتين غير متداخلتين (${b1Units.length} + ${b2Units.length} باب)`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: `${b1Code} / ${b2Code}`,
          },
        });
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم تقسيم الأمر إلى دفعتين (${b1Code}: ${b1Units.length} باب، ${b2Code}: ${b2Units.length} باب).`,
        snapshot,
      };
    }

    case "RESERVE_MATERIALS": {
      if (!perms.canPlan && !perms.canRequestIssue) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية حجز المواد.`,
          403
        );
      }
      if (targetWo.status === "CLOSED" || targetWo.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          "لا يمكن حجز مواد لأمر تشغيل مغلق أو ملغى.",
          400
        );
      }

      let totalNewlyReserved = 0;
      await prisma.$transaction(async (tx) => {
        for (const req of targetWo.materialRequirements) {
          const remainingNeed = Math.max(
            0,
            Number(
              (req.requiredQty - req.issuedQty + req.returnedQty - req.reservedQty).toFixed(2)
            )
          );
          if (remainingNeed <= 0) continue;

          const stock = await tx.workOrderWarehouseStock.findUnique({
            where: { materialCode: req.materialCode },
          });
          if (!stock) continue;

          const freeStock = Math.max(0, stock.onHandQty - stock.reservedQty);
          const toReserve = Number(Math.min(remainingNeed, freeStock).toFixed(2));
          if (toReserve <= 0) continue;

          totalNewlyReserved += toReserve;
          // CRITICAL INVARIANT: Reservation NEVER deducts onHandQty!
          await tx.workOrderWarehouseStock.update({
            where: { id: stock.id },
            data: { reservedQty: Number((stock.reservedQty + toReserve).toFixed(2)) },
          });
          await tx.workOrderMaterialRequirement.update({
            where: { id: req.id },
            data: { reservedQty: Number((req.reservedQty + toReserve).toFixed(2)) },
          });
        }

        // Check if WO can promote from DRAFT/PLANNED to READY_TO_RELEASE (still NOT RELEASED!)
        if (targetWo.status === "DRAFT" || targetWo.status === "PLANNED") {
          const freshStock = await tx.workOrderWarehouseStock.findMany();
          const freshReqs = await tx.workOrderMaterialRequirement.findMany({
            where: { workOrderId: targetWo.id },
          });
          const tempWo: WorkOrderDto = {
            ...targetWo,
            materialRequirements: freshReqs.map((m) => ({
              ...m,
              batchCode: m.batchCode,
            })),
          };
          const tempStockDto: WarehouseStockDto[] = freshStock.map((s) => ({
            ...s,
            availableQty: Math.max(0, s.onHandQty - s.reservedQty),
          }));
          const readiness = assessMaterialReadiness(tempWo, tempStockDto);
          if (
            readiness.overallStatus === "COMPLETE" &&
            targetWo.holdStatus === "NONE" &&
            !targetWo.units.some((u) => Boolean(u.pendingRevisionImpact))
          ) {
            await tx.workOrder.update({
              where: { id: targetWo.id },
              data: { status: WorkOrderStatus.READY_TO_RELEASE },
            });
          }
        }

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-RSV"),
            eventType: "MATERIALS_RESERVED",
            titleAr: `تحديث الحجز المخزني لأمر التشغيل ${targetWo.workOrderNumber} (كمية إضافية محجوزة: ${totalNewlyReserved})`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: targetWo.workOrderNumber,
            reasonAr:
              "الحجز يخصّص الكمية للأمر فقط ولا يخصم الرصيد الفعلي في المستودع قبل تنفيذ أمر الصرف.",
          },
        });
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr:
          totalNewlyReserved > 0
            ? `تم حجز ${totalNewlyReserved} وحدة إضافية لأمر التشغيل دون خصم الرصيد الفعلي بالمستودع.`
            : "الحجوزات المخزنية محدّثة بالفعل وفق الرصيد الحر المتاح في المستودع.",
        snapshot,
      };
    }

    case "REQUEST_MATERIAL_ISSUE": {
      if (!perms.canRequestIssue) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية إنشاء طلب صرف مواد.`,
          403
        );
      }
      if (targetWo.status === "CLOSED" || targetWo.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          "لا يمكن طلب صرف مواد لأمر تشغيل مغلق أو ملغى.",
          400
        );
      }

      const batchObj = payload.batchCode
        ? targetWo.batches.find((b) => b.batchCode === payload.batchCode)
        : undefined;
      const ratio =
        batchObj && targetWo.units.length > 0
          ? batchObj.unitCodes.length / targetWo.units.length
          : 1;

      const lines: MaterialIssueLine[] = [];
      for (const req of targetWo.materialRequirements) {
        const scopedNeed = Number((req.requiredQty * ratio).toFixed(2));
        const remaining = Math.max(
          0,
          Number((scopedNeed - req.issuedQty + req.returnedQty).toFixed(2))
        );
        if (remaining > 0) {
          lines.push({
            materialCode: req.materialCode,
            materialNameAr: req.materialNameAr,
            unitAr: req.unitAr,
            requestedQty: remaining,
            issuedQty: 0,
          });
        }
      }

      if (lines.length === 0) {
        throw new WorkOrderDomainError(
          "تم صرف جميع الكميات المطلوبة لهذا النطاق بالكامل بالفعل.",
          400
        );
      }

      const issueNum = makeCode("ISS-2026");
      await prisma.$transaction(async (tx) => {
        await tx.workOrderMaterialIssue.create({
          data: {
            issueNumber: issueNum,
            workOrderId: targetWo.id,
            batchCode: payload.batchCode ?? null,
            status: "APPROVED_FOR_ISSUE",
            linesJson: lines as unknown as object,
            createdBy: perms.actorName,
          },
        });
        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-IRQ"),
            eventType: "MATERIAL_ISSUE_REQUESTED",
            titleAr: `إنشاء طلب صرف المواد ${issueNum} بانتظار تنفيذ مسؤول المستودع`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: issueNum,
            afterState: "APPROVED_FOR_ISSUE",
            reasonAr:
              "طلب الصرف لا يخصم المخزون الفعلي؛ يتم الخصم حصراً عند تنفيذ الصرف من قبل مسؤول المستودع.",
          },
        });
      });

      await syncWorkOrderIssueRequestToInventory({
        issueNumber: issueNum,
        commercialOrderCode: targetWo.commercialOrderCode,
        workOrderNumber: targetWo.workOrderNumber,
        customerName: targetWo.customerName,
        lines,
        createdBy: perms.actorName,
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم إنشاء أمر الصرف ${issueNum} بحالة «معتمد للصرف» بانتظار التنفيذ من مسؤول المستودع.`,
        snapshot,
      };
    }

    case "EXECUTE_MATERIAL_ISSUE": {
      if (!perms.canExecuteIssue) {
        throw new WorkOrderDomainError(
          `تنفيذ صرف المواد وخصم المخزون الفعلي محصور بدور «مسؤول المستودع» فقط — الدور الحالي (${perms.titleAr}) لا يمكنه تجاوز بوابة المستودع.`,
          403
        );
      }

      const issue = targetWo.issueOrders.find((i) => i.id === payload.issueId);
      if (!issue) {
        throw new WorkOrderDomainError("أمر الصرف المطلوب غير موجود.", 404);
      }
      // STRICT IDEMPOTENCY: Never deduct twice!
      if (issue.status === "EXECUTED") {
        throw new WorkOrderDomainError(
          `أمر الصرف ${issue.issueNumber} مُنفّذ مسبقاً — يُمنع تكرار الخصم المخزني لنفس الأمر.`,
          409
        );
      }
      if (issue.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          `أمر الصرف ${issue.issueNumber} ملغى ولا يمكن تنفيذه.`,
          400
        );
      }

      await prisma.$transaction(async (tx) => {
        const updatedLines: MaterialIssueLine[] = [];
        for (const line of issue.lines) {
          const stock = await tx.workOrderWarehouseStock.findUnique({
            where: { materialCode: line.materialCode },
          });
          if (!stock) {
            throw new WorkOrderDomainError(
              `المادة ${line.materialCode} غير مسجلة في المستودع.`,
              400
            );
          }
          if (stock.onHandQty < line.requestedQty) {
            throw new WorkOrderDomainError(
              `الرصيد الفعلي للمادة ${line.materialNameAr} (${stock.onHandQty}) أقل من الكمية المطلوبة للصرف (${line.requestedQty}).`,
              400
            );
          }

          const reqRow = await tx.workOrderMaterialRequirement.findFirst({
            where: {
              workOrderId: targetWo.id,
              materialCode: line.materialCode,
            },
          });

          const releaseFromReserved = reqRow
            ? Math.min(reqRow.reservedQty, line.requestedQty, stock.reservedQty)
            : 0;

          await tx.workOrderWarehouseStock.update({
            where: { id: stock.id },
            data: {
              onHandQty: Number((stock.onHandQty - line.requestedQty).toFixed(2)),
              reservedQty: Math.max(
                0,
                Number((stock.reservedQty - releaseFromReserved).toFixed(2))
              ),
            },
          });

          if (reqRow) {
            await tx.workOrderMaterialRequirement.update({
              where: { id: reqRow.id },
              data: {
                reservedQty: Math.max(
                  0,
                  Number((reqRow.reservedQty - releaseFromReserved).toFixed(2))
                ),
                issuedQty: Number(
                  (reqRow.issuedQty + line.requestedQty).toFixed(2)
                ),
              },
            });
          }

          updatedLines.push({
            ...line,
            issuedQty: line.requestedQty,
          });
        }

        await tx.workOrderMaterialIssue.update({
          where: { id: issue.id },
          data: {
            status: "EXECUTED",
            executedBy: perms.actorName,
            executedAt: new Date(),
            linesJson: updatedLines as unknown as object,
          },
        });

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-ISS"),
            eventType: "MATERIAL_ISSUED",
            titleAr: `تنفيذ أمر الصرف ${issue.issueNumber} وخصم الكميات الفعلية من المستودع`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: issue.issueNumber,
            beforeState: issue.status,
            afterState: "EXECUTED",
            reasonAr: "حركة صرف فعلية واحدة وموثقة من مسؤول المستودع.",
          },
        });
      });

      await syncWorkOrderIssueExecutionToInventory({
        issueNumber: issue.issueNumber,
        commercialOrderCode: targetWo.commercialOrderCode,
        workOrderNumber: targetWo.workOrderNumber,
        lines: issue.lines,
        actorName: perms.actorName,
        actorRoleLabelAr: perms.titleAr,
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم تنفيذ أمر الصرف ${issue.issueNumber} بنجاح وخصم الكميات المصروفة فعلياً من رصيد المستودع.`,
        snapshot,
      };
    }

    case "RELEASE_WORK_ORDER": {
      let targetDoorCodes = payload.targetDoorCodes;
      if (payload.batchCode) {
        const batch = targetWo.batches.find(
          (b) => b.batchCode === payload.batchCode
        );
        if (!batch) {
          throw new WorkOrderDomainError(
            `الدفعة ${payload.batchCode} غير موجودة في هذا الأمر.`,
            404
          );
        }
        targetDoorCodes = batch.unitCodes;
      }

      const gate = evaluateReleaseGate({
        workOrder: targetWo,
        catalogOrder,
        allWorkOrders: snapshotBefore.workOrders,
        warehouseStock: snapshotBefore.warehouseStock,
        role: payload.role,
        targetDoorCodes,
        batchCode: payload.batchCode ?? null,
      });

      if (!gate.canRelease) {
        const blockers = gate.checks
          .filter((c) => c.status === "BLOCKING" || c.status === "UNVERIFIED")
          .map((c) => `${c.index}. ${c.titleAr}: ${c.explanationAr}`);

        await prisma.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-BLK"),
            eventType: "RELEASE_BLOCKED",
            titleAr: `منع إطلاق ${payload.batchCode ?? targetWo.workOrderNumber} لعدم استيفاء بوابة الإطلاق (${gate.blockingCount} مانع)`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: payload.batchCode ?? targetWo.workOrderNumber,
            reasonAr: blockers[0] ?? "فشل شروط بوابة الإطلاق.",
          },
        });

        throw new WorkOrderDomainError(
          `توقف الإطلاق عبر بوابة الإطلاق العشرية: ${blockers[0] ?? "توجد شروط مانعة."}`,
          400,
          blockers
        );
      }

      const now = new Date();
      const releasingCodes = gate.targetDoorCodes;
      const isPartialBatch = Boolean(
        payload.batchCode && releasingCodes.length < targetWo.units.length
      );

      await prisma.$transaction(async (tx) => {
        // CRITICAL INVARIANT: Release puts units in RELEASED + QUEUED at CLADDING.
        // It NEVER auto-starts CLADDING operation and NEVER deducts physical warehouse stock!
        await tx.workOrderUnit.updateMany({
          where: {
            workOrderId: targetWo.id,
            doorCode: { in: releasingCodes },
          },
          data: {
            releaseStatus: "RELEASED",
            productionState: "QUEUED",
            currentStation: "CLADDING",
            isHeld: false,
            holdReason: null,
            lastEventAt: now,
          },
        });

        if (payload.batchCode) {
          await tx.workOrderBatch.updateMany({
            where: {
              workOrderId: targetWo.id,
              batchCode: payload.batchCode,
            },
            data: {
              status: "RELEASED",
              releasedAt: now,
              releasedBy: perms.actorName,
              holdStatus: WorkOrderHoldStatus.NONE,
            },
          });
        } else {
          await tx.workOrderBatch.updateMany({
            where: { workOrderId: targetWo.id },
            data: {
              status: "RELEASED",
              releasedAt: now,
              releasedBy: perms.actorName,
              holdStatus: WorkOrderHoldStatus.NONE,
            },
          });
        }

        const refreshedUnits = await tx.workOrderUnit.findMany({
          where: { workOrderId: targetWo.id },
        });
        const remainingHeld = refreshedUnits.filter((u) => u.isHeld).length;
        const nextHoldStatus =
          remainingHeld === 0
            ? WorkOrderHoldStatus.NONE
            : remainingHeld === refreshedUnits.length
              ? WorkOrderHoldStatus.FULL
              : WorkOrderHoldStatus.PARTIAL;

        const nextWoStatus =
          targetWo.status === "IN_PROGRESS"
            ? WorkOrderStatus.IN_PROGRESS
            : WorkOrderStatus.RELEASED;

        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            status: nextWoStatus,
            releasedAt: targetWo.releasedAt
              ? new Date(targetWo.releasedAt)
              : now,
            holdStatus: nextHoldStatus,
            holdReasonSummary:
              nextHoldStatus === WorkOrderHoldStatus.NONE
                ? null
                : `إطلاق جزئي مؤهل (${releasingCodes.length} باب) — وتبقى ${remainingHeld} وحدة موقوفة بانتظار استكمال المواد.`,
          },
        });

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-REL"),
            eventType: isPartialBatch
              ? "BATCH_PARTIAL_RELEASED"
              : "WO_RELEASED",
            titleAr: isPartialBatch
              ? `إطلاق جزئي مؤهل للدفعة ${payload.batchCode} (${releasingCodes.length} باب) إلى طابور محطة التلبيس`
              : `إطلاق أمر التشغيل ${targetWo.workOrderNumber} (${releasingCodes.length} باب) إلى طابور محطة التلبيس`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: payload.batchCode ?? targetWo.workOrderNumber,
            beforeState: targetWo.status,
            afterState: nextWoStatus,
            reasonAr:
              "اجتاز بوابة الإطلاق العشرية بالكامل — دخلت الوحدات طابور التلبيس دون بدء تلقائي ودون خصم مخزون.",
          },
        });
      });

      await runLifecycleJobs([{ kind: "LC_WORK_ORDER_PRODUCTION", payload: {
        workOrder: targetWo,
        phase: "RELEASED",
        actorName: perms.actorName,
      } }]);
      await runLifecycleJobs([{ kind: "WF_WORK_ORDER_EVENT", payload: {
        workOrder: targetWo,
        eventKind: "WO_RELEASED",
        actorName: perms.actorName,
        actorRole: payload.role,
        actorRoleLabelAr: perms.titleAr,
        releasedDoorCodes: releasingCodes,
      } }]);

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: isPartialBatch
          ? `تم الإطلاق الجزئي المؤهل للدفعة ${payload.batchCode} (${releasingCodes.length} باباً) إلى طابور التلبيس.`
          : `تم إطلاق أمر التشغيل ${targetWo.workOrderNumber} (${releasingCodes.length} باباً) إلى طابور محطة التلبيس بنجاح.`,
        snapshot,
      };
    }

    case "HOLD_WORK_ORDER": {
      if (!perms.canHoldResume) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية إيقاف أمر التشغيل.`,
          403
        );
      }
      if (targetWo.status === "CLOSED" || targetWo.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          "لا يمكن إيقاف أمر تشغيل مغلق أو ملغى.",
          400
        );
      }
      if (!payload.reasonCode || !payload.descriptionAr.trim()) {
        throw new WorkOrderDomainError(
          "يجب تحديد سبب الإيقاف ووصفه الموثق قبل التنفيذ.",
          400
        );
      }

      let affectedCodes: string[] = [];
      if (payload.scope === "FULL") {
        affectedCodes = targetWo.units.map((u) => u.doorCode);
      } else if (payload.scope === "BATCH" && payload.batchCode) {
        const batch = targetWo.batches.find(
          (b) => b.batchCode === payload.batchCode
        );
        affectedCodes = batch ? batch.unitCodes : [];
      } else {
        affectedCodes = payload.doorCodes ?? [];
      }

      if (affectedCodes.length === 0) {
        throw new WorkOrderDomainError(
          "يجب تحديد وحدة واحدة على الأقل لنطاق الإيقاف.",
          400
        );
      }

      await prisma.$transaction(async (tx) => {
        // CRITICAL INVARIANT: Hold NEVER deletes active operations and NEVER overwrites base status!
        await tx.workOrderUnit.updateMany({
          where: {
            workOrderId: targetWo.id,
            doorCode: { in: affectedCodes },
          },
          data: {
            isHeld: true,
            holdReason: payload.descriptionAr.trim(),
          },
        });

        if (payload.scope === "BATCH" && payload.batchCode) {
          await tx.workOrderBatch.updateMany({
            where: {
              workOrderId: targetWo.id,
              batchCode: payload.batchCode,
            },
            data: { holdStatus: WorkOrderHoldStatus.FULL, status: "HELD" },
          });
        }

        const refreshed = await tx.workOrderUnit.findMany({
          where: { workOrderId: targetWo.id },
        });
        const heldCount = refreshed.filter((u) => u.isHeld).length;
        const nextHoldStatus =
          heldCount === refreshed.length
            ? WorkOrderHoldStatus.FULL
            : WorkOrderHoldStatus.PARTIAL;

        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            holdStatus: nextHoldStatus,
            holdReasonSummary: payload.descriptionAr.trim(),
          },
        });

        const holdCode = makeCode("HLD");
        await tx.workOrderHoldRecord.create({
          data: {
            holdCode,
            workOrderId: targetWo.id,
            scope: payload.scope,
            affectedDoorCodesJson: affectedCodes,
            reasonCode: payload.reasonCode,
            descriptionAr: payload.descriptionAr.trim(),
            startedBy: perms.actorName,
          },
        });

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-HLD"),
            eventType:
              nextHoldStatus === WorkOrderHoldStatus.FULL
                ? "FULL_HOLD"
                : "PARTIAL_HOLD",
            titleAr: `إيقاف ${nextHoldStatus === WorkOrderHoldStatus.FULL ? "كلي" : "جزئي"} (${affectedCodes.length} وحدة) مع الحفاظ على الحالة الأصلية والعمليات`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: holdCode,
            beforeState: targetWo.holdStatus,
            afterState: nextHoldStatus,
            reasonAr: payload.descriptionAr.trim(),
          },
        });
      });

      await runLifecycleJobs([{ kind: "WF_WORK_ORDER_EVENT", payload: {
        workOrder: targetWo,
        eventKind: "WO_HELD",
        actorName: perms.actorName,
        actorRole: payload.role,
        actorRoleLabelAr: perms.titleAr,
        reasonAr: payload.descriptionAr.trim(),
        heldDoorCodes: affectedCodes,
        holdScope: payload.scope,
      } }]);

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم تسجيل الإيقاف الموثق على ${affectedCodes.length} وحدة دون حذف سجل العمليات النشطة.`,
        snapshot,
      };
    }

    case "RESUME_WORK_ORDER": {
      if (!perms.canHoldResume) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية استئناف أمر التشغيل.`,
          403
        );
      }
      const openHolds = targetWo.holds.filter((h) => !h.endedAt);
      const targetHolds = payload.holdId
        ? openHolds.filter((h) => h.id === payload.holdId)
        : openHolds;

      if (targetHolds.length === 0) {
        throw new WorkOrderDomainError(
          "لا يوجد سجل إيقاف مفتوح لاستئنافه في هذا الأمر.",
          400
        );
      }

      const codesToRelease = Array.from(
        new Set(targetHolds.flatMap((h) => h.affectedDoorCodes))
      );

      // Block resuming units that STILL have an unresolved pending revision!
      const unresolvedRevUnits = targetWo.units.filter(
        (u) =>
          codesToRelease.includes(u.doorCode) &&
          Boolean(u.pendingRevisionImpact)
      );
      if (unresolvedRevUnits.length > 0) {
        throw new WorkOrderDomainError(
          `لا يمكن الاستئناف قبل معالجة المراجعة المعلقة على الوحدة ${unresolvedRevUnits[0]!.doorCode} (${unresolvedRevUnits[0]!.pendingRevisionImpact}).`,
          400
        );
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        // Close hold records preserving full history (never delete hold records!)
        await tx.workOrderHoldRecord.updateMany({
          where: { id: { in: targetHolds.map((h) => h.id) } },
          data: { endedAt: now, endedBy: perms.actorName },
        });

        await tx.workOrderUnit.updateMany({
          where: {
            workOrderId: targetWo.id,
            doorCode: { in: codesToRelease },
          },
          data: { isHeld: false, holdReason: null },
        });

        await tx.workOrderBatch.updateMany({
          where: { workOrderId: targetWo.id, holdStatus: { not: "NONE" } },
          data: { holdStatus: WorkOrderHoldStatus.NONE, status: "PLANNED" },
        });

        const refreshed = await tx.workOrderUnit.findMany({
          where: { workOrderId: targetWo.id },
        });
        const remainingHeld = refreshed.filter((u) => u.isHeld).length;
        const nextHoldStatus =
          remainingHeld === 0
            ? WorkOrderHoldStatus.NONE
            : remainingHeld === refreshed.length
              ? WorkOrderHoldStatus.FULL
              : WorkOrderHoldStatus.PARTIAL;

        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            holdStatus: nextHoldStatus,
            holdReasonSummary:
              nextHoldStatus === WorkOrderHoldStatus.NONE
                ? null
                : `تبقى ${remainingHeld} وحدة موقوفة.`,
          },
        });

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-RES"),
            eventType: "WO_RESUMED",
            titleAr: `استئناف العمل على ${codesToRelease.length} وحدة وتوثيق إنهاء الإيقاف`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: targetHolds[0]!.holdCode,
            beforeState: targetWo.holdStatus,
            afterState: nextHoldStatus,
            reasonAr:
              payload.resumeNoteAr.trim() || "زوال سبب الإيقاف وتأكيد الجاهزية.",
          },
        });
      });

      await runLifecycleJobs([{ kind: "WF_WORK_ORDER_EVENT", payload: {
        workOrder: targetWo,
        eventKind: "WO_RESUMED",
        actorName: perms.actorName,
        actorRole: payload.role,
        actorRoleLabelAr: perms.titleAr,
        reasonAr: payload.resumeNoteAr.trim() || "زوال سبب الإيقاف وتأكيد الجاهزية.",
      } }]);

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم استئناف العمل وتوثيق نهاية الإيقاف في السجل التاريخي.`,
        snapshot,
      };
    }

    case "HANDLE_REVISION": {
      if (!perms.canPlan && !perms.canHoldResume) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية معالجة أثر المراجعات.`,
          403
        );
      }
      const unit = targetWo.units.find((u) => u.doorCode === payload.doorCode);
      if (!unit) {
        throw new WorkOrderDomainError("وحدة الباب غير موجودة.", 404);
      }

      const isStarted =
        unit.productionState === "IN_PROGRESS" ||
        unit.productionState === "COMPLETED";

      if (payload.decision === "APPLY_UNSTARTED" && isStarted) {
        throw new WorkOrderDomainError(
          `الباب ${unit.doorCode} بدأ تصنيعه بالفعل — يُمنع استبدال مواصفاته التاريخية تلقائياً! يجب اختيار معالجة مضبوطة (إعادة عمل أو إبقاء المواصفة الأصلية).`,
          400
        );
      }

      const revCode = catalogOrder?.pendingRevisionCode || "R02";

      await prisma.$transaction(async (tx) => {
        if (payload.decision === "APPLY_UNSTARTED") {
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              approvedSpecRevision: revCode,
              colorNameAr: "ساج طبيعي",
              colorCode: "natural_teak",
              lockAr: "قفل خصوصية (R02)",
              bomSnapshotId: `BOM-SNAP-${unit.doorCode}-${revCode}`,
              pendingRevisionImpact: null,
              isHeld: false,
              holdReason: null,
              lastEventAt: new Date(),
            },
          });
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-REV"),
              eventType: "REVISION_APPLIED_UNSTARTED",
              titleAr: `تحديث لقطة المواصفات غير المبدوءة للباب ${unit.doorCode} إلى النسخة المعتمدة ${revCode}`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              beforeState: unit.approvedSpecRevision,
              afterState: revCode,
            },
          });
        } else if (payload.decision === "REWORK_NEW_SPEC") {
          // NEVER silently overwrite historical approvedSpecRevision! Keep original & flag controlled rework.
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              pendingRevisionImpact: null,
              isHeld: false,
              holdReason: null,
              isRework: true,
              qualityState: "REWORK_REQUIRED",
              reworkReason: `قرار معالجة مضبوط للمراجعة ${revCode} على وحدة قيد التنفيذ (النسخة التاريخية ${unit.approvedSpecRevision} محفوظة للتدقيق).`,
              lastEventAt: new Date(),
            },
          });
          await tx.workOrderOperationRef.create({
            data: {
              operationCode: makeCode("OP-REV-RW"),
              workOrderId: targetWo.id,
              doorCode: unit.doorCode,
              stationCode: unit.currentStation,
              status: "REWORK",
              operatorName: perms.actorName,
              qualityRelated: true,
              notesAr: `إجراء معالجة مضبوط للمراجعة ${revCode} دون طمس سجل النسخة ${unit.approvedSpecRevision}.`,
            },
          });
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-REV"),
              eventType: "REVISION_CONTROLLED_REWORK",
              titleAr: `فتح مسار معالجة/إعادة عمل مضبوط للباب ${unit.doorCode} بسبب المراجعة ${revCode} مع حفظ نسخته التاريخية`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              beforeState: `${unit.approvedSpecRevision} (قيد التنفيذ)`,
              afterState: "REWORK_REQUIRED",
            },
          });
        } else {
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              pendingRevisionImpact: null,
              isHeld: false,
              holdReason: null,
              lastEventAt: new Date(),
            },
          });
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-REV"),
              eventType: "REVISION_KEPT_ORIGINAL",
              titleAr: `اعتماد استكمال تصنيع الباب ${unit.doorCode} على نسخته التاريخية ${unit.approvedSpecRevision}`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              afterState: unit.approvedSpecRevision,
            },
          });
        }

        // Update WO hold status if no held units remain
        const refreshed = await tx.workOrderUnit.findMany({
          where: { workOrderId: targetWo.id },
        });
        const remainingHeld = refreshed.filter((u) => u.isHeld).length;
        const remainingRev = refreshed.filter((u) =>
          Boolean(u.pendingRevisionImpact)
        ).length;

        if (remainingRev === 0) {
          await tx.workOrderHoldRecord.updateMany({
            where: {
              workOrderId: targetWo.id,
              reasonCode: "SPEC_REVISION",
              endedAt: null,
            },
            data: { endedAt: new Date(), endedBy: perms.actorName },
          });
        }
        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            holdStatus:
              remainingHeld === 0
                ? WorkOrderHoldStatus.NONE
                : WorkOrderHoldStatus.PARTIAL,
            holdReasonSummary:
              remainingHeld === 0
                ? null
                : `لا تزال ${remainingHeld} وحدة موقوفة لمعالجة المراجعة.`,
          },
        });
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تمت معالجة أثر المراجعة على الباب ${unit.doorCode} وفق الضوابط المعتمدة.`,
        snapshot,
      };
    }

    case "RECORD_SHOP_FLOOR_EVENT": {
      const unit = targetWo.units.find((u) => u.doorCode === payload.doorCode);
      if (!unit) {
        throw new WorkOrderDomainError("وحدة الباب غير موجودة.", 404);
      }

      if (
        payload.eventKind === "START_STATION" ||
        payload.eventKind === "COMPLETE_STATION"
      ) {
        if (!perms.canSimulateShopFloor) {
          throw new WorkOrderDomainError(
            `الدور (${perms.titleAr}) لا يمتلك صلاحية تسجيل عمليات المحطة.`,
            403
          );
        }
        if (unit.releaseStatus !== "RELEASED") {
          throw new WorkOrderDomainError(
            `الباب ${unit.doorCode} غير مُطلق للإنتاج بعد — لا يمكن تشغيله في المحطات قبل الإطلاق.`,
            400
          );
        }
        if (unit.isHeld) {
          throw new WorkOrderDomainError(
            `الباب ${unit.doorCode} موقوف حالياً (${unit.holdReason ?? "إيقاف تشغيلي"}) — يمنع تشغيله قبل الاستئناف.`,
            400
          );
        }
      } else {
        if (!perms.canRecordQuality) {
          throw new WorkOrderDomainError(
            `توثيق نتائج فحص الجودة وإعادة العمل محصور بدور «مسؤول الجودة» أو «مدير المصنع» (الدور الحالي: ${perms.titleAr}).`,
            403
          );
        }
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        if (payload.eventKind === "START_STATION") {
          const station =
            unit.currentStation === "QUEUE" ? "CLADDING" : unit.currentStation;
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              currentStation: station,
              productionState: "IN_PROGRESS",
              lastEventAt: now,
            },
          });
          await tx.workOrderOperationRef.create({
            data: {
              operationCode: makeCode("OP"),
              workOrderId: targetWo.id,
              doorCode: unit.doorCode,
              stationCode: station,
              status: "ACTIVE",
              operatorName: perms.actorName,
              startedAt: now,
              notesAr: `بدء التنفيذ الفعلي في محطة ${station}.`,
            },
          });
          if (targetWo.status === "RELEASED") {
            await tx.workOrder.update({
              where: { id: targetWo.id },
              data: { status: WorkOrderStatus.IN_PROGRESS },
            });
          }
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-OP"),
              eventType: "STATION_STARTED",
              titleAr: `بدء تشغيل الباب ${unit.doorCode} في محطة ${station}`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              afterState: station,
            },
          });
        } else if (payload.eventKind === "COMPLETE_STATION") {
          const nextSt = NEXT_STATION_MAP[unit.currentStation];
          await tx.workOrderOperationRef.updateMany({
            where: {
              workOrderId: targetWo.id,
              doorCode: unit.doorCode,
              status: { in: ["ACTIVE", "REWORK"] },
            },
            data: { status: "COMPLETED", completedAt: now },
          });
          // CRITICAL INVARIANT: Completing PACKAGING advances to QUALITY_CHECK (PENDING), NEVER directly to READY!
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              currentStation: nextSt,
              productionState: "IN_PROGRESS",
              qualityState:
                unit.qualityState === "REWORK_REQUIRED"
                  ? "PENDING"
                  : unit.qualityState,
              isRework: false,
              lastEventAt: now,
            },
          });
          if (targetWo.status === "RELEASED") {
            await tx.workOrder.update({
              where: { id: targetWo.id },
              data: { status: WorkOrderStatus.IN_PROGRESS },
            });
          }
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-ST"),
              eventType: "STATION_COMPLETED",
              titleAr: `إتمام محطة ${unit.currentStation} للباب ${unit.doorCode} والانتقال إلى ${nextSt}`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              beforeState: unit.currentStation,
              afterState: nextSt,
              reasonAr:
                nextSt === "QUALITY_CHECK"
                  ? "إتمام التغليف لا يعني الجاهزية قبل اجتياز بوابة الجودة النهائية."
                  : null,
            },
          });
        } else if (payload.eventKind === "PASS_QUALITY") {
          await tx.workOrderOperationRef.updateMany({
            where: {
              workOrderId: targetWo.id,
              doorCode: unit.doorCode,
              status: { in: ["ACTIVE", "REWORK"] },
            },
            data: { status: "COMPLETED", completedAt: now },
          });
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              currentStation: "FINISHED",
              productionState: "COMPLETED",
              qualityState: "PASSED",
              isRework: false,
              reworkReason: null,
              readyAt: now,
              lastEventAt: now,
            },
          });
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-QC"),
              eventType: "QUALITY_PASSED",
              titleAr: `اجتياز فحص الجودة النهائي للباب ${unit.doorCode} — أصبح جاهزاً بعد الجودة`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              afterState: "PASSED",
            },
          });
        } else {
          const rwStation = payload.reworkStation ?? "CLADDING";
          const rwReason =
            payload.reworkReason?.trim() || "ملاحظة فحص جودة تتطلب إعادة عمل.";
          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              currentStation: rwStation,
              productionState: "IN_PROGRESS",
              qualityState: "REWORK_REQUIRED",
              isRework: true,
              reworkReason: rwReason,
              readyAt: null,
              lastEventAt: now,
            },
          });
          await tx.workOrderOperationRef.create({
            data: {
              operationCode: makeCode("OP-RW"),
              workOrderId: targetWo.id,
              doorCode: unit.doorCode,
              stationCode: rwStation,
              status: "REWORK",
              operatorName: perms.actorName,
              qualityRelated: true,
              notesAr: rwReason,
            },
          });
          await tx.workOrderEventLog.create({
            data: {
              workOrderId: targetWo.id,
              eventCode: makeCode("EVT-RW"),
              eventType: "REWORK_RECORDED",
              titleAr: `فتح إعادة عمل للباب ${unit.doorCode} وإعادته إلى محطة ${rwStation}`,
              actorName: perms.actorName,
              actorRole: perms.titleAr,
              entityRef: unit.doorCode,
              reasonAr: rwReason,
              afterState: "REWORK_REQUIRED",
            },
          });
        }
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم توثيق حدث التنفيذ التشغيلي للباب ${unit.doorCode} وتحديث التقدم الفعلي.`,
        snapshot,
      };
    }

    case "MARK_PRODUCTION_COMPLETE": {
      if (!perms.canCompleteAndClose) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية اعتماد اكتمال الإنتاج.`,
          403
        );
      }
      const check = checkProductionCompletion(targetWo);
      if (!check.eligible) {
        throw new WorkOrderDomainError(
          check.reasonsAr[0] ?? "الأمر غير مؤهل للاكتمال الإنتاجي بعد.",
          400,
          check.reasonsAr
        );
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            status: WorkOrderStatus.PRODUCTION_COMPLETE,
            productionCompletedAt: now,
          },
        });
        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-CMP"),
            eventType: "PRODUCTION_COMPLETED",
            titleAr: `اعتماد اكتمال أمر التشغيل ${targetWo.workOrderNumber} إنتاجياً (${targetWo.units.length}/${targetWo.units.length} باب اجتاز الجودة)`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: targetWo.workOrderNumber,
            beforeState: targetWo.status,
            afterState: "PRODUCTION_COMPLETE",
            reasonAr:
              "اكتمال الإنتاج التشغيلي مستقل عن التحصيل المالي أو التسليم للعميل.",
          },
        });
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم اعتماد اكتمال أمر التشغيل ${targetWo.workOrderNumber} إنتاجياً.`,
        snapshot,
      };
    }

    case "CLOSE_WORK_ORDER": {
      const check = checkClosureEligibility(targetWo, payload.role);
      if (!check.eligible) {
        throw new WorkOrderDomainError(
          check.reasonsAr[0] ?? "أمر التشغيل غير مستوفٍ لشروط الإغلاق الإداري.",
          400,
          check.reasonsAr
        );
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            status: WorkOrderStatus.CLOSED,
            closedAt: now,
          },
        });
        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-CLS"),
            eventType: "WO_CLOSED",
            titleAr: `إغلاق أمر التشغيل ${targetWo.workOrderNumber} تشغيلياً مع حفظ السجل التاريخي الكامل`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: targetWo.workOrderNumber,
            beforeState: targetWo.status,
            afterState: "CLOSED",
            reasonAr:
              payload.closureNoteAr?.trim() ||
              "تم التحقق من اكتمال الإنتاج وإغلاق العمليات وتسوية أوامر الصرف.",
          },
        });
      });

      await runLifecycleJobs([{ kind: "LC_WORK_ORDER_PRODUCTION", payload: {
        workOrder: targetWo,
        phase: "CLOSED",
        actorName: perms.actorName,
      } }]);
      await runLifecycleJobs([{ kind: "WF_WORK_ORDER_EVENT", payload: {
        workOrder: targetWo,
        eventKind: "WO_CLOSED",
        actorName: perms.actorName,
        actorRole: payload.role,
        actorRoleLabelAr: perms.titleAr,
        reasonAr: payload.closureNoteAr?.trim() || null,
      } }]);

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr: `تم إغلاق أمر التشغيل ${targetWo.workOrderNumber} نهائياً وتوثيق الإغلاق في السجل التاريخي.`,
        snapshot,
      };
    }

    case "CANCEL_WORK_ORDER": {
      if (!perms.canCancel) {
        throw new WorkOrderDomainError(
          `الدور (${perms.titleAr}) لا يمتلك صلاحية إلغاء أمر التشغيل.`,
          403
        );
      }
      if (targetWo.status === "CLOSED" || targetWo.status === "CANCELLED") {
        throw new WorkOrderDomainError(
          "لا يمكن إلغاء أمر تشغيل مغلق أو ملغى مسبقاً.",
          400
        );
      }
      if (!payload.reasonAr.trim()) {
        throw new WorkOrderDomainError(
          "يجب إدخال سبب واضح وموثق لإلغاء أمر التشغيل.",
          400
        );
      }

      const hasStartedUnits = targetWo.units.some(
        (u) => u.productionState !== "NOT_STARTED" && u.productionState !== "QUEUED"
      );
      const hasExecutedIssues = targetWo.issueOrders.some(
        (i) => i.status === "EXECUTED" || i.status === "PARTIAL"
      );

      if ((hasStartedUnits || hasExecutedIssues) && !payload.acknowledgeStarted) {
        throw new WorkOrderDomainError(
          "هذا الأمر يحتوي على عمليات بدأ تنفيذها أو مواد مصروفة فعلياً — لا يمكن مسح التاريخ؛ يلزم تأكيد الإلغاء المضبوط مع تسوية لاحقة.",
          400
        );
      }

      await prisma.$transaction(async (tx) => {
        // Release ONLY unexecuted reserved quantities back to warehouse stock!
        for (const req of targetWo.materialRequirements) {
          if (req.reservedQty > 0) {
            const stock = await tx.workOrderWarehouseStock.findUnique({
              where: { materialCode: req.materialCode },
            });
            if (stock) {
              await tx.workOrderWarehouseStock.update({
                where: { id: stock.id },
                data: {
                  reservedQty: Math.max(
                    0,
                    Number((stock.reservedQty - req.reservedQty).toFixed(2))
                  ),
                },
              });
            }
            await tx.workOrderMaterialRequirement.update({
              where: { id: req.id },
              data: { reservedQty: 0 },
            });
          }
        }

        // Cancel only unexecuted material issue requests (NEVER erase EXECUTED issues or Operations!)
        await tx.workOrderMaterialIssue.updateMany({
          where: {
            workOrderId: targetWo.id,
            status: { in: ["DRAFT", "APPROVED_FOR_ISSUE"] },
          },
          data: { status: "CANCELLED" },
        });

        await tx.workOrder.update({
          where: { id: targetWo.id },
          data: {
            status: WorkOrderStatus.CANCELLED,
            holdStatus: WorkOrderHoldStatus.NONE,
          },
        });

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: targetWo.id,
            eventCode: makeCode("EVT-CNL"),
            eventType:
              hasStartedUnits || hasExecutedIssues
                ? "WO_CANCELLED_POST_START"
                : "WO_CANCELLED_PRE_RELEASE",
            titleAr:
              hasStartedUnits || hasExecutedIssues
                ? `إلغاء مضبوط لأمر التشغيل ${targetWo.workOrderNumber} بعد بدء التنفيذ (مع حفظ سجل العمليات والمصروفات للتسوية)`
                : `إلغاء أمر التشغيل ${targetWo.workOrderNumber} قبل التنفيذ وتحرير الحجوزات والوحدات`,
            actorName: perms.actorName,
            actorRole: perms.titleAr,
            entityRef: targetWo.workOrderNumber,
            beforeState: targetWo.status,
            afterState: "CANCELLED",
            reasonAr: payload.reasonAr.trim(),
          },
        });
      });

      const snapshot = await getWorkOrdersSnapshot();
      return {
        messageAr:
          hasStartedUnits || hasExecutedIssues
            ? `تم الإلغاء المضبوط للأمر ${targetWo.workOrderNumber} مع الاحتفاظ الكامل بالعمليات والمواد المصروفة.`
            : `تم إلغاء الأمر ${targetWo.workOrderNumber} وتحرير الحجوزات والوحدات لإعادة التخطيط.`,
        snapshot,
      };
    }

    default:
      throw new WorkOrderDomainError("إجراء غير معروف.", 400);
  }
}

export { PRODUCTION_STATIONS_5 };
