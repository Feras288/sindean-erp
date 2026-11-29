import { Prisma } from "@prisma/client";
import { CPQ_COLORS, formatSarFromHalala } from "@/domain/cpq/config";
import type {
  ApprovedSpecVersion,
  Order360AuditEvent,
  Order360Dto,
  Order360Revision,
} from "@/domain/order-detail/types";
import type {
  OrderRevisionAdjustmentEntry,
  PaymentDueScheduleItem,
} from "@/domain/payments/types";
import type {
  EngineeringRevisionDto,
  RevisionOrderContextDto,
} from "@/domain/revisions/types";
import type { WorkflowRoleKey } from "@/domain/workflow/types";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";
import { emitLiveBusinessNotification } from "./notifications-event-bridge";

/**
 * Screen 08 (Engineering Revisions ECM) Downstream Propagation Bridge:
 * Propagates revision submission, approval, and rejection cleanly into:
 * - Screen 06 (`OrderDetailRecord`): immutable SPEC-V* snapshots preserving previous versions
 * - Screen 15 (`FinanceOrderAccount` + `FinanceAuditEvent`): idempotent price delta keyed by `revisionCode`
 * - Screen 24 (`WorkOrderCatalogOrder` + `WorkOrderUnit` + `WorkOrderEventLog`): revision flags, spec update, rework/hold
 * - Screen 25 (`WorkflowInstance` / `WorkflowBlocker` / `WorkflowTask` / `WorkflowEvent`)
 * - Screen 02 (`FactoryActivityLog`) & Screen 23 (`CentralAuditEvent`)
 *
 * Non-negotiable invariants:
 * - Pending revisions NEVER overwrite approved specs or prices.
 * - Approved revision price deltas NEVER auto-mark as paid and NEVER touch prior confirmed/pending payments.
 * - Rework / hold preserves ALL prior manufacturing operations and QC history.
 */

export async function syncRevisionSubmittedDownstream(params: {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto;
  actorName: string;
  actorRole: WorkflowRoleKey;
  actorRoleLabelAr: string;
}): Promise<void> {
  const { order, revision, actorName, actorRole, actorRoleLabelAr } = params;
  const summaryAr = `${revision.changeCategoryAr}: ${revision.reasonAr}`;

  try {
    // 1. Flag pending revision on Screen 24 WorkOrderCatalogOrder & affected WorkOrderUnits (NEVER alter approved specs!)
    await prisma.workOrderCatalogOrder.updateMany({
      where: { orderCode: order.orderCode },
      data: {
        pendingRevisionCode: revision.revisionCode,
        revisionSummaryAr: `${summaryAr} (معلقة بانتظار اعتماد مدير المصنع)`,
      },
    });

    if (revision.affectedDoorIds.length > 0) {
      const workOrders = await prisma.workOrder.findMany({
        where: { commercialOrderCode: order.orderCode },
        select: { id: true },
      });
      if (workOrders.length > 0) {
        await prisma.workOrderUnit.updateMany({
          where: {
            workOrderId: { in: workOrders.map((w) => w.id) },
            doorCode: { in: revision.affectedDoorIds },
          },
          data: {
            pendingRevisionImpact: `مراجعة معلقة ${revision.revisionCode}: ${revision.changeCategoryAr}`,
          },
        });
      }
    }

    // 2. Sync to Screen 25 Workflow (opens UNRESOLVED_REVISION blocker + REVISION_REVIEW task)
    await runLifecycleJobs([{ kind: "WF_REVISION_EVENT", payload: {
      orderCode: order.orderCode,
      revisionCode: revision.revisionCode,
      eventKind: "REVISION_SUBMITTED",
      affectedDoorIds: revision.affectedDoorIds,
      summaryAr,
      actorName,
      actorRole,
      actorRoleLabelAr,
    } }]);
  } catch {
    // Non-fatal downstream bridge guard
  }
}

