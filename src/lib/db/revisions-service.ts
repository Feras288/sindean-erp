import type {
  EngineeringRevisionRecord,
  RevisionOrderContext,
} from "@prisma/client";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { seedRevisionsData } from "../../../prisma/seed-revisions";
import {
  syncRevisionApprovedDownstream,
  syncRevisionRejectedDownstream,
  syncRevisionSubmittedDownstream,
} from "./revision-downstream-bridge";
import { formatSarFromHalala } from "@/domain/cpq/config";
import type { DoorConfiguration } from "@/domain/cpq/types";
import { REVISION_ROLE_META } from "@/domain/revisions/config";
import {
  calculateRevisionBomAndInventoryImpact,
  calculateRevisionPriceImpact,
  detectConfigurationDiffs,
  evaluateProductionImpactPerDoor,
  parseImportedOrderForRevisionJson,
  validateRevisionComprehensive,
} from "@/domain/revisions/engine";
import type {
  DoorProcessingPlan,
  EngineeringRevisionDto,
  EngineeringRevisionStatus,
  RevisionAuditEvent,
  RevisionCustomer,
  RevisionCustomerAck,
  RevisionDoorUnit,
  RevisionHistoricalSummary,
  RevisionMaterialStock,
  RevisionOrderContextDto,
  RevisionRoleKey,
  RevisionSpecSnapshot,
  RevisionsWorkspaceResponse,
} from "@/domain/revisions/types";

export class RevisionActionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export type RevisionActionPayload =
  | {
      action: "CREATE_DRAFT_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      changeCategoryAr: string;
      reasonAr: string;
      affectedDoorIds: string[];
    }
  | {
      action: "UPDATE_DRAFT_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      changeCategoryAr?: string;
      reasonAr?: string;
      affectedDoorIds?: string[];
      proposedConfigs?: Record<string, DoorConfiguration>;
    }
  | {
      action: "SUBMIT_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      reasonAr?: string;
      affectedDoorIds?: string[];
      proposedConfigs?: Record<string, DoorConfiguration>;
    }
  | {
      action: "SAVE_PRODUCTION_EVALUATION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      doorTreatments: Record<string, DoorProcessingPlan>;
      advanceToManager?: boolean;
    }
  | {
      action: "CONFIRM_CUSTOMER_ACK";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      noteAr?: string;
    }
  | {
      action: "APPROVE_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      managerAcknowledged: boolean;
      decisionNoteAr?: string;
    }
  | {
      action: "REJECT_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      reasonAr: string;
    }
  | {
      action: "RETURN_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      noteAr: string;
    }
  | {
      action: "CANCEL_REVISION";
      role: RevisionRoleKey;
      orderCode: string;
      revisionCode: string;
      reasonAr?: string;
    }
  | {
      action: "IMPORT_ORDER_JSON";
      role: RevisionRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_REVISIONS_DEMO";
      role: RevisionRoleKey;
      orderCode?: string;
    };

function rowToOrder(row: RevisionOrderContext): RevisionOrderContextDto {
  return {
    orderCode: row.orderCode,
    orderStatus: row.orderStatus as RevisionOrderContextDto["orderStatus"],
    customer: row.customerJson as unknown as RevisionCustomer,
    distributorName: row.distributorName,
    salesRepName: row.salesRepName,
    plannedDeliveryAt: row.plannedDeliveryAt ? row.plannedDeliveryAt.toISOString() : null,
    approvedTotalHalala: row.approvedTotalHalala,
    activeSpecVersion: row.activeSpecVersion,
    snapshots: row.snapshotsJson as unknown as RevisionSpecSnapshot[],
    doors: row.doorsJson as unknown as RevisionDoorUnit[],
    materialStocks: row.materialStocksJson as unknown as RevisionMaterialStock[],
  };
}

function rowToRevision(row: EngineeringRevisionRecord): EngineeringRevisionDto {
  return {
    revisionKey: row.revisionKey,
    orderCode: row.orderCode,
    revisionCode: row.revisionCode,
    status: row.status as EngineeringRevisionStatus,
    changeCategoryAr: row.changeCategoryAr,
    reasonAr: row.reasonAr,
    createdBy: row.createdBy,
    createdByRole: row.createdByRole,
    createdAt: row.createdAt.toISOString(),
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    evaluatedBy: row.evaluatedBy,
    evaluatedAt: row.evaluatedAt ? row.evaluatedAt.toISOString() : null,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    baseSpecVersion: row.baseSpecVersion,
    resultingSpecVersion: row.resultingSpecVersion,
    affectedDoorIds: row.affectedDoorIdsJson as unknown as string[],
    beforeConfigs: row.beforeConfigsJson as unknown as Record<string, DoorConfiguration>,
    proposedConfigs: row.proposedConfigsJson as unknown as Record<string, DoorConfiguration>,
    doorTreatments: row.doorTreatmentsJson as unknown as Record<string, DoorProcessingPlan>,
    customerAck: row.customerAckJson as unknown as RevisionCustomerAck,
    historicalSummary: row.historicalSummaryJson
      ? (row.historicalSummaryJson as unknown as RevisionHistoricalSummary)
      : null,
    returnOrRejectReasonAr: row.returnOrRejectReasonAr,
    auditEvents: row.auditEventsJson as unknown as RevisionAuditEvent[],
  };
}

async function ensureSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  const count = await prisma.revisionOrderContext.count();
  if (count === 0) {
    await seedRevisionsData(prisma, false);
  }
}

