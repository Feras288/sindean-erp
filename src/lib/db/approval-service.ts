import QRCode from "qrcode";
import { Prisma, type ApprovalOrderRecord } from "@prisma/client";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { enqueueLifecycleJobs, runLifecycleJobs } from "./lifecycle-outbox";
import { drainSyncOutbox } from "./sync-outbox";
import {
  reconcileSubmissionsToApproval,
} from "./order-lifecycle-sync";
import { emitLiveBusinessNotification } from "./notifications-event-bridge";
import { syncApprovalDecisionToPortal } from "./portal-finance-orders-bridge";
import { seedApprovalData } from "../../../prisma/seed-approval";
import { CPQ_COLORS } from "@/domain/cpq/config";
import {
  buildPublishedCatalogRuntimeContext,
  type PublishedCatalogRuntimeContext,
} from "@/domain/cpq/published-catalog-bridge";
import { getPublishedCatalogForConsumers } from "./catalog-studio-service";
import { APPROVAL_ROLE_META } from "@/domain/approval/config";
import {
  calculateOrderBomAndAvailability,
  evaluateApprovalReadiness,
  evaluateOrderTechnicalRules,
  evaluatePaymentStatus,
  parseImportedApprovalOrderJson,
} from "@/domain/approval/engine";
import type {
  ApprovalAttachmentDto,
  ApprovalAuditEvent,
  ApprovalCustomer,
  ApprovalDecisionRecord,
  ApprovalLineItem,
  ApprovalMaterialStockDto,
  ApprovalOrderDto,
  ApprovalOrderStatus,
  ApprovalPaymentSummary,
  ApprovalReviewRecord,
  ApprovalRoleKey,
  ApprovalShortageRecord,
  ApprovalSpecSnapshot,
  ApprovalWorkspaceResponse,
  ApprovedDoorUnit,
  MaterialAllocationRecord,
  MaterialIssueOrderDto,
} from "@/domain/approval/types";
import {
  ORDER_DETAIL_SCHEMA_VERSION,
  type Order360DoorUnit,
  type Order360Dto,
} from "@/domain/order-detail/types";

export class ApprovalActionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export type ApprovalActionPayload =
  | { action: "START_REVIEW"; role: ApprovalRoleKey; orderCode: string }
  | {
      action: "FORWARD_TO_APPROVAL";
      role: ApprovalRoleKey;
      orderCode: string;
      coordinatorNoteForManagerAr?: string;
    }
  | {
      action: "REQUEST_CORRECTION";
      role: ApprovalRoleKey;
      orderCode: string;
      affectedLineIds: string[];
      issueTypeAr: string;
      reasonAr: string;
      notesAr?: string;
    }
  | {
      action: "APPROVE_ORDER";
      role: ApprovalRoleKey;
      orderCode: string;
      withShortage?: boolean;
      warningsAcknowledged?: boolean;
      shortageAcknowledged?: boolean;
      shortageHandlingNoteAr?: string;
      customWasteRates?: Record<string, number>;
    }
  | {
      action: "REJECT_ORDER";
      role: ApprovalRoleKey;
      orderCode: string;
      reasonAr: string;
    }
  | {
      action: "TOGGLE_DEPOSIT_POLICY";
      role: ApprovalRoleKey;
      requireDepositPolicy: boolean;
    }
  | {
      action: "IMPORT_JSON_ORDER";
      role: ApprovalRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_APPROVAL_DEMO";
      role: ApprovalRoleKey;
    };

function rowToOrderDto(row: ApprovalOrderRecord): ApprovalOrderDto {
  return {
    orderCode: row.orderCode,
    status: row.status as ApprovalOrderStatus,
    priority: row.priority as ApprovalOrderDto["priority"],
    scenarioTag: row.scenarioTag,
    customer: row.customerJson as unknown as ApprovalCustomer,
    distributorName: row.distributorName,
    salesRepName: row.salesRepName,
    assignedCoordinatorName: row.assignedCoordinatorName,
    orderCreatedAt: row.orderCreatedAt.toISOString(),
    submittedAt: row.submittedAt.toISOString(),
    enteredQueueAt: row.enteredQueueAt.toISOString(),
    plannedDeliveryAt: row.plannedDeliveryAt ? row.plannedDeliveryAt.toISOString() : null,
    lines: row.linesJson as unknown as ApprovalLineItem[],
    paymentSummary: row.paymentSummaryJson as unknown as ApprovalPaymentSummary,
    reviewRecord: row.reviewRecordJson
      ? (row.reviewRecordJson as unknown as ApprovalReviewRecord)
      : null,
    approvalRecord: row.approvalRecordJson
      ? (row.approvalRecordJson as unknown as ApprovalDecisionRecord)
      : null,
    approvedSnapshot: row.approvedSnapshotJson
      ? (row.approvedSnapshotJson as unknown as ApprovalSpecSnapshot)
      : null,
    generatedDoors: row.generatedDoorsJson
      ? (row.generatedDoorsJson as unknown as ApprovedDoorUnit[])
      : null,
    materialAllocations: row.materialAllocationsJson
      ? (row.materialAllocationsJson as unknown as MaterialAllocationRecord[])
      : null,
    materialIssueOrder: row.materialIssueOrderJson
      ? (row.materialIssueOrderJson as unknown as MaterialIssueOrderDto)
      : null,
    shortageRecords: row.shortageRecordsJson
      ? (row.shortageRecordsJson as unknown as ApprovalShortageRecord[])
      : null,
    attachments: row.attachmentsJson as unknown as ApprovalAttachmentDto[],
    auditEvents: row.auditEventsJson as unknown as ApprovalAuditEvent[],
  };
}

async function attachRealQrSvgs(
  doors: ApprovedDoorUnit[] | null
): Promise<ApprovedDoorUnit[] | null> {
  if (!doors || doors.length === 0) return doors;
  return Promise.all(
    doors.map(async (d) => {
      if (d.qrSvg && d.qrSvg.includes("<svg")) return d;
      const payload = `SINDEAN|${d.orderCode}|${d.doorId}|${d.lineId}|${d.modelCode}|${d.widthMm}x${d.heightMm}`;
      const svg = await QRCode.toString(payload, {
        type: "svg",
        width: 112,
        margin: 1,
        color: { dark: "#171412", light: "#FFFFFF" },
      });
      return { ...d, qrSvg: svg };
    })
  );
}

async function ensureSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  const count = await prisma.approvalOrderRecord.count();
  if (count === 0) {
    await seedApprovalData(prisma, false);
  }
}

async function loadStocks(): Promise<ApprovalMaterialStockDto[]> {
  const rows = await prisma.approvalMaterialStock.findMany({
    orderBy: { materialCode: "asc" },
  });
  return rows.map((r) => ({
    materialCode: r.materialCode,
    nameAr: r.nameAr,
    unitAr: r.unitAr,
    isPieceUnit: r.isPieceUnit,
    wasteRate: r.wasteRate,
    physicalStock: r.physicalStock,
    reservedOtherOrders: r.reservedOtherOrders,
  }));
}