export async function syncRevisionApprovedDownstream(params: {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto;
  newSpecVersion: string;
  priceDeltaInclVatHalala: number;
  orderTotalAfterHalala: number;
  hasMaterialShortage: boolean;
  materialSummaryAr: string;
  actorName: string;
  actorRoleLabelAr: string;
}): Promise<void> {
  const {
    order,
    revision,
    newSpecVersion,
    priceDeltaInclVatHalala,
    orderTotalAfterHalala,
    hasMaterialShortage,
    materialSummaryAr,
    actorName,
    actorRoleLabelAr,
  } = params;

  const now = new Date();
  const nowIso = now.toISOString();
  const summaryAr = `${revision.changeCategoryAr} — ${revision.reasonAr}`;

  try {
    // 1. BRIDGE -> Screen 06 (`OrderDetailRecord`): Append immutable SPEC version & revision entry
    const detailRow = await prisma.orderDetailRecord.findUnique({
      where: { orderCode: order.orderCode },
    });
    if (detailRow) {
      const prevSpec = detailRow.approvedSpecJson as unknown as Order360Dto["approvedSpec"];
      const prevRevs = Array.isArray(detailRow.revisionsJson)
        ? (detailRow.revisionsJson as unknown as Order360Revision[])
        : [];
      const prevAudits = Array.isArray(detailRow.auditEventsJson)
        ? (detailRow.auditEventsJson as unknown as Order360AuditEvent[])
        : [];
      const prevDoors = Array.isArray(detailRow.doorUnitsJson)
        ? (detailRow.doorUnitsJson as unknown as Order360Dto["doorUnits"])
        : [];

      const alreadyRecorded = prevRevs.some(
        (r) => r.revisionCode === revision.revisionCode && r.status === "APPROVED"
      );

      if (!alreadyRecorded) {
        const archivedActive: ApprovedSpecVersion | null = prevSpec?.activeVersion
          ? { ...prevSpec.activeVersion, status: "SUPERSEDED" }
          : null;
        const nextActiveVersion: ApprovedSpecVersion = {
          versionId: newSpecVersion,
          revisionCode: revision.revisionCode,
          status: "ACTIVE",
          approvedAt: nowIso,
          approvedBy: actorName,
          effectiveNoteAr: `مراجعة معتمدة (${revision.revisionCode}): ${summaryAr}`,
          lines: prevSpec?.activeVersion?.lines ?? [],
        };
        const nextApprovedSpec: Order360Dto["approvedSpec"] = {
          activeVersion: nextActiveVersion,
          previousVersions: archivedActive
            ? [archivedActive, ...(prevSpec?.previousVersions ?? [])]
            : prevSpec?.previousVersions ?? [],
        };

        const newRevEntry: Order360Revision = {
          revisionCode: revision.revisionCode,
          createdAt: revision.createdAt,
          createdBy: revision.createdBy,
          reasonAr: summaryAr,
          descriptionAr: `اعتماد المراجعة الهندسية ${revision.revisionCode} (${newSpecVersion}) · فارق السعر: ${formatSarFromHalala(priceDeltaInclVatHalala)}.`,
          affectedLineIds: [...revision.affectedDoorIds],
          status: "APPROVED",
          decisionBy: actorName,
          decisionAt: nowIso,
          productionImpactAr:
            revision.historicalSummary?.productionSummaryAr ||
            `تحديث ${revision.affectedDoorIds.length} أبواب وفق ${newSpecVersion}`,
          diffs: (revision.historicalSummary?.recordedDiffs ?? []).map((d) => ({
            lineId: d.fieldKey,
            fieldAr: d.fieldLabelAr,
            beforeValueAr: d.beforeAr,
            afterValueAr: d.afterAr,
            impactNoteAr: d.impactAr,
          })),
        };

        const updatedDoors = prevDoors.map((d) => {
          if (!revision.affectedDoorIds.includes(d.doorCode)) return d;
          const nextCfg = revision.proposedConfigs[d.doorCode];
          if (!nextCfg) return d;
          const colorMeta = CPQ_COLORS[nextCfg.color];
          return {
            ...d,
            modelCode: nextCfg.model,
            colorCode: nextCfg.color,
            colorNameAr: colorMeta?.nameAr ?? d.colorNameAr,
            widthMm: nextCfg.openingWidthMm,
            heightMm: nextCfg.openingHeightMm,
            wallThicknessMm: nextCfg.wallThicknessMm,
            lastActivityAt: nowIso,
          };
        });

        const newAudit: Order360AuditEvent = {
          eventId: `AUD-ECM-${revision.revisionCode}-${Date.now().toString().slice(-4)}`,
          category: "revision",
          titleAr: `اعتماد المراجعة الهندسية ${revision.revisionCode} (${newSpecVersion})`,
          descriptionAr: `${summaryAr} · فارق السعر شامل الضريبة: ${formatSarFromHalala(priceDeltaInclVatHalala)}.`,
          actorName,
          actorRoleAr: actorRoleLabelAr,
          occurredAt: nowIso,
          entityRef: revision.revisionCode,
          beforeValueAr: revision.baseSpecVersion,
          afterValueAr: newSpecVersion,
        };

        await prisma.orderDetailRecord.update({
          where: { orderCode: order.orderCode },
          data: {
            approvedSpecJson: nextApprovedSpec as unknown as Prisma.InputJsonValue,
            revisionsJson: [newRevEntry, ...prevRevs] as unknown as Prisma.InputJsonValue,
            doorUnitsJson: updatedDoors as unknown as Prisma.InputJsonValue,
            auditEventsJson: [newAudit, ...prevAudits.slice(0, 49)] as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }

    // 2. BRIDGE -> Screen 15 (`FinanceOrderAccount`): Idempotent price adjustment preserving ALL prior payments!
    if (priceDeltaInclVatHalala !== 0) {
      const finAccount = await prisma.financeOrderAccount.findUnique({
        where: { orderCode: order.orderCode },
      });
      if (finAccount) {
        const prevAdjustments = Array.isArray(finAccount.revisionAdjustmentsJson)
          ? (finAccount.revisionAdjustmentsJson as unknown as OrderRevisionAdjustmentEntry[])
          : [];
        const alreadyApplied = prevAdjustments.some(
          (a) => a.revisionCode === revision.revisionCode
        );
        if (!alreadyApplied) {
          const nextApprovedTotal = Math.max(
            100,
            finAccount.approvedTotalHalala + priceDeltaInclVatHalala
          );
          const newEntry: OrderRevisionAdjustmentEntry = {
            revisionCode: revision.revisionCode,
            labelAr: `تسوية تلقائية من المراجعة المعتمدة ${revision.revisionCode} (${newSpecVersion})`,
            deltaMinor: priceDeltaInclVatHalala,
            approvedAt: nowIso,
            approvedBy: actorName,
            notesAr: summaryAr,
          };
          const prevSchedule = Array.isArray(finAccount.paymentScheduleJson)
            ? (finAccount.paymentScheduleJson as unknown as PaymentDueScheduleItem[])
            : [];
          const updatedSchedule = prevSchedule.map((item, idx) =>
            idx === prevSchedule.length - 1
              ? {
                  ...item,
                  amountMinor: Math.max(0, item.amountMinor + priceDeltaInclVatHalala),
                }
              : item
          );

          await prisma.$transaction([
            prisma.financeOrderAccount.update({
              where: { orderCode: order.orderCode },
              data: {
                approvedRevisionCode: revision.revisionCode,
                approvedRevisionDeltaHalala:
                  finAccount.approvedRevisionDeltaHalala + priceDeltaInclVatHalala,
                approvedTotalHalala: nextApprovedTotal,
                paymentScheduleJson: updatedSchedule as unknown as Prisma.InputJsonValue,
                revisionAdjustmentsJson: [
                  ...prevAdjustments,
                  newEntry,
                ] as unknown as Prisma.InputJsonValue,
              },
            }),
            prisma.financeAuditEvent.create({
              data: {
                eventId: `FAUD-ECM-${Date.now().toString(36).toUpperCase()}`,
                eventType: "REVISION_PRICE_APPLIED",
                paymentId: null,
                orderCode: order.orderCode,
                actorId: "USR-FM-001",
                actorName,
                actorRole: actorRoleLabelAr,
                previousState: formatSarFromHalala(finAccount.approvedTotalHalala),
                nextState: formatSarFromHalala(nextApprovedTotal),
                reasonAr: `مزامنة آلية من شاشة المراجعات (08) للمراجعة المعتمدة ${revision.revisionCode} بفارق ${formatSarFromHalala(priceDeltaInclVatHalala)} دون المساس بالدفعات السابقة.`,
                source: "LIVE",
              },
            }),
          ]);
        }
      }
    }

    // 3. BRIDGE -> Screen 24 (`WorkOrderCatalogOrder` & `WorkOrderUnit` & `WorkOrderEventLog`)
    await prisma.workOrderCatalogOrder.updateMany({
      where: { orderCode: order.orderCode },
      data: {
        pendingRevisionCode: null,
        revisionSummaryAr: `تم اعتماد ${revision.revisionCode} (${newSpecVersion})`,
      },
    });

    const workOrders = await prisma.workOrder.findMany({
      where: { commercialOrderCode: order.orderCode },
      include: { units: true },
    });

    for (const wo of workOrders) {
      const affectedUnits = wo.units.filter((u) =>
        revision.affectedDoorIds.includes(u.doorCode)
      );
      if (affectedUnits.length === 0) continue;

      await prisma.$transaction(async (tx) => {
        for (const unit of affectedUnits) {
          const nextCfg = revision.proposedConfigs[unit.doorCode];
          const plan = revision.doorTreatments[unit.doorCode];
          const colorMeta = nextCfg ? CPQ_COLORS[nextCfg.color] : null;
          const needsRework = plan?.decision === "REWORK_FROM_STATION";
          const needsHold = hasMaterialShortage || plan?.decision === "SPECIAL_TECHNICAL";

          await tx.workOrderUnit.update({
            where: { id: unit.id },
            data: {
              approvedSpecRevision: revision.revisionCode,
              pendingRevisionImpact: null,
              ...(nextCfg
                ? {
                    modelCode: nextCfg.model,
                    colorCode: nextCfg.color,
                    colorNameAr: colorMeta?.nameAr ?? unit.colorNameAr,
                    widthMm: nextCfg.openingWidthMm,
                    heightMm: nextCfg.openingHeightMm,
                    wallThicknessMm: nextCfg.wallThicknessMm,
                  }
                : {}),
              ...(needsRework
                ? {
                    isRework: true,
                    reworkReason: `إعادة عمل معتمدة وفق المراجعة ${revision.revisionCode} (${newSpecVersion})`,
                    currentStation: plan?.restartStation ?? unit.currentStation,
                  }
                : {}),
              ...(needsHold
                ? {
                    isHeld: true,
                    holdReason: hasMaterialShortage
                      ? `موقوف لحين توفر مواد المراجعة ${revision.revisionCode}`
                      : `معالجة فنية خاصة وفق ${revision.revisionCode}`,
                  }
                : {}),
              lastEventAt: now,
            },
          });
        }

        await tx.workOrderEventLog.create({
          data: {
            workOrderId: wo.id,
            eventCode: `EVT-ECM-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
            eventType: "REVISION_APPLIED",
            titleAr: `تطبيق المراجعة المعتمدة ${revision.revisionCode} (${newSpecVersion}) على ${affectedUnits.length} أبواب`,
            actorName,
            actorRole: actorRoleLabelAr,
            entityRef: revision.revisionCode,
            beforeState: revision.baseSpecVersion,
            afterState: newSpecVersion,
            reasonAr: `${summaryAr} — حُفظت جميع العمليات السابقة دون مسح.`,
          },
        });
      });
    }

    // 4. BRIDGE -> Screen 25 (`WorkflowInstance` / `WorkflowBlocker` / `WorkflowEvent`)
    await runLifecycleJobs([{ kind: "WF_REVISION_EVENT", payload: {
      orderCode: order.orderCode,
      revisionCode: revision.revisionCode,
      eventKind: "REVISION_APPROVED",
      resultingSpecVersion: newSpecVersion,
      affectedDoorIds: revision.affectedDoorIds,
      summaryAr,
      priceDeltaInclVatHalala,
      orderTotalAfterHalala,
      hasMaterialShortage,
      materialSummaryAr,
      actorName,
      actorRole: "factory_manager",
      actorRoleLabelAr,
    } }]);

    // 4b. BRIDGE -> Screen 19 (`CommsBusinessEvent` + `CommsUserNotification`)
    await emitLiveBusinessNotification({
      dedupeSlug: `rev_ok_${order.orderCode}_${revision.revisionCode}`,
      eventType: "revision.updated",
      subEventType: "revision.approved",
      entityType: "REVISION",
      entityId: revision.revisionKey,
      orderCode: order.orderCode,
      revisionCode: revision.revisionCode,
      category: "revisions",
      severity: hasMaterialShortage ? "urgent" : "important",
      titleAr: `اعتماد المراجعة ${revision.revisionCode} للطلب ${order.orderCode} (${newSpecVersion})`,
      messageAr: `${summaryAr} · فارق السعر: ${formatSarFromHalala(priceDeltaInclVatHalala)}.`,
      sourceLabelAr: "مراجعات المواصفات (08)",
      actionType: "OPEN_REVISIONS",
      actionLabelAr: "فتح المراجعات (08)",
      actionTarget: `/revisions?orderId=${encodeURIComponent(order.orderCode)}`,
      actorId: "USR-FM-001",
      actorName,
      actorRole: actorRoleLabelAr,
      recipients: [
        { recipientUserId: "USR-PM-001", recipientRole: "production_manager" },
        { recipientUserId: "USR-CO-001", recipientRole: "coordinator" },
        ...(priceDeltaInclVatHalala !== 0
          ? [{ recipientUserId: "USR-FO-001", recipientRole: "finance_officer" }]
          : []),
      ],
    });

    // 5. BRIDGE -> Screen 02 (`FactoryActivityLog`) & Screen 23 (`CentralAuditEvent`)
    await prisma.factoryActivityLog
      .create({
        data: {
          eventType: "REVISION_APPROVED",
          titleAr: `اعتماد المراجعة الهندسية ${revision.revisionCode} للطلب ${order.orderCode} (${newSpecVersion})`,
          descriptionAr: `${summaryAr} · فارق السعر: ${formatSarFromHalala(priceDeltaInclVatHalala)}.`,
          actorName,
          actorRole: actorRoleLabelAr,
          orderCode: order.orderCode,
        },
      })
      .catch(() => undefined);

    const audDedupe = `08-revision::approved::${order.orderCode}::${revision.revisionCode}`;
    await prisma.centralAuditEvent
      .upsert({
        where: { dedupeKey: audDedupe },
        update: {},
        create: {
          eventId: `ECM-AUD-${order.orderCode}-${revision.revisionCode}`,
          eventType: "revision.approved",
          eventCategory: "ORDERS",
          operationGroup: "APPROVE",
          eventStatus: "SUCCESS",
          occurredAt: now,
          recordedAt: now,
          actorId: "USR-FM-001",
          actorDisplayNameSnapshot: actorName,
          actorRoleSnapshot: "factory_manager",
          actorRoleLabelArSnapshot: actorRoleLabelAr,
          actorScopeSnapshot: "FACTORY_MANAGEMENT",
          entityType: "ORDER",
          entityId: order.orderCode,
          entityDisplayLabel: `الطلب ${order.orderCode} (${revision.revisionCode})`,
          relatedOrderId: order.orderCode,
          operation: "APPROVE_REVISION",
          summary: `اعتماد المراجعة ${revision.revisionCode} وإصدار ${newSpecVersion} ومزامنتها عبر الأقسام.`,
          reason: summaryAr,
          sourceModule: "08-revision",
          sourceEventId: revision.revisionKey,
          dedupeKey: audDedupe,
          correlationId: `CORR-${order.orderCode}`,
          causationEventId: null,
          beforeJson: { specVersion: revision.baseSpecVersion } as unknown as Prisma.InputJsonValue,
          afterJson: {
            specVersion: newSpecVersion,
            priceDeltaInclVatHalala,
            affectedDoorIds: revision.affectedDoorIds,
          } as unknown as Prisma.InputJsonValue,
          changesJson: Prisma.JsonNull,
          metadataJson: { screen: "08-revision", hasMaterialShortage } as unknown as Prisma.InputJsonValue,
          hasFullSnapshot: false,
          isSimulation: false,
          isSecuritySensitive: false,
          recordOrigin: "LIVE_SYNC",
        },
      })
      .catch(() => undefined);
  } catch {
    // Non-fatal downstream bridge guard
  }
}

export async function syncRevisionRejectedDownstream(params: {
  order: RevisionOrderContextDto;
  revision: EngineeringRevisionDto;
  reasonAr: string;
  actorName: string;
  actorRoleLabelAr: string;
}): Promise<void> {
  const { order, revision, reasonAr, actorName, actorRoleLabelAr } = params;

  try {
    await prisma.workOrderCatalogOrder.updateMany({
      where: { orderCode: order.orderCode, pendingRevisionCode: revision.revisionCode },
      data: {
        pendingRevisionCode: null,
        revisionSummaryAr: null,
      },
    });

    const workOrders = await prisma.workOrder.findMany({
      where: { commercialOrderCode: order.orderCode },
      select: { id: true },
    });
    if (workOrders.length > 0 && revision.affectedDoorIds.length > 0) {
      await prisma.workOrderUnit.updateMany({
        where: {
          workOrderId: { in: workOrders.map((w) => w.id) },
          doorCode: { in: revision.affectedDoorIds },
        },
        data: { pendingRevisionImpact: null },
      });
    }

    await runLifecycleJobs([{ kind: "WF_REVISION_EVENT", payload: {
      orderCode: order.orderCode,
      revisionCode: revision.revisionCode,
      eventKind: "REVISION_REJECTED",
      affectedDoorIds: revision.affectedDoorIds,
      summaryAr: reasonAr,
      actorName,
      actorRole: "factory_manager",
      actorRoleLabelAr,
    } }]);
  } catch {
    // Non-fatal downstream bridge guard
  }
}