async function persistOrderContext(ord: RevisionOrderContextDto): Promise<void> {
  await prisma.revisionOrderContext.upsert({
    where: { orderCode: ord.orderCode },
    update: {
      orderStatus: ord.orderStatus,
      customerJson: ord.customer as unknown as object,
      distributorName: ord.distributorName,
      salesRepName: ord.salesRepName,
      plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
      approvedTotalHalala: ord.approvedTotalHalala,
      activeSpecVersion: ord.activeSpecVersion,
      snapshotsJson: ord.snapshots as unknown as object,
      doorsJson: ord.doors as unknown as object,
      materialStocksJson: ord.materialStocks as unknown as object,
    },
    create: {
      orderCode: ord.orderCode,
      orderStatus: ord.orderStatus,
      customerJson: ord.customer as unknown as object,
      distributorName: ord.distributorName,
      salesRepName: ord.salesRepName,
      plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
      approvedTotalHalala: ord.approvedTotalHalala,
      activeSpecVersion: ord.activeSpecVersion,
      snapshotsJson: ord.snapshots as unknown as object,
      doorsJson: ord.doors as unknown as object,
      materialStocksJson: ord.materialStocks as unknown as object,
    },
  });
}

async function persistRevision(rev: EngineeringRevisionDto): Promise<void> {
  await prisma.engineeringRevisionRecord.upsert({
    where: { revisionKey: rev.revisionKey },
    update: {
      status: rev.status,
      changeCategoryAr: rev.changeCategoryAr,
      reasonAr: rev.reasonAr,
      submittedAt: rev.submittedAt ? new Date(rev.submittedAt) : null,
      evaluatedBy: rev.evaluatedBy,
      evaluatedAt: rev.evaluatedAt ? new Date(rev.evaluatedAt) : null,
      decidedBy: rev.decidedBy,
      decidedAt: rev.decidedAt ? new Date(rev.decidedAt) : null,
      baseSpecVersion: rev.baseSpecVersion,
      resultingSpecVersion: rev.resultingSpecVersion,
      affectedDoorIdsJson: rev.affectedDoorIds as unknown as object,
      beforeConfigsJson: rev.beforeConfigs as unknown as object,
      proposedConfigsJson: rev.proposedConfigs as unknown as object,
      doorTreatmentsJson: rev.doorTreatments as unknown as object,
      customerAckJson: rev.customerAck as unknown as object,
      historicalSummaryJson: rev.historicalSummary
        ? (rev.historicalSummary as unknown as object)
        : undefined,
      returnOrRejectReasonAr: rev.returnOrRejectReasonAr,
      auditEventsJson: rev.auditEvents as unknown as object,
    },
    create: {
      revisionKey: rev.revisionKey,
      orderCode: rev.orderCode,
      revisionCode: rev.revisionCode,
      status: rev.status,
      changeCategoryAr: rev.changeCategoryAr,
      reasonAr: rev.reasonAr,
      createdBy: rev.createdBy,
      createdByRole: rev.createdByRole,
      createdAt: new Date(rev.createdAt),
      submittedAt: rev.submittedAt ? new Date(rev.submittedAt) : null,
      evaluatedBy: rev.evaluatedBy,
      evaluatedAt: rev.evaluatedAt ? new Date(rev.evaluatedAt) : null,
      decidedBy: rev.decidedBy,
      decidedAt: rev.decidedAt ? new Date(rev.decidedAt) : null,
      baseSpecVersion: rev.baseSpecVersion,
      resultingSpecVersion: rev.resultingSpecVersion,
      affectedDoorIdsJson: rev.affectedDoorIds as unknown as object,
      beforeConfigsJson: rev.beforeConfigs as unknown as object,
      proposedConfigsJson: rev.proposedConfigs as unknown as object,
      doorTreatmentsJson: rev.doorTreatments as unknown as object,
      customerAckJson: rev.customerAck as unknown as object,
      historicalSummaryJson: rev.historicalSummary
        ? (rev.historicalSummary as unknown as object)
        : undefined,
      returnOrRejectReasonAr: rev.returnOrRejectReasonAr,
      auditEventsJson: rev.auditEvents as unknown as object,
    },
  });
}

function releaseRevisionHoldsSafely(
  doors: RevisionDoorUnit[],
  revisionCode: string,
  nowIso: string,
  actorName: string,
  noteAr: string
): RevisionDoorUnit[] {
  return doors.map((d) => {
    if (d.revisionHoldId !== revisionCode) return d;
    // STRICT: If door had a pre-existing hold (e.g. DR-000491 stock shortage), restore ON_HOLD and NEVER erase its original hold reason!
    const restoredStatus = d.preExistingHoldReasonAr
      ? "ON_HOLD"
      : d.originalStatusBeforeRevisionHold ?? "IN_STATION";
    return {
      ...d,
      status: restoredStatus,
      originalStatusBeforeRevisionHold: null,
      revisionHoldId: null,
      revisionHoldReasonAr: null,
      revisionHoldStartedAt: null,
      historyEvents: [
        {
          at: nowIso,
          titleAr: `رفع إيقاف المراجعة ${revisionCode}`,
          actorAr: actorName,
          noteAr: d.preExistingHoldReasonAr
            ? `${noteAr} — بقي الباب متوقفاً بسبب التوقف الأصلي السابق (${d.preExistingHoldReasonAr}).`
            : noteAr,
        },
        ...d.historyEvents,
      ],
    };
  });
}