async function persistApprovalOrder(
  ord: ApprovalOrderDto,
  client: Pick<Prisma.TransactionClient, "approvalOrderRecord"> = prisma
): Promise<void> {
  const strippedDoors = ord.generatedDoors
    ? ord.generatedDoors.map((d) => {
        const copy = { ...d };
        delete copy.qrSvg;
        return copy;
      })
    : undefined;

  await client.approvalOrderRecord.upsert({
    where: { orderCode: ord.orderCode },
    update: {
      status: ord.status,
      priority: ord.priority,
      scenarioTag: ord.scenarioTag,
      customerJson: ord.customer as unknown as object,
      distributorName: ord.distributorName,
      salesRepName: ord.salesRepName,
      assignedCoordinatorName: ord.assignedCoordinatorName,
      orderCreatedAt: new Date(ord.orderCreatedAt),
      submittedAt: new Date(ord.submittedAt),
      enteredQueueAt: new Date(ord.enteredQueueAt),
      plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
      linesJson: ord.lines as unknown as object,
      paymentSummaryJson: ord.paymentSummary as unknown as object,
      reviewRecordJson: ord.reviewRecord ? (ord.reviewRecord as unknown as object) : undefined,
      approvalRecordJson: ord.approvalRecord
        ? (ord.approvalRecord as unknown as object)
        : undefined,
      approvedSnapshotJson: ord.approvedSnapshot
        ? (ord.approvedSnapshot as unknown as object)
        : undefined,
      generatedDoorsJson: strippedDoors ? (strippedDoors as unknown as object) : undefined,
      materialAllocationsJson: ord.materialAllocations
        ? (ord.materialAllocations as unknown as object)
        : undefined,
      materialIssueOrderJson: ord.materialIssueOrder
        ? (ord.materialIssueOrder as unknown as object)
        : undefined,
      shortageRecordsJson: ord.shortageRecords
        ? (ord.shortageRecords as unknown as object)
        : undefined,
      attachmentsJson: ord.attachments as unknown as object,
      auditEventsJson: ord.auditEvents as unknown as object,
    },
    create: {
      orderCode: ord.orderCode,
      status: ord.status,
      priority: ord.priority,
      scenarioTag: ord.scenarioTag,
      customerJson: ord.customer as unknown as object,
      distributorName: ord.distributorName,
      salesRepName: ord.salesRepName,
      assignedCoordinatorName: ord.assignedCoordinatorName,
      orderCreatedAt: new Date(ord.orderCreatedAt),
      submittedAt: new Date(ord.submittedAt),
      enteredQueueAt: new Date(ord.enteredQueueAt),
      plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
      linesJson: ord.lines as unknown as object,
      paymentSummaryJson: ord.paymentSummary as unknown as object,
      reviewRecordJson: ord.reviewRecord ? (ord.reviewRecord as unknown as object) : undefined,
      approvalRecordJson: ord.approvalRecord
        ? (ord.approvalRecord as unknown as object)
        : undefined,
      approvedSnapshotJson: ord.approvedSnapshot
        ? (ord.approvedSnapshot as unknown as object)
        : undefined,
      generatedDoorsJson: strippedDoors ? (strippedDoors as unknown as object) : undefined,
      materialAllocationsJson: ord.materialAllocations
        ? (ord.materialAllocations as unknown as object)
        : undefined,
      materialIssueOrderJson: ord.materialIssueOrder
        ? (ord.materialIssueOrder as unknown as object)
        : undefined,
      shortageRecordsJson: ord.shortageRecords
        ? (ord.shortageRecords as unknown as object)
        : undefined,
      attachmentsJson: ord.attachments as unknown as object,
      auditEventsJson: ord.auditEvents as unknown as object,
    },
  });
}

/**
 * Mirrors an approved Screen 07 order directly into Screen 06 (`OrderDetailRecord`)
 * so clicking "عرض تفاصيل الطلب" opens the exact approved snapshot, generated doors,
 * real QR labels, recorded shortages, and audit events live in `/orders/[orderCode]`!
 */
async function syncApprovedOrderToOrder360(ord: ApprovalOrderDto): Promise<void> {
  const nowIso = ord.approvalRecord?.decidedAt ?? new Date().toISOString();
  const doorUnits: Order360DoorUnit[] = (ord.generatedDoors ?? []).map((d) => ({
    doorCode: d.doorId,
    lineId: d.lineId,
    modelCode: d.modelCode,
    colorCode: d.colorCode,
    colorNameAr: d.colorNameAr,
    widthMm: d.widthMm,
    heightMm: d.heightMm,
    wallThicknessMm: d.wallThicknessMm,
    status: "WAITING_PRODUCTION",
    currentStation: "CLADDING",
    stationStates: {
      CLADDING: "WAITING",
      CUTTING: "NOT_STARTED",
      AUTO_LINE: "NOT_STARTED",
      FRAMES: "NOT_STARTED",
      PACKAGING: "NOT_STARTED",
    },
    qualityState: "PENDING",
    holdReasonAr: null,
    holdSinceAt: null,
    reworkReasonAr: null,
    lastActivityAt: nowIso,
    operations: [],
  }));

  const dto360: Order360Dto = {
    schemaVersion: ORDER_DETAIL_SCHEMA_VERSION,
    orderCode: ord.orderCode,
    status: "APPROVED", // NEVER auto-starts IN_PRODUCTION!
    customer: ord.customer,
    distributorName: ord.distributorName,
    salesRepId: null,
    salesRepName: ord.salesRepName,
    orderCreatedAt: ord.orderCreatedAt,
    submittedAt: ord.submittedAt,
    approvedAt: nowIso,
    plannedDeliveryAt: ord.plannedDeliveryAt,
    deliveredAt: null,
    lifecycleStages: [
      { stageCode: "DRAFT", labelAr: "مسودة", state: "completed", occurredAt: ord.orderCreatedAt, actorName: ord.salesRepName, actorRole: "مندوب", notesAr: null },
      { stageCode: "SUBMITTED", labelAr: "مرسل", state: "completed", occurredAt: ord.submittedAt, actorName: ord.salesRepName, actorRole: "مندوب", notesAr: null },
      { stageCode: "IN_REVIEW", labelAr: "قيد المراجعة", state: "completed", occurredAt: ord.reviewRecord?.startedAt ?? ord.submittedAt, actorName: ord.reviewRecord?.reviewerName ?? "أ. ريم الشهري", actorRole: "منسق الطلبات", notesAr: ord.reviewRecord?.notesAr ?? null },
      { stageCode: "AWAITING_APPROVAL", labelAr: "بانتظار الاعتماد", state: "completed", occurredAt: ord.reviewRecord?.completedAt ?? ord.enteredQueueAt, actorName: ord.reviewRecord?.reviewerName ?? "أ. ريم الشهري", actorRole: "منسق الطلبات", notesAr: ord.reviewRecord?.coordinatorNoteForManagerAr ?? null },
      { stageCode: "APPROVED", labelAr: "معتمد", state: "current", occurredAt: nowIso, actorName: ord.approvalRecord?.approverName ?? "م. عبدالكريم السديري", actorRole: "مدير المصنع", notesAr: ord.approvedSnapshot?.conditionsNoteAr ?? "تم الاعتماد وتثبيت المواصفات." },
      { stageCode: "IN_PRODUCTION", labelAr: "قيد الإنتاج", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: "بانتظار إطلاق أمر التشغيل المستقل." },
      { stageCode: "READY", labelAr: "جاهز", state: "upcoming", occurredAt: null, actorName: null, actorRole: null, notesAr: null },
      { stageCode: "DELIVERED", labelAr: "تم التسليم", state: "upcoming", occurredAt: null, plannedAt: ord.plannedDeliveryAt, actorName: null, actorRole: null, notesAr: null },
    ],
    lines: ord.lines,
    doorUnits,
    approvedSpec: {
      activeVersion: {
        versionId: ord.approvedSnapshot?.versionId ?? `SPEC-${ord.orderCode}-V1`,
        revisionCode: "R01",
        status: "ACTIVE",
        approvedAt: nowIso,
        approvedBy: ord.approvalRecord?.approverName ?? "م. عبدالكريم السديري",
        effectiveNoteAr:
          ord.approvedSnapshot?.conditionsNoteAr ??
          "لقطة معتمدة ومجمّدة صادرة من شاشة المراجعة والاعتماد (07).",
        lines: ord.lines,
      },
      previousVersions: [],
    },
    revisions: [],
    payments: ord.paymentSummary.payments.map((p) => ({
      ...p,
      confirmedAt: p.status === "CONFIRMED" ? p.recordedAt : null,
      confirmedBy: p.status === "CONFIRMED" ? "م. عبدالكريم السديري" : null,
    })),
    attachments: ord.attachments.map((a) => ({
      ...a,
      mimeType: a.fileName.endsWith(".pdf") ? "application/pdf" : "image/jpeg",
      protectedApproved: true,
      hasLocalFile: false,
      noteAr: "مرفق مرتبط بالطلب المعتمد.",
    })),
    documents: [
      ...(ord.materialIssueOrder
        ? [
            {
              id: ord.materialIssueOrder.issueOrderId,
              docType: "material_issue" as const,
              titleAr: "أمر صرف المواد الخام",
              referenceCode: ord.materialIssueOrder.issueOrderId,
              createdAt: ord.materialIssueOrder.createdAt,
              statusAr: ord.materialIssueOrder.statusLabelAr,
              summaryAr: ord.materialIssueOrder.notesAr,
              linkedRoute: "/work-orders",
            },
          ]
        : []),
      {
        id: `DOC-QR-${ord.orderCode}`,
        docType: "qr_labels",
        titleAr: `ملصقات QR للأبواب الفردية (${doorUnits.length} ملصقاً)`,
        referenceCode: `QR-${ord.orderCode}`,
        createdAt: nowIso,
        statusAr: "جاهزة للطباعة برموز QR حقيقية",
        summaryAr: "ملصقات الأبواب الصادرة فور اعتماد الطلب.",
        linkedRoute: null,
      },
      {
        id: `DOC-STMT-${ord.orderCode}`,
        docType: "account_statement",
        titleAr: "كشف الحساب المالي للطلب",
        referenceCode: `STMT-${ord.orderCode}`,
        createdAt: nowIso,
        statusAr: "محدّث تلقائياً",
        summaryAr: "ملخص القيمة والدفعات المؤكدة والمعلقة.",
        linkedRoute: null,
      },
    ],
    customerNotifications: [],
    internalComments: [],
    auditEvents: ord.auditEvents.map((e) => ({
      eventId: e.eventId,
      category:
        e.action === "MATERIAL_ALLOCATED" || e.action === "ISSUE_ORDER_CREATED"
          ? "stock"
          : e.action === "DOORS_GENERATED"
            ? "production"
            : "status",
      titleAr: e.titleAr,
      descriptionAr: e.descriptionAr,
      actorName: e.actorName,
      actorRoleAr: e.actorRoleAr,
      occurredAt: e.occurredAt,
      entityRef: e.orderCode,
      beforeValueAr: e.beforeStatus,
      afterValueAr: e.afterStatus,
    })),
    stockAlerts: (ord.shortageRecords ?? []).map((sh, i) => ({
      alertId: `STK-${ord.orderCode}-${i + 1}`,
      materialCode: sh.materialCode,
      materialNameAr: sh.nameAr,
      unitAr: sh.unitAr,
      requiredQty: sh.requiredQty,
      availableQty: sh.availableQty,
      shortageQty: sh.shortageQty,
      detectedAt: sh.recordedAt,
      status: "OPEN_SHORTAGE",
      statusLabelAr: "نقص مسجل عند الاعتماد",
      affectedDoorCodes: doorUnits.map((d) => d.doorCode).slice(0, 6),
      impactAr:
        "تم اعتماد الطلب تجارياً وفنياً مع تسجيل نقص المخزون — قد تنتظر بعض العمليات وصول المواد.",
      resolutionNoteAr: sh.handlingNoteAr,
    })),
  };

  await prisma.orderDetailRecord.upsert({
    where: { orderCode: dto360.orderCode },
    update: {
      status: dto360.status,
      approvedAt: new Date(nowIso),
      lifecycleEventsJson: dto360.lifecycleStages as unknown as object,
      linesJson: dto360.lines as unknown as object,
      doorUnitsJson: dto360.doorUnits as unknown as object,
      approvedSpecJson: dto360.approvedSpec as unknown as object,
      paymentsJson: dto360.payments as unknown as object,
      documentsJson: dto360.documents as unknown as object,
      auditEventsJson: dto360.auditEvents as unknown as object,
      stockAlertsJson: dto360.stockAlerts as unknown as object,
    },
    create: {
      orderCode: dto360.orderCode,
      status: dto360.status,
      customerJson: dto360.customer as unknown as object,
      distributorName: dto360.distributorName,
      salesRepId: dto360.salesRepId,
      salesRepName: dto360.salesRepName,
      orderCreatedAt: new Date(dto360.orderCreatedAt),
      submittedAt: dto360.submittedAt ? new Date(dto360.submittedAt) : null,
      approvedAt: new Date(nowIso),
      plannedDeliveryAt: dto360.plannedDeliveryAt ? new Date(dto360.plannedDeliveryAt) : null,
      deliveredAt: null,
      lifecycleEventsJson: dto360.lifecycleStages as unknown as object,
      linesJson: dto360.lines as unknown as object,
      doorUnitsJson: dto360.doorUnits as unknown as object,
      approvedSpecJson: dto360.approvedSpec as unknown as object,
      revisionsJson: [] as unknown as object,
      paymentsJson: dto360.payments as unknown as object,
      attachmentsJson: dto360.attachments as unknown as object,
      documentsJson: dto360.documents as unknown as object,
      notificationsJson: [] as unknown as object,
      internalCommentsJson: [] as unknown as object,
      auditEventsJson: dto360.auditEvents as unknown as object,
      stockAlertsJson: dto360.stockAlerts as unknown as object,
    },
  });
}

async function loadPublishedCatalogContext(): Promise<PublishedCatalogRuntimeContext | null> {
  try {
    const raw = await getPublishedCatalogForConsumers(true);
    return buildPublishedCatalogRuntimeContext(raw);
  } catch {
    return null;
  }
}

export async function getApprovalWorkspace(
  role: ApprovalRoleKey
): Promise<ApprovalWorkspaceResponse> {
  await ensureSeeded();
  // P1: retry any due lifecycle/workflow projection jobs (self-heal after a failed sync).
  await drainSyncOutbox({ limit: 20 }).catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "lifecycle_outbox_drain_failed",
        error: err instanceof Error ? err.message.slice(0, 300) : String(err),
      })
    );
  });
  await reconcileSubmissionsToApproval();

  const [stateRow, materialStocks, rows, publishedCatalog] = await Promise.all([
    prisma.approvalSystemState.findUnique({ where: { id: "singleton" } }),
    loadStocks(),
    prisma.approvalOrderRecord.findMany({
      orderBy: { enteredQueueAt: "asc" }, // Oldest-first default queue ordering!
    }),
    loadPublishedCatalogContext(),
  ]);

  const orders: ApprovalOrderDto[] = await Promise.all(
    rows.map(async (r) => {
      const dto = rowToOrderDto(r);
      if (dto.generatedDoors && dto.generatedDoors.length > 0) {
        return {
          ...dto,
          generatedDoors: await attachRealQrSvgs(dto.generatedDoors),
        };
      }
      return dto;
    })
  );

  return {
    generatedAt: new Date().toISOString(),
    role,
    requireDepositPolicy: stateRow?.requireDepositPolicy ?? false,
    lastIssuedDoorSerial: stateRow?.lastIssuedDoorSerial ?? 800,
    publishedCatalog,
    materialStocks,
    orders,
  };
}