export async function getRevisionsWorkspace(params: {
  orderCode?: string;
  role: RevisionRoleKey;
}): Promise<RevisionsWorkspaceResponse> {
  await ensureSeeded();

  const allOrders = await prisma.revisionOrderContext.findMany({
    orderBy: { orderCode: "asc" },
  });
  const allRevCounts = await prisma.engineeringRevisionRecord.groupBy({
    by: ["orderCode"],
    _count: { _all: true },
  });
  const revCountMap = new Map(allRevCounts.map((c) => [c.orderCode, c._count._all]));

  const targetCode = params.orderCode?.trim() || "ORD-2026-0042";
  const selectedRow =
    allOrders.find((o) => o.orderCode === targetCode) ?? allOrders[0]!;
  const revRows = await prisma.engineeringRevisionRecord.findMany({
    where: { orderCode: selectedRow.orderCode },
    orderBy: { createdAt: "asc" },
  });

  return {
    generatedAt: new Date().toISOString(),
    role: params.role,
    availableOrders: allOrders.map((o) => {
      const cust = o.customerJson as unknown as RevisionCustomer;
      const doors = o.doorsJson as unknown as RevisionDoorUnit[];
      return {
        orderCode: o.orderCode,
        customerName: cust.name,
        orderStatus: o.orderStatus,
        activeSpecVersion: o.activeSpecVersion,
        doorsCount: doors.length,
        revisionsCount: revCountMap.get(o.orderCode) ?? 0,
      };
    }),
    order: rowToOrder(selectedRow),
    revisions: revRows.map(rowToRevision),
  };
}