export async function executeApprovalAction(
  payload: ApprovalActionPayload
): Promise<{
  workspace: ApprovalWorkspaceResponse;
  affectedOrder?: ApprovalOrderDto;
  messageAr: string;
}> {
  await ensureSeeded();

  const roleMeta = APPROVAL_ROLE_META[payload.role];
  if (!roleMeta) {
    throw new ApprovalActionError("دور المستخدم غير صالح.", 400);
  }

  if (payload.action === "RESET_APPROVAL_DEMO") {
    await seedApprovalData(prisma, true);
    const workspace = await getApprovalWorkspace(payload.role);
    return {
      workspace,
      messageAr: "تمت إعادة تعيين قائمة الانتظار والمخزون والسيناريوهات التجريبية بنجاح.",
    };
  }

  if (payload.action === "TOGGLE_DEPOSIT_POLICY") {
    await prisma.approvalSystemState.upsert({
      where: { id: "singleton" },
      update: { requireDepositPolicy: payload.requireDepositPolicy },
      create: {
        id: "singleton",
        lastIssuedDoorSerial: 800,
        requireDepositPolicy: payload.requireDepositPolicy,
      },
    });
    const workspace = await getApprovalWorkspace(payload.role);
    return {
      workspace,
      messageAr: payload.requireDepositPolicy
        ? "تم تفعيل سياسة اشتراط تأكيد الدفعة المقدمة قبل إطلاق الإنتاج (مع بقاء الاعتماد الفني/التجاري متاحاً)."
        : "تم إلغاء اشتراط الدفعة المقدمة المسبق لإطلاق الإنتاج في إعدادات المحاكاة.",
    };
  }

  if (payload.action === "IMPORT_JSON_ORDER") {
    const parsed = parseImportedApprovalOrderJson(payload.rawJson);
    if (!parsed.ok) {
      throw new ApprovalActionError(parsed.errorAr, 400);
    }
    await persistApprovalOrder(parsed.order);
    const workspace = await getApprovalWorkspace(payload.role);
    const affectedOrder = workspace.orders.find(
      (o) => o.orderCode === parsed.order.orderCode
    );
    return {
      workspace,
      affectedOrder,
      messageAr: `تم استيراد الطلب ${parsed.order.orderCode} وإدراجه في قائمة الانتظار بنجاح.`,
    };
  }

  await reconcileSubmissionsToApproval();

  const row = await prisma.approvalOrderRecord.findUnique({
    where: { orderCode: payload.orderCode },
  });
  if (!row) {
    throw new ApprovalActionError(`الطلب ${payload.orderCode} غير موجود.`, 404);
  }

  let order = rowToOrderDto(row);
  const nowIso = new Date().toISOString();
  const makeEvtId = (suffix: string) =>
    `AUD-${order.orderCode.slice(-4)}-${Date.now()}-${suffix}`;

  switch (payload.action) {
    case "START_REVIEW": {
      if (!roleMeta.canStartReview) {
        throw new ApprovalActionError("بدء المراجعة الفنية صلاحية مخصصة لمنسق الطلبات.", 403);
      }
      if (order.status !== "SUBMITTED") {
        throw new ApprovalActionError(
          `لا يمكن بدء المراجعة لطلب في حالة (${order.status}).`,
          409
        );
      }

      order = {
        ...order,
        status: "IN_REVIEW",
        assignedCoordinatorName: roleMeta.actorName,
        reviewRecord: {
          reviewId: `REV-${order.orderCode.slice(-4)}-${Date.now().toString().slice(-3)}`,
          reviewerName: roleMeta.actorName,
          startedAt: nowIso,
          completedAt: null,
          decision: "IN_PROGRESS",
          notesAr: "بدء التحقق الفني من المواصفات والأبعاد والتوافق.",
          coordinatorNoteForManagerAr: null,
          correctionAffectedLines: [],
          correctionIssueTypeAr: null,
          correctionReasonAr: null,
        },
        auditEvents: [
          {
            eventId: makeEvtId("START"),
            action: "REVIEW_STARTED",
            orderCode: order.orderCode,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            occurredAt: nowIso,
            titleAr: `بدء المراجعة الفنية للطلب ${order.orderCode}`,
            descriptionAr: "تحويل الحالة من «مرسل» إلى «قيد المراجعة» تحت إشراف منسق الطلبات.",
            beforeStatus: "SUBMITTED",
            afterStatus: "IN_REVIEW",
            reasonOrNoteAr: null,
          },
          ...order.auditEvents,
        ],
      };

      await persistApprovalOrder(order);
      await runLifecycleJobs([{ kind: "LC_APPROVAL_STATUS", payload: { orderCode: order.orderCode, nextStatus: order.status } }]);
      await runLifecycleJobs([{ kind: "WF_APPROVAL_TRANSITION", payload: {
        order,
        status: "IN_REVIEW",
        actorName: roleMeta.actorName,
        actorRole: "coordinator",
        actorRoleLabelAr: roleMeta.titleAr,
      } }]);
      await syncApprovalDecisionToPortal({
        order,
        status: "IN_REVIEW",
      });
      const workspace = await getApprovalWorkspace(payload.role);
      return {
        workspace,
        affectedOrder: workspace.orders.find((o) => o.orderCode === order.orderCode),
        messageAr: `تم بدء مراجعة الطلب ${order.orderCode} وتحويله إلى «قيد المراجعة».`,
      };
    }

    case "FORWARD_TO_APPROVAL": {
      if (!roleMeta.canForwardToApproval) {
        throw new ApprovalActionError("إحالة الطلب للاعتماد صلاحية لمنسق الطلبات فقط.", 403);
      }
      if (order.status !== "IN_REVIEW") {
        throw new ApprovalActionError(
          "يجب أن يكون الطلب في حالة «قيد المراجعة» قبل إحالته للاعتماد.",
          409
        );
      }

      const publishedCatalog = await loadPublishedCatalogContext();
      const tech = evaluateOrderTechnicalRules(order.lines, publishedCatalog);
      if (tech.totalBlockingErrors > 0) {
        throw new ApprovalActionError(
          `لا يمكن الإحالة للاعتماد لوجود ${tech.totalBlockingErrors} أخطاء فنية مانعة — استخدم «طلب تصحيح».`,
          409
        );
      }

      const note = payload.coordinatorNoteForManagerAr?.trim() || null;
      order = {
        ...order,
        status: "AWAITING_APPROVAL",
        enteredQueueAt: nowIso,
        reviewRecord: {
          reviewId: order.reviewRecord?.reviewId ?? `REV-${order.orderCode.slice(-4)}`,
          reviewerName: roleMeta.actorName,
          startedAt: order.reviewRecord?.startedAt ?? nowIso,
          completedAt: nowIso,
          decision: "FORWARDED_TO_APPROVAL",
          notesAr: "اكتملت المراجعة الفنية بدون أخطاء مانعة.",
          coordinatorNoteForManagerAr: note,
          correctionAffectedLines: [],
          correctionIssueTypeAr: null,
          correctionReasonAr: null,
        },
        auditEvents: [
          {
            eventId: makeEvtId("FWD"),
            action: "FORWARDED_TO_APPROVAL",
            orderCode: order.orderCode,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            occurredAt: nowIso,
            titleAr: `إحالة الطلب ${order.orderCode} إلى مدير المصنع للاعتماد`,
            descriptionAr: "استيفاء الفحص الفني وإدراج الطلب في قائمة انتظار مدير المصنع.",
            beforeStatus: "IN_REVIEW",
            afterStatus: "AWAITING_APPROVAL",
            reasonOrNoteAr: note,
          },
          ...order.auditEvents,
        ],
      };

      await persistApprovalOrder(order);
      await runLifecycleJobs([{ kind: "LC_APPROVAL_STATUS", payload: { orderCode: order.orderCode, nextStatus: order.status } }]);
      await runLifecycleJobs([{ kind: "WF_APPROVAL_TRANSITION", payload: {
        order,
        status: "AWAITING_APPROVAL",
        actorName: roleMeta.actorName,
        actorRole: "coordinator",
        actorRoleLabelAr: roleMeta.titleAr,
        noteAr: note,
      } }]);
      await syncApprovalDecisionToPortal({
        order,
        status: "AWAITING_APPROVAL",
      });
      const workspace = await getApprovalWorkspace(payload.role);
      return {
        workspace,
        affectedOrder: workspace.orders.find((o) => o.orderCode === order.orderCode),
        messageAr: `تمت إحالة الطلب ${order.orderCode} إلى قائمة انتظار مدير المصنع («بانتظار الاعتماد»).`,
      };
    }

    case "REQUEST_CORRECTION": {
      if (!roleMeta.canRequestCorrection) {
        throw new ApprovalActionError("طلب التصحيح متاح لمنسق الطلبات فقط.", 403);
      }
      if (order.status !== "SUBMITTED" && order.status !== "IN_REVIEW") {
        throw new ApprovalActionError(
          "طلب التصحيح متاح للطلبات المرسلة أو قيد المراجعة فقط.",
          409
        );
      }
      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new ApprovalActionError("سبب طلب التصحيح إلزامي (5 أحرف على الأقل).", 400);
      }

      const prevStatus = order.status;
      const affected =
        payload.affectedLineIds.length > 0
          ? payload.affectedLineIds
          : [order.lines[0]?.lineId ?? "LN-01"];

      order = {
        ...order,
        status: "CORRECTION_REQUIRED",
        reviewRecord: {
          reviewId: order.reviewRecord?.reviewId ?? `REV-${order.orderCode.slice(-4)}`,
          reviewerName: roleMeta.actorName,
          startedAt: order.reviewRecord?.startedAt ?? nowIso,
          completedAt: nowIso,
          decision: "CORRECTION_REQUESTED",
          notesAr: payload.notesAr?.trim() || null,
          coordinatorNoteForManagerAr: null,
          correctionAffectedLines: affected,
          correctionIssueTypeAr: payload.issueTypeAr || "ملاحظة فنية",
          correctionReasonAr: reason,
        },
        auditEvents: [
          {
            eventId: makeEvtId("CORR"),
            action: "CORRECTION_REQUESTED",
            orderCode: order.orderCode,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            occurredAt: nowIso,
            titleAr: `إصدار طلب تصحيح على الطلب ${order.orderCode}`,
            descriptionAr: `البنود المتأثرة: ${affected.join("، ")} — النوع: ${payload.issueTypeAr}. دون تعديل صامت للمواصفات.`,
            beforeStatus: prevStatus,
            afterStatus: "CORRECTION_REQUIRED",
            reasonOrNoteAr: reason,
          },
          ...order.auditEvents,
        ],
      };

      await persistApprovalOrder(order);
      await runLifecycleJobs([{ kind: "LC_APPROVAL_STATUS", payload: { orderCode: order.orderCode, nextStatus: order.status } }]);
      await runLifecycleJobs([{ kind: "WF_APPROVAL_TRANSITION", payload: {
        order,
        status: "CORRECTION_REQUIRED",
        actorName: roleMeta.actorName,
        actorRole: "coordinator",
        actorRoleLabelAr: roleMeta.titleAr,
        noteAr: reason,
      } }]);
      await syncApprovalDecisionToPortal({
        order,
        status: "CORRECTION_REQUIRED",
        correctionReasonAr: reason,
        correctionAffectedLines: affected,
        correctionIssueTypeAr: payload.issueTypeAr || "ملاحظة فنية",
      });
      await emitLiveBusinessNotification({
        dedupeSlug: `apr_corr_${order.orderCode}_${Date.now()}`,
        eventType: "order.correction_requested",
        entityType: "ORDER",
        entityId: order.orderCode,
        orderCode: order.orderCode,
        category: "corrections",
        severity: "important",
        titleAr: `مطلوب تصحيح على الطلب ${order.orderCode}`,
        messageAr: `أعاد ${roleMeta.actorName} الطلب ${order.orderCode} للتصحيح: ${reason}`,
        sourceLabelAr: "المراجعة والاعتماد (07)",
        actionType: "OPEN_ORDER_REVIEW",
        actionLabelAr: "فتح مراجعة الطلب (04)",
        actionTarget: `/order-review?orderId=${encodeURIComponent(order.orderCode)}`,
        actorId: "USR-CO-001",
        actorName: roleMeta.actorName,
        actorRole: roleMeta.titleAr,
        recipients: [
          { recipientUserId: "USR-SR-001", recipientRole: "sales_rep" },
          { recipientUserId: "USR-FM-001", recipientRole: "factory_manager" },
        ],
      });
      const workspace = await getApprovalWorkspace(payload.role);
      return {
        workspace,
        affectedOrder: workspace.orders.find((o) => o.orderCode === order.orderCode),
        messageAr: `تم تحويل الطلب ${order.orderCode} إلى «مطلوب تصحيح» وتوثيق البنود والسبب في السجل.`,
      };
    }

    case "REJECT_ORDER": {
      if (!roleMeta.canRejectFinal) {
        throw new ApprovalActionError("قرار رفض الطلب الإداري حصري لمدير المصنع فقط.", 403);
      }
      if (order.status === "APPROVED" || order.status === "REJECTED") {
        throw new ApprovalActionError("تم اتخاذ قرار نهائي على هذا الطلب مسبقاً.", 409);
      }
      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new ApprovalActionError("يجب إدخال سبب واضح وإلزامي لرفض الطلب.", 400);
      }

      const prevStatus = order.status;
      // STRICT: Rejection NEVER creates door IDs, stock allocations, or issue orders!
      order = {
        ...order,
        status: "REJECTED",
        approvalRecord: {
          approvalId: `REJ-${order.orderCode.slice(-4)}-${Date.now().toString().slice(-3)}`,
          approverName: roleMeta.actorName,
          decidedAt: nowIso,
          decision: "REJECTED",
          warningsAcknowledged: false,
          shortageAcknowledged: false,
          shortageHandlingNoteAr: null,
          rejectionReasonAr: reason,
          approvedSpecVersionId: null,
          productionReleaseHoldReasonAr: null,
        },
        generatedDoors: null,
        materialAllocations: null,
        materialIssueOrder: null,
        auditEvents: [
          {
            eventId: makeEvtId("REJ"),
            action: "ORDER_REJECTED",
            orderCode: order.orderCode,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            occurredAt: nowIso,
            titleAr: `رفض الطلب ${order.orderCode} بقرار إداري`,
            descriptionAr: "تم رفض الطلب دون إنشاء معرفات أبواب أو مستندات تشغيل أو تخصيص مخزون.",
            beforeStatus: prevStatus,
            afterStatus: "REJECTED",
            reasonOrNoteAr: reason,
          },
          ...order.auditEvents,
        ],
      };

      await persistApprovalOrder(order);
      await runLifecycleJobs([{ kind: "LC_APPROVAL_STATUS", payload: { orderCode: order.orderCode, nextStatus: order.status } }]);
      await runLifecycleJobs([{ kind: "WF_APPROVAL_TRANSITION", payload: {
        order,
        status: "REJECTED",
        actorName: roleMeta.actorName,
        actorRole: "factory_manager",
        actorRoleLabelAr: roleMeta.titleAr,
        noteAr: reason,
      } }]);
      await syncApprovalDecisionToPortal({
        order,
        status: "REJECTED",
        rejectionReasonAr: reason,
      });
      const workspace = await getApprovalWorkspace(payload.role);
      return {
        workspace,
        affectedOrder: workspace.orders.find((o) => o.orderCode === order.orderCode),
        messageAr: `تم رفض الطلب ${order.orderCode} إدارياً وتوثيق السبب في سجل العمليات.`,
      };
    }

    case "APPROVE_ORDER": {
      if (!roleMeta.canApproveFinal) {
        throw new ApprovalActionError("صلاحية الاعتماد النهائي حصرية لمدير المصنع فقط.", 403);
      }
      // STRICT IDEMPOTENCY GUARD (Scenario 8): Never approve twice or duplicate doors/allocations!
      if (order.status === "APPROVED") {
        throw new ApprovalActionError(
          `الطلب ${order.orderCode} معتمد بالفعل (${order.approvedSnapshot?.versionId ?? "SPEC-V1"}) — لا يمكن تكرار الاعتماد أو إنشاء أرقام أبواب إضافية.`,
          409
        );
      }
      if (order.status !== "AWAITING_APPROVAL") {
        throw new ApprovalActionError(
          `لا يمكن اعتماد الطلب في حالته الحالية (${order.status}) — يجب استكمال مراجعة منسق الطلبات وإحالته إلى «بانتظار الاعتماد» أولاً.`,
          409
        );
      }

      const [stateRow, stocks, publishedCatalog] = await Promise.all([
        prisma.approvalSystemState.findUnique({ where: { id: "singleton" } }),
        loadStocks(),
        loadPublishedCatalogContext(),
      ]);

      const tech = evaluateOrderTechnicalRules(order.lines, publishedCatalog);
      const bom = calculateOrderBomAndAvailability(
        order.lines,
        stocks,
        payload.customWasteRates,
        publishedCatalog
      );
      const payment = evaluatePaymentStatus(
        order.paymentSummary,
        stateRow?.requireDepositPolicy ?? false
      );
      const readiness = evaluateApprovalReadiness(order, tech, bom, payment, payload.role);

      // STRICT TECHNICAL GUARD (Scenario 7): Technical blocking errors CANNOT be bypassed even with shortage option!
      if (tech.totalBlockingErrors > 0 || readiness.blockingReasonsAr.length > 0) {
        throw new ApprovalActionError(
          "يوجد خطأ فني مانع في مواصفات الطلب — لا يمكن الاعتماد أو تجاوزه بخيار نقص المخزون.",
          409
        );
      }

      let hasShortage = bom.shortageMaterialsCount > 0;
      if (hasShortage && (!payload.withShortage || !payload.shortageAcknowledged)) {
        throw new ApprovalActionError(
          "يوجد نقص في المخزون — يتطلب الاعتماد تفعيل خيار «اعتماد مع تسجيل النقص» والإقرار الصريح بالاطلاع على العجز.",
          400
        );
      }
      if (tech.totalWarnings > 0 && !payload.warningsAcknowledged) {
        throw new ApprovalActionError(
          "يجب تأكيد الإقرار بالاطلاع على التحذيرات الفنية المتبقية قبل إتمام الاعتماد.",
          400
        );
      }

      const totalDoorCount = order.lines.reduce((s, l) => s + l.quantity, 0);

      // P0-5: the whole approval (status claim + door serial reservation + material
      // allocation + approved record) commits atomically or not at all.
      const approvalTx = await prisma.$transaction(
        async (tx) => {
          // 0. Atomic status claim: exactly ONE concurrent approval can win; the loser blocks on the
          //    row lock, re-evaluates the predicate after commit and gets 409 (no duplicate doors).
          const claim = await tx.approvalOrderRecord.updateMany({
            where: { orderCode: order.orderCode, status: "AWAITING_APPROVAL" },
            data: { status: "APPROVED" },
          });
          if (claim.count === 0) {
            throw new ApprovalActionError(
              `الطلب ${order.orderCode} تم اعتماده أو تغيّرت حالته للتو من مستخدم آخر — لا يمكن تكرار الاعتماد أو إنشاء أرقام أبواب إضافية.`,
              409
            );
          }

          // 1. Atomic Unique Door Serial Generation (row-locked increment — strictly non-repeating,
          //    avoiding DR-000481..000492 via the 800 floor)
          await tx.approvalSystemState.upsert({
            where: { id: "singleton" },
            update: {},
            create: {
              id: "singleton",
              lastIssuedDoorSerial: 800,
              requireDepositPolicy: stateRow?.requireDepositPolicy ?? false,
            },
          });
          const reservedState = await tx.approvalSystemState.update({
            where: { id: "singleton" },
            data: { lastIssuedDoorSerial: { increment: totalDoorCount } },
          });
          const endSerial = reservedState.lastIssuedDoorSerial;
          const startSerial = endSerial - totalDoorCount + 1;

          // Lock material stock rows (deterministic order) and re-read live availability so two
          // concurrent approvals can never both allocate the same available quantity.
          const materialCodes = [...new Set(bom.requirements.map((r) => r.materialCode))].sort();
          const lockedStockRows =
            materialCodes.length > 0
              ? await tx.$queryRaw<
                  Array<{ materialCode: string; physicalStock: number; reservedOtherOrders: number }>
                >`SELECT "materialCode", "physicalStock", "reservedOtherOrders"
                    FROM "ApprovalMaterialStock"
                   WHERE "materialCode" IN (${Prisma.join(materialCodes)})
                   ORDER BY "materialCode"
                   FOR UPDATE`
              : [];
          const liveStockByCode = new Map(lockedStockRows.map((r) => [r.materialCode, r]));

          const generatedDoors: ApprovedDoorUnit[] = [];
          let cursor = startSerial;
          for (const line of order.lines) {
            const colorNameAr =
              CPQ_COLORS[line.configuration.color]?.nameAr ?? line.configuration.color;
            for (let i = 0; i < line.quantity; i += 1) {
              generatedDoors.push({
                doorId: `DR-${String(cursor).padStart(6, "0")}`,
                orderCode: order.orderCode,
                lineId: line.lineId,
                modelCode: line.configuration.model,
                colorCode: line.configuration.color,
                colorNameAr,
                widthMm: line.configuration.openingWidthMm,
                heightMm: line.configuration.openingHeightMm,
                wallThicknessMm: line.configuration.wallThicknessMm,
                approvedConfiguration: { ...line.configuration },
              });
              cursor += 1;
            }
          }

          // 2. Material Allocation ONLY (allocates min(required, available); NEVER mutates physicalStock, NEVER negative!)
          const allocations: MaterialAllocationRecord[] = [];
          const shortageRecords: ApprovalShortageRecord[] = [];
          const issueItems: MaterialIssueOrderDto["items"] = [];

          for (const req of bom.requirements) {
            const liveStock = liveStockByCode.get(req.materialCode);
            const liveAvailable = liveStock
              ? Math.max(
                  0,
                  Number((liveStock.physicalStock - liveStock.reservedOtherOrders).toFixed(2))
                )
              : req.availableForAllocation;
            const allocatedQty = Math.min(req.totalRequired, liveAvailable);
            const shortQty = Math.max(
              0,
              Number((req.totalRequired - allocatedQty).toFixed(2))
            );

            if (allocatedQty > 0) {
              // Atomic increment of reservedOtherOrders ONLY — physicalStock stays 100% untouched!
              await tx.approvalMaterialStock.update({
                where: { materialCode: req.materialCode },
                data: {
                  reservedOtherOrders: { increment: allocatedQty },
                },
              });
            }

            allocations.push({
              orderCode: order.orderCode,
              materialCode: req.materialCode,
              nameAr: req.nameAr,
              unitAr: req.unitAr,
              allocatedQuantity: allocatedQty,
              shortageQuantity: shortQty,
              status:
                shortQty === 0
                  ? "ALLOCATED_FULL"
                  : allocatedQty > 0
                    ? "ALLOCATED_PARTIAL"
                    : "UNAVAILABLE",
              allocatedAt: nowIso,
            });

            if (shortQty > 0) {
              shortageRecords.push({
                materialCode: req.materialCode,
                nameAr: req.nameAr,
                unitAr: req.unitAr,
                requiredQty: req.totalRequired,
                availableQty: liveAvailable,
                shortageQty: shortQty,
                recordedAt: nowIso,
                handlingNoteAr: payload.shortageHandlingNoteAr?.trim() || null,
              });
            }

            issueItems.push({
              materialCode: req.materialCode,
              nameAr: req.nameAr,
              unitAr: req.unitAr,
              baseQuantity: req.baseQuantity,
              wasteQuantity: req.wasteQuantity,
              totalRequired: req.totalRequired,
              allocatedQuantity: allocatedQty,
              shortageQuantity: shortQty,
            });
          }

          // Availability is re-validated under lock: a shortage created by a concurrent approval
          // must be explicitly acknowledged, never silently accepted.
          hasShortage = shortageRecords.length > 0;
          if (hasShortage && (!payload.withShortage || !payload.shortageAcknowledged)) {
            throw new ApprovalActionError(
              "تغيّر المتاح من المخزون أثناء الاعتماد (حجز متزامن لطلب آخر) — يوجد الآن نقص يتطلب تفعيل «اعتماد مع تسجيل النقص» والإقرار به. حدّث الشاشة وأعد المحاولة.",
              409
            );
          }

          // 3. Immutable Approved Specification Snapshot (SPEC-V1 + Frozen Published Catalog Version!)
          const specVersionId = `SPEC-${order.orderCode.replace(/^ORD-\d{4}-0*/, "ORD")}-V1`;
          const frozenCatalogVersion = publishedCatalog?.catalogVersion ?? "CAT-V2";
          const primaryModelCode = order.lines[0]?.configuration.model ?? "FLAT";
          const frozenRoutingVersion =
            publishedCatalog?.internalBom?.routingDefinitions.find(
              (r) => r.modelCode === primaryModelCode
            )?.routingVersion ?? "RT-V1";

          const snapshot: ApprovalSpecSnapshot = {
            versionId: specVersionId,
            catalogVersion: frozenCatalogVersion,
            routingVersion: frozenRoutingVersion,
            bomCatalogVersion: frozenCatalogVersion,
            orderCode: order.orderCode,
            approvedAt: nowIso,
            approvedBy: roleMeta.actorName,
            customer: { ...order.customer },
            lines: order.lines.map((l) => ({
              ...l,
              configuration: { ...l.configuration },
            })),
            totalHalala: order.paymentSummary.totalHalala,
            conditionsNoteAr: hasShortage
              ? `اعتماد وفق إصدار الكتالوج (${frozenCatalogVersion}) مع تسجيل نقص مخزون (${shortageRecords.map((s) => `${s.nameAr}: عجز ${s.shortageQty} ${s.unitAr}`).join("؛ ")}). اللقطة مجمّدة وغير قابلة للتعديل المباشر.`
              : `لقطة مواصفات معتمدة ومجمّدة وفق إصدار الكتالوج (${frozenCatalogVersion}) ومسار (${frozenRoutingVersion}) — أي تعديل لاحق يتطلب مسار مراجعة رسمياً.`,
          };

          // 4. Draft Material Issue Order (DOES NOT deduct physical inventory!)
          const issueOrder: MaterialIssueOrderDto = {
            issueOrderId: `MI-${order.orderCode.replace(/^ORD-/, "")}`,
            orderCode: order.orderCode,
            createdAt: nowIso,
            status: hasShortage ? "NEEDS_MATERIAL_COMPLETION" : "AWAITING_EXECUTION",
            statusLabelAr: hasShortage
              ? "يحتاج استكمال مواد (لم يُصرف من المخزون بعد)"
              : "بانتظار التنفيذ (لم يُصرف من المخزون بعد)",
            items: issueItems,
            notesAr: hasShortage
              ? `يعكس الكميات المخصصة من المتاح فقط مع توثيق العجز دون خصم مخزون فعلي. ${payload.shortageHandlingNoteAr?.trim() ?? ""}`.trim()
              : "أمر صرف مواد تجريبي مرتبط بالطلب المعتمد — لا يعد خصماً مخزنياً فعلياً حتى التنفيذ المخزني المستقل.",
          };

          // 5. Assemble Final Approved Order (status === APPROVED, NEVER auto IN_PRODUCTION!)
          const firstDoorId = generatedDoors[0]?.doorId ?? "";
          const lastDoorId = generatedDoors[generatedDoors.length - 1]?.doorId ?? "";

          const newEvents: ApprovalAuditEvent[] = [
            {
              eventId: makeEvtId("MI"),
              action: "ISSUE_ORDER_CREATED",
              orderCode: order.orderCode,
              actorName: roleMeta.actorName,
              actorRoleAr: roleMeta.titleAr,
              occurredAt: nowIso,
              titleAr: `إنشاء أمر صرف المواد ${issueOrder.issueOrderId}`,
              descriptionAr: `الحالة الابتدائية: ${issueOrder.statusLabelAr}.`,
              beforeStatus: null,
              afterStatus: issueOrder.status,
              reasonOrNoteAr: null,
            },
            {
              eventId: makeEvtId("ALLOC"),
              action: "MATERIAL_ALLOCATED",
              orderCode: order.orderCode,
              actorName: roleMeta.actorName,
              actorRoleAr: roleMeta.titleAr,
              occurredAt: nowIso,
              titleAr: `تسجيل تخصيص المواد المتاحة للطلب ${order.orderCode}`,
              descriptionAr:
                "تم حجز المتاح فقط دون المساس بالرصيد الفعلي للمخزون ودون السماح بأي رصيد سالب.",
              beforeStatus: null,
              afterStatus: hasShortage ? "ALLOCATED_PARTIAL" : "ALLOCATED_FULL",
              reasonOrNoteAr: payload.shortageHandlingNoteAr?.trim() || null,
            },
            {
              eventId: makeEvtId("DOORS"),
              action: "DOORS_GENERATED",
              orderCode: order.orderCode,
              actorName: roleMeta.actorName,
              actorRoleAr: roleMeta.titleAr,
              occurredAt: nowIso,
              titleAr: `توليد ${generatedDoors.length} معرفاً فريداً للأبواب (${firstDoorId} إلى ${lastDoorId})`,
              descriptionAr: "تم تجهيز بيانات ملصقات QR الفردية لكل باب دون تكرار.",
              beforeStatus: null,
              afterStatus: `${generatedDoors.length} وحدة`,
              reasonOrNoteAr: null,
            },
            {
              eventId: makeEvtId("SPEC"),
              action: "SPEC_FROZEN",
              orderCode: order.orderCode,
              actorName: roleMeta.actorName,
              actorRoleAr: roleMeta.titleAr,
              occurredAt: nowIso,
              titleAr: `تثبيت لقطة المواصفات المعتمدة ${specVersionId} (${frozenCatalogVersion})`,
              descriptionAr: `المواصفات مجمّدة وفق إصدار الكتالوج المنشور ${frozenCatalogVersion} ومسار التصنيع ${frozenRoutingVersion} ضد أي تعديل بأثر رجعي.`,
              beforeStatus: null,
              afterStatus: specVersionId,
              reasonOrNoteAr: null,
            },
            {
              eventId: makeEvtId("APR"),
              action: hasShortage ? "ORDER_APPROVED_WITH_SHORTAGE" : "ORDER_APPROVED",
              orderCode: order.orderCode,
              actorName: roleMeta.actorName,
              actorRoleAr: roleMeta.titleAr,
              occurredAt: nowIso,
              titleAr: hasShortage
                ? `اعتماد الطلب ${order.orderCode} مع تسجيل نقص مخزون`
                : `اعتماد الطلب ${order.orderCode} بنجاح`,
              descriptionAr:
                "تحويل الحالة إلى «معتمد» مع فصل الاعتماد عن بدء الإنتاج الفعلي.",
              beforeStatus: "AWAITING_APPROVAL",
              afterStatus: "APPROVED",
              reasonOrNoteAr: payload.shortageHandlingNoteAr?.trim() || null,
            },
          ];

          order = {
            ...order,
            status: "APPROVED",
            approvalRecord: {
              approvalId: `APR-${order.orderCode.replace(/^ORD-/, "")}`,
              approverName: roleMeta.actorName,
              decidedAt: nowIso,
              decision: hasShortage ? "APPROVED_WITH_SHORTAGE" : "APPROVED",
              warningsAcknowledged: Boolean(payload.warningsAcknowledged || tech.totalWarnings === 0),
              shortageAcknowledged: hasShortage,
              shortageHandlingNoteAr: payload.shortageHandlingNoteAr?.trim() || null,
              rejectionReasonAr: null,
              approvedSpecVersionId: specVersionId,
              productionReleaseHoldReasonAr: payment.productionPaymentHoldNoteAr,
            },
            approvedSnapshot: snapshot,
            generatedDoors,
            materialAllocations: allocations,
            materialIssueOrder: issueOrder,
            shortageRecords,
            auditEvents: [...newEvents, ...order.auditEvents],
          };

          await persistApprovalOrder(order, tx);

          // P1 outbox: downstream propagation (Screens 05/08/24 + Screen 25 workflow) is
          // committed atomically with the approval and retried on failure — an approved
          // order can never silently miss its work-order catalog / workflow entries.
          const downstreamJobIds = await enqueueLifecycleJobs(tx, [
            { kind: "LC_APPROVED_DOWNSTREAM", payload: { order } },
            {
              kind: "WF_APPROVAL_TRANSITION",
              payload: {
                order,
                status: "APPROVED",
                actorName: roleMeta.actorName,
                actorRole: "factory_manager",
                actorRoleLabelAr: roleMeta.titleAr,
                noteAr: payload.shortageHandlingNoteAr?.trim() || null,
                hasShortage,
                shortageSummaryAr:
                  shortageRecords.length > 0
                    ? shortageRecords
                        .map((s) => `${s.nameAr}: نقص ${s.shortageQty} ${s.unitAr}`)
                        .join(" · ")
                    : null,
              },
            },
          ]);
          return { generatedDoors, specVersionId, shortageRecords, downstreamJobIds };
        },
        { timeout: 20_000 }
      );
      const { generatedDoors, specVersionId, downstreamJobIds } = approvalTx;

      // Mirror cleanly into Screen 06 (`OrderDetailRecord`) so "عرض تفاصيل الطلب" opens LIVE!
      await syncApprovedOrderToOrder360(order);
      // Run the committed downstream jobs (Screens 05/08/24 + Screen 25 workflow)
      await drainSyncOutbox({ ids: downstreamJobIds });
      await syncApprovalDecisionToPortal({
        order,
        status: "APPROVED",
      });
      await emitLiveBusinessNotification({
        dedupeSlug: `apr_ok_${order.orderCode}`,
        eventType: "order.approved",
        entityType: "ORDER",
        entityId: order.orderCode,
        orderCode: order.orderCode,
        category: "approvals",
        severity: hasShortage ? "urgent" : "important",
        titleAr: `اعتماد الطلب ${order.orderCode} (${generatedDoors.length} باباً)`,
        messageAr: hasShortage
          ? `اعتمد ${roleMeta.actorName} الطلب ${order.orderCode} مع تسجيل نقص مواد — جاهز لتخطيط أمر التشغيل ومراجعة المستودع.`
          : `اعتمد ${roleMeta.actorName} الطلب ${order.orderCode} وثبّت ${specVersionId} — جاهز لإنشاء أمر التشغيل.`,
        sourceLabelAr: "المراجعة والاعتماد (07)",
        actionType: "CREATE_WORK_ORDER",
        actionLabelAr: "فتح أوامر التشغيل (24)",
        actionTarget: `/work-orders?createFor=${encodeURIComponent(order.orderCode)}`,
        actorId: "USR-FM-001",
        actorName: roleMeta.actorName,
        actorRole: roleMeta.titleAr,
        recipients: [
          { recipientUserId: "USR-PM-001", recipientRole: "production_manager" },
          { recipientUserId: "USR-CO-001", recipientRole: "coordinator" },
          ...(hasShortage
            ? [{ recipientUserId: "USR-WO-001", recipientRole: "warehouse_officer" }]
            : []),
        ],
      });

      const workspace = await getApprovalWorkspace(payload.role);
      const affectedOrder = workspace.orders.find((o) => o.orderCode === order.orderCode);
      return {
        workspace,
        affectedOrder,
        messageAr: hasShortage
          ? `تم اعتماد الطلب ${order.orderCode} مع تسجيل نقص المخزون وتوليد ${generatedDoors.length} معرفاً فريداً (${generatedDoors[0]?.doorId ?? ""}–${generatedDoors[generatedDoors.length - 1]?.doorId ?? ""}).`
          : `تم اعتماد الطلب ${order.orderCode} بنجاح وتثبيت ${specVersionId} وتوليد ${generatedDoors.length} معرفاً فريداً للأبواب.`,
      };
    }
  }
}