export async function executeRevisionAction(
  payload: RevisionActionPayload
): Promise<{
  workspace: RevisionsWorkspaceResponse;
  activeRevision?: EngineeringRevisionDto;
  messageAr: string;
}> {
  await ensureSeeded();

  const roleMeta = REVISION_ROLE_META[payload.role];
  if (!roleMeta) {
    throw new RevisionActionError("دور المستخدم غير صالح.", 400);
  }

  if (payload.action === "RESET_REVISIONS_DEMO") {
    await seedRevisionsData(prisma, true);
    const workspace = await getRevisionsWorkspace({
      orderCode: payload.orderCode ?? "ORD-2026-0042",
      role: payload.role,
    });
    return {
      workspace,
      messageAr: "تمت إعادة تعيين بيانات المراجعات الهندسية وسيناريوهات العرض بنجاح.",
    };
  }

  if (payload.action === "IMPORT_ORDER_JSON") {
    const parsed = parseImportedOrderForRevisionJson(payload.rawJson);
    if (!parsed.ok) {
      throw new RevisionActionError(parsed.errorAr, 400);
    }
    await persistOrderContext(parsed.order);
    const workspace = await getRevisionsWorkspace({
      orderCode: parsed.order.orderCode,
      role: payload.role,
    });
    return {
      workspace,
      messageAr: `تم استيراد بيانات الطلب ${parsed.order.orderCode} بنجاح دون اختلاق سجلات إنتاج.`,
    };
  }

  const orderRow = await prisma.revisionOrderContext.findUnique({
    where: { orderCode: payload.orderCode },
  });
  if (!orderRow) {
    throw new RevisionActionError(`الطلب ${payload.orderCode} غير موجود.`, 404);
  }
  let order = rowToOrder(orderRow);
  const nowIso = new Date().toISOString();
  const makeEvtId = (tag: string) => `REV-AUD-${Date.now()}-${tag}`;

  if (payload.action === "CREATE_DRAFT_REVISION") {
    if (!roleMeta.canCreateAndEditDraft) {
      throw new RevisionActionError(
        "إنشاء مسودة مراجعة جديدة متاح لمنسق الطلبات أو مدير المصنع فقط.",
        403
      );
    }
    const reason = payload.reasonAr.trim();
    if (reason.length < 5) {
      throw new RevisionActionError("يجب إدخال سبب واضح لإنشاء المراجعة (5 أحرف على الأقل).", 400);
    }

    const existingRevs = await prisma.engineeringRevisionRecord.findMany({
      where: { orderCode: order.orderCode },
    });
    const nextNum = existingRevs.length + 1;
    const revCode = `R${String(nextNum).padStart(2, "0")}`;
    const affected =
      payload.affectedDoorIds.length > 0
        ? payload.affectedDoorIds
        : [order.doors[0]?.doorId ?? "DR-000488"];

    const beforeConfigs: Record<string, DoorConfiguration> = {};
    const proposedConfigs: Record<string, DoorConfiguration> = {};
    for (const d of order.doors) {
      if (affected.includes(d.doorId)) {
        beforeConfigs[d.doorId] = { ...d.configuration };
        proposedConfigs[d.doorId] = { ...d.configuration };
      }
    }

    const draft: EngineeringRevisionDto = {
      revisionKey: `${order.orderCode}::${revCode}`,
      orderCode: order.orderCode,
      revisionCode: revCode,
      status: "DRAFT",
      changeCategoryAr: payload.changeCategoryAr || "تعديل مواصفات بعد الاعتماد",
      reasonAr: reason,
      createdBy: roleMeta.actorName,
      createdByRole: roleMeta.titleAr,
      createdAt: nowIso,
      submittedAt: null,
      evaluatedBy: null,
      evaluatedAt: null,
      decidedBy: null,
      decidedAt: null,
      baseSpecVersion: order.activeSpecVersion,
      resultingSpecVersion: null,
      affectedDoorIds: affected,
      beforeConfigs,
      proposedConfigs,
      doorTreatments: {},
      customerAck: {
        required: false,
        confirmed: false,
        confirmedBy: null,
        confirmedAt: null,
        noteAr: null,
      },
      historicalSummary: null,
      returnOrRejectReasonAr: null,
      auditEvents: [
        {
          eventId: makeEvtId("CREATE"),
          occurredAt: nowIso,
          actorName: roleMeta.actorName,
          actorRoleAr: roleMeta.titleAr,
          actionAr: `إنشاء مسودة المراجعة ${revCode}`,
          detailsAr: `الأساس المرجعي: ${order.activeSpecVersion} · الأبواب المختارة: ${affected.join("، ")}. (لم تُعدَّل المواصفات المعتمدة أو حالة الأبواب).`,
          beforeStatus: null,
          afterStatus: "DRAFT",
        },
      ],
    };

    await persistRevision(draft);
    const workspace = await getRevisionsWorkspace({
      orderCode: order.orderCode,
      role: payload.role,
    });
    return {
      workspace,
      activeRevision: draft,
      messageAr: `تم إنشاء مسودة المراجعة ${revCode} على الطلب ${order.orderCode} مع حفظ النسخة المعتمدة ${order.activeSpecVersion} دون تغيير.`,
    };
  }

  // Load target revision for all remaining actions
  const revKey = `${order.orderCode}::${payload.revisionCode}`;
  const revRow = await prisma.engineeringRevisionRecord.findUnique({
    where: { revisionKey: revKey },
  });
  if (!revRow) {
    throw new RevisionActionError(`المراجعة ${payload.revisionCode} غير موجودة.`, 404);
  }
  let rev = rowToRevision(revRow);

  switch (payload.action) {
    case "UPDATE_DRAFT_REVISION": {
      if (!roleMeta.canCreateAndEditDraft) {
        throw new RevisionActionError("تعديل مسودة المراجعة متاح للمنسق أو مدير المصنع فقط.", 403);
      }
      if (rev.status !== "DRAFT") {
        throw new RevisionActionError(
          `لا يمكن تعديل مواصفات مراجعة في حالة (${rev.status}) — التحرير متاح في حالة «مسودة» فقط.`,
          409
        );
      }

      const nextAffected = payload.affectedDoorIds ?? rev.affectedDoorIds;
      const nextBefore: Record<string, DoorConfiguration> = { ...rev.beforeConfigs };
      const nextProposed: Record<string, DoorConfiguration> = {
        ...(payload.proposedConfigs ?? rev.proposedConfigs),
      };

      for (const doorId of nextAffected) {
        const door = order.doors.find((d) => d.doorId === doorId);
        if (door && !nextBefore[doorId]) {
          nextBefore[doorId] = { ...door.configuration };
        }
        if (door && !nextProposed[doorId]) {
          nextProposed[doorId] = { ...door.configuration };
        }
      }

      rev = {
        ...rev,
        changeCategoryAr: payload.changeCategoryAr ?? rev.changeCategoryAr,
        reasonAr: payload.reasonAr !== undefined ? payload.reasonAr : rev.reasonAr,
        affectedDoorIds: nextAffected,
        beforeConfigs: nextBefore,
        proposedConfigs: nextProposed,
      };

      await persistRevision(rev);
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: `تم حفظ مسودة المراجعة ${rev.revisionCode} دون تعديل النسخة المعتمدة.`,
      };
    }

    case "SUBMIT_REVISION": {
      if (!roleMeta.canSubmitRevision) {
        throw new RevisionActionError("تقديم المراجعة صلاحية للمنسق أو مدير المصنع فقط.", 403);
      }
      if (rev.status !== "DRAFT") {
        throw new RevisionActionError("يمكن تقديم المراجعة فقط عندما تكون في حالة «مسودة».", 409);
      }

      // Merge latest draft edits if sent inline with submit
      if (payload.reasonAr !== undefined) rev = { ...rev, reasonAr: payload.reasonAr };
      if (payload.affectedDoorIds) rev = { ...rev, affectedDoorIds: payload.affectedDoorIds };
      if (payload.proposedConfigs) rev = { ...rev, proposedConfigs: payload.proposedConfigs };
      for (const doorId of rev.affectedDoorIds) {
        const door = order.doors.find((d) => d.doorId === doorId);
        if (door && !rev.beforeConfigs[doorId]) {
          rev.beforeConfigs[doorId] = { ...door.configuration };
        }
      }

      const priceImpact = calculateRevisionPriceImpact(
        order,
        rev.affectedDoorIds,
        rev.beforeConfigs,
        rev.proposedConfigs
      );
      const materialImpact = calculateRevisionBomAndInventoryImpact(
        order,
        rev.affectedDoorIds,
        rev.beforeConfigs,
        rev.proposedConfigs
      );
      const productionImpact = evaluateProductionImpactPerDoor(
        order,
        rev.affectedDoorIds,
        rev.beforeConfigs,
        rev.proposedConfigs,
        rev.doorTreatments,
        materialImpact
      );
      const checks = validateRevisionComprehensive({
        order,
        revision: rev,
        priceImpact,
        materialImpact,
        productionImpact,
        checkProductionPlans: false, // Production manager fills plans next!
      });
      const blocking = checks.filter((c) => c.severity === "blocking");
      if (blocking.length > 0) {
        throw new RevisionActionError(blocking[0]!.titleAr, 409);
      }

      // Apply controlled Revision Hold ONLY on affected doors currently IN_STATION (never unaffected doors, never READY doors!)
      const heldDoorIds: string[] = [];
      order = {
        ...order,
        doors: order.doors.map((d) => {
          if (!rev.affectedDoorIds.includes(d.doorId)) return d;
          if (d.status === "IN_STATION") {
            heldDoorIds.push(d.doorId);
            return {
              ...d,
              originalStatusBeforeRevisionHold: d.status,
              status: "REVISION_HOLD",
              revisionHoldId: rev.revisionCode,
              revisionHoldReasonAr: `حجز تشغيلي مؤقت بسبب تقديم المراجعة ${rev.revisionCode}: ${rev.reasonAr}`,
              revisionHoldStartedAt: nowIso,
              historyEvents: [
                {
                  at: nowIso,
                  titleAr: `إيقاف تشغيلي مؤقت بسبب المراجعة ${rev.revisionCode}`,
                  actorAr: roleMeta.actorName,
                  noteAr: `الاحتفاظ بالمحطة الحالية (${d.currentStation}) والعمليات المكتملة لحين البت في المراجعة.`,
                },
                ...d.historyEvents,
              ],
            };
          }
          return d;
        }),
      };

      const needsTechEval = productionImpact.perDoor.some((d) => d.requiresTreatmentDecision);
      const nextStatus: EngineeringRevisionStatus = needsTechEval
        ? "TECH_EVALUATION"
        : priceImpact.requiresCustomerConfirmation
          ? "AWAITING_CUSTOMER"
          : "AWAITING_MANAGER";

      rev = {
        ...rev,
        status: nextStatus,
        submittedAt: nowIso,
        customerAck: {
          ...rev.customerAck,
          required: priceImpact.requiresCustomerConfirmation,
        },
        auditEvents: [
          {
            eventId: makeEvtId("SUB"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: `تقديم المراجعة ${rev.revisionCode} رسمياً`,
            detailsAr:
              heldDoorIds.length > 0
                ? `تم تسجيل إيقاف مراجعة مؤقت على الأبواب قيد التشغيل (${heldDoorIds.join("، ")}) دون إيقاف الأبواب غير المتأثرة.`
                : "تم تقديم المراجعة رسمياً دون إيقاف أي أبواب غير متأثرة.",
            beforeStatus: "DRAFT",
            afterStatus: nextStatus,
          },
          ...rev.auditEvents,
        ],
      };

      await persistOrderContext(order);
      await persistRevision(rev);
      await syncRevisionSubmittedDownstream({
        order,
        revision: rev,
        actorName: roleMeta.actorName,
        actorRole:
          payload.role === "factory_manager"
            ? "factory_manager"
            : payload.role === "production_manager"
              ? "production_manager"
              : "coordinator",
        actorRoleLabelAr: roleMeta.titleAr,
      });
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr:
          heldDoorIds.length > 0
            ? `تم تقديم المراجعة ${rev.revisionCode} وإيقاف الأبواب قيد التشغيل المتأثرة (${heldDoorIds.join("، ")}) مؤقتاً.`
            : `تم تقديم المراجعة ${rev.revisionCode} بنجاح.`,
      };
    }

    case "SAVE_PRODUCTION_EVALUATION": {
      if (!roleMeta.canEvaluateProduction) {
        throw new RevisionActionError(
          "تقييم الأثر الإنتاجي وتحديد خطة معالجة الأبواب صلاحية لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }
      if (rev.status !== "SUBMITTED" && rev.status !== "TECH_EVALUATION") {
        throw new RevisionActionError(
          "تقييم الإنتاج متاح للمراجعات المقدمة أو قيد التقييم الفني فقط.",
          409
        );
      }

      const nextRev: EngineeringRevisionDto = {
        ...rev,
        doorTreatments: payload.doorTreatments,
        evaluatedBy: roleMeta.actorName,
        evaluatedAt: nowIso,
      };

      const priceImpact = calculateRevisionPriceImpact(
        order,
        nextRev.affectedDoorIds,
        nextRev.beforeConfigs,
        nextRev.proposedConfigs
      );
      const materialImpact = calculateRevisionBomAndInventoryImpact(
        order,
        nextRev.affectedDoorIds,
        nextRev.beforeConfigs,
        nextRev.proposedConfigs
      );
      const productionImpact = evaluateProductionImpactPerDoor(
        order,
        nextRev.affectedDoorIds,
        nextRev.beforeConfigs,
        nextRev.proposedConfigs,
        nextRev.doorTreatments,
        materialImpact
      );

      if (payload.advanceToManager) {
        const checks = validateRevisionComprehensive({
          order,
          revision: nextRev,
          priceImpact,
          materialImpact,
          productionImpact,
          checkProductionPlans: true,
        });
        const blocking = checks.filter((c) => c.severity === "blocking");
        if (blocking.length > 0) {
          throw new RevisionActionError(blocking[0]!.titleAr, 409);
        }
      }

      const prevStatus = rev.status;
      const nextStatus: EngineeringRevisionStatus = payload.advanceToManager
        ? priceImpact.requiresCustomerConfirmation && !nextRev.customerAck.confirmed
          ? "AWAITING_CUSTOMER"
          : "AWAITING_MANAGER"
        : "TECH_EVALUATION";

      rev = {
        ...nextRev,
        status: nextStatus,
        auditEvents: [
          {
            eventId: makeEvtId("EVAL"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: payload.advanceToManager
              ? `إتمام التقييم الإنتاجي ورفع ${rev.revisionCode} للاعتماد`
              : `حفظ خطة معالجة الأبواب للمراجعة ${rev.revisionCode}`,
            detailsAr: `إجمالي الزمن الإضافي التقديري: ${productionImpact.totalAdditionalMinutes} دقيقة · أبواب إعادة عمل: ${productionImpact.reworkDoorsCount}.`,
            beforeStatus: prevStatus,
            afterStatus: nextStatus,
          },
          ...rev.auditEvents,
        ],
      };

      await persistRevision(rev);
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: payload.advanceToManager
          ? `تم إتمام تقييم أثر الإنتاج لـ ${rev.revisionCode} ورفعها لمرحلة الاعتماد.`
          : `تم حفظ خطط معالجة الأبواب بنجاح.`,
      };
    }

    case "CONFIRM_CUSTOMER_ACK": {
      if (!roleMeta.canConfirmCustomerAck) {
        throw new RevisionActionError("توثيق موافقة العميل متاح للمنسق أو مدير المصنع فقط.", 403);
      }
      if (rev.status === "APPROVED" || rev.status === "REJECTED" || rev.status === "CANCELLED") {
        throw new RevisionActionError("المراجعة منتهية بالفعل.", 409);
      }
      const prevStatus = rev.status;
      const nextStatus: EngineeringRevisionStatus =
        rev.status === "AWAITING_CUSTOMER" ? "AWAITING_MANAGER" : rev.status;

      rev = {
        ...rev,
        status: nextStatus,
        customerAck: {
          required: true,
          confirmed: true,
          confirmedBy: `${order.customer.name} (توثيق: ${roleMeta.actorName})`,
          confirmedAt: nowIso,
          noteAr: payload.noteAr?.trim() || "تم توثيق موافقة العميل التجارية على فرق السعر.",
        },
        auditEvents: [
          {
            eventId: makeEvtId("CUST"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: `توثيق موافقة العميل التجاري على ${rev.revisionCode}`,
            detailsAr: payload.noteAr?.trim() || "موافقة العميل على التعديل وفرق السعر.",
            beforeStatus: prevStatus,
            afterStatus: nextStatus,
          },
          ...rev.auditEvents,
        ],
      };

      await persistRevision(rev);
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: `تم توثيق تأكيد العميل على المراجعة ${rev.revisionCode}.`,
      };
    }

    case "APPROVE_REVISION": {
      if (!roleMeta.canApproveOrReject) {
        throw new RevisionActionError("اعتماد المراجعة النهائي صلاحية حصرية لمدير المصنع فقط.", 403);
      }
      // STRICT IDEMPOTENCY GUARD (Scenario 12): Never approve twice or duplicate versions/adjustments!
      if (rev.status === "APPROVED") {
        throw new RevisionActionError(
          `المراجعة ${rev.revisionCode} معتمدة بالفعل (${rev.resultingSpecVersion ?? order.activeSpecVersion}) — لا يمكن تكرار الاعتماد أو إصدار نسخة إضافية.`,
          409
        );
      }
      if (rev.status === "REJECTED" || rev.status === "CANCELLED") {
        throw new RevisionActionError("لا يمكن اعتماد مراجعة مرفوضة أو ملغاة.", 409);
      }
      if (!payload.managerAcknowledged) {
        throw new RevisionActionError(
          "يجب تأكيد الإقرار: «أؤكد مراجعة أثر التعديل على المواصفات والإنتاج والمواد والتكلفة.»",
          400
        );
      }

      const priceImpact = calculateRevisionPriceImpact(
        order,
        rev.affectedDoorIds,
        rev.beforeConfigs,
        rev.proposedConfigs
      );
      const materialImpact = calculateRevisionBomAndInventoryImpact(
        order,
        rev.affectedDoorIds,
        rev.beforeConfigs,
        rev.proposedConfigs
      );
      const productionImpact = evaluateProductionImpactPerDoor(
        order,
        rev.affectedDoorIds,
        rev.beforeConfigs,
        rev.proposedConfigs,
        rev.doorTreatments,
        materialImpact
      );
      const checks = validateRevisionComprehensive({
        order,
        revision: rev,
        priceImpact,
        materialImpact,
        productionImpact,
        checkProductionPlans: true,
      });
      const blocking = checks.filter((c) => c.severity === "blocking");
      if (blocking.length > 0) {
        throw new RevisionActionError(blocking[0]!.titleAr, 409);
      }

      // 1. Issue next immutable specification snapshot (SPEC-V2, SPEC-V3...) preserving ALL prior snapshots!
      const nextSpecNum = order.snapshots.length + 1;
      const newSpecVersion = `SPEC-V${nextSpecNum}`;

      // 2. Update ONLY affected doors — preserve unaffected doors AND previous history!
      const updatedDoors: RevisionDoorUnit[] = order.doors.map((d) => {
        if (!rev.affectedDoorIds.includes(d.doorId)) return d;

        const newCfg = rev.proposedConfigs[d.doorId] ?? d.configuration;
        const plan = rev.doorTreatments[d.doorId];
        const newUnitPrice =
          priceImpact.perDoor.find((p) => p.doorId === d.doorId)?.newUnitHalala ??
          d.unitPriceHalala;

        // STRICT: NEVER auto-resume if material shortage or special technical decision or pre-existing hold!
        let nextDoorStatus = d.status;
        let nextStation = d.currentStation;
        let nextHoldReason = d.revisionHoldReasonAr;

        if (materialImpact.hasShortage) {
          nextDoorStatus = "REVISION_HOLD";
          nextHoldReason = `معتمد في ${rev.revisionCode} — استئناف التصنيع معلّق لحين توفر المواد الإضافية الناقصة.`;
        } else if (plan?.decision === "REWORK_FROM_STATION" && plan.restartStation) {
          nextDoorStatus = "REWORK";
          nextStation = plan.restartStation;
          nextHoldReason = null;
        } else if (plan?.decision === "SPECIAL_TECHNICAL") {
          nextDoorStatus = "REVISION_HOLD";
          nextHoldReason = `معالجة فنية خاصة معتمدة في ${rev.revisionCode}: ${plan.decisionReasonAr}`;
        } else if (d.preExistingHoldReasonAr) {
          nextDoorStatus = "ON_HOLD";
          nextHoldReason = null;
        } else if (d.status === "WAITING_PRODUCTION") {
          nextDoorStatus = "WAITING_PRODUCTION";
          nextHoldReason = null;
        } else if (plan?.decision === "CONTINUE_CURRENT") {
          nextDoorStatus = d.originalStatusBeforeRevisionHold ?? "IN_STATION";
          nextHoldReason = null;
        }

        return {
          ...d,
          currentSpecVersion: newSpecVersion,
          configuration: { ...newCfg },
          unitPriceHalala: newUnitPrice,
          status: nextDoorStatus,
          currentStation: nextStation,
          originalStatusBeforeRevisionHold: null,
          revisionHoldId: nextDoorStatus === "REVISION_HOLD" ? rev.revisionCode : null,
          revisionHoldReasonAr: nextHoldReason,
          lastActivityAt: nowIso,
          lastActivityAr: `تطبيق المراجعة المعتمدة ${rev.revisionCode} (${newSpecVersion})`,
          historyEvents: [
            {
              at: nowIso,
              titleAr: `اعتماد المراجعة ${rev.revisionCode} → ${newSpecVersion}`,
              actorAr: roleMeta.actorName,
              noteAr: plan?.decisionReasonAr || "تحديث المواصفات المعتمدة مع حفظ السجل السابق.",
            },
            ...d.historyEvents,
          ],
        };
      });

      // 3. Reserve additional available materials WITHOUT negative stock & WITHOUT returning consumed materials!
      const updatedStocks: RevisionMaterialStock[] = order.materialStocks.map((st) => {
        const row = materialImpact.rows.find((r) => r.materialCode === st.materialCode);
        if (!row || row.additionalRequired <= 0) return st;
        const allocated = Math.min(row.additionalRequired, st.availableStock);
        return {
          ...st,
          availableStock: Math.max(0, Number((st.availableStock - allocated).toFixed(2))),
        };
      });

      const snapshotConfigs: Record<string, DoorConfiguration> = {};
      for (const d of updatedDoors) snapshotConfigs[d.doorId] = { ...d.configuration };

      const newSnapshot: RevisionSpecSnapshot = {
        versionId: newSpecVersion,
        orderCode: order.orderCode,
        sourceRevisionCode: rev.revisionCode,
        approvedAt: nowIso,
        approvedBy: roleMeta.actorName,
        effectiveDoorIds: [...rev.affectedDoorIds],
        configurationsByDoor: snapshotConfigs,
        totalHalala: priceImpact.orderTotalAfterHalala,
        noteAr:
          payload.decisionNoteAr?.trim() ||
          `نسخة معتمدة صادرة من المراجعة ${rev.revisionCode} (مع حفظ النسخ السابقة دون تعديل).`,
      };

      const recordedDiffs: RevisionHistoricalSummary["recordedDiffs"] = [];
      for (const doorId of rev.affectedDoorIds) {
        const b = rev.beforeConfigs[doorId];
        const a = rev.proposedConfigs[doorId];
        if (!b || !a) continue;
        for (const d of detectConfigurationDiffs(b, a)) {
          recordedDiffs.push({
            fieldKey: d.fieldKey,
            fieldLabelAr: `${doorId} · ${d.fieldLabelAr}`,
            beforeAr: d.beforeAr,
            afterAr: d.afterAr,
            impactAr: d.impactNoteAr,
          });
        }
      }

      const prevStatus = rev.status;
      rev = {
        ...rev,
        status: "APPROVED",
        decidedBy: roleMeta.actorName,
        decidedAt: nowIso,
        resultingSpecVersion: newSpecVersion,
        historicalSummary: {
          priceDeltaInclVatHalala: priceImpact.totalDeltaInclVatHalala,
          orderTotalBeforeHalala: priceImpact.orderTotalBeforeHalala,
          orderTotalAfterHalala: priceImpact.orderTotalAfterHalala,
          materialSummaryAr: materialImpact.overallStatusAr,
          productionSummaryAr: `${productionImpact.deliveryImpactAr} (إعادة عمل: ${productionImpact.reworkDoorsCount}، معالجة خاصة: ${productionImpact.specialDecisionDoorsCount}).`,
          recordedDiffs,
          decisionNoteAr: payload.decisionNoteAr?.trim() || null,
        },
        auditEvents: [
          {
            eventId: makeEvtId("APR"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: `اعتماد المراجعة ${rev.revisionCode} وإصدار ${newSpecVersion}`,
            detailsAr: `فرق السعر شامل الضريبة: ${formatSarFromHalala(priceImpact.totalDeltaInclVatHalala)} (لا يُعدّ محصّلاً تلقائياً) · تم حفظ النسخ السابقة وسجلات التصنيع.`,
            beforeStatus: prevStatus,
            afterStatus: "APPROVED",
          },
          ...rev.auditEvents,
        ],
      };

      order = {
        ...order,
        approvedTotalHalala: priceImpact.orderTotalAfterHalala,
        activeSpecVersion: newSpecVersion,
        snapshots: [...order.snapshots, newSnapshot],
        doors: updatedDoors,
        materialStocks: updatedStocks,
      };

      await persistOrderContext(order);
      await persistRevision(rev);
      await syncRevisionApprovedDownstream({
        order,
        revision: rev,
        newSpecVersion,
        priceDeltaInclVatHalala: priceImpact.totalDeltaInclVatHalala,
        orderTotalAfterHalala: priceImpact.orderTotalAfterHalala,
        hasMaterialShortage: materialImpact.hasShortage,
        materialSummaryAr: materialImpact.overallStatusAr,
        actorName: roleMeta.actorName,
        actorRoleLabelAr: roleMeta.titleAr,
      });

      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: `تم اعتماد المراجعة ${rev.revisionCode} بنجاح وإصدار النسخة المعتمدة ${newSpecVersion}.`,
      };
    }

    case "REJECT_REVISION": {
      if (!roleMeta.canApproveOrReject) {
        throw new RevisionActionError("رفض المراجعة صلاحية حصرية لمدير المصنع فقط.", 403);
      }
      if (rev.status === "APPROVED" || rev.status === "REJECTED") {
        throw new RevisionActionError("تم البت النهائي في هذه المراجعة مسبقاً.", 409);
      }
      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new RevisionActionError("يجب إدخال سبب واضح وإلزامي لرفض المراجعة.", 400);
      }

      const prevStatus = rev.status;
      // STRICT: Keep previous approved spec active, NEVER apply price/stock deltas, safely release revision-only holds!
      order = {
        ...order,
        doors: releaseRevisionHoldsSafely(
          order.doors,
          rev.revisionCode,
          nowIso,
          roleMeta.actorName,
          `رفض المراجعة ${rev.revisionCode}`
        ),
      };

      rev = {
        ...rev,
        status: "REJECTED",
        decidedBy: roleMeta.actorName,
        decidedAt: nowIso,
        resultingSpecVersion: null,
        returnOrRejectReasonAr: reason,
        auditEvents: [
          {
            eventId: makeEvtId("REJ"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: `رفض المراجعة ${rev.revisionCode}`,
            detailsAr: `السبب: ${reason} — بقيت النسخة المعتمدة ${order.activeSpecVersion} سارية دون أي تعديل سعري أو مخزني.`,
            beforeStatus: prevStatus,
            afterStatus: "REJECTED",
          },
          ...rev.auditEvents,
        ],
      };

      await persistOrderContext(order);
      await persistRevision(rev);
      await syncRevisionRejectedDownstream({
        order,
        revision: rev,
        reasonAr: reason,
        actorName: roleMeta.actorName,
        actorRoleLabelAr: roleMeta.titleAr,
      });
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: `تم رفض المراجعة ${rev.revisionCode} وإبقاء المواصفات المعتمدة ${order.activeSpecVersion} سارية.`,
      };
    }

    case "RETURN_REVISION": {
      if (!roleMeta.canApproveOrReject) {
        throw new RevisionActionError("إعادة المراجعة للتصحيح متاحة لمدير المصنع فقط.", 403);
      }
      const note = payload.noteAr.trim();
      if (note.length < 4) {
        throw new RevisionActionError("يرجى كتابة ملاحظات الإعادة للمنسق.", 400);
      }
      const prevStatus = rev.status;
      rev = {
        ...rev,
        status: "DRAFT",
        returnOrRejectReasonAr: note,
        auditEvents: [
          {
            eventId: makeEvtId("RET"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: `إعادة المراجعة ${rev.revisionCode} لاستكمال البيانات`,
            detailsAr: note,
            beforeStatus: prevStatus,
            afterStatus: "DRAFT",
          },
          ...rev.auditEvents,
        ],
      };
      await persistRevision(rev);
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: `تمت إعادة المراجعة ${rev.revisionCode} إلى مسودة لاستكمال التعديلات (لا يُعدّ رفضاً نهائياً).`,
      };
    }

    case "CANCEL_REVISION": {
      if (!roleMeta.canCancelRevision) {
        throw new RevisionActionError("ليس لديك صلاحية إلغاء المراجعة.", 403);
      }
      if (rev.status === "APPROVED") {
        throw new RevisionActionError("لا يمكن إلغاء مراجعة سبق اعتمادها.", 409);
      }
      const prevStatus = rev.status;
      order = {
        ...order,
        doors: releaseRevisionHoldsSafely(
          order.doors,
          rev.revisionCode,
          nowIso,
          roleMeta.actorName,
          `إلغاء المراجعة ${rev.revisionCode}`
        ),
      };
      rev = {
        ...rev,
        status: "CANCELLED",
        returnOrRejectReasonAr: payload.reasonAr?.trim() || "ملغاة بناءً على طلب المستخدم.",
        auditEvents: [
          {
            eventId: makeEvtId("CAN"),
            occurredAt: nowIso,
            actorName: roleMeta.actorName,
            actorRoleAr: roleMeta.titleAr,
            actionAr: `إلغاء المراجعة ${rev.revisionCode}`,
            detailsAr: payload.reasonAr?.trim() || "تم إلغاء المراجعة دون المساس بالمواصفات المعتمدة.",
            beforeStatus: prevStatus,
            afterStatus: "CANCELLED",
          },
          ...rev.auditEvents,
        ],
      };
      await persistOrderContext(order);
      await persistRevision(rev);
      const workspace = await getRevisionsWorkspace({
        orderCode: order.orderCode,
        role: payload.role,
      });
      return {
        workspace,
        activeRevision: rev,
        messageAr: `تم إلغاء المراجعة ${rev.revisionCode}.`,
      };
    }
  }
}
